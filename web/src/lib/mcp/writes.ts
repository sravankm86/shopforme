import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { ruleText, rulesFor } from '@/lib/rules';
import { activityLog, itemScenarios, items, learnedTaste, mediaAssets, outfitItems, outfits, policies, scenarios } from '@/db/schema';
import { cleanMediaId, cleanMediaUrl } from '@/lib/ai/clean-photo';
import { downloadProductImageToR2 } from '@/lib/ai/media-download';
import { CATEGORIES, LAYERS } from '@/lib/ai/prompts';
import { checkItem, publicHttps, type ItemFields } from './item-fields';
import { clampOutfitName } from '@/lib/outfit-name';
import { validateOutfitLinks } from '@/lib/scope-validation';
import { dedupeItem } from '@/lib/validation';
import { noteOwnedBrands } from '@/lib/owned-brands';
import { photoUrl, type McpScope } from './data';

// Dec 27 (his words): "when i use muse or any other assistant, i do not want to burn my API tokens. I want to use the
// token budgets of those chatbots and shopforme becomes a context source and a system of record". So nothing here calls
// an AI model: the assistant reads the page, picks the fields and the photo, and the stylist checks and stores them. No
// Easy add, no clean-photo job, no automatic outfits for an item to buy. Each write is logged as from Muse.

async function activeOccasions(scope: McpScope) {
  return getDb().select({ id: scenarios.id, name: scenarios.name }).from(scenarios).where(and(eq(scenarios.householdId, scope.householdId), eq(scenarios.userId, scope.userId), eq(scenarios.isActive, true)));
}

/** Save one item the assistant described. The photo it gives is stored as the item's photo; no AI runs. */
export async function addItem(scope: McpScope, f: ItemFields) {
  const c = checkItem(f);
  if ('error' in c) return c;
  const occ = await activeOccasions(scope);
  const want = (f.occasions ?? []).map((o) => o.trim().toLowerCase()).filter(Boolean);
  const scIds = want.map((w) => occ.find((s) => s.name.toLowerCase() === w)?.id);
  if (scIds.some((x) => !x)) return { error: `Occasions must be from: ${occ.map((s) => s.name).join(', ')}.` };
  const db = getDb();
  const existing = await db.select().from(items).where(and(eq(items.householdId, scope.householdId), eq(items.userId, scope.userId)));
  const dup = dedupeItem(existing.map((r) => ({ ...r, scenarioIds: [] })), { brandName: c.row.brandName, name: c.row.name, color: c.row.color, sizeLabel: c.row.sizeLabel, productUrl: c.row.productUrl, orderRef: null, sku: null });
  if (dup.action === 'reuse_canonical' || dup.action === 'block_returned_or_removed') return { error: dup.action === 'block_returned_or_removed' ? 'This matches an item they returned or removed.' : 'This item is already in their stylist.' };
  const stage = f.toBuy ? 'watchlist' : 'owned';
  const [created] = await db.insert(items).values({ householdId: scope.householdId, userId: scope.userId, stage, status: 'Kept', wasWatchlisted: stage === 'watchlist', ...c.row }).returning();
  if (stage === 'owned') await noteOwnedBrands(scope.householdId, scope.userId, [{ brand: created.brandName, category: created.category }]);
  const uniq = [...new Set(scIds as string[])];
  if (uniq.length) await db.insert(itemScenarios).values(uniq.map((scenarioId) => ({ itemId: created.id, scenarioId })));
  const photo = c.imageUrl ? await downloadProductImageToR2({ imageUrl: c.imageUrl, refererUrl: c.row.productUrl, householdId: scope.householdId, userId: scope.userId, itemId: created.id, isPrimary: true }) : null;
  await db.insert(activityLog).values({
    householdId: scope.householdId, userId: scope.userId, kind: 'decision', status: 'logged', title: `Added ${stage} item from Muse: ${created.name}`,
    body: created.brandName ? `${created.brandName} · ${created.category}` : created.category, itemId: created.id, triggerSource: 'muse', payload: { stage, source: 'muse' },
  });
  return { saved: true, id: created.id, list: stage === 'owned' ? 'wardrobe' : 'shop', photo: photo ? 'saved' : c.imageUrl ? 'could not be downloaded' : 'none given' };
}

