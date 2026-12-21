import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { evalCases } from '@/db/schema';
import { assignHoldoutDeterministic } from '@/lib/ai/eval-loop';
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

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return badRequest('Invalid case ID');

  const parsed = PatchCaseSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message ?? 'Invalid payload');

  const db = getDb();
  const [existing] = await db
    .select()
    .from(evalCases)
    .where(and(eq(evalCases.id, id), eq(evalCases.householdId, session.householdId)))
    .limit(1);
  if (!existing) return NextResponse.json({ error: 'Eval case not found' }, { status: 404 });

  const isApproving = parsed.data.status === 'approved' && existing.status !== 'approved';
  const [updated] = await db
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

  return NextResponse.json({ ok: true, evalCase: updated });
}
