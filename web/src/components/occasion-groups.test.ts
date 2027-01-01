import test from 'node:test';
import assert from 'node:assert/strict';
import {groupOccasions,occasionGroupId,resolveOccasion,groupedWeather,occasionMatchesWeather,occasionLabel} from './occasion-groups.ts';
const out={id:'s1',name:'Outings',weatherBand:'Both' as const,isActive:true,kind:'Standing',userId:'test'};
const home={...out,id:'s3',name:'Home'};
const old={...out,id:'s2',name:'Hot, outing',weatherBand:'Hot' as const,isActive:false};

test('Jan 1: one row is one occasion, named as saved', () => {
 const rows=[out,home,old];
 assert.deepEqual(groupOccasions(rows).map(g=>[g.id,g.label,g.variants.length]),[['s1','Outings',1],['s3','Home',1]]);
 assert.equal(occasionLabel({...out,name:'Cold, outdoors'}),'Cold, outdoors');
 assert.equal(occasionGroupId(rows,'s3'),'s3');
 assert.equal(resolveOccasion(rows,'s1','Cold')?.id,'s1');
 assert.equal(resolveOccasion(rows,'s2','Hot'),undefined);
 assert.equal(groupedWeather(rows,'s1'),undefined);
 assert.equal(groupedWeather([{...out,weatherBand:'Hot'}],'s1'),'Hot');
 assert.equal(occasionMatchesWeather(rows,'s1','Cold'),true);
 assert.equal(occasionMatchesWeather(rows,'s2','Cold'),false);
});
