import { ruleViews } from '@/lib/rules';
import { NextRequest, NextResponse } from 'next/server';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { getDb, withTenantContext } from '@/db';
import { currentTryonMedia, tryonVerification } from '@/lib/outfit-integrity';
import { expireQueuedRuns, QUEUE_TIMEOUT_MESSAGE, QUEUE_TIMEOUT_MS } from '@/lib/queued-runs';
import { filterWardrobeForUi } from '@/lib/wardrobe-filter';
import {
  activityLog,
  aiOutputs,
  feedbackEvents,
  itemOwners,
  itemScenarios,
  items,
  mediaAssets,
  outfitItems,
  outfits,
  policies,
  scenarios,
} from '@/db/schema';
import { requireAppSession, unauthorized } from '@/lib/session';
import { shortcutState, withoutStamp } from '@/lib/shortcut-key';
import { listOrder } from '@/components/list-order';
import { inspirations as inspirationsTable } from '@/db/schema';

export async function GET(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const activeMembers = session.members.filter((m) => m.isActive);
  const requestedUserId = req.nextUrl.searchParams.get('userId');
  const activeUser =
    activeMembers.find((m) => m.id === requestedUserId) ??
    activeMembers[0];

  if (!activeUser) {
    return NextResponse.json({ error: 'No household users found' }, { status: 404 });
  }

  const db = getDb();
  const hhId = session.householdId;
  const uid = activeUser.id;
  const [
    userScenarios,
    sharedOwnerRows,
    allHouseholdItems,
    userOutfitsRaw,
    userPolicies,
    userActivity,
    householdMedia,
    seenPickRows,
  ] = await Promise.all([
    db
      .select()
      .from(scenarios)
      .where(
        and(
          eq(scenarios.householdId, hhId),
          or(eq(scenarios.userId, uid), isNull(scenarios.userId)),
        ),
      )
      .orderBy(asc(scenarios.sortOrder), asc(scenarios.name)),
    db.select().from(itemOwners).where(eq(itemOwners.userId, uid)),
    db
      .select()
      .from(items)
      .where(eq(items.householdId, hhId))
      .orderBy(desc(items.updatedAt)),
    db.execute(sql`
      SELECT
        id, household_id, user_id, scenario_id, outfit_number, name,
        reject_reason, rejection_reasons, state, hidden_by,
        tryon_signature, tryon_generated_by, last_updated_by,
        is_tentative, is_broken, is_live, created_at, updated_at,
        (SELECT notes FROM outfits WHERE outfits.id = v_outfits_classified.id) AS notes
      FROM v_outfits_classified
      WHERE household_id = ${hhId}::uuid AND user_id = ${uid}::uuid
      ORDER BY outfit_number DESC
    `),
    db
      .select()
      .from(policies)
      .where(and(eq(policies.householdId, hhId), eq(policies.userId, uid)))
      .orderBy(asc(policies.kind), desc(policies.updatedAt)),
    db
      .select()
      .from(activityLog)
      .where(
        and(
          eq(activityLog.householdId, hhId),
          eq(activityLog.userId, uid),
          inArray(activityLog.kind, ['question', 'agent_run']),
        ),
      )
      .orderBy(desc(activityLog.createdAt))
      .limit(80),
    db
      .select({
        id: mediaAssets.id,
        entityType: mediaAssets.entityType,
        entityId: mediaAssets.entityId,
        sortOrder: mediaAssets.sortOrder,
        isPrimary: mediaAssets.isPrimary,
        isGenerated: mediaAssets.isGenerated,
        mimeType: mediaAssets.mimeType,
        createdAt: mediaAssets.createdAt,
      })
      .from(mediaAssets)
      .where(eq(mediaAssets.householdId, hhId))
      .orderBy(desc(mediaAssets.isPrimary), desc(mediaAssets.createdAt), asc(mediaAssets.sortOrder)),
    withTenantContext(hhId,uid,tx=>tx.selectDistinct({itemId:aiOutputs.itemId}).from(feedbackEvents)
      .innerJoin(aiOutputs,eq(feedbackEvents.outputId,aiOutputs.id))
      .where(and(eq(feedbackEvents.householdId,hhId),eq(feedbackEvents.userId,uid),
        eq(feedbackEvents.event,'seen'),eq(aiOutputs.householdId,hhId),eq(aiOutputs.userId,uid),eq(aiOutputs.kind,'pick')))),

  ]);

  const sharedItemIds = new Set(sharedOwnerRows.map((r) => r.itemId));
  const scopedItems = allHouseholdItems.filter(
    (it) => it.userId === uid || it.userId === null || sharedItemIds.has(it.id),
  );
  const scopedItemIds = scopedItems.map((i) => i.id);

  const outfitRows = (userOutfitsRaw.rows as Record<string, unknown>[]) ?? [];
  const outfitIds = outfitRows.map((r) => String(r.id));

  const [itemScRows, outfitItemRows] = await Promise.all([
    scopedItemIds.length
      ? db.select().from(itemScenarios).where(inArray(itemScenarios.itemId, scopedItemIds))
      : Promise.resolve([]),
    outfitIds.length
      ? db.select().from(outfitItems).where(inArray(outfitItems.outfitId, outfitIds))
      : Promise.resolve([]),
  ]);

  // Index relationships cleanly
  const scenariosByItem = new Map<string, string[]>();
  for (const row of itemScRows) {
    const arr = scenariosByItem.get(row.itemId) ?? [];
    arr.push(row.scenarioId);
    scenariosByItem.set(row.itemId, arr);
  }

  const rawEdgesByOutfit = new Map<string, {itemId:string; role:string}[]>();
  const edgesByOutfit = new Map<string, { itemId: string; role: 'base' | 'warm' }[]>();
  for (const row of outfitItemRows) {
    rawEdgesByOutfit.set(row.outfitId, [...(rawEdgesByOutfit.get(row.outfitId) ?? []), {itemId:row.itemId, role:row.role}]);
    const arr = edgesByOutfit.get(row.outfitId) ?? [];
    arr.push({ itemId: row.itemId, role: row.role === 'base' ? 'base' : 'warm' });
    edgesByOutfit.set(row.outfitId, arr);
  }

  const mediaByEntity = new Map<string, { id: string; isPrimary: boolean; isGenerated: boolean; sortOrder: number; createdAt: string }[]>();
  for (const m of householdMedia) {
    const key = `${m.entityType}:${m.entityId}`;
    const arr = mediaByEntity.get(key) ?? [];
    arr.push({
      id: m.id,
      isPrimary: m.isPrimary,
      isGenerated: m.isGenerated,
      sortOrder: m.sortOrder,
      createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : String(m.createdAt ?? ''),
    });
    mediaByEntity.set(key, arr);
  }

  // Compute live outfit usage count per item (counting each distinct live outfit ID once)
  const liveUsage = new Map<string, Set<string>>();
  const formattedOutfits = outfitRows.map((o) => {
    const id = String(o.id);
    const edges = edgesByOutfit.get(id) ?? [];
    const isLive = Boolean(o.is_live);
    if (isLive) {
      for (const e of edges) {
        const set = liveUsage.get(e.itemId) ?? new Set<string>();
        set.add(id);
        liveUsage.set(e.itemId, set);
      }
    }
    const activeTryon=userActivity.find(a=>a.kind==='agent_run'&&a.jobName==='generate_tryon'&&a.outfitId===id&&['queued','running'].includes(a.status));
    const taskStatus=activeTryon ? ((Date.now()-activeTryon.createdAt.getTime()>(activeTryon.status==='queued'?10:60)*60000)?'delayed':activeTryon.status) :
      userActivity.find(a=>a.kind==='agent_run'&&a.jobName==='generate_tryon'&&a.outfitId===id)?.status??null;
    const rawReasons = o.rejection_reasons;
    const reasons = Array.isArray(rawReasons)
      ? rawReasons.map(String)
      : typeof rawReasons === 'string' && rawReasons.startsWith('{')
        ? rawReasons.slice(1, -1).split(',').map((s) => s.replace(/^"|"$/g, '')).filter(Boolean)
        : [];
    return {
      id,
      userId: String(o.user_id),
      scenarioId: String(o.scenario_id),
      outfitNumber: Number(o.outfit_number),
      name: String(o.name ?? ''),
      rejectReason: String(o.reject_reason ?? ''),
      notes: String(o.notes ?? ''),
      rejectionReasons: reasons,
      state: String(o.state) as 'new' | 'kept' | 'hidden',
      hiddenBy: (o.hidden_by ? String(o.hidden_by) : null) as 'you' | 'app' | null,
      isTentative: Boolean(o.is_tentative),
      isBroken: Boolean(o.is_broken),
      isLive,
      tryonTaskStatus: taskStatus,
      tryonSignature: o.tryon_signature ? String(o.tryon_signature) : null,
      ...tryonVerification(o.tryon_signature ? String(o.tryon_signature) : null, rawEdgesByOutfit.get(id) ?? [], String(o.notes ?? "")),
      tryonGeneratedBy: o.tryon_generated_by ? String(o.tryon_generated_by) : null,
      lastUpdatedBy: String(o.last_updated_by ?? ''),
      items: edges,
      media: currentTryonMedia(mediaByEntity.get(`outfit_tryon:${id}`) ?? [], o.tryon_signature ? String(o.tryon_signature) : null, (rawEdgesByOutfit.get(id)??[]).some(e=>e.role==='warm')),
    };
  });

  const formattedItems = scopedItems.map((it) => ({
    ...it,
    scenarioIds: scenariosByItem.get(it.id) ?? [],
    media: mediaByEntity.get(`item:${it.id}`) ?? [],
    liveUsageCount: liveUsage.get(it.id)?.size ?? 0,
    // Dec 22: sleeves, closure and hem read by the style tagger, for "How it's worn" in a try-on.
    wearTraits: (() => { const t = (it.styleTags ?? {}) as { sleeves?: string; closure?: string; hem?: string }; return t.sleeves || t.closure || t.hem ? { sleeves: t.sleeves, closure: t.closure, hem: t.hem } : null; })(),
  }));

  const uiVersion = req.nextUrl.searchParams.get('ui');
  const visible = filterWardrobeForUi(
    {
      items: formattedItems,
      outfits: formattedOutfits,
      insights: [],
    },
    uiVersion,
  );

  // Dec 26: Settings > Inspirations. Until schema/migrations/inspirations.sql is applied the table is missing; show none.
  const inspirationRows = await db.select().from(inspirationsTable)
    .where(and(eq(inspirationsTable.householdId, hhId), eq(inspirationsTable.userId, uid)))
    .orderBy(desc(inspirationsTable.createdAt))
    .catch(() => [] as (typeof inspirationsTable.$inferSelect)[]);
  const inspirationList = inspirationRows.map((r) => ({
    id: r.id, scenarioIds: r.scenarioIds, note: r.note, createdAt: r.createdAt,
    mediaId: mediaByEntity.get(`inspiration:${r.id}`)?.[0]?.id ?? null,
  }));

  // Jan 1 (his pick "the first 4 + no idle"): a reload no longer writes to the database. Only when a task sat
  // queued past 30 minutes does it mark that task failed, as before.
  const now = Date.now();
  if (userActivity.some((a) => a.kind === 'agent_run' && a.status === 'queued' && now - new Date(a.createdAt).getTime() >= QUEUE_TIMEOUT_MS)) {
    await expireQueuedRuns(hhId, uid, new Date(now));
    for (const a of userActivity) {
      if (a.kind === 'agent_run' && a.status === 'queued' && now - new Date(a.createdAt).getTime() >= QUEUE_TIMEOUT_MS) {
        a.status = 'failed'; a.body = QUEUE_TIMEOUT_MESSAGE; a.finishedAt = new Date(now);
      }
    }
  }

  return NextResponse.json({
    household: { id: hhId, name: session.householdName },
    authEmail: session.email,
    // Jan 1: only the open profile carries its sizes, brands, limits and settings. The others carry what the
    // profile picker shows; switching profiles loads the rest.
    members: session.members.map((m) => m.id === uid ? {
      ...m,
      profile: withoutStamp(m.profile),
      referenceMedia: mediaByEntity.get(`user_reference:${m.id}`) ?? [],
      shortcut: shortcutState(m.profile),
      order: listOrder(m.profile),
    } : {
      ...withoutBulk(m),
      referenceMedia: (mediaByEntity.get(`user_reference:${m.id}`) ?? []).slice(0, 1),
    }),
    inspirations: inspirationList,
    activeUserId: uid,
    scenarios: userScenarios,
    items: visible.items.map(withoutHousehold),
    outfits: visible.outfits.map(withoutHousehold),
    policies: ruleViews(userPolicies),
    insights: visible.insights,
    questions: userActivity.filter((a) => a.kind === 'question').map(withoutHousehold),
    seenPickIds: seenPickRows.map(r=>r.itemId).filter((id):id is string=>!!id),
    agentRuns: userActivity
      .filter((a) => a.kind === 'agent_run')
      .map(({ payload, householdId: _hh, ...a }) => {
        const p = (payload ?? {}) as {
          retryOf?: string;
          count?: number;
          anchorItemId?: string;
          weather?: 'Hot'|'Cold';
          batchId?: string;
          autoTryon?: boolean;
          outfitMode?: string;
          parentRunId?: string;
          createdCount?: number;
          requestedCount?: number;
          createdOutfitIds?: string[];
          createdItemIds?: string[];
          assets?: {id?: string}[];
          aiFilledFields?: string[];
          needsClarification?: string | null;
          layers?: string[];
          wear?: unknown;
          scenarioId?: string | null;
          keepItemIds?: string[];
          skipKinds?: string[];
          wearKinds?: Record<string, unknown>;
          note?: string;
          emptyWhy?: unknown;
          closest?: unknown;
          inspired?: boolean;
          shortWhy?: unknown;
          sitOut?: string[];
          withoutIds?: string[];
          allowOnceId?: string;
        };
        return {
          ...a,
          retryOf: p.retryOf ?? null,
          payload: {
            count: p.count,
            anchorItemId: p.anchorItemId,
            weather: p.weather,
            batchId: p.batchId,
            autoTryon: p.autoTryon,
            outfitMode: p.outfitMode,
            parentRunId: p.parentRunId,
            ...(p.createdCount !== undefined ? { createdCount: p.createdCount } : {}),
            ...(p.requestedCount !== undefined ? { requestedCount: p.requestedCount } : {}),
            ...(Array.isArray(p.createdOutfitIds) ? { createdOutfitIds: p.createdOutfitIds.filter(id=>typeof id==='string') } : {}),
            ...(Array.isArray(p.createdItemIds) ? { createdItemIds: p.createdItemIds.filter(id=>typeof id==='string') } : {}),
            ...(Array.isArray(p.assets) ? { createdMediaIds: p.assets.flatMap(a=>typeof a?.id==='string'?[a.id]:[]) } : {}),
            ...(Array.isArray(p.layers) ? { layers: p.layers.filter((l): l is 'Base'|'Warm' => l === 'Base' || l === 'Warm') } : {}),
            ...(p.wear && typeof p.wear === 'object' ? { wear: p.wear } : {}),
            // Dec 26: a Generate that made nothing carries why, the closest outfit, and what it asked for, so the
            // app can explain it and offer the fix (same items and words, other weather).
            ...(a.jobName === 'build_outfits' ? {
              ...(typeof p.scenarioId === 'string' ? { scenarioId: p.scenarioId } : {}),
              ...(Array.isArray(p.keepItemIds) ? { keepItemIds: p.keepItemIds.filter((id) => typeof id === 'string') } : {}),
              ...(Array.isArray(p.skipKinds) ? { skipKinds: p.skipKinds.filter((k) => typeof k === 'string') } : {}),
              ...(p.wearKinds && typeof p.wearKinds === 'object' ? { wearKinds: p.wearKinds } : {}),
              ...(typeof p.note === 'string' ? { note: p.note } : {}),
              ...(p.emptyWhy && typeof p.emptyWhy === 'object' ? { emptyWhy: p.emptyWhy } : {}),
              ...(p.closest && typeof p.closest === 'object' ? { closest: p.closest } : {}),
              // Dec 30: why a Generate fell short, which board items sat out, and the short-sheet fixes it ran with.
              ...(p.shortWhy && typeof p.shortWhy === 'object' ? { shortWhy: p.shortWhy } : {}),
              ...(Array.isArray(p.sitOut) ? { sitOut: p.sitOut.filter((id) => typeof id === 'string') } : {}),
              ...(Array.isArray(p.withoutIds) ? { withoutIds: p.withoutIds.filter((id) => typeof id === 'string') } : {}),
              ...(typeof p.allowOnceId === 'string' ? { allowOnceId: p.allowOnceId } : {}),
              // Dec 26: a Generate started from a look photo.
              ...(p.inspired === true ? { inspired: true } : {}),
            } : {}),
          },
          ...(Array.isArray(p.aiFilledFields) ? { aiFilledFields: p.aiFilledFields } : {}),
          ...(p.needsClarification !== undefined ? { needsClarification: p.needsClarification } : {}),
        };
      }),
  });
}

/** Jan 1: every row repeated the one household id; the app never reads it. */
function withoutHousehold<T extends object>(row: T): T {
  if (!('householdId' in row)) return row;
  const { householdId: _hh, ...rest } = row as T & { householdId?: unknown };
  return rest as T;
}

/** Jan 1: another profile in the picker needs its name and photo, not its sizes, brands or settings. */
function withoutBulk<T extends { profile?: unknown; sizes?: unknown; brands?: unknown; budgetRules?: unknown }>(m: T) {
  const { profile: _p, ...rest } = m;
  return { ...rest, sizes: [], brands: [], budgetRules: [] };
}
