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

export function pieceLooks(outfits: OutfitRecord[], itemId: string) {
  const linked = outfits.filter((o) => !o.isTentative && o.items.some((e) => e.itemId === itemId));
  return { live: linked.filter((o) => o.isLive), other: linked.filter((o) => !o.isLive) };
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

export function activitySummary(runs: ActivityRecord[], now = Date.now()) {
  const queued = runs.filter(r => ['queued', 'pending'].includes(r.status)).length;
  const running = runs.filter(r => ['running', 'in_progress'].includes(r.status)).length;
  const delayed = runs.filter(r => runDelayed(r, now)).length;
  const failed = runs.filter(r => r.status === 'failed').length;
  return { queued, running, delayed, failed };
}


/** Only queued work may be cancelled; running jobs can already have side effects. */
export function canCancelQueuedRun(run:ActivityRecord, now=Date.now()) {
  return run.status === 'queued' && runDelayed(run, now);
}

/** Stored composition titles are historical claims, not the source of truth. */
export function outfitAccuracyFlags(outfit: OutfitRecord, itemById: Map<string,ItemRecord>) {
  const flags:string[]=[];
  if(outfit.items.length===0 || outfit.items.some(e=>!itemById.has(e.itemId))) flags.push('Missing linked items');
  if(outfit.media?.some(m=>m.isGenerated && m.id===outfit.staleTryonId)) flags.push('Outdated AI image');
  if(outfit.media?.some(m=>m.isGenerated && m.id!==outfit.verifiedTryonId && m.id!==outfit.staleTryonId)) flags.push('Unverified historical AI image');
  // Legacy enumerated titles can claim a different composition. Flag for review, not automatic correction.
  if(outfit.name && /:\s.*[,·+]/.test(outfit.name)) flags.push('Review recorded composition title');
  return flags;
}

/** Non-destructive review queue: lifecycle buckets remain distinct. */
export function wardrobeReviewReasons(item:ItemRecord):string[]{
  const bucket=wardrobeBucket(item);
  if(!bucket||bucket==='archived') return [];
  const reasons:string[]=[];
  if(!item.media?.length) reasons.push('Missing photo');
  if(!item.name?.trim() || /^(untitled|unknown|new item|piece)$/i.test(item.name.trim()) || !item.color?.trim() || (!['Accessories'].includes(item.category)&&!item.sizeLabel?.trim())) reasons.push('Missing details');
  if(!item.scenarioIds?.length) reasons.push('Untagged');
  if(item.status==='Unconfirmed') reasons.push('Unconfirmed');
  return reasons;
}

/** Fixed overlay geometry follows the visible viewport, not the layout viewport. */
export function visibleSheetBounds(
  viewport: Pick<VisualViewport, 'offsetLeft' | 'offsetTop' | 'height' | 'width'> | null | undefined,
  fallbackWidth: number,
  fallbackHeight: number,
) {
  return {
    left: viewport?.offsetLeft ?? 0,
    top: viewport?.offsetTop ?? 0,
    width: viewport?.width ?? fallbackWidth,
    height: viewport?.height ?? fallbackHeight,
  };
}

/** Card affordances reflect permissions; these are UI gates, not authorization. */
export function outfitCardPermissions(outfit: Pick<OutfitRecord,'isLocked'|'isRetired'|'isRejected'|'isTentative'>) {
  return {
    // Dec 30: an outfit with an item to buy can be edited like any other (outfits can hold items to buy since Dec 24).
    edit: !outfit.isLocked && !outfit.isRetired && !outfit.isRejected,
    note: !outfit.isLocked && !outfit.isRetired,
    reject: !outfit.isLocked && !outfit.isRetired,
    lock: !outfit.isRetired,
    tryon: !outfit.isRejected && !outfit.isRetired,
  };
}
