import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compositionDigest,signedTryon,signedTryonSet,tryonVerification,currentTryonMedia} from './outfit-integrity.ts';
const edges=[{role:'base',itemId:'a'},{role:'warm',itemId:'b'}];
const id='00000000-0000-4000-8000-000000000001';
test('try-on provenance is order independent, role and note sensitive',()=>{
  const sig=signedTryon(edges,'note',id);
  assert.equal(tryonVerification(sig,[...edges].reverse(),'note').verifiedTryonId,id);
  assert.equal(tryonVerification(sig,edges,'changed').staleTryonId,id);
  assert.notEqual(compositionDigest(edges,'note'),compositionDigest([{role:'base',itemId:'a'},{role:'insulation',itemId:'b'}],'note'));
  assert.equal(tryonVerification('legacy',edges,'note').verifiedTryonId,null);
  assert.equal(tryonVerification(sig,[{role:'base',itemId:'c'}],'note').staleTryonId,id);
});

const mediaId=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const asset=(n:number,sortOrder:number,isPrimary=false)=>({id:mediaId(n),sortOrder,isPrimary,createdAt:new Date(n*1000).toISOString()});
test('legacy single-layer fix no longer exposes three images',()=>{
  const base=asset(1,0),oldWarm=asset(2,1),newWarm=asset(3,1,true);
  const sig=signedTryon(edges,'note',newWarm.id);
  assert.deepEqual(currentTryonMedia([base,oldWarm,newWarm],sig,true).map(m=>m.id),[newWarm.id,base.id]);
});
test('complete signed set replaces both old images, ignores partial and historical attempts',()=>{
  const previousBase=asset(1,0),previousWarm=asset(2,1,true),newBase=asset(3,0),newWarm=asset(4,1,true),partial=asset(5,0);
  const assets=[previousBase,previousWarm,newBase,newWarm,partial];
  const previous=signedTryonSet(edges,'note',[previousWarm.id,previousBase.id]);
  const next=signedTryonSet(edges,'note',[newWarm.id,newBase.id]);
  assert.deepEqual(currentTryonMedia(assets,previous,true).map(m=>m.id),[previousWarm.id,previousBase.id]);
  assert.deepEqual(currentTryonMedia(assets,next,true).map(m=>m.id),[newWarm.id,newBase.id]);
  assert.equal(tryonVerification(next,edges,'note').verifiedTryonId,newWarm.id);
  assert.equal(tryonVerification(next,edges,'edited').staleTryonId,newWarm.id);
  assert.throws(()=>signedTryonSet(edges,'note',[newBase.id]),/Incomplete/);
  assert.throws(()=>signedTryonSet(edges,'note',[newBase.id,newBase.id]),/Incomplete/);
});
test('base only refresh publishes one image and hides historical variants',()=>{
  const base=asset(3,0,true),warm=asset(2,1),oldBase=asset(1,0);
  const sig=signedTryonSet([edges[0]],'note',[base.id]);
  assert.deepEqual(currentTryonMedia([base,warm,oldBase],sig,false).map(m=>m.id),[base.id]);
});

test('pending grading candidates stay out of the regular gallery',()=>{
 const pending=asset(8,99),base=asset(1,0,true);
 assert.deepEqual(currentTryonMedia([pending],null,true),[]);
 assert.deepEqual(currentTryonMedia([base,pending],null,true).map(m=>m.id),[base.id]);
});

test('planTryonRedo redoes only the asked photo and keeps the other one', async () => {
  const { planTryonRedo } = await import('./outfit-integrity.ts');
  const specs = [{ layerLabel: 'Base' as const, sortOrder: 0 }, { layerLabel: 'Warm' as const, sortOrder: 1 }];
  const current = [{ id: 'base', sortOrder: 0 }, { id: 'warm', sortOrder: 1 }];
  const onlyWarm = planTryonRedo(specs, current, ['Warm']);
  assert.equal(onlyWarm.partial, true);
  assert.deepEqual(onlyWarm.renderSpecs.map((s) => s.layerLabel), ['Warm']);
  assert.deepEqual(onlyWarm.keptAssets.map((m) => m.id), ['base']);
  // Both asked, nothing asked, or the kept photo missing: make every photo.
  assert.equal(planTryonRedo(specs, current, ['Base', 'Warm']).renderSpecs.length, 2);
  assert.equal(planTryonRedo(specs, current, null).renderSpecs.length, 2);
  assert.equal(planTryonRedo(specs, [{ id: 'warm', sortOrder: 1 }], ['Warm']).renderSpecs.length, 2);
  // A look without a warm layer has one photo.
  assert.equal(planTryonRedo([specs[0]], current, ['Base']).renderSpecs.length, 1);
});
