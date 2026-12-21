import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { withTenantContext } from '@/db';
import { learnedTaste, policies } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const PatchSchema = z.object({
  action: z.enum(['confirm', 'reject', 'make_rule']),
  statement: z.string().trim().min(1).max(300).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const { id } = await context.params;
  const parsed = PatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest('Invalid taste override request.');

  const memberIds = new Set(session.members.filter((m) => m.isActive).map((m) => m.id));
  const actorId = session.members[0]?.id ?? '';

  const [row] = await withTenantContext(session.householdId, actorId, (tx) =>
    tx
      .select()
      .from(learnedTaste)
      .where(and(eq(learnedTaste.id, id), eq(learnedTaste.householdId, session.householdId)))
      .limit(1),
  );
  if (!row || !memberIds.has(row.userId)) {
    return NextResponse.json({ error: 'Learned taste line not found' }, { status: 404 });
  }

  const now = new Date();
  if (parsed.data.action === 'confirm') {
    await withTenantContext(session.householdId, row.userId, (tx) =>
      tx
        .update(learnedTaste)
        .set({ override: 'confirmed', overrideAt: now, updatedAt: now })
        .where(eq(learnedTaste.id, row.id)),
    );
    return NextResponse.json({ ok: true, override: 'confirmed' });
  }

  if (parsed.data.action === 'reject') {
    await withTenantContext(session.householdId, row.userId, (tx) =>
      tx
        .update(learnedTaste)
        .set({ override: 'rejected', overrideAt: now, updatedAt: now })
        .where(eq(learnedTaste.id, row.id)),
    );
    return NextResponse.json({ ok: true, override: 'rejected' });
  }

  // make_rule: copies the learned line into policies as a stated styling preference.
  const ruleStatement =
    parsed.data.statement ??
    `${row.direction === '+' ? 'Prefer' : 'Avoid'}: ${row.statement.replace(/\s*\(kept.*?\)\s*$/i, '')}`;

  const [policy] = await withTenantContext(session.householdId, row.userId, async (tx) => {
    const [inserted] = await tx
      .insert(policies)
      .values({
        householdId: session.householdId,
        userId: row.userId,
        kind: 'preference',
        status: 'active',
        scope: 'styling',
        title: ruleStatement.slice(0, 80),
        statement: ruleStatement,
        sourceQuote: row.statement,
        sourceKey: `learned_taste:${row.featureKey}`,
      })
      .returning();
    await tx
      .update(learnedTaste)
      .set({ override: 'confirmed', overrideAt: now, updatedAt: now })
      .where(eq(learnedTaste.id, row.id));
    return [inserted];
  });

  return NextResponse.json({ ok: true, override: 'confirmed', policyId: policy?.id ?? null });
}