/** Save an outfit from items the person already has (or is watching), for one occasion. No AI runs. */
export async function addOutfit(scope: McpScope, o: { itemIds: string[]; occasion: string; name?: string; note?: string }) {
  const db = getDb();
  const occ = await activeOccasions(scope);
  const want = o.occasion.trim().toLowerCase();
  const sc = occ.find((s) => s.name.toLowerCase() === want) ?? occ.find((s) => s.name.toLowerCase().startsWith(want));
  if (!sc) return { error: `Choose one of these occasions: ${occ.map((s) => s.name).join(', ')}.` };
  const ids = [...new Set(o.itemIds.map((x) => x.trim()).filter(Boolean))].slice(0, 8);
  if (!ids.length) return { error: 'Give the ids of the items in the outfit, from list_wardrobe or list_shop.' };
  const rows = await db.select({ id: items.id, layer: items.layer }).from(items).where(and(eq(items.householdId, scope.householdId), inArray(items.id, ids)));
  if (rows.length !== ids.length) return { error: 'One or more item ids are not in this wardrobe.' };
  const edges = rows.map((r) => ({ itemId: r.id, role: r.layer === 'Warm' ? 'warm' as const : 'base' as const }));
  const issue = await validateOutfitLinks(scope.householdId, scope.userId, sc.id, edges);
  if (issue) return { error: issue };
  const maxRes = await db.execute(sql`SELECT COALESCE(MAX(outfit_number), 0) AS max_num FROM outfits WHERE user_id = ${scope.userId}::uuid`);
  const next = Number((maxRes.rows[0] as { max_num?: number } | undefined)?.max_num ?? 0) + 1;
  const [created] = await db.insert(outfits).values({
    householdId: scope.householdId, userId: scope.userId, scenarioId: sc.id, outfitNumber: next,
    name: clampOutfitName((o.name ?? '').trim()), notes: (o.note ?? '').trim().slice(0, 500), lastUpdatedBy: 'Muse',
  }).returning();
  await db.insert(outfitItems).values(edges.map((e) => ({ outfitId: created.id, itemId: e.itemId, role: e.role })));
  await db.insert(activityLog).values({
    householdId: scope.householdId, userId: scope.userId, kind: 'decision', status: 'logged', title: `Created outfit #${next} from Muse`,
    body: created.name || 'Outfit added from Muse', outfitId: created.id, triggerSource: 'muse', payload: { action: 'create_outfit', items: edges, source: 'muse' },
  });
  return { saved: true, id: created.id, occasion: sc.name, note: 'Saved to Outfits. It is not kept until they press Keep in the app.' };
}

/** What the assistant needs to style well on its own: their stated rules, what the stylist has learned, and the outfit rules. */
export async function styleGuide(scope: McpScope) {
  const db = getDb();
  const [rules, taste] = await Promise.all([
    db.select({ statement: policies.statement, title: policies.title, kind: policies.kind, scope: policies.scope, sourceKey: policies.sourceKey, categories: policies.categories }).from(policies).where(and(eq(policies.householdId, scope.householdId), eq(policies.userId, scope.userId), eq(policies.status, 'active'))),
    db.select({ statement: learnedTaste.statement, direction: learnedTaste.direction, confidence: learnedTaste.confidence, override: learnedTaste.override }).from(learnedTaste).where(and(eq(learnedTaste.householdId, scope.householdId), eq(learnedTaste.userId, scope.userId), eq(learnedTaste.status, 'active'))).orderBy(desc(learnedTaste.confidence)).limit(30),
  ]);
  return {
    theirRules: rulesFor('generate', rules).slice(0, 40).map((r) => ({ rule: ruleText(r), kind: r.kind, ...(r.categories.length ? { itemTypes: r.categories } : {}) })),
    learnedTaste: taste.filter((t) => t.override !== 'rejected').map((t) => ({ [t.direction === '-' ? 'avoid' : 'likes']: t.statement, confidence: Math.round(t.confidence * 100) / 100, ...(t.override === 'confirmed' ? { confirmedByThem: true } : {}) })),
    theBar: 'Their inspirations (list_inspirations) are what they like most; their kept outfits are the practical version. Aim for that, with as many owned items as possible.',
    outfitRules: [
      'An outfit is for one occasion. Away from home it needs shoes and at least one Base item.',
      'Cold outfits need a Warm layer; never mix Hot-only and Cold-only items.',
      'An item tagged for occasions can only go in outfits for those occasions (untagged fits any).',
      'Use the brands entries: avoid a brand for the item types it lists.',
    ],
    itemFields: { categories: CATEGORIES, layers: LAYERS, weather: ['Hot', 'Cold', 'All'] },
  };
}

