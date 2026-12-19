import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenantContext } from '@/db';
import { activityLog } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { getModelId } from '@/inngest/contract';
import { getTenantContext } from '@/lib/tenant';

const TriggerSchema = z.discriminatedUnion('job', [
  z.object({
    job: z.literal('build-outfits'),
    scenarioId: z.string().uuid().optional(),
    targetCount: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    job: z.literal('evaluate-shopping'),
    itemIds: z.array(z.string().uuid()).optional(),
  }),
  z.object({
    job: z.literal('record-feedback'),
    feedbackText: z.string().min(1).max(2000),
    outfitId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
  }),
  z.object({
    job: z.literal('generate-tryon'),
    outfitIds: z.array(z.string().uuid()).min(1).max(20),
  }),
]);

export async function POST(request: Request) {
  const ctx = await getTenantContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = TriggerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid trigger payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const meta = {
    'build-outfits': { event: 'wardrobe/outfits.build', title: 'Build Outfits (Job 2)', tier: 'style' as const },
    'evaluate-shopping': { event: 'wardrobe/shopping.evaluate', title: 'Evaluate Watchlist (Jobs 3/4)', tier: 'search' as const },
    'record-feedback': { event: 'wardrobe/feedback.record', title: 'Record Feedback (Job 5)', tier: 'intake' as const },
    'generate-tryon': { event: 'wardrobe/tryon.generate', title: 'Generate Try-On (Job 7)', tier: 'tryon' as const },
  }[input.job];

  const [runRow] = await withTenantContext(ctx.householdId, ctx.userId, async (tx) =>
    tx
      .insert(activityLog)
      .values({
        householdId: ctx.householdId,
        userId: ctx.userId,
        kind: 'agent_run',
        status: 'queued',
        title: meta.title,
        jobName: `${input.job}-job`,
        triggerSource: 'pwa',
        modelName: getModelId(meta.tier),
        payload: input,
      })
      .returning({ id: activityLog.id }),
  );

  let dispatched = false;
  try {
    await inngest.send({
      name: meta.event,
      data: {
        ...input,
        runId: runRow.id,
        householdId: ctx.householdId,
        userId: ctx.userId,
      },
    });
    dispatched = true;
  } catch {
    // Allow local testing without INNGEST_EVENT_KEY
  }

  return NextResponse.json({ ok: true, runId: runRow.id, job: input.job, dispatched });
}
