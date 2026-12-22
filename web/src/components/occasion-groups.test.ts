import test from 'node:test';
import assert from 'node:assert/strict';
import {groupOccasions,occasionGroupId,resolveOccasion,groupedWeather,occasionMatchesWeather} from './occasion-groups.ts';
const hot={id:'s1',name:'Outings',weatherBand:'Hot' as const,isActive:true,kind:'Standing',userId:'test'};
const cold={...hot,id:'s2',weatherBand:'Cold' as const};
const home={...hot,id:'s3',name:'At home',weatherBand:'Both' as const};
test('matching weather variants share one occasion chip but retain separate IDs',()=>{
 const rows=[hot,cold,home];const groups=groupOccasions(rows);
 assert.equal(groups.length,2);assert.equal(groups[0].label,'Outings');
 assert.deepEqual(groups[0].variants.map(r=>r.id),['s1','s2']);
 assert.equal(occasionGroupId(rows,'s2'),'s1');
 assert.equal(resolveOccasion(rows,'s1','Hot')?.id,'s1');
 assert.equal(resolveOccasion(rows,'s1','Cold')?.id,'s2');
 assert.equal(resolveOccasion(rows,'s1','All'),undefined);
 assert.equal(groupedWeather(rows,'s1'),undefined);
 assert.equal(groupedWeather([hot],'s1'),'Hot');
 assert.equal(resolveOccasion(rows,'s3','Cold')?.id,'s3');
});
test('unrelated scenarios are never merged and inactive records remain unavailable',()=>{
 assert.equal(groupOccasions([hot,{...cold,userId:'other'}]).length,2);
 assert.equal(groupOccasions([hot,{...cold,kind:'Trip'}]).length,2);
 assert.equal(groupOccasions([hot,{...cold,weatherBand:'Hot'}]).length,1);
 assert.equal(resolveOccasion([hot,{...cold,weatherBand:'Hot'}],'s1','Hot')?.id,'s1');
 assert.equal(groupOccasions([hot,{...cold,isActive:false}]).length,1);
 assert.equal(resolveOccasion([hot,{...cold,isActive:false}],'s2','Cold'),undefined);
});
test('weather filtering honors the underlying scenario band',()=>{
 assert.equal(occasionMatchesWeather([hot,cold,home],'s1','Cold'),false);
 assert.equal(occasionMatchesWeather([hot,cold,home],'s2','Cold'),true);
 assert.equal(occasionMatchesWeather([hot,cold,home],'s3','Hot'),true);
 assert.equal(occasionMatchesWeather([hot,cold,home],'s1','All'),true);
});

test('legacy weather-prefixed standing scenarios display only Home, Outings, Events',()=>{
 const rows=[home,{...cold,id:'outside',name:'Cold, outdoors'},{...hot,name:'Hot, outing'},{...cold,name:'Warm, everyday outing'},{...hot,id:'event-hot',name:'Hot, events'},{...cold,id:'event-cold',name:'Cold, house parties'}];
 assert.deepEqual(groupOccasions(rows).map(g=>g.label),['Home','Outings','Events']);
 assert.equal(resolveOccasion(rows,'outside','Cold')?.id,'outside');
 assert.equal(resolveOccasion(rows,'outside','Cold','s2')?.id,'s2');
 assert.equal(resolveOccasion(rows,'outside','Hot')?.id,'s1');
 assert.equal(groupOccasions([{...rows[1],kind:'Trip'}])[0].label,'Cold, outdoors');
});

test('duplicate cold outings resolve automatically while retaining existing valid context and respecting item preferences',()=>{
 const rows=[{...cold,id:'outdoor',name:'Cold, outdoors',sortOrder:2},{...hot,name:'Hot, outing',sortOrder:3},{...cold,id:'everyday',name:'Warm, everyday outing',sortOrder:4}];
 assert.equal(resolveOccasion(rows,'outdoor','Cold')?.id,'outdoor');
 assert.equal(resolveOccasion(rows,'outdoor','Cold','everyday')?.id,'everyday');
 assert.equal(resolveOccasion(rows,'outdoor','Cold',undefined,['everyday','everyday','outdoor'])?.id,'everyday');
 assert.equal(resolveOccasion(rows,'outdoor','Hot','everyday')?.id,'s1');
 assert.equal(resolveOccasion(rows,'outdoor','Cold','s1')?.id,'outdoor');
});
