import { and, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { activityLog, items, outfitItems, outfits, scenarios } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { clampOutfitName } from '@/lib/outfit-name';
import { validateOutfitLinks } from '@/lib/scope-validation';
import type { McpScope } from './data';

// Dec 27 (his words): "I want both read and write access to muse. Muse can add an item or add an outfit". Only these two
// writes; nothing edits, hides, buys or deletes. Each is logged as from Muse, and outfits are saved with "Muse" as their
// maker, so the app can mark them.

/** Add an item from a product link or a description, through the same Easy add as the app (it reads the page, fills the
 *  details, then gets a clean collage photo). Owned items go to the wardrobe; items to buy go to Shop. */
export async function addItem(scope: McpScope, o: { link?: string; description?: string; toBuy?: boolean }) {
  const link = (o.link ?? '').trim();
  if (link && !/^https?:\/\/\S+$/i.test(link)) return { error: 'The link must start with https://.' };
  const rawInput = [link, (o.description ?? '').trim().slice(0, 1000)].filter(Boolean).join('\n');
  if (!rawInput) return { error: 'Give a product link or describe the item.' };
  const stage = o.toBuy ? 'watchlist' : 'owned';
  const db = getDb();
  const [run] = await db.insert(activityLog).values({
    householdId: scope.householdId, userId: scope.userId, kind: 'agent_run', status: 'queued',
    title: `Easy add from Muse (${stage})`, body: rawInput.slice(0, 200), jobName: 'easy_intake', triggerSource: 'muse',
    payload: { stage, rawInput, photoMediaId: null, source: 'muse' },
  }).returning();
  try {
    await inngest.send({ id: run.id, name: 'wardrobe/item.intake', data: { runId: run.id, householdId: scope.householdId, userId: scope.userId, rawInput, photoMediaId: null, stage } });
  } catch {
    await db.update(activityLog).set({ status: 'failed', body: 'Could not start the add.', finishedAt: new Date() }).where(eq(activityLog.id, run.id));
    return { error: 'Could not start the add. Try again.' };
  }
  return { started: true, stage: stage === 'owned' ? 'wardrobe' : 'shop', note: 'The stylist is reading it now. It shows in the app in under a minute.' };
}

/** Save an outfit from items the person already has (or is watching), for one occasion. */
export async function addOutfit(scope: McpScope, o: { itemIds: string[]; occasion: string; name?: string; note?: string }) {
  const db = getDb();
  const occ = await db.select({ id: scenarios.id, name: scenarios.name }).from(scenarios).where(and(eq(scenarios.householdId, scope.householdId), eq(scenarios.userId, scope.userId), eq(scenarios.isActive, true)));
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
