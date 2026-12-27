import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { activityLog, aiOutputs, aiRuns, items, mediaAssets, outfitItems, outfits } from '@/db/schema';
import { readImageDimensions } from '@/lib/ai/image-dimensions';
import { tryonLayerSpecs } from '@/lib/ai/prompt-registry';
import { PROMPT_VERSIONS } from '@/lib/ai/telemetry';
import { notedTryonAttempts, tryonHistoryBlock } from '@/lib/ai/tryon-history';
import { museTryonRequest, tryonLayerNote, tryonPieceDesc } from '@/lib/ai/tryon-request';
import { isCopyableUrl } from '@/lib/media-thumbs';
import { currentTryonMedia, signedTryonSet } from '@/lib/outfit-integrity';
import { putObjectBuffer } from '@/lib/r2';
import { layerFront, sanitizeWear, wearLines, type WearChoice, type WearItem } from '@/lib/wear';
import { photoUrl, type McpScope } from './data';

// Dec 27 (his words): "Any try-on should be done by Muse and be updated directly into the app... the try-on generation
// should happen on Muse using all the individual pictures... make sure there's no quality difference". The kit gives the
// assistant the exact prompt and ordered photos the app's own try-on would send (built by the same code), and save_tryon
// stores what it made once the person agrees. No stylist AI runs.

async function outfitFor(scope: McpScope, outfitId: string) {
  const db = getDb();
  const [o] = await db.select().from(outfits).where(and(eq(outfits.id, outfitId), eq(outfits.householdId, scope.householdId), eq(outfits.userId, scope.userId))).limit(1);
  if (!o || o.isRejected || o.isRetired) return null;
  const edges = await db.select().from(outfitItems).where(eq(outfitItems.outfitId, o.id));
  return { o, edges };
}

