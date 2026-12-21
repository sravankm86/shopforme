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
 assert.equal(groupOccasions([hot,{...cold,weatherBand:'Hot'}]).length,2);
 assert.equal(groupOccasions([hot,{...cold,isActive:false}]).length,1);
 assert.equal(resolveOccasion([hot,{...cold,isActive:false}],'s2','Cold'),undefined);
});
test('weather filtering honors the underlying scenario band',()=>{
 assert.equal(occasionMatchesWeather([hot,cold,home],'s1','Cold'),false);
 assert.equal(occasionMatchesWeather([hot,cold,home],'s2','Cold'),true);
 assert.equal(occasionMatchesWeather([hot,cold,home],'s3','Hot'),true);
 assert.equal(occasionMatchesWeather([hot,cold,home],'s1','All'),true);
});
