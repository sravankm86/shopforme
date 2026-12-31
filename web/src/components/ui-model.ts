import type { ActivityRecord, ItemRecord, OutfitRecord } from './types';

export type WardrobeBucket = 'owned' | 'ordered' | 'review' | 'archived';

// Purchase stage and condition remain independent. Every non-watchlist piece has one browse bucket.
export function wardrobeBucket(item: ItemRecord): WardrobeBucket | null {
  if (item.stage === 'watchlist') return null;
  if (item.stage === 'archived' || item.isRejected ||
      ['Returned', 'Worn out', 'Outgrown', 'Passed on', 'Out of style'].includes(item.status)) return 'archived';
  if (item.stage === 'ordered') return 'ordered';
  if (item.status !== 'Kept') return 'review';
  return 'owned';
}

export function runIsActive(run: ActivityRecord) {
  return run.status === 'queued' || run.status === 'running' || run.status === 'in_progress' || run.status === 'pending';
}

export function statusLabel(status: string) {
  const labels: Record<string, string> = {
    queued: 'Queued', running: 'Running', in_progress: 'Running', pending: 'Pending',
    succeeded: 'Completed', partial: 'Partially completed', failed: 'Failed', cancelled: 'Cancelled', dismissed: 'Cancelled', open: 'Open',
  };
  return labels[status] ?? status.replaceAll('_', ' ');
}

// The migrated Airtable "ai" flag meant AI enabled, not automatic generation.
// Unknown legacy values use the non-automatic option; never start jobs as a side effect.
export function normalizeTryonMode(value: string | null | undefined): 'off' | 'ai' {
  return value === 'ai' || value === 'on_demand' ? 'ai' : 'off';
}

export function runDelayed(run: ActivityRecord, now = Date.now()): boolean {
  const age = now - Date.parse(run.createdAt);
  return runIsActive(run) && age >= (run.status === 'queued' || run.status === 'pending' ? 10 : 60) * 60_000;
}

/** A retry or a later successful try-on for the same outfit supersedes an old failure. */
export function taskIssueResolved(run: ActivityRecord, runs: ActivityRecord[]): boolean {
  return runs.some(next => next.retryOf === run.id ||
    (run.jobName === 'generate_tryon' && !!run.outfitId &&
      next.jobName === run.jobName && next.outfitId === run.outfitId &&
      next.status === 'succeeded' && Date.parse(next.createdAt) > Date.parse(run.createdAt)));
}

export function taskHasIssue(run: ActivityRecord, runs: ActivityRecord[], now = Date.now()): boolean {
  return (run.status === 'failed' || (run.status === 'queued' && runDelayed(run, now))) &&
    !taskIssueResolved(run, runs);
}

/** First snapshot is history; announce only transitions/new failures after it. */
export function newTaskIssues(runs: ActivityRecord[], seen: Set<string>, jobs: Set<string>, initial: boolean, now = Date.now()): ActivityRecord[] {
  const issues = runs.filter(run => jobs.has(run.jobName ?? '') && taskHasIssue(run, runs, now) && !seen.has(run.id));
  for (const run of issues) seen.add(run.id);
  return initial ? [] : issues;
}

/** Delayed/terminal runs never occupy progress tiles, even while a local trigger is pending. */
export function visibleRunCount(runs:ActivityRecord[],pending:Record<string,{job:string;count:number}>,job:string,now=Date.now(),fallback=5) {
  return runs.filter(r=>r.jobName===job&&runIsActive(r)&&!runDelayed(r,now)).reduce((n,r)=>n+(pending[r.id]?.count??r.payload?.count??fallback),0)
    +Object.entries(pending).filter(([id,p])=>p.job===job&&!runs.some(r=>r.id===id)).reduce((n,[,p])=>n+p.count,0);
}
export function hasUnseenNewPick(items:ItemRecord[],local:Set<string>,server:string[]=[]) {
  return items.some(i=>i.stage==='watchlist'&&i.status!=='Unconfirmed'&&!i.isRejected&&i.decision===null&&!local.has(i.id)&&!server.includes(i.id));
}
export function profileLoadTarget(requested:string|undefined,current:string,saved:string|null) {
  return requested||current||saved||undefined;
}
export function outfitHideRestore(o:OutfitRecord) {
  return {isRejected:o.isRejected,rejectionReasons:o.rejectionReasons,rejectReason:o.rejectReason,isLocked:o.isLocked};
}

/** Only queued work may be cancelled; running jobs can already have side effects. */
export function canCancelQueuedRun(run:ActivityRecord, now=Date.now()) {
  return run.status === 'queued' && runDelayed(run, now);
}
