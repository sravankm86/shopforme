import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compositionDigest,signedTryon,tryonVerification} from './outfit-integrity.ts';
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
