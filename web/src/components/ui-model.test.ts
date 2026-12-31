import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wardrobeBucket, runIsActive, statusLabel, normalizeTryonMode, runDelayed, canCancelQueuedRun, newTaskIssues, taskIssueResolved } from './ui-model.ts';
import type { ItemRecord, OutfitRecord, ScenarioRecord, ActivityRecord } from './types';
const piece = (id:string, overrides:Partial<ItemRecord>={}):ItemRecord => ({id,name:id,stage:'owned',status:'Kept',category:'Shirts',isRejected:false,scenarioIds:[],...overrides} as ItemRecord);
const look = (id:string, ids:string[], overrides:Partial<OutfitRecord>={}):OutfitRecord => ({id,scenarioId:'office',isLive:true,isLocked:false,isRejected:false,isTentative:false,isRetired:false,items:ids.map(itemId=>({itemId,role:'base'})),...overrides} as OutfitRecord);
const scenario = {id:'office',targetOutfits:15} as ScenarioRecord;
test('wardrobe buckets are disjoint; stock stage and review status stay distinct',()=>{
  assert.equal(wardrobeBucket(piece('owned')),'owned');
  assert.equal(wardrobeBucket(piece('ordered',{stage:'ordered',status:'Unconfirmed'})),'ordered');
  assert.equal(wardrobeBucket(piece('review',{status:'Unconfirmed'})),'review');
  assert.equal(wardrobeBucket(piece('returned',{status:'Returned'})),'archived');
  assert.equal(wardrobeBucket(piece('rejected',{isRejected:true})),'archived');
  assert.equal(wardrobeBucket(piece('pick',{stage:'watchlist'})),null);
});
test('queued and running jobs are active; failed and completed are terminal',()=>{
  for(const status of ['queued','running','in_progress','pending']) assert.equal(runIsActive({status} as ActivityRecord),true);
  for(const status of ['failed','succeeded','cancelled']) assert.equal(runIsActive({status} as ActivityRecord),false);
  assert.equal(statusLabel('succeeded'),'Completed');
});

test('legacy AI mode is normalized without enabling automatic generation',()=>{
  assert.equal(normalizeTryonMode('ai'),'ai');
  assert.equal(normalizeTryonMode('off'),'off');
  assert.equal(normalizeTryonMode('auto'),'off');
  assert.equal(normalizeTryonMode('on_demand'),'ai');
});
test('delayed task stays active and is reported independently of failures',()=>{
  const now=Date.parse('2026-01-01T12:00:00Z');
  const run=(status:string,minutes:number)=>({status,createdAt:new Date(now-minutes*60000).toISOString()} as ActivityRecord);
  const runs=[run('queued',20),run('running',4),run('failed',45),run('succeeded',99)];
  assert.equal(runDelayed(runs[0],now),true);
  assert.equal(runDelayed(runs[2],now),false);
});

test('cancel only delayed queued tasks, never running or already finished work',()=>{
  const now=Date.parse('2026-01-01T12:00:00Z');
  const run=(status:string,minutes:number)=>({status,createdAt:new Date(now-minutes*60000).toISOString()} as ActivityRecord);
  assert.equal(canCancelQueuedRun(run('queued',11),now),true);
  assert.equal(canCancelQueuedRun(run('queued',9),now),false);
  assert.equal(canCancelQueuedRun(run('running',90),now),false);
  assert.equal(canCancelQueuedRun(run('dismissed',90),now),false);
  assert.equal(statusLabel('dismissed'),'Cancelled');
  assert.equal(runIsActive(run('dismissed',90)),false);
});

test('stale queued and terminal runs do not draw looms or double count local pending',async()=>{
  const {visibleRunCount}=await import('./ui-model.ts');
  const now=Date.parse('2026-01-01T12:00:00Z');
  const run=(id:string,status:string,minutes:number,count:number)=>({id,jobName:'build_outfits',status,createdAt:new Date(now-minutes*60000).toISOString(),payload:{count}} as ActivityRecord);
  const runs=[run('stale','queued',31,5),run('fresh','queued',1,3),run('done','failed',40,10)];
  assert.equal(visibleRunCount(runs,{stale:{job:'build_outfits',count:5},fresh:{job:'build_outfits',count:3},done:{job:'build_outfits',count:10},starting:{job:'build_outfits',count:5}},'build_outfits',now),8);
  assert.equal(visibleRunCount([runs[0]],{},'build_outfits',now),0);
});
test('shop dot depends on unseen New rows and profile load prefers explicit/persisted identity',async()=>{
  const {hasUnseenNewPick,profileLoadTarget,outfitHideRestore}=await import('./ui-model.ts');
  const newPick=piece('new',{stage:'watchlist',decision:null});
  assert.equal(hasUnseenNewPick([newPick],new Set()),true);
  assert.equal(hasUnseenNewPick([newPick],new Set(['new'])),false);
  assert.equal(hasUnseenNewPick([newPick],new Set(),['new']),false);
  assert.equal(hasUnseenNewPick([{...newPick,decision:'Liked'}],new Set()),false);
  assert.equal(profileLoadTarget(undefined,'','persisted'),'persisted');
  assert.equal(profileLoadTarget(undefined,'current','persisted'),'current');
  assert.equal(profileLoadTarget('switched','current','persisted'),'switched');
  assert.deepEqual(outfitHideRestore(look('kept',['p'],{isLocked:true,rejectReason:'',rejectionReasons:[],notes:'Styling note'})),{isLocked:true,isRejected:false,rejectReason:'',rejectionReasons:[]});
});

test('historical failures do not replay; a new failure or delayed queue is announced once',()=>{
 const now=Date.parse('2026-12-21T23:00:00Z');
 const run=(id:string,status:string,minutes:number)=>({id,jobName:'generate_tryon',status,createdAt:new Date(now-minutes*60_000).toISOString(),outfitId:id} as ActivityRecord);
 const jobs=new Set(['generate_tryon']);
 const seen=new Set<string>();
 const old=run('old','failed',60), active=run('active','running',1), queued=run('queued','queued',3);
 assert.deepEqual(newTaskIssues([old,active,queued],seen,jobs,true,now),[]);
 const failure={...active,status:'failed'};
 assert.deepEqual(newTaskIssues([old,failure,queued],seen,jobs,false,now).map(r=>r.id),['active']);
 assert.deepEqual(newTaskIssues([old,failure,queued],seen,jobs,false,now),[]);
 assert.deepEqual(newTaskIssues([old,failure,queued],seen,jobs,false,now+10*60_000).map(r=>r.id),['queued']);
});
test('later successful try-on or explicit retry supersedes only that failure',()=>{
 const failed={id:'old',status:'failed',jobName:'generate_tryon',outfitId:'outfit',createdAt:'2026-12-21T18:00:00Z'} as ActivityRecord;
 const success={...failed,id:'new',status:'succeeded',createdAt:'2026-12-21T19:00:00Z'};
 assert.equal(taskIssueResolved(failed,[failed,success]),true);
 assert.equal(taskIssueResolved(failed,[failed,{...success,outfitId:'different'}]),false);
 assert.equal(taskIssueResolved(failed,[failed,{...success,createdAt:'2026-12-21T17:00:00Z'}]),false);
 assert.equal(taskIssueResolved(failed,[failed,{...success,status:'queued',retryOf:failed.id}]),true);
 assert.deepEqual(newTaskIssues([failed,success],new Set(),new Set(['generate_tryon']),false),[]);
});