/** The app's try-on request for this outfit: one prompt and photo list per photo (without, and with, the warm layer). */
export async function tryonKit(scope: McpScope, outfitId: string) {
  const db = getDb();
  const got = await outfitFor(scope, outfitId);
  if (!got) return { error: 'That outfit is not in this profile, or it is hidden.' };
  const { o: outfit, edges } = got;
  const ids = [...new Set(edges.map((e) => e.itemId))];
  const [refs, pieceRows, pieceMedia] = await Promise.all([
    db.select().from(mediaAssets).where(and(eq(mediaAssets.householdId, scope.householdId), eq(mediaAssets.entityType, 'user_reference'), eq(mediaAssets.entityId, scope.userId))).orderBy(asc(mediaAssets.sortOrder)),
    ids.length ? db.select().from(items).where(inArray(items.id, ids)) : Promise.resolve([]),
    ids.length ? db.select().from(mediaAssets).where(and(eq(mediaAssets.householdId, scope.householdId), eq(mediaAssets.entityType, 'item'), inArray(mediaAssets.entityId, ids))).orderBy(desc(mediaAssets.isPrimary), asc(mediaAssets.sortOrder)) : Promise.resolve([]),
  ]);
  const primary = new Map<string, string>();
  for (const m of pieceMedia) if (!primary.has(m.entityId)) primary.set(m.entityId, m.storageUrl);
  const refUrls = (await Promise.all(refs.slice(0, 3).map((r) => photoUrl(r.storageUrl)))).filter((u): u is string => !!u);
  // How it's worn: the last choice saved for this outfit (as the job does).
  const [lastWear] = await db.select({ payload: activityLog.payload }).from(activityLog).where(and(eq(activityLog.householdId, scope.householdId), eq(activityLog.userId, scope.userId), eq(activityLog.kind, 'agent_run'), eq(activityLog.jobName, 'generate_tryon'), eq(activityLog.outfitId, outfitId), sql`${activityLog.payload} ? 'wear'`)).orderBy(desc(activityLog.createdAt)).limit(1);
  const wearItems: WearItem[] = pieceRows.map((p) => ({ id: p.id, name: p.name, shortName: p.shortName, category: p.category, layer: p.layer, wearTraits: (p.styleTags ?? null) as WearItem['wearTraits'] }));
  const wear = sanitizeWear(((lastWear?.payload as { wear?: WearChoice } | null)?.wear) ?? null, wearItems);
  const chosenFront = layerFront(wearItems, wear);
  // The person's notes from the last 3 noted attempts, and the photos of the newest one.
  const pastRuns = await db.select({ createdAt: aiRuns.createdAt, inputSnapshot: aiRuns.inputSnapshot, runId: aiRuns.id }).from(aiRuns).where(and(eq(aiRuns.householdId, scope.householdId), eq(aiRuns.userId, scope.userId), eq(aiRuns.job, 'generate_tryon'), sql`${aiRuns.inputSnapshot}->>'outfitId' = ${outfitId}`, sql`(coalesce(${aiRuns.inputSnapshot}->>'fixNote','') <> '' or jsonb_array_length(coalesce(${aiRuns.inputSnapshot}->'fixTags','[]'::jsonb)) > 0)`)).orderBy(desc(aiRuns.createdAt)).limit(12);
  const past = notedTryonAttempts(pastRuns, 3);
  const history = tryonHistoryBlock(past);
  const lastNoted = past[past.length - 1];
  const previous: { layer: string; src: string }[] = [];
  if (lastNoted?.runIds.length) {
    const outs = await db.select({ aiValue: aiOutputs.aiValue }).from(aiOutputs).where(and(eq(aiOutputs.householdId, scope.householdId), eq(aiOutputs.kind, 'tryon_image'), inArray(aiOutputs.runId, lastNoted.runIds)));
    const mids = [...new Set(outs.map((x) => (x.aiValue as { mediaAssetId?: string } | null)?.mediaAssetId).filter((x): x is string => !!x))];
    const assets = mids.length ? await db.select().from(mediaAssets).where(and(eq(mediaAssets.householdId, scope.householdId), inArray(mediaAssets.id, mids))) : [];
    for (const a of assets.sort((x, y) => x.sortOrder - y.sortOrder)) { const u = a.storageUrl.startsWith('http') ? null : await photoUrl(a.storageUrl); if (u) previous.push({ layer: a.sortOrder === 1 ? 'Warm' : 'Base', src: u }); }
  }
  const byId = new Map(pieceRows.map((p) => [p.id, p]));
  const warmNames = edges.filter((e) => e.role === 'warm').map((e) => byId.get(e.itemId)).filter((p): p is NonNullable<typeof p> => !!p).map((p) => [p.brandName, p.color, p.name].filter(Boolean).join(' ')).filter(Boolean).join(', ');
  const hasWarm = edges.some((e) => e.role === 'warm');
  const version = PROMPT_VERSIONS.generate_tryon;
  const photos = [];
  for (const spec of tryonLayerSpecs(edges)) {
    const seen = new Set<string>();
    const specPieces = spec.layerEdges.map((e) => byId.get(e.itemId)).filter((p): p is NonNullable<typeof p> => !!p && !seen.has(p.id) && !!seen.add(p.id));
    const specWear = wearLines(wearItems.filter((w) => specPieces.some((p) => p.id === w.id)), wear, true);
    const garments = await Promise.all(specPieces.map(async (p) => { const s = primary.get(p.id); return { category: p.category, brandName: p.brandName, name: p.name, src: s && !s.startsWith('http') ? await photoUrl(s) : null }; }));
    const req = museTryonRequest({ version, pieceDesc: tryonPieceDesc(spec.layerEdges, byId), layerNote: tryonLayerNote(hasWarm, spec.layerLabel, warmNames, chosenFront), stylingDirection: outfit.notes || null, wearLines: specWear, history: history || '', fixInstruction: '', refs: refUrls, garments, previous });
    photos.push({ layer: spec.layerLabel, prompt: req.prompt, images: req.kept.map((i) => ({ role: i.role, label: i.label, url: i.src })), promptVersion: req.version });
  }
  return {
    outfitId, name: outfit.name, photos,
    howTo: 'Make one photo per entry: send its prompt with its images in the order given (reference photos first). Use an image model that keeps the face from the reference photos. Show the result to the person; only when they agree, call save_tryon with each photo as a public https image address. If you would change anything in the prompt, ask first.',
  };
}

