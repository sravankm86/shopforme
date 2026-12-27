import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { inngest } from './client';
import { getDb } from '@/db';
import { items, mediaAssets } from '@/db/schema';
import { getObjectBuffer, putObjectBuffer } from '@/lib/r2';
import { generateJson } from '@/lib/ai/gemini';
import { generateMetaImageEdit, META_DEFAULT_MUSE_MODEL } from '@/lib/ai/meta';
import { extractProductFacts } from '@/lib/ai/page';
import { downloadProductImageToR2 } from '@/lib/ai/media-download';
import { recordAiRun } from '@/lib/ai/telemetry';
import { CLEAN_PICK_VERSION, CleanPickSchema, MAX_CLEAN_CANDIDATES, cleanMediaId, cleanMediaUrl, cleanMusePrompt, cleanPickPrompt, pickedCandidate } from '@/lib/ai/clean-photo';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
type Candidate = { mediaId?: string; url?: string; buffer: Buffer };

async function fetchImage(url: string, referer: string | null): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'image/*', ...(referer ? { Referer: referer } : {}) }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length && buf.length < 12 * 1024 * 1024 ? buf : null;
  } catch { return null; }
}

async function catalogImages(productUrl: string): Promise<string[]> {
  try {
    const res = await fetch(productUrl, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    return extractProductFacts((await res.text()).slice(0, 400_000), res.url || productUrl).imageUrls;
  } catch { return []; }
}

/** Dec 27: make sure an item has one clean single-item photo for its collages, from the catalog first, else made by Muse. */
export const cleanItemPhotoJob = inngest.createFunction(
  { id: 'clean-item-photo', retries: 1, concurrency: { limit: 3 } },
  { event: 'wardrobe/item.clean-photo' },
  async ({ event, step }) => {
    const { householdId, userId, itemId, imageUrls = [], force = false, keepIfNone = false } = event.data as { householdId: string; userId: string; itemId: string; imageUrls?: string[]; force?: boolean; keepIfNone?: boolean };
    return step.run('pick-or-make-clean-photo', async () => {
      const db = getDb();
      const [item] = await db.select().from(items).where(and(eq(items.id, itemId), eq(items.householdId, householdId)));
      if (!item) return { skipped: 'no item' };
      if (!force && cleanMediaId(item.collageCutoutUrl)) return { skipped: 'already has one' };
      // Older items hold an outline from before (not a photo). It isn't used, but it stays until he says otherwise.
      if ((item.collageCutoutUrl ?? '').trim() && !cleanMediaId(item.collageCutoutUrl)) return { skipped: 'older outline kept' };
      const sharp = (await import('sharp')).default;
      const media = await db.select().from(mediaAssets)
        .where(and(eq(mediaAssets.householdId, householdId), eq(mediaAssets.entityType, 'item'), eq(mediaAssets.entityId, itemId)))
        .orderBy(asc(mediaAssets.sortOrder), asc(mediaAssets.createdAt));
      // A photo Muse already made for this item as its clean photo counts; try-on and other generated photos don't.
      const cands: Candidate[] = [];
      for (const m of media.filter((x) => !x.isGenerated).slice(0, 4)) {
        const buf = m.storageUrl.startsWith('http') ? await fetchImage(m.storageUrl, null) : (await getObjectBuffer(m.storageUrl).catch(() => null))?.buffer ?? null;
        if (buf) cands.push({ mediaId: m.id, buffer: buf });
      }
      const urls = imageUrls.length ? imageUrls : item.productUrl ? await catalogImages(item.productUrl) : [];
      for (const url of urls) {
        if (cands.length >= MAX_CLEAN_CANDIDATES) break;
        const buf = await fetchImage(url, item.productUrl || null);
        if (buf) cands.push({ url, buffer: buf });
      }
      if (!cands.length) return { skipped: 'no photos' };
      const desc = { name: item.shortName || item.name, category: item.category, color: item.color };
      const small = await Promise.all(cands.map((c) => sharp(c.buffer, { failOn: 'none' }).rotate().resize(384, 384, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer().catch(() => null)));
      const usable = cands.filter((_, i) => small[i]);
      const model = process.env.GEMINI_INTAKE_MODEL || 'gemini-3.1-flash-lite';
      let chosen: Candidate | null = null;
      if (usable.length) {
        const { system, prompt } = cleanPickPrompt(desc, usable.length);
        const t0 = Date.now();
        try {
          const res = await generateJson({ model, temperature: 0, schema: CleanPickSchema, system, prompt, inlineImages: small.flatMap((b) => (b ? [b] : [])).map((b) => ({ mimeType: 'image/jpeg', data: b.toString('base64') })) });
          await recordAiRun({ job: 'clean_photo_pick', householdId, userId, trigger: 'auto', model, promptVersion: CLEAN_PICK_VERSION, usage: res.usage, costUsd: res.costUsd, latencyMs: Date.now() - t0, status: 'ok' });
          chosen = pickedCandidate(usable, (res.object as z.infer<typeof CleanPickSchema>).clean);
        } catch (err) {
          await recordAiRun({ job: 'clean_photo_pick', householdId, userId, trigger: 'auto', model, promptVersion: CLEAN_PICK_VERSION, latencyMs: Date.now() - t0, status: 'failed', error: String(err).slice(0, 300) });
          return { failed: 'pick' };
        }
      }
      let mediaId: string | null = null;
      let made = false;
      if (chosen?.mediaId) mediaId = chosen.mediaId;
      else if (chosen?.url) mediaId = await downloadProductImageToR2({ imageUrl: chosen.url, refererUrl: item.productUrl || null, householdId, userId, itemId, isPrimary: false });
      if (!mediaId && keepIfNone && cleanMediaId(item.collageCutoutUrl)) return { kept: 'no clean original; kept the one made before' };
      if (!mediaId) {
        // None is clean: Muse makes one from the photos it has (1 cent).
        const refs = await Promise.all(usable.slice(0, 3).map((c) => sharp(c.buffer, { failOn: 'none' }).rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer().catch(() => null)));
        const images = refs.flatMap((b) => (b ? [b] : [])).map((b, i) => ({ role: 'garment' as const, label: `Photo ${i + 1}`, mimeType: 'image/jpeg', data: b.toString('base64') }));
        if (!images.length) return { failed: 'no usable photos' };
        const t0 = Date.now();
        try {
          const out = await generateMetaImageEdit({ model: META_DEFAULT_MUSE_MODEL, prompt: cleanMusePrompt(desc), images, size: '768x1024' });
          await recordAiRun({ job: 'clean_photo_make', householdId, userId, trigger: 'auto', model: META_DEFAULT_MUSE_MODEL, promptVersion: CLEAN_PICK_VERSION, costUsd: out.costUsd, latencyMs: out.latencyMs, status: 'ok' });
          const id = randomUUID();
          const ext = out.mimeType === 'image/png' ? '.png' : '.jpg';
          const key = `${householdId}/item/${itemId}/${id}${ext}`;
          await putObjectBuffer(key, out.imageBuffer, out.mimeType);
          await db.insert(mediaAssets).values({ id, householdId, userId, entityType: 'item', entityId: itemId, storageUrl: key, mimeType: out.mimeType, sortOrder: 20, isPrimary: false, isGenerated: true });
          mediaId = id;
          made = true;
        } catch (err) {
          await recordAiRun({ job: 'clean_photo_make', householdId, userId, trigger: 'auto', model: META_DEFAULT_MUSE_MODEL, promptVersion: CLEAN_PICK_VERSION, latencyMs: Date.now() - t0, status: 'failed', error: String(err).slice(0, 300) });
          return { failed: 'make' };
        }
      }
      await db.update(items).set({ collageCutoutUrl: cleanMediaUrl(mediaId) }).where(and(eq(items.id, itemId), eq(items.householdId, householdId)));
      return { mediaId, made };
    });
  },
);
