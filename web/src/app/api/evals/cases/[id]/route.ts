import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { withTenantContext } from '@/db';
import { evalCases } from '@/db/schema';
import { assignHoldoutDeterministic } from '@/lib/ai/eval-capture';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const PatchCaseSchema = z.object({
  status: z.enum(['approved', 'rejected', 'retired', 'proposed']),
  notes: z.string().max(1000).optional(),
  goldLabel: z.record(z.unknown()).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const userId = session.members[0]?.id;
  if (!userId) return badRequest('No active user');

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return badRequest('Invalid case ID');

  const parsed = PatchCaseSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(plainIssue(parsed.error.issues[0], 'Invalid payload'));

  const updated = await withTenantContext(session.householdId, userId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(evalCases)
      .where(and(eq(evalCases.id, id), eq(evalCases.householdId, session.householdId)))
      .limit(1);
    if (!existing) return null;

    const isApproving = parsed.data.status === 'approved' && existing.status !== 'approved';
    const [row] = await tx
      .update(evalCases)
      .set({
        status: parsed.data.status,
        ...(isApproving
          ? {
              isHoldout: assignHoldoutDeterministic(existing.id),
              approvedAt: new Date(),
            }
          : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
        ...(parsed.data.goldLabel !== undefined ? { goldLabel: parsed.data.goldLabel } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(evalCases.id, id), eq(evalCases.householdId, session.householdId)))
      .returning();
    return row;
  });

  if (!updated) return NextResponse.json({ error: 'Eval case not found' }, { status: 404 });
  return NextResponse.json({ ok: true, evalCase: updated });
}