async function fetchImage(url: string) {
  if (!isCopyableUrl(url)) return null;
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15_000), headers: { accept: 'image/*' } }).catch(() => null);
  if (!res?.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > 12 * 1024 * 1024) return null;
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
  const dims = readImageDimensions(buf);
  if (!dims && !type.startsWith('image/')) return null;
  return { buf, mime: type.startsWith('image/') && type !== 'image/svg+xml' ? type : 'image/png', dims };
}

/** Save try-on photos an assistant made, after the person agreed. A layer not given keeps its current photo. */
export async function saveTryon(scope: McpScope, o: { outfitId: string; photos: { layer: string; imageUrl: string }[] }) {
  const db = getDb();
  const got = await outfitFor(scope, o.outfitId);
  if (!got) return { error: 'That outfit is not in this profile, or it is hidden.' };
  const { o: outfit, edges } = got;
  const hasWarm = edges.some((e) => e.role === 'warm');
  const wanted = o.photos.filter((p) => p.layer === 'Base' || (p.layer === 'Warm' && hasWarm));
  if (!wanted.length) return { error: hasWarm ? 'Give a Base photo, a Warm photo or both.' : 'Give one Base photo (this outfit has no warm layer).' };
  const made: { id: string; sortOrder: number; key: string; mime: string; w: number | null; h: number | null }[] = [];
  for (const p of wanted) {
    const img = await fetchImage(p.imageUrl);
    if (!img) return { error: `Could not download the ${p.layer} photo. Give a direct public https link to a JPEG, PNG or WebP.` };
    const id = crypto.randomUUID();
    const ext = img.mime.includes('jpeg') ? 'jpg' : img.mime.includes('webp') ? 'webp' : 'png';
    const key = `households/${scope.householdId}/outfit_tryon/${outfit.id}/assistant-${id}.${ext}`;
    await putObjectBuffer(key, img.buf, img.mime);
    made.push({ id, sortOrder: p.layer === 'Warm' ? 1 : 0, key, mime: img.mime, w: img.dims?.width ?? null, h: img.dims?.height ?? null });
  }
  const prior = await db.select().from(mediaAssets).where(and(eq(mediaAssets.householdId, scope.householdId), eq(mediaAssets.entityType, 'outfit_tryon'), eq(mediaAssets.entityId, outfit.id)));
  const kept = currentTryonMedia(prior, outfit.tryonSignature, hasWarm).filter((m) => !made.some((x) => x.sortOrder === m.sortOrder));
  const ordered = [...made.map((m) => ({ id: m.id, sortOrder: m.sortOrder })), ...kept.map((m) => ({ id: m.id, sortOrder: m.sortOrder }))].sort((a, b) => b.sortOrder - a.sortOrder);
  const top = ordered[0];
  await db.update(mediaAssets).set({ isPrimary: false }).where(and(eq(mediaAssets.householdId, scope.householdId), eq(mediaAssets.entityType, 'outfit_tryon'), eq(mediaAssets.entityId, outfit.id)));
  await db.insert(mediaAssets).values(made.map((m) => ({ id: m.id, householdId: scope.householdId, userId: scope.userId, entityType: 'outfit_tryon' as const, entityId: outfit.id, storageUrl: m.key, mimeType: m.mime, width: m.w, height: m.h, isPrimary: m.id === top.id, sortOrder: m.sortOrder, isGenerated: true })));
  if (!made.some((m) => m.id === top.id)) await db.update(mediaAssets).set({ isPrimary: true }).where(eq(mediaAssets.id, top.id));
  await db.update(outfits).set({ tryonSignature: signedTryonSet(edges, outfit.notes, ordered.map((x) => x.id)), tryonGeneratedBy: 'assistant', updatedAt: new Date() }).where(eq(outfits.id, outfit.id));
  await db.insert(activityLog).values({ householdId: scope.householdId, userId: scope.userId, kind: 'decision', status: 'logged', title: `Try-on saved from Muse for outfit #${outfit.outfitNumber}`, body: made.map((m) => (m.sortOrder ? 'with the layer' : 'without the layer')).join(' and '), outfitId: outfit.id, triggerSource: 'muse', payload: { action: 'save_tryon', mediaIds: made.map((m) => m.id), source: 'muse' } });
  return { saved: true, photos: made.length, kept: kept.length };
}
