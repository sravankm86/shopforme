import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { backfillEvalCases } from '@/lib/ai/eval-capture-db';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

// Dec 23 (capture): turns one member's past feedback into approved eval cases, the same way the
// live capture does. dryRun (the default) only counts; dryRun false saves. Never runs on a schedule.
const BackfillSchema = z.object({
  userId: z.string().uuid(),
  dryRun: z.boolean().optional().default(true),
  since: z.string().datetime().optional(),
});

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const parsed = BackfillSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(plainIssue(parsed.error.issues[0], 'Invalid backfill request'));
  const { userId, dryRun, since } = parsed.data;
  if (!session.members.some((m) => m.id === userId)) return badRequest('That person is not in this household.');
  const counts = await backfillEvalCases(session.householdId, userId, {
    since: since ? new Date(since) : new Date('2025-01-01T00:00:00Z'),
    dryRun,
  });
  return NextResponse.json({ ok: true, dryRun, ...counts });
}