// Dec 27 (his words): "Cleaning up photos should also be an instruction set/skill that i can run in muse or any other chat".
// The assistant finds the items whose collage photo needs work, looks at their photos and catalog pages on its own budget,
// and sets the collage photo: one of the item's photos, or a public image address it found or made. The steps are in
// docs/assistant/clean-photos.md.

/** Items whose collage photo needs a look: none chosen, an old outline, or a photo the stylist made. */
export async function photoFixes(scope: McpScope, limit = 20) {
  const db = getDb();
  const own = await db.select().from(items).where(and(eq(items.householdId, scope.householdId), eq(items.userId, scope.userId), eq(items.isRejected, false), inArray(items.stage, ['owned', 'watchlist'])));
  const ids = own.map((i) => i.id);
  const media = ids.length ? await db.select().from(mediaAssets).where(and(eq(mediaAssets.householdId, scope.householdId), eq(mediaAssets.entityType, 'item'), inArray(mediaAssets.entityId, ids))).orderBy(desc(mediaAssets.isPrimary), desc(mediaAssets.createdAt)) : [];
  const out = [];
  for (const i of own) {
    const mine = media.filter((m) => m.entityId === i.id);
    const chosen = cleanMediaId(i.collageCutoutUrl);
    const chosenRow = chosen ? mine.find((m) => m.id === chosen) : undefined;
    const reason = !i.collageCutoutUrl ? 'no collage photo chosen' : !chosen ? 'an old outline, not a photo' : !chosenRow ? 'the chosen photo is gone' : chosenRow.isGenerated ? 'made by the stylist; check its colour against the catalog' : null;
    if (!reason) continue;
    out.push({
      id: i.id, name: i.shortName || i.name, category: i.category, color: i.color, brand: i.brandName, link: i.productUrl || null, why: reason,
      photos: await Promise.all(mine.slice(0, 6).map(async (m) => ({ id: m.id, made: m.isGenerated, url: await photoUrl(m.storageUrl), collage: m.id === chosen }))),
    });
    if (out.length >= limit) break;
  }
  return { needingWork: out.length, items: out };
}

/** Set an item's collage photo to one of its own photos, or to a public image the assistant gives (saved first). */
export async function setCollagePhoto(scope: McpScope, o: { itemId: string; photoId?: string; imageUrl?: string }) {
  const db = getDb();
  const [it] = await db.select().from(items).where(and(eq(items.id, o.itemId), eq(items.householdId, scope.householdId), eq(items.userId, scope.userId)));
  if (!it) return { error: 'That item is not in this wardrobe.' };
  let mediaId: string | null = null;
  if (o.photoId) {
    const [m] = await db.select({ id: mediaAssets.id }).from(mediaAssets).where(and(eq(mediaAssets.id, o.photoId), eq(mediaAssets.householdId, scope.householdId), eq(mediaAssets.entityType, 'item'), eq(mediaAssets.entityId, it.id)));
    if (!m) return { error: 'That photo is not one of this item\'s photos.' };
    mediaId = m.id;
  } else if (o.imageUrl) {
    const url = publicHttps(o.imageUrl);
    if (!url) return { error: 'The photo must be a public https:// image address.' };
    mediaId = await downloadProductImageToR2({ imageUrl: url, refererUrl: it.productUrl, householdId: scope.householdId, userId: scope.userId, itemId: it.id, isPrimary: false });
    if (!mediaId) return { error: 'Could not download that image. Give a direct link to a JPEG, PNG or WebP.' };
  } else return { error: 'Give photo_id (one of the item\'s photos) or image_url.' };
  await db.update(items).set({ collageCutoutUrl: cleanMediaUrl(mediaId), updatedAt: new Date() }).where(eq(items.id, it.id));
  await db.insert(activityLog).values({
    householdId: scope.householdId, userId: scope.userId, kind: 'decision', status: 'logged', title: `Collage photo set from Muse: ${it.shortName || it.name}`,
    body: o.photoId ? 'One of its photos' : 'A new photo', itemId: it.id, triggerSource: 'muse', payload: { action: 'set_collage_photo', mediaId, previous: it.collageCutoutUrl?.startsWith('/api/media/') ? it.collageCutoutUrl : it.collageCutoutUrl ? 'outline' : null, source: 'muse' },
  });
  return { saved: true, photoId: mediaId };
}
