import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const PatchQuestionSchema = z.object({
  status: z.enum(['answered', 'dismissed']),
  answerText: z.string().max(1500).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const { id } = await context.params;
  const parsed = PatchQuestionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid question response'));
  }
  const { status, answerText } = parsed.data;
  if (status === 'answered' && !answerText?.trim()) {
    return badRequest('Please enter an answer before submitting.');
  }

  const db = getDb();
  const [updated] = await db
    .update(activityLog)
    .set({
      status,
      answerText: answerText?.trim() ?? null,
      finishedAt: new Date(),
    })
    .where(
      and(
        eq(activityLog.id, id),
        eq(activityLog.householdId, session.householdId),
        eq(activityLog.kind, 'question'),
      ),
    )
    .returning();

  if (!updated) {
    return NextResponse.json({ error: 'Question not found' }, { status: 404 });
  }

  // Wake any waiting Inngest workflow if event key is configured
  if (process.env.INNGEST_EVENT_KEY) {
    await inngest
      .send({
        name: 'wardrobe/question.answered',
        data: {
          questionId: updated.id,
          householdId: session.householdId,
          userId: updated.userId,
          status,
          answerText: updated.answerText ?? '',
        },
      })
      .catch(() => undefined);
  }

  return NextResponse.json({ question: updated });
}
