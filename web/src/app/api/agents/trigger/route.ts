import { plainIssue } from '@/lib/api-errors';
import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import { getDb } from '@/db';
import { expireQueuedRuns } from '@/lib/queued-runs';
// REMOVE WITH TRYON_BLIND_GRADING
import { activityLog, itemOwners, items, outfits, scenarios, tryonGradingSets, users } from '@/db/schema';
import { inngest } from '@/inngest/client';
import {
  EVENT_BY_JOB,
  TITLE_BY_JOB,
  TriggerSchema,
  buildTriggerPayload,
  restoreTriggerFromPayload,
} from '@/lib/agent-trigger';
import { latestOutputForSubject, recordFeedbackEvent, tryonOutputForMedia } from '@/lib/ai/telemetry';
// REMOVE WITH TRYON_BLIND_GRADING
import { getTryonGradingDailyCap, resolveTryonExecutionMode, type TryonExecutionMode } from '@/lib/ai/tryon-grading';
// REMOVE WITH OUTFIT_COMPARE_MODELS
import { resolveOutfitExecutionMode, type OutfitExecutionMode } from '@/lib/ai/outfit-compare';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = TriggerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid agent trigger payload'));
  }
  let data = parsed.data;
  const db = getDb();
  if (!session.members.some(m=>m.isActive&&m.id===data.userId)) return badRequest('Choose an active profile.');
  await expireQueuedRuns(session.householdId,data.userId);
  if (data.retryRunId) {
    const [original] = await db.select().from(activityLog).where(and(
      eq(activityLog.id,data.retryRunId),eq(activityLog.householdId,session.householdId),
      eq(activityLog.userId,data.userId),eq(activityLog.kind,'agent_run'),
      eq(activityLog.jobName,data.job),inArray(activityLog.status,['failed','dismissed']),
    )).limit(1);
    if (!original) return badRequest('Only failed or cancelled tasks for this profile can be retried.');
    const payload = original.payload as Record<string, unknown>;
    const restored = restoreTriggerFromPayload(
      {
        userId: data.userId,
        job: data.job,
        retryRunId: data.retryRunId,
        itemId: original.itemId,
        outfitId: original.outfitId,
      },
      payload,
    );
    if(!restored.success) return badRequest('Original task details are unavailable. Start a new task instead.');
    if (['build_outfits','discover_shopping'].includes(data.job) && !Object.hasOwn(payload,'scenarioId')) return badRequest('Original occasion scope is unavailable. Start a new task instead.');
    data=restored.data;
  }
  if (data.job === 'judge_watchlist' && !data.itemId) {
    return badRequest('itemId is required to generate outfits for a watchlist item.');
  }
  if (data.job === 'generate_tryon' && !data.outfitId) {
    return badRequest('outfitId is required to generate an AI try-on.');
  }
  if (data.job === 'easy_intake' && !data.rawInput?.trim()) {
    return badRequest('Paste a link or short product note for Easy Add.');
  }

  const [owner] = await db
    .select({ id: users.id, aiCompareEnabled: users.aiCompareEnabled })
    .from(users)
    .where(and(eq(users.id, data.userId), eq(users.householdId, session.householdId), eq(users.isActive, true)))
    .limit(1);
  if (!owner) return badRequest('Target member not found in household');

  // REMOVE WITH TRYON_BLIND_GRADING
  const tryonMode: TryonExecutionMode =
    data.job === 'generate_tryon'
      ? resolveTryonExecutionMode({ userGradingEnabled: Boolean(owner.aiCompareEnabled) })
      : 'classic';

  // REMOVE WITH OUTFIT_COMPARE_MODELS
  let outfitMode: OutfitExecutionMode = 'classic';
  let outfitCompareCapHit = false;
  if (data.job === 'build_outfits') {
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const todayBuildRuns = await db
      .select({ payload: activityLog.payload })
      .from(activityLog)
      .where(
        and(
          eq(activityLog.householdId, session.householdId),
          eq(activityLog.kind, 'agent_run'),
          eq(activityLog.jobName, 'build_outfits'),
          gte(activityLog.createdAt, dayStart),
        ),
      );
    const dailyCompareCount = todayBuildRuns.filter(
      (r) => (r.payload as { outfitMode?: string } | null)?.outfitMode === 'compare',
    ).length;
    const resolved = resolveOutfitExecutionMode({
      userCompareEnabled: Boolean(owner.aiCompareEnabled),
      dailyCompareCount,
    });
    outfitMode = resolved.mode;
    outfitCompareCapHit = resolved.capHit;
  }

  // Validate submitted relationships before queuing any paid worker.
  if (data.scenarioId || data.job === 'build_outfits') {
    const [scenario] = await db.select({id: scenarios.id,weatherBand: scenarios.weatherBand}).from(scenarios).where(and(
      ...(data.scenarioId ? [eq(scenarios.id, data.scenarioId)] : []), eq(scenarios.householdId, session.householdId),
      or(eq(scenarios.userId, data.userId), isNull(scenarios.userId)), eq(scenarios.isActive, true),
    )).limit(1);
    if (!scenario) return badRequest('Add or choose an active occasion for this profile before generating outfits.');
    if (data.scenarioId && scenario.weatherBand !== 'Both') {
      if (data.job==='build_outfits' && data.weather && data.weather!==scenario.weatherBand) return badRequest('Weather conflicts with the selected occasion.');
      if (data.job==='discover_shopping' && data.weatherMode && data.weatherMode!==scenario.weatherBand) return badRequest('Weather conflicts with the selected occasion.');
    }
  }
  if (data.itemId) {
    const [item] = await db.select({id:items.id}).from(items).where(and(
      eq(items.id,data.itemId),eq(items.householdId,session.householdId),
      eq(items.userId,data.userId),eq(items.stage,'watchlist'),
    )).limit(1);
    if (!item) return badRequest('Watchlist item not found for this profile.');
  }
  if (data.anchorItemId) {
    const [anchor] = await db.select({ id: items.id, userId: items.userId }).from(items).where(and(
      eq(items.id, data.anchorItemId),
      eq(items.householdId, session.householdId),
      // Dec 24 (his words): to-buy items join generation only when explicitly added, as here.
      data.job === 'build_outfits' ? inArray(items.stage, ['owned', 'watchlist']) : eq(items.stage, 'owned'),
      eq(items.isRejected, false),
    )).limit(1);
    if (!anchor) return badRequest('Anchor item not found in confirmed wardrobe.');
    if (anchor.userId && anchor.userId !== data.userId) {
      const [shared] = await db.select({ itemId: itemOwners.itemId }).from(itemOwners).where(and(
        eq(itemOwners.itemId, anchor.id),
        eq(itemOwners.userId, data.userId),
      )).limit(1);
      if (!shared) return badRequest('Anchor item does not belong to this profile.');
    }
  }
  if (data.keepItemIds?.length) {
    // Items the person put on Add outfits: every one must be a confirmed item of this profile.
    const ids = [...new Set(data.keepItemIds)];
    const found = await db.select({ id: items.id, userId: items.userId }).from(items).where(and(
      inArray(items.id, ids),
      eq(items.householdId, session.householdId),
      inArray(items.stage, ['owned', 'watchlist']),
      eq(items.isRejected, false),
    ));
    if (found.length !== ids.length) return badRequest('One of the items you picked is no longer in the wardrobe.');
    const foreign = found.filter((f) => f.userId && f.userId !== data.userId).map((f) => f.id);
    if (foreign.length) {
      const shared = await db.select({ itemId: itemOwners.itemId }).from(itemOwners).where(and(inArray(itemOwners.itemId, foreign), eq(itemOwners.userId, data.userId)));
      if (shared.length !== foreign.length) return badRequest('One of the items you picked belongs to another profile.');
    }
  }
  if (data.outfitId) {
    const [outfit] = await db.select({id:outfits.id}).from(outfits).where(and(
      eq(outfits.id,data.outfitId),eq(outfits.householdId,session.householdId),
      eq(outfits.userId,data.userId),eq(outfits.isRetired,false),eq(outfits.isRejected,false),
    )).limit(1);
    if (!outfit) return badRequest('Active outfit not found for this profile.');
  }
  // REMOVE WITH TRYON_BLIND_GRADING
  if (data.job === 'generate_tryon' && tryonMode === 'grading' && data.outfitId) {
    const [openSet] = await db
      .select({ id: tryonGradingSets.id })
      .from(tryonGradingSets)
      .where(
        and(
          eq(tryonGradingSets.householdId, session.householdId),
          eq(tryonGradingSets.outfitId, data.outfitId),
          eq(tryonGradingSets.status, 'open'),
        ),
      )
      .limit(1);
    if (openSet && !data.replaceOpenGradingSet) {
      return NextResponse.json(
        {
          error: 'Finish grading the current set first, or replace it.',
          code: 'open_grading_set',
          gradingSetId: openSet.id,
        },
        { status: 409 },
      );
    }
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const recentSets = await db
      .select({ id: tryonGradingSets.id })
      .from(tryonGradingSets)
      .where(
        and(
          eq(tryonGradingSets.householdId, session.householdId),
          gte(tryonGradingSets.createdAt, dayStart),
        ),
      );
    const cap = getTryonGradingDailyCap();
    if (recentSets.length >= cap) {
      return NextResponse.json(
        { error: `Daily grading cap reached (${cap}/day). Try again tomorrow or turn off Compare try-on models.` },
        { status: 429 },
      );
    }
    if (openSet && data.replaceOpenGradingSet) {
      await db
        .update(tryonGradingSets)
        .set({ status: 'replaced' })
        .where(eq(tryonGradingSets.id, openSet.id));
    }
  }
  // Avoid re-enqueueing a matching outstanding request from another tab or reload.
  // Stale queued rows have already expired; running work is never auto-failed.
  const outstanding = await db.select().from(activityLog).where(and(
    eq(activityLog.householdId, session.householdId),eq(activityLog.userId, data.userId),
    eq(activityLog.kind, 'agent_run'),eq(activityLog.jobName,data.job),
    inArray(activityLog.status,['queued','running']),
  ));
  const duplicate = outstanding.find(r => {
    const payload = r.payload as Record<string, unknown>;
    return r.itemId === (data.itemId ?? null) && r.outfitId === (data.outfitId ?? null)
      && (payload.scenarioId ?? null) === (data.scenarioId ?? null)
      && (data.job !== 'easy_intake' || (payload.stage === data.stage && payload.rawInput === data.rawInput?.trim()))
      && (data.job !== 'discover_shopping' || (
        (payload.category ?? null) === (data.category ?? null)
        && (payload.weatherMode ?? null) === (data.weatherMode ?? null)
        && (payload.maxPriceCents ?? null) === (data.maxPriceCents ?? null)
        && JSON.stringify(payload.brands ?? []) === JSON.stringify(data.brands ?? [])
        && (payload.note ?? '') === (data.note?.trim() ?? '')
      ))
      && (data.job !== 'build_outfits' || (
        (payload.weather ?? null) === (data.weather ?? null)
        && (payload.anchorItemId ?? null) === (data.anchorItemId ?? null)
        && JSON.stringify(payload.keepItemIds ?? []) === JSON.stringify(data.keepItemIds ? [...new Set(data.keepItemIds)] : [])
        && JSON.stringify(payload.skipKinds ?? []) === JSON.stringify(data.skipKinds ? [...new Set(data.skipKinds)] : [])
        && JSON.stringify(payload.withoutIds ?? []) === JSON.stringify(data.withoutIds ? [...new Set(data.withoutIds)] : [])
        && (payload.allowOnceId ?? null) === (data.allowOnceId ?? null)
        && (payload.count ?? null) === (data.count ?? null)
        && (payload.note ?? '') === (data.note?.trim() ?? '')
      ));
  });
  // A connection check is deliberately repeatable, including after a failed registration.
  if (duplicate && data.job !== 'check_connection') return NextResponse.json({ok:true,runId:duplicate.id,status:duplicate.status,alreadyQueued:true}, {status:202});

  // One retry per original task, even for simultaneous requests; retry a failed child separately.
  const retryHex = data.retryRunId ? createHash('sha256').update('retry:'+data.retryRunId).digest('hex') : null;
  const retryId=retryHex ? [retryHex.slice(0,8),retryHex.slice(8,12),'4'+retryHex.slice(13,16),'8'+retryHex.slice(17,20),retryHex.slice(20,32)].join('-') : undefined;
  const basePayload = {
    ...buildTriggerPayload(data),
    // REMOVE WITH TRYON_BLIND_GRADING
    ...(data.job === 'generate_tryon' ? { tryonMode } : {}),
    // REMOVE WITH OUTFIT_COMPARE_MODELS
    ...(data.job === 'build_outfits' ? { outfitMode, ...(outfitCompareCapHit ? { outfitCompareCapHit: true } : {}) } : {}),
  };
  const [run] = await db
    .insert(activityLog)
    .values({
      ...(retryId?{id:retryId}:{}),
      householdId: session.householdId,
      userId: data.userId,
      kind: 'agent_run',
      status: 'queued',
      title: TITLE_BY_JOB[data.job],
      body: (data.rawInput?.trim() || data.note?.trim() || '').slice(0, 200),
      jobName: data.job,
      triggerSource: 'pwa',
      itemId: data.itemId ?? null,
      outfitId: data.outfitId ?? null,
      payload: basePayload,
    })
    .onConflictDoNothing({target:activityLog.id}).returning();
  if(!run) return NextResponse.json({ok:true,runId:retryId,alreadyQueued:true}, {status:202});

  const isTryonFix =
    data.job === 'generate_tryon' &&
    Boolean(data.fixNote?.trim() || data.fixTags?.length || data.parentOutputId || data.parentMediaAssetId);

  let resolvedParentOutputId: string | null = data.parentOutputId ?? null;
  let resolvedAttemptNumber = 1;

  if (data.job === 'generate_tryon' && data.outfitId) {
    const prevTryon = (data.parentMediaAssetId?await tryonOutputForMedia({householdId:session.householdId,userId:data.userId,outfitId:data.outfitId,mediaAssetId:data.parentMediaAssetId}):null)??await latestOutputForSubject({
      householdId: session.householdId,
      userId:data.userId,
      kind: 'tryon_image',
      outfitId: data.outfitId,
    });
    if (prevTryon) {
      if (data.parentMediaAssetId || !resolvedParentOutputId) resolvedParentOutputId = prevTryon.id;
      resolvedAttemptNumber = (prevTryon.attemptNumber ?? 1) + 1;
      if (isTryonFix) {
        await recordFeedbackEvent({
          outputId: resolvedParentOutputId,
          householdId: session.householdId,
          userId: data.userId,
          event: 'fix_requested',
          reasons: data.fixTags ?? [],
          newValue: { note: data.fixNote?.trim() ?? '', tags: data.fixTags ?? [] },
          surface: 'pwa',
        });
      }
    }
  }

  const eventName = EVENT_BY_JOB[data.job];
  try {
    const sent = await inngest.send({
      id: run.id,
      name: eventName,
      data: {
        runId: run.id,
        householdId: session.householdId,
        userId: data.userId,
        scenarioId: data.scenarioId ?? null,
        itemId: data.itemId ?? null,
        outfitId: data.outfitId ?? null,
        rawInput: data.rawInput?.trim() ?? '',
        stage: data.stage,
        category: data.category ?? null,
        weatherMode: data.weatherMode ?? null,
        maxPriceCents: data.maxPriceCents ?? null,
        brands: data.brands ?? [],
        weather: data.weather ?? null,
        anchorItemId: data.anchorItemId ?? null,
        keepItemIds: data.job === 'build_outfits' && data.keepItemIds?.length ? [...new Set(data.keepItemIds)] : [],
        skipKinds: data.job === 'build_outfits' && data.skipKinds?.length ? [...new Set(data.skipKinds)] : [],
        withoutIds: data.job === 'build_outfits' && data.withoutIds?.length ? [...new Set(data.withoutIds)] : [],
        allowOnceId: data.job === 'build_outfits' ? (data.allowOnceId ?? null) : null,
        wearKinds: data.job === 'build_outfits' ? (data.wearKinds ?? null) : null,
        count: data.count ?? null,
        autoTryon: data.autoTryon ?? false,
        note: data.note?.trim() ?? '',
        batchId: data.job === 'discover_shopping' ? (data.batchId ?? null) : null,
        inspired: data.job === 'build_outfits' && data.inspired === true,
        preferUnused: data.job === 'build_outfits' && data.preferUnused === true,
        trigger: isTryonFix ? 'fix' : data.retryRunId ? 'retry' : 'user',
        force: data.job === 'judge_watchlist',
        parentOutputId: isTryonFix ? resolvedParentOutputId : null,
        parentMediaAssetId: isTryonFix ? (data.parentMediaAssetId ?? null) : null,
        layer: data.layer ?? null,
        attemptNumber: isTryonFix ? resolvedAttemptNumber : 1,
        fixNote: isTryonFix ? (data.fixNote?.trim() ?? '') : '',
        fixTags: isTryonFix ? (data.fixTags ?? []) : [],
        layers: data.job === 'generate_tryon' && data.layers?.length ? [...new Set(data.layers)] : null,
        wear: data.job === 'generate_tryon' ? (data.wear ?? null) : null,
        // REMOVE WITH TRYON_BLIND_GRADING
        tryonMode: data.job === 'generate_tryon' ? tryonMode : undefined,
        // REMOVE WITH OUTFIT_COMPARE_MODELS
        outfitMode: data.job === 'build_outfits' ? outfitMode : undefined,
        outfitCompareCapHit: data.job === 'build_outfits' && outfitCompareCapHit ? true : undefined,
      },
    });
    await db.update(activityLog).set({payload:{...basePayload,dispatchEventIds:sent.ids,dispatchedAt:new Date().toISOString()}}).where(and(eq(activityLog.id,run.id),eq(activityLog.status,'queued'))).catch(()=>undefined);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to dispatch Inngest event';
    await db
      .update(activityLog)
      .set({ status: 'failed', body: message, finishedAt: new Date() })
      .where(and(eq(activityLog.id, run.id), eq(activityLog.status, 'queued')));
    return NextResponse.json({ error: message, runId: run.id }, { status: 502 });
  }

  return NextResponse.json({ ok: true, runId: run.id, status: 'queued' }, { status: 202 });
}
