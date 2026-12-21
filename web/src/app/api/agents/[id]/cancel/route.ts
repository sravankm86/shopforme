import { NextResponse } from 'next/server';
import { and, eq, lte } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog } from '@/db/schema';
import { QUEUE_TIMEOUT_MESSAGE } from '@/lib/queued-runs';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

/** A compare-and-set against queued state races safely with worker claiming. */
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return badRequest('Invalid task.');
  const input = z.object({ userId: z.string().uuid() }).safeParse(await req.json().catch(()=>null));
  if (!input.success || !session.members.some(m => m.id === input.data.userId && m.isActive)) return badRequest('Choose an active family member.');
  const db = getDb();
  const [cancelled] = await db.update(activityLog).set({
    status: 'dismissed',
    body: 'Cancelled while queued, before the background worker started.',
    finishedAt: new Date(),
  }).where(and(
    eq(activityLog.id, id), eq(activityLog.householdId, session.householdId),
    eq(activityLog.userId, input.data.userId), eq(activityLog.kind, 'agent_run'), eq(activityLog.status, 'queued'),
    lte(activityLog.createdAt, new Date(Date.now() - 10 * 60_000)),
  )).returning({ id: activityLog.id });
  if (!cancelled) {
    // The expiry sweep may have already failed this queued task while the toast was open.
    const [expired] = await db.select({id:activityLog.id}).from(activityLog).where(and(
      eq(activityLog.id,id),eq(activityLog.householdId,session.householdId),eq(activityLog.userId,input.data.userId),
      eq(activityLog.kind,'agent_run'),eq(activityLog.status,'failed'),eq(activityLog.body,QUEUE_TIMEOUT_MESSAGE),
    )).limit(1);
    if(expired) return NextResponse.json({ok:true});
    return NextResponse.json({
    error: 'This task is no longer eligible to cancel. Refresh Activity for the latest state.',
    }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
