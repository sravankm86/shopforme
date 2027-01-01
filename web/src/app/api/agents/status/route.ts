import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from '@/db';
import { activityLog } from '@/db/schema';
import { expireQueuedRuns } from '@/lib/queued-runs';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Jan 1 (his pick "the first 4 + no idle"): while Generate, a try-on or an add runs, the app asks only for those
// tasks' status, one small query, and reloads everything only when one of them changes.
export async function GET(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const userId = req.nextUrl.searchParams.get('userId') ?? '';
  const ids = [...new Set((req.nextUrl.searchParams.get('ids') ?? '').split(',').filter((x) => UUID.test(x)))].slice(0, 40);
  if (!session.members.some((m) => m.isActive && m.id === userId)) return badRequest('Choose an active profile.');
  if (!ids.length) return NextResponse.json({ runs: [] });
  // A queued task that no worker picked up in 30 minutes is marked failed here, only while the app is waiting on it.
  await expireQueuedRuns(session.householdId, userId);
  const rows = await getDb()
    .select({ id: activityLog.id, status: activityLog.status, body: activityLog.body, finishedAt: activityLog.finishedAt })
    .from(activityLog)
    .where(and(eq(activityLog.householdId, session.householdId), eq(activityLog.userId, userId),
      eq(activityLog.kind, 'agent_run'), inArray(activityLog.id, ids)));
  return NextResponse.json({
    runs: rows.map((r) => ({ ...r, finishedAt: r.finishedAt ? new Date(r.finishedAt).toISOString() : null })),
  });
}
