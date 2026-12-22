import test from 'node:test';
import assert from 'node:assert/strict';
import {generationPlan,tryonSlots,combinedRun} from './generation-plan.ts';
import type {ScenarioRecord,ItemRecord,OutfitRecord,ActivityRecord} from './types.ts';
const scenario=(id:string,name:string,weatherBand:'Hot'|'Cold'|'Both',sortOrder=0)=>({id,name,weatherBand,sortOrder,isActive:true,kind:'Standing',userId:'u'} as ScenarioRecord);
const rows=[scenario('oh','Outings','Hot'),scenario('oc','Outings','Cold'),scenario('eh','Events','Hot'),scenario('ec','Events','Cold')];
test('two outfits total cover distinct occasions and weather where possible',()=>{
 assert.deepEqual(generationPlan(rows,['oh','eh'],['Hot','Cold'],2),[{scenarioId:'oh',weather:'Hot',count:1},{scenarioId:'ec',weather:'Cold',count:1}]);
 assert.equal(generationPlan(rows,['oh','eh'],['Hot','Cold'],5).reduce((sum,t)=>sum+t.count,0),5);
});
test('anchor weather constrains the plan but explicitly selected occasions override saved tags',()=>{
 const anchor={weatherMode:'Cold',scenarioIds:['oc'],layer:'Base'} as ItemRecord;
 assert.deepEqual(generationPlan(rows,['oh','eh'],['Hot','Cold'],2,anchor),[{scenarioId:'ec',weather:'Cold',count:1},{scenarioId:'oc',weather:'Cold',count:1}]);
});
test('all-weather polo can generate cold Dressy outfits even when tagged for a different occasion',()=>{
 const dressy=[scenario('dh','Dressy','Hot'),scenario('dc','Dressy','Cold')];
 const anchor={weatherMode:'All',scenarioIds:['dh'],layer:'Base'} as ItemRecord;
 assert.deepEqual(generationPlan(dressy,['dh'],['Cold'],2,anchor),[{scenarioId:'dc',weather:'Cold',count:2}]);
 assert.deepEqual(generationPlan(dressy,['dh'],['Hot','Cold'],2,anchor),[{scenarioId:'dh',weather:'Hot',count:1},{scenarioId:'dc',weather:'Cold',count:1}]);
 assert.deepEqual(generationPlan(dressy,['dh'],['Cold'],2,{...anchor,weatherMode:'Hot'}),[]);
 assert.deepEqual(generationPlan(dressy,['dh'],['Hot'],2,{...anchor,layer:'Warm'}),[]);
});
test('classic and grading modes reserve one slot per image, including warm variants',()=>{
 const look={items:[{role:'base'},{role:'warm'}]} as OutfitRecord;
 assert.deepEqual(tryonSlots(look,false).map(s=>s.layer),['Warm','Base']);
 assert.deepEqual(tryonSlots(look,true).map(s=>s.layer),['Warm','Warm','Base','Base']);
 assert.equal(tryonSlots({items:[{role:'base'}]} as OutfitRecord,false).length,1);
 assert.equal(tryonSlots({items:[{role:'base'}]} as OutfitRecord,true).length,2);
});
test('batch remains pending until all child runs finish, combines their results',()=>{
 const a={id:'a',status:'succeeded',payload:{createdOutfitIds:['one']}} as ActivityRecord;
 const b={id:'b',status:'succeeded',payload:{createdOutfitIds:['two']}} as ActivityRecord;
 assert.equal(combinedRun(['a','b'],[a])?.status,'running');
 const result=combinedRun(['a','b'],[a,b]);
 assert.deepEqual(result?.payload?.createdOutfitIds,['one','two']);
 assert.equal(result?.status,'succeeded');
});
