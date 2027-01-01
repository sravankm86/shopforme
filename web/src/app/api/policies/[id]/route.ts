import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { policies } from '@/db/schema';
import { plainIssue } from '@/lib/api-errors';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

// Edit a rule's words, keep a suggested one, or remove and restore it. An edited or kept rule is his, so it is no
// longer suggested for removal.
const PatchSchema = z.object({
  statement: z.string().trim().min(3).max(500).optional(),
  keep: z.literal(true).optional(),
  status: z.enum(['active', 'retired']).optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const { id } = await context.params;
  const parsed = PatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(plainIssue(parsed.error.issues[0], 'Invalid rule update'));
  const db = getDb();
  const where = and(eq(policies.id, id), eq(policies.householdId, session.householdId));
  const [cur] = await db.select({ params: policies.params }).from(policies).where(where);
  if (!cur) return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
  const { statement, keep, status } = parsed.data;
  const next: Partial<typeof policies.$inferInsert> = { updatedAt: new Date() };
  if (statement !== undefined) { next.statement = statement; next.title = statement; }
  if (statement !== undefined || keep) next.params = { ...((cur.params ?? {}) as Record<string, unknown>), kept: true };
  if (status) next.status = status;
  const [rule] = await db.update(policies).set(next).where(where).returning({ id: policies.id, status: policies.status });
  return NextResponse.json({ rule });
}
