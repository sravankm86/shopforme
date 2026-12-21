import { and, eq, lte } from 'drizzle-orm';
import { getDb } from '@/db';
import { activityLog } from '@/db/schema';

export const QUEUE_TIMEOUT_MS = 30 * 60_000;
export const QUEUE_TIMEOUT_MESSAGE = 'Task was never claimed by the background worker within 30 minutes. Retry to start a new run.';

/** A compare-and-set against queued status. A late event cannot claim an expired run. */
export async function expireQueuedRuns(householdId:string,userId:string,now=new Date()) {
  return getDb().update(activityLog).set({status:'failed',body:QUEUE_TIMEOUT_MESSAGE,finishedAt:now})
    .where(and(eq(activityLog.householdId,householdId),eq(activityLog.userId,userId),
      eq(activityLog.kind,'agent_run'),eq(activityLog.status,'queued'),
      lte(activityLog.createdAt,new Date(now.getTime()-QUEUE_TIMEOUT_MS))));
}
