import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { inngest } from '@/inngest/client';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const TriggerSchema = z.object({
  task: z.enum(['distribution', 'harvest', 'private_eval', 'correlation', 'rule_proposals']),
  job: z.string().optional(),
  promptVersion: z.string().optional(),
  model: z.string().optional(),
  includeHoldout: z.boolean().optional().default(true),
});

const EVENT_MAP: Record<z.infer<typeof TriggerSchema>['task'], string> = {
  distribution: 'eval/distribution.run',
  harvest: 'eval/harvest.run',
  private_eval: 'eval/private.run',
  correlation: 'eval/correlation.run',
  rule_proposals: 'eval/rules.propose',
};

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = TriggerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(plainIssue(parsed.error.issues[0], 'Invalid trigger payload'));
  const d = parsed.data;
  const userId = session.members[0]?.id;
  if (!userId) return badRequest('No active user');

  await inngest.send({
    name: EVENT_MAP[d.task],
    data: {
      householdId: session.householdId,
      userId,
      job: d.job,
      promptVersion: d.promptVersion,
      model: d.model,
      includeHoldout: d.includeHoldout,
    },
  });

  return NextResponse.json({ ok: true, queued: d.task });
}
