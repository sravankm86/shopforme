import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { evalCases } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

export async function GET(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const userId = session.members[0]?.id;
  if (!userId) return badRequest('No active user');

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  const job = searchParams.get('job');

  const conds = [eq(evalCases.householdId, session.householdId)];
  if (status && ['proposed', 'approved', 'rejected', 'retired'].includes(status)) {
    conds.push(eq(evalCases.status, status));
  }
  if (job) conds.push(eq(evalCases.job, job));

  const rows = await withTenantContext(session.householdId, userId, (tx) =>
    tx
      .select()
      .from(evalCases)
      .where(and(...conds))
      .orderBy(evalCases.priority, desc(evalCases.createdAt))
      .limit(100),
  );

  return NextResponse.json({ ok: true, count: rows.length, cases: rows });
}
