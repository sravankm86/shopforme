import test from 'node:test';
import assert from 'node:assert/strict';
import {generationPlan,tryonSlots,combinedRun} from './generation-plan.ts';
import type {ScenarioRecord,ItemRecord,OutfitRecord,ActivityRecord} from './types.ts';
const scenario=(id:string,name:string,weatherBand:'Hot'|'Cold'|'Both',sortOrder=0)=>({id,name,weatherBand,sortOrder,isActive:true,kind:'Standing',userId:'u'} as ScenarioRecord);
// Jan 1: one row per occasion; weather comes from the Generate, not the occasion.
const rows=[scenario('o','Outings','Both'),scenario('e','Events','Both')];
test('two outfits total cover distinct occasions and weather where possible',()=>{
 assert.deepEqual(generationPlan(rows,['o','e'],['Hot','Cold'],2),[{scenarioId:'o',weather:'Hot',count:1},{scenarioId:'e',weather:'Cold',count:1}]);
 assert.equal(generationPlan(rows,['o','e'],['Hot','Cold'],5).reduce((sum,t)=>sum+t.count,0),5);
});
test('anchor weather constrains the plan',()=>{
 const anchor={weatherMode:'Cold',scenarioIds:['o'],layer:'Base'} as ItemRecord;
 assert.deepEqual(generationPlan(rows,['o','e'],['Hot','Cold'],2,anchor),[{scenarioId:'e',weather:'Cold',count:1},{scenarioId:'o',weather:'Cold',count:1}]);
});
test('an all-weather polo can make cold Dressy outfits; hot or warm anchors limit the weather',()=>{
 const dressy=[scenario('d','Dressy','Both')];
 const anchor={weatherMode:'All',scenarioIds:['d'],layer:'Base'} as ItemRecord;
 assert.deepEqual(generationPlan(dressy,['d'],['Cold'],2,anchor),[{scenarioId:'d',weather:'Cold',count:2}]);
 assert.deepEqual(generationPlan(dressy,['d'],['Hot','Cold'],2,anchor),[{scenarioId:'d',weather:'Hot',count:1},{scenarioId:'d',weather:'Cold',count:1}]);
 assert.deepEqual(generationPlan(dressy,['d'],['Cold'],2,{...anchor,weatherMode:'Hot'}),[]);
 assert.deepEqual(generationPlan(dressy,['d'],['Hot'],2,{...anchor,layer:'Warm'}),[]);
});
test('classic and grading modes reserve one slot per image, including warm variants',()=>{
 const look={items:[{role:'base'},{role:'warm'}]} as OutfitRecord;
 assert.deepEqual(tryonSlots(look).map(s=>s.layer),['Warm','Base']);
 assert.equal(tryonSlots({items:[{role:'base'}]} as OutfitRecord).length,1);
});
test('batch remains pending until all child runs finish, combines their results',()=>{
 const a={id:'a',status:'succeeded',payload:{createdOutfitIds:['one']}} as ActivityRecord;
 const b={id:'b',status:'succeeded',payload:{createdOutfitIds:['two']}} as ActivityRecord;
 assert.equal(combinedRun(['a','b'],[a])?.status,'running');
 const result=combinedRun(['a','b'],[a,b]);
 assert.deepEqual(result?.payload?.createdOutfitIds,['one','two']);
 assert.equal(result?.status,'succeeded');
});
