import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '@/db';
import { inspirations, itemOwners, items, mediaAssets, outfitItems, outfits, scenarios, users } from '@/db/schema';
import { signReadUrl } from '@/lib/r2';

// Dec 27: what Muse can read for one profile, read-only. Every query is scoped to that profile's household and user.

export interface McpScope { householdId: string; userId: string }

async function photoUrl(storageUrl: string | undefined): Promise<string | null> {
  if (!storageUrl) return null;
  if (/^https?:\/\//i.test(storageUrl)) return storageUrl;
  try { return await signReadUrl(storageUrl, 3600); } catch { return null; }
}

async function photos(scope: McpScope, type: 'item' | 'outfit_tryon' | 'inspiration', ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await getDb().select({ entityId: mediaAssets.entityId, storageUrl: mediaAssets.storageUrl, isPrimary: mediaAssets.isPrimary, isGenerated: mediaAssets.isGenerated })
    .from(mediaAssets).where(and(eq(mediaAssets.householdId, scope.householdId), eq(mediaAssets.entityType, type), inArray(mediaAssets.entityId, ids)))
    .orderBy(desc(mediaAssets.isPrimary), desc(mediaAssets.createdAt));
  const first = new Map<string, string>();
  for (const r of rows) if (!first.has(r.entityId) && !(type === 'item' && r.isGenerated && !r.isPrimary)) first.set(r.entityId, r.storageUrl);
  const out = new Map<string, string>();
  for (const [id, url] of first) { const u = await photoUrl(url); if (u) out.set(id, u); }
  return out;
}

export async function profileOf(scope: McpScope) {
  const [u] = await getDb().select().from(users).where(and(eq(users.id, scope.userId), eq(users.householdId, scope.householdId)));
  if (!u) return null;
  const occ = await getDb().select({ id: scenarios.id, name: scenarios.name, weatherBand: scenarios.weatherBand, brief: scenarios.brief, isActive: scenarios.isActive })
    .from(scenarios).where(and(eq(scenarios.householdId, scope.householdId), eq(scenarios.userId, scope.userId)));
  return { name: u.displayName, homeLocation: u.homeLocation, currency: u.defaultCurrency, sizes: u.sizes, favouriteBrands: u.brands, budgets: u.budgetRules, occasions: occ.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.name, weather: s.weatherBand, brief: s.brief ?? '' })) };
}

async function itemRows(scope: McpScope) {
  const db = getDb();
  return db.select().from(items).where(and(eq(items.householdId, scope.householdId), eq(items.isRejected, false),
    or(eq(items.userId, scope.userId), inArray(items.id, db.select({ id: itemOwners.itemId }).from(itemOwners).where(eq(itemOwners.userId, scope.userId))))));
}

const itemView = (i: typeof items.$inferSelect, photo?: string) => ({
  id: i.id, name: i.shortName || i.name, category: i.category, color: i.color, brand: i.brandName, size: i.sizeLabel, weather: i.weatherMode,
  ...(i.stage === 'watchlist' ? { price: i.priceCents == null ? null : `${(i.priceCents / 100).toFixed(2)} ${i.currency}`, link: i.productUrl || null } : {}),
  photo: photo ?? null,
});

export async function wardrobe(scope: McpScope, o: { category?: string; query?: string; stage: 'owned' | 'watchlist' }) {
  const q = (o.query ?? '').trim().toLowerCase();
  const rows = (await itemRows(scope)).filter((i) => i.stage === o.stage && (!o.category || i.category.toLowerCase() === o.category.toLowerCase()) && (!q || `${i.name} ${i.shortName} ${i.color} ${i.brandName}`.toLowerCase().includes(q))).slice(0, 80);
  const ph = await photos(scope, 'item', rows.map((r) => r.id));
  return rows.map((r) => itemView(r, ph.get(r.id)));
}

export async function outfitList(scope: McpScope, o: { occasion?: string; weather?: 'Hot' | 'Cold'; keptOnly?: boolean; includeToBuy?: boolean; id?: string }) {
  const db = getDb();
  const occ = await db.select({ id: scenarios.id, name: scenarios.name }).from(scenarios).where(and(eq(scenarios.householdId, scope.householdId), eq(scenarios.userId, scope.userId)));
  const occName = new Map(occ.map((s) => [s.id, s.name]));
  let rows = await db.select().from(outfits).where(and(eq(outfits.householdId, scope.householdId), eq(outfits.userId, scope.userId), eq(outfits.isRejected, false), eq(outfits.isRetired, false))).orderBy(desc(outfits.isLocked), desc(outfits.outfitNumber)).limit(400);
  if (o.id) rows = rows.filter((r) => r.id === o.id);
  if (o.keptOnly) rows = rows.filter((r) => r.isLocked);
  if (o.occasion) { const want = o.occasion.trim().toLowerCase(); rows = rows.filter((r) => (occName.get(r.scenarioId) ?? '').toLowerCase().startsWith(want)); }
  if (!rows.length) return [];
  const edges = await db.select().from(outfitItems).where(inArray(outfitItems.outfitId, rows.map((r) => r.id)));
  const its = new Map((await itemRows(scope)).map((i) => [i.id, i]));
  const views = rows.map((r) => {
    const parts = edges.filter((e) => e.outfitId === r.id).map((e) => its.get(e.itemId)).filter((i): i is NonNullable<typeof i> => !!i);
    const missing = edges.some((e) => e.outfitId === r.id && !its.has(e.itemId)) || !parts.length || parts.some((i) => i.stage !== 'owned' && i.stage !== 'watchlist');
    const toBuy = parts.filter((i) => i.stage === 'watchlist').length;
    const cold = parts.some((i) => i.weatherMode === 'Cold'), hot = parts.some((i) => i.weatherMode === 'Hot');
    return { r, parts, missing, toBuy, cold, hot };
  }).filter((v) => !v.missing && (o.includeToBuy || o.id || v.toBuy === 0) && (!o.weather || (o.weather === 'Cold' ? !v.hot : !v.cold))).slice(0, o.id ? 1 : 40);
  const covers = await photos(scope, 'outfit_tryon', views.map((v) => v.r.id));
  const itemPh = o.id ? await photos(scope, 'item', views.flatMap((v) => v.parts.map((i) => i.id))) : new Map<string, string>();
  return views.map((v) => ({
    id: v.r.id, name: v.r.name, occasion: occName.get(v.r.scenarioId) ?? '', kept: v.r.isLocked, itemsToBuy: v.toBuy,
    items: o.id ? v.parts.map((i) => itemView(i, itemPh.get(i.id))) : v.parts.map((i) => i.shortName || i.name),
    photo: covers.get(v.r.id) ?? null,
  }));
}

export async function inspirationList(scope: McpScope) {
  const db = getDb();
  const rows = await db.select().from(inspirations).where(and(eq(inspirations.householdId, scope.householdId), eq(inspirations.userId, scope.userId))).orderBy(desc(inspirations.createdAt)).limit(40);
  const occ = await db.select({ id: scenarios.id, name: scenarios.name }).from(scenarios).where(and(eq(scenarios.householdId, scope.householdId), eq(scenarios.userId, scope.userId)));
  const ph = await photos(scope, 'inspiration', rows.map((r) => r.id));
  return rows.map((r) => ({ id: r.id, note: r.note, occasions: r.scenarioIds.map((id) => occ.find((s) => s.id === id)?.name).filter(Boolean), photo: ph.get(r.id) ?? null }));
}
