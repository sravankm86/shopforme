import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, items, outfits, scenarios, users } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const TriggerSchema = z.object({
  userId: z.string().uuid(),
  job: z.enum([
    'build_outfits',
    'judge_watchlist',
    'discover_shopping',
    'generate_tryon',
    'easy_intake',
    'check_connection',
  ]),
  scenarioId: z.string().uuid().optional(),
  itemId: z.string().uuid().optional(),
  outfitId: z.string().uuid().optional(),
  rawInput: z.string().max(4000).optional(),
  stage: z.enum(['owned', 'watchlist']).optional().default('watchlist'),
});

const EVENT_BY_JOB = {
  build_outfits: 'wardrobe/outfits.build',
  judge_watchlist: 'wardrobe/watchlist.judge',
  discover_shopping: 'wardrobe/shopping.discover',
  generate_tryon: 'wardrobe/tryon.generate',
  easy_intake: 'wardrobe/item.intake',
  check_connection: 'wardrobe/connection.check',
} as const;

const TITLE_BY_JOB = {
  build_outfits: 'Build outfits',
  judge_watchlist: 'Judge watchlist item',
  discover_shopping: 'Discover shopping picks',
  generate_tryon: 'Generate AI try-on',
  easy_intake: 'Easy add item',
  check_connection: 'Check worker connection',
} as const;

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = TriggerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? 'Invalid agent trigger payload');
  }
  const data = parsed.data;
  if (data.job === 'judge_watchlist' && !data.itemId) {
    return badRequest('itemId is required to judge a watchlist item.');
  }
  if (data.job === 'generate_tryon' && !data.outfitId) {
    return badRequest('outfitId is required to generate an AI try-on.');
  }
  if (data.job === 'easy_intake' && !data.rawInput?.trim()) {
    return badRequest('Paste a link or short product note for Easy Add.');
  }

  const db = getDb();
  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, data.userId), eq(users.householdId, session.householdId), eq(users.isActive, true)))
    .limit(1);
  if (!owner) return badRequest('Target member not found in household');

  // Validate submitted relationships before queuing any paid worker.
  if (data.scenarioId || data.job === 'build_outfits') {
    const [scenario] = await db.select({id: scenarios.id}).from(scenarios).where(and(
      ...(data.scenarioId ? [eq(scenarios.id, data.scenarioId)] : []), eq(scenarios.householdId, session.householdId),
      or(eq(scenarios.userId, data.userId), isNull(scenarios.userId)), eq(scenarios.isActive, true),
    )).limit(1);
    if (!scenario) return badRequest('Add or choose an active occasion for this profile before generating outfits.');
  }
  if (data.itemId) {
    const [item] = await db.select({id:items.id}).from(items).where(and(
      eq(items.id,data.itemId),eq(items.householdId,session.householdId),
      eq(items.userId,data.userId),eq(items.stage,'watchlist'),
    )).limit(1);
    if (!item) return badRequest('Watchlist item not found for this profile.');
  }
  if (data.outfitId) {
    const [outfit] = await db.select({id:outfits.id}).from(outfits).where(and(
      eq(outfits.id,data.outfitId),eq(outfits.householdId,session.householdId),
      eq(outfits.userId,data.userId),eq(outfits.isRetired,false),eq(outfits.isRejected,false),
    )).limit(1);
    if (!outfit) return badRequest('Active outfit not found for this profile.');
  }
  // Avoid re-enqueueing a matching outstanding request from another tab or reload.
  // A delayed run is not treated as failed: its worker may still start.
  const outstanding = await db.select().from(activityLog).where(and(
    eq(activityLog.householdId, session.householdId),eq(activityLog.userId, data.userId),
    eq(activityLog.kind, 'agent_run'),eq(activityLog.jobName,data.job),
    inArray(activityLog.status,['queued','running']),
  ));
  const duplicate = outstanding.find(r => {
    const payload = r.payload as {scenarioId?:string|null;stage?:string;rawInput?:string};
    return r.itemId === (data.itemId ?? null) && r.outfitId === (data.outfitId ?? null)
      && (payload.scenarioId ?? null) === (data.scenarioId ?? null)
      && (data.job !== 'easy_intake' || (payload.stage === data.stage && payload.rawInput === data.rawInput?.trim()));
  });
  // A connection check is deliberately repeatable, including after a failed registration.
  if (duplicate && data.job !== 'check_connection') return NextResponse.json({ok:true,runId:duplicate.id,status:duplicate.status,alreadyQueued:true}, {status:202});

  const [run] = await db
    .insert(activityLog)
    .values({
      householdId: session.householdId,
      userId: data.userId,
      kind: 'agent_run',
      status: 'queued',
      title: TITLE_BY_JOB[data.job],
      body: data.rawInput?.trim().slice(0, 200) ?? '',
      jobName: data.job,
      triggerSource: 'pwa',
      itemId: data.itemId ?? null,
      outfitId: data.outfitId ?? null,
      payload: {
        scenarioId: data.scenarioId ?? null,
        stage: data.stage,
        ...(data.job === 'easy_intake' ? {rawInput: data.rawInput?.trim()} : {}),
      },
    })
    .returning();

  const eventName = EVENT_BY_JOB[data.job];
  try {
    await inngest.send({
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
      },
    });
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
