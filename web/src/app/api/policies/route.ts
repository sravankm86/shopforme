import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { policies, users } from '@/db/schema';
import { plainIssue } from '@/lib/api-errors';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

// Audit step 2 (Jan 1): the Rules page in Settings. Rules are his words; removing one marks it retired, never deletes it.
const AddSchema = z.object({ userId: z.string().uuid(), statement: z.string().trim().min(3).max(500) });
const BulkSchema = z.object({ userId: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(200), status: z.enum(['active', 'retired']) });

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const parsed = AddSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(plainIssue(parsed.error.issues[0], 'Enter the rule in a few words.'));
  const db = getDb();
  const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, parsed.data.userId), eq(users.householdId, session.householdId)));
  if (!u) return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
  const [rule] = await db
    .insert(policies)
    .values({ householdId: session.householdId, userId: u.id, kind: 'must', scope: 'styling', statement: parsed.data.statement, sourceKey: 'settings', params: { kept: true } })
    .returning({ id: policies.id });
  return NextResponse.json({ rule });
}

/** Remove or restore several rules at once ("Remove the suggested"). */
export async function PATCH(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const parsed = BulkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(plainIssue(parsed.error.issues[0], 'Invalid rules update'));
  const { userId, ids, status } = parsed.data;
  const rows = await getDb()
    .update(policies)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(policies.householdId, session.householdId), eq(policies.userId, userId), inArray(policies.id, ids)))
    .returning({ id: policies.id });
  return NextResponse.json({ updated: rows.length });
}
