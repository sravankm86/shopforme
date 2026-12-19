import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, users } from '@/db/schema';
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
} as const;

const TITLE_BY_JOB = {
  build_outfits: 'Build outfits',
  judge_watchlist: 'Judge watchlist item',
  discover_shopping: 'Discover shopping picks',
  generate_tryon: 'Generate AI try-on',
  easy_intake: 'Easy add item',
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
    .where(and(eq(users.id, data.userId), eq(users.householdId, session.householdId)))
    .limit(1);
  if (!owner) return badRequest('Target member not found in household');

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
      },
    })
    .returning();

  const eventName = EVENT_BY_JOB[data.job];
  try {
    await inngest.send({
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
      .where(eq(activityLog.id, run.id));
    return NextResponse.json({ error: message, runId: run.id }, { status: 502 });
  }

  return NextResponse.json({ ok: true, runId: run.id, status: 'queued' }, { status: 202 });
}
