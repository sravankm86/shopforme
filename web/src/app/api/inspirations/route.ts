import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { inspirations, mediaAssets, users } from '@/db/schema';
import { generateJson } from '@/lib/ai/gemini';
import { INSPIRE_PROMPT_VERSION, InspireSchema, decodeInspire, inspirePrompt } from '@/lib/ai/inspire';
import { readImageDimensions } from '@/lib/ai/image-dimensions';
import { recordAiRun } from '@/lib/ai/telemetry';
import { putObjectBuffer } from '@/lib/r2';
import { mergeInspirationTags } from '@/lib/stylist-prefs';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const MAX_BYTES = 12 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif' };
const Ids = z.array(z.string().uuid()).max(20);

/** Dec 26: add one inspiration photo. It is read once (the same read as Inspire, under 0.1¢) into a short note,
 *  then stored privately. Generate later sends only that note, never the photo.
 *  Dec 27: Add outfits saves its look photos here too, sending the note it already read (no second read). The same
 *  photo (by SHA-256) is kept once: saving it again only adds the new occasion. */
export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  let form: FormData;
  try { form = await req.formData(); } catch { return badRequest('Could not read the photo.'); }
  const file = form.get('file');
  const userId = String(form.get('userId') ?? '');
  if (!(file instanceof File) || !file.size) return badRequest('Choose a photo.');
  if (file.size > MAX_BYTES) return badRequest('Photo is too large (max 12 MB).');
  const raw = (file.type || 'image/jpeg').toLowerCase();
  const mimeType = raw === 'image/jpg' ? 'image/jpeg' : raw;
  if (!EXT[mimeType]) return badRequest('Use a JPEG, PNG, WebP or HEIC photo.');
  let scenarioIds: string[] = [];
  try { scenarioIds = Ids.parse(JSON.parse(String(form.get('scenarioIds') ?? '[]'))); } catch { return badRequest('Pick occasions again.'); }
  const db = getDb();
  const [user] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.householdId, session.householdId))).limit(1);
  if (!user) return badRequest('Profile not found.');

  const buffer = Buffer.from(await file.arrayBuffer());
  const photoHash = createHash('sha256').update(buffer).digest('hex');
  try {
    const [have] = await db.select({ id: inspirations.id, scenarioIds: inspirations.scenarioIds, note: inspirations.note, createdAt: inspirations.createdAt })
      .from(inspirations).where(and(eq(inspirations.householdId, session.householdId), eq(inspirations.userId, userId), eq(inspirations.photoHash, photoHash))).limit(1);
    if (have) {
      const merged = mergeInspirationTags(have.scenarioIds, scenarioIds);
      if (merged.length !== have.scenarioIds.length) await db.update(inspirations).set({ scenarioIds: merged, updatedAt: new Date() }).where(eq(inspirations.id, have.id));
      const [m] = await db.select({ id: mediaAssets.id }).from(mediaAssets).where(and(eq(mediaAssets.entityType, 'inspiration'), eq(mediaAssets.entityId, have.id))).limit(1);
      return NextResponse.json({ inspiration: { id: have.id, scenarioIds: merged, note: have.note, mediaId: m?.id ?? null, createdAt: have.createdAt }, existing: true });
    }
  } catch (err) {
    console.error('[inspirations] duplicate check failed:', err);
    return NextResponse.json({ error: 'Inspirations are not set up yet. Apply the inspirations update, then try again.' }, { status: 503 });
  }
  const given = String(form.get('note') ?? '').trim().slice(0, 400);
  const p = inspirePrompt([]);
  const model = process.env.GEMINI_STYLE_MODEL || 'gemini-3.1-flash-lite';
  const t0 = Date.now();
  let note = given;
  if (!note) try {
    const res = await generateJson({ model, temperature: 0, schema: InspireSchema, system: p.system, prompt: p.prompt, inlineImages: [{ mimeType, data: buffer.toString('base64') }] });
    note = decodeInspire(res.object, []).look;
    await recordAiRun({ job: 'inspire_photo', householdId: session.householdId, userId, trigger: 'user', model, promptVersion: INSPIRE_PROMPT_VERSION, usage: res.usage, costUsd: res.costUsd, latencyMs: Date.now() - t0, status: 'ok', inputSnapshot: { saved: true } });
  } catch (err) {
    await recordAiRun({ job: 'inspire_photo', householdId: session.householdId, userId, trigger: 'user', model, promptVersion: INSPIRE_PROMPT_VERSION, latencyMs: Date.now() - t0, status: 'failed', error: err instanceof Error ? err.message.slice(0, 300) : 'failed', inputSnapshot: { saved: true } });
    return NextResponse.json({ error: 'Could not read that photo. Try another one.' }, { status: 502 });
  }
  if (!note) return NextResponse.json({ error: 'No outfit found in that photo. Try another one.' }, { status: 422 });

  const id = crypto.randomUUID();
  const mediaId = crypto.randomUUID();
  const objectKey = `${session.householdId}/inspiration/${id}/${mediaId}${EXT[mimeType]}`;
  try { await putObjectBuffer(objectKey, buffer, mimeType); } catch (err) {
    console.error('[inspirations] R2 upload failed:', err);
    return NextResponse.json({ error: "Couldn't save the photo. Try again." }, { status: 502 });
  }
  const dims = readImageDimensions(buffer);
  try {
    const [row] = await db.insert(inspirations).values({ id, householdId: session.householdId, userId, scenarioIds, note, photoHash }).returning();
    await db.insert(mediaAssets).values({ id: mediaId, householdId: session.householdId, userId, entityType: 'inspiration', entityId: id, storageUrl: objectKey, mimeType, width: dims?.width ?? null, height: dims?.height ?? null, sortOrder: 0, isPrimary: true });
    return NextResponse.json({ inspiration: { id: row.id, scenarioIds: row.scenarioIds, note: row.note, mediaId, createdAt: row.createdAt } }, { status: 201 });
  } catch (err) {
    console.error('[inspirations] save failed:', err);
    return NextResponse.json({ error: 'Inspirations are not set up yet. Apply the inspirations update, then try again.' }, { status: 503 });
  }
}
