import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wardrobeBucket, pieceLooks, scenarioExplore, runIsActive, statusLabel, normalizeTryonMode, runDelayed, activitySummary, canCancelQueuedRun } from './ui-model.ts';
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
test('repeat uses only distinct active scenario outfits and strictly more than two',()=>{
  const pieces=[piece('shirt'),piece('shoe',{category:'Shoes'}),piece('twice')];
  const looks=[look('a',['shirt','shoe','twice','twice'],{isLocked:true}),look('b',['shirt','shoe','twice']),look('c',['shirt','shoe']),look('rejected',['twice'],{isRejected:true,isLive:false}),look('event',['twice'],{scenarioId:'event'})];
  const x=scenarioExplore(scenario,looks,pieces);
  assert.equal(x.locked.length,1);assert.equal(x.unlocked.length,2);
  assert.deepEqual(x.repeated.map(r=>r.item.id),['shirt','shoe']);
  assert.equal(x.categories.get('Shoes')?.[0].outfits.length,3);
});
test('watchlist expansion excludes passed items and unrelated scenarios',()=>{
  const items=[piece('linked',{stage:'watchlist'}),piece('tagged',{stage:'watchlist',scenarioIds:['office']}),piece('passed',{stage:'watchlist',decision:'Passed',scenarioIds:['office']}),piece('unrelated',{stage:'watchlist'})];
  const looks=[look('tentative',['linked'],{isTentative:true,isLive:false}),look('other',['unrelated'],{scenarioId:'event',isTentative:true,isLive:false})];
  assert.deepEqual(scenarioExplore(scenario,looks,items).watchlist.map(x=>[x.item.id,x.outfits.length]),[['linked',1],['tagged',0]]);
});
test('piece counts only active outfits by default and preserves other history',()=>{
  const x=pieceLooks([look('active',['p']),look('retired',['p'],{isRetired:true,isLive:false}),look('other',['q'])],'p');
  assert.equal(x.live.length,1);assert.equal(x.other.length,1);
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
  assert.deepEqual(activitySummary(runs,now),{queued:1,running:1,delayed:1,failed:1});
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

test('outfit integrity flags only actual missing links, unverified imagery, and legacy composition claims', async()=>{
  const {outfitAccuracyFlags}=await import('./ui-model.ts');
  const map=new Map([['shoe',piece('shoe')]]);
  const o=look('x',['shoe'],{name:'Event 3: shirt, sneakers',media:[{id:'old',isGenerated:true,isPrimary:true}]});
  assert.deepEqual(outfitAccuracyFlags(o,map),['Unverified historical AI image','Review recorded composition title']);
  assert.deepEqual(outfitAccuracyFlags({...o,name:'Evening',verifiedTryonId:'old'},map),[]);
  assert.ok(outfitAccuracyFlags(o,new Map()).includes('Missing linked pieces'));
});

test('review queue excludes watchlist and archived, flags incomplete active items independently',async()=>{
  const {wardrobeReviewReasons}=await import('./ui-model.ts');
  const complete=piece('shirt',{color:'Blue',sizeLabel:'M',scenarioIds:['office'],media:[{id:'photo',isGenerated:false,isPrimary:true}]});
  assert.deepEqual(wardrobeReviewReasons(complete),[]);
  assert.deepEqual(wardrobeReviewReasons({...complete,media:[],color:'',scenarioIds:[],status:'Unconfirmed'}),['Missing photo','Missing details','Untagged','Unconfirmed']);
  assert.deepEqual(wardrobeReviewReasons({...complete,stage:'archived',media:[]}),[]);
  assert.deepEqual(wardrobeReviewReasons({...complete,stage:'watchlist',media:[]}),[]);
});

test('sheet follows keyboard-reduced and panned visual viewport, even with one search result', async () => {
  const {visibleSheetBounds} = await import('./ui-model.ts');
  assert.deepEqual(visibleSheetBounds({offsetTop:0,offsetLeft:0,width:375,height:390},375,812), {top:0,left:0,width:375,height:390});
  assert.deepEqual(visibleSheetBounds({offsetTop:80,offsetLeft:0,width:375,height:380},375,812), {top:80,left:0,width:375,height:380});
  assert.deepEqual(visibleSheetBounds(null,390,844), {top:0,left:0,width:390,height:844});
});

test('shared outfit card permissions preserve lock, retirement, rejection and tentative gates', async()=>{
  const {outfitCardPermissions}=await import('./ui-model.ts');
  const active={isLocked:false,isRetired:false,isTentative:false,isRejected:false};
  assert.deepEqual(outfitCardPermissions(active),{edit:true,note:true,reject:true,lock:true,tryon:true});
  assert.deepEqual(outfitCardPermissions({...active,isLocked:true}),{edit:false,note:false,reject:false,lock:true,tryon:true});
  assert.deepEqual(outfitCardPermissions({...active,isRetired:true}),{edit:false,note:false,reject:false,lock:false,tryon:false});
  assert.deepEqual(outfitCardPermissions({...active,isTentative:true}),{edit:false,note:true,reject:true,lock:true,tryon:true});
  assert.deepEqual(outfitCardPermissions({...active,isRejected:true}),{edit:false,note:true,reject:true,lock:true,tryon:false});
});
