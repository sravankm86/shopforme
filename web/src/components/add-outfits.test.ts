import test from 'node:test';
import assert from 'node:assert/strict';
import {anyOccasionPlan,applyParsed,allowedWeather,buildPlan,canSave,defaultSlots,keptIds,openSlots,parseWords,saveScenarioId,setSlot,skipKinds,wearSummary} from './add-outfits.ts';
import type {ItemRecord,OutfitRecord,ScenarioRecord} from './types.ts';
const sc=(id:string,name:string,weatherBand:'Hot'|'Cold'|'Both',sortOrder=0)=>({id,name,weatherBand,sortOrder,isActive:true,kind:'Standing',userId:'u'} as ScenarioRecord);
const rows=[sc('hh','Home','Hot',0),sc('oh','Outings','Hot',1),sc('oc','Outings','Cold',2),sc('eh','Events','Hot',3),sc('ec','Events','Cold',4)];
const item=(id:string,name:string,category:string,layer='Base',extra:Partial<ItemRecord>={})=>({id,name,shortName:'',category,layer,color:'',stage:'owned',status:'Kept',weatherMode:'All',scenarioIds:[],...extra} as unknown as ItemRecord);
const tee=item('t','White Oxford','Shirts','Base',{color:'White'}),cords=item('c','Navy Cords','Pants','Base',{color:'Navy'}),cardi=item('k','Grey Cardigan','Sweaters','Warm'),shoes=item('s','Navy Wingtips','Shoes','Shoes');
const all=[tee,cords,cardi,shoes];
const look=(scenarioId:string)=>({scenarioId,isRejected:false,isRetired:false} as OutfitRecord);

test('a new page leaves every kind to the stylist, so the button is Generate',()=>{
 const s=defaultSlots();
 assert.equal(openSlots(s).length,5);assert.equal(canSave(s),false);assert.deepEqual(skipKinds(s),[]);
});
test('None only for layer, shoes and extras; tapping a kept item again gives it back',()=>{
 let s=setSlot(defaultSlots(),'Top',{m:'out'});assert.equal(s.Top.m,'pick');
 s=setSlot(s,'Shoes',{m:'out'});s=setSlot(s,'Layer',{m:'out'});s=setSlot(s,'Extras',{m:'out'});
 assert.deepEqual(skipKinds(s),['warm','shoes','accessory']);
 s=setSlot(s,'Top',{m:'keep',id:'t'});assert.deepEqual(keptIds(s),['t']);
 s=setSlot(s,'Top',{m:'keep',id:'t'});assert.equal(s.Top.m,'pick');
});
test('every kind set with a top and bottom means Save as is',()=>{
 let s=defaultSlots();for(const [k,v] of [['Top',{m:'keep',id:'t'}],['Bottom',{m:'keep',id:'c'}],['Layer',{m:'out'}],['Shoes',{m:'keep',id:'s'}],['Extras',{m:'out'}]] as const)s=setSlot(s,k,v);
 assert.equal(openSlots(s).length,0);assert.equal(canSave(s),true);assert.deepEqual(keptIds(s),['t','c','s']);
});
test('a kept warm layer allows only cold weather',()=>{
 assert.deepEqual(allowedWeather([cardi],''),['Cold']);assert.deepEqual(allowedWeather([cardi],'Hot'),[]);assert.deepEqual(allowedWeather([tee],''),['Hot','Cold']);
});
test('Any occasion spreads outfits over the occasions with the fewest outfits',()=>{
 const outfits=[look('hh'),look('hh'),look('oh')];
 const plan=anyOccasionPlan(rows,outfits,['Hot','Cold'],3);
 assert.equal(plan.reduce((a,t)=>a+t.count,0),3);
 assert.equal(plan[0].scenarioId.startsWith('e'),true,'events has none yet, so it goes first');
 assert.ok(plan.some(t=>t.scenarioId==='hh'),'home still gets one when three are asked across three occasions');
 assert.deepEqual(buildPlan(rows,outfits,'oh',['Cold'],2),[{scenarioId:'oc',weather:'Cold',count:2}]);
});
test('Any occasion with cold only skips occasions that have no cold variant',()=>{
 const plan=anyOccasionPlan(rows,[],['Cold'],2);
 assert.ok(plan.every(t=>t.weather==='Cold'&&t.scenarioId!=='hh'));
 assert.equal(plan.reduce((a,t)=>a+t.count,0),2);
});
test('save uses his occasion, else the first kept item\'s occasion',()=>{
 assert.equal(saveScenarioId(rows,'oh',['Cold'],[tee]),'oc');
 assert.equal(saveScenarioId(rows,'',[],[{...tee,scenarioIds:['eh']} as ItemRecord]),'eh');
 assert.equal(saveScenarioId(rows,'',[],[tee]),'hh');
});
test('words set occasion, weather, worn, items, kinds, and how many',()=>{
 const p=parseWords('Dressy dinner, shirt untucked, cuffed, cardigan open, no shoes, navy cords and two outfits',rows,all);
 assert.equal(p.occasionId,'eh');assert.equal(p.count,2);assert.deepEqual(p.out,['Shoes']);
 assert.deepEqual(p.wear,{Shirts:{Tuck:'Untucked'},Layers:{Front:'Open'},Pants:{Hem:'Cuffed'}});
 assert.equal(p.keep.Bottom,'c');
 assert.equal(parseWords('something cozy for the park',rows,all).weather,'Cold');
 assert.equal(parseWords('Outings please',rows,all).occasionId,'oh');
 assert.deepEqual(parseWords('keep the oxford but a different pair of pants',rows,all).pick,['Bottom']);
 assert.equal(parseWords('',rows,all).wear,null);
 assert.equal(parseWords('something new to buy for events',rows,all).toBuy,true);assert.equal(p.toBuy,undefined);
 assert.equal(wearSummary(p.wear),'shirt untucked · layer open · pants cuffed');
});
test('words never change a tile he set by hand',()=>{
 const s=setSlot(defaultSlots(),'Bottom',{m:'keep',id:'other'});
 const r=applyParsed(s,parseWords('navy cords, no shoes',rows,all),new Set(['Bottom']));
 assert.deepEqual(r.slots.Bottom,{m:'keep',id:'other'});assert.equal(r.slots.Shoes.m,'out');assert.deepEqual(r.lit,[]);
 const r2=applyParsed(defaultSlots(),parseWords('navy cords',rows,all),new Set());
 assert.deepEqual(r2.lit,['Bottom']);
});
