import assert from 'node:assert/strict';
import test from 'node:test';
import { manualOutfitPieceIssue, type ManualOccasion, type ManualPiece } from './manual-outfit-validation.ts';

const hot: ManualOccasion={id:'events-hot',name:'Hot events',weatherBand:'Hot',isActive:true};
const base:ManualPiece={stage:'owned',status:'Kept',isRejected:false,layer:'Base',weatherMode:'All',scenarioIds:[hot.id,'events-cold']};

test('manual outfit editor accepts confirmed pieces including an All-weather warm layer',()=>{
  assert.equal(manualOutfitPieceIssue(base,hot,'base'),null);
  assert.equal(manualOutfitPieceIssue({...base,layer:'Warm'},hot,'warm'),null);
});
test('manual outfit editor names the exact occasion tag or weather failure',()=>{
  assert.match(manualOutfitPieceIssue({...base,scenarioIds:['events-cold']},hot,'base')!,/Not tagged for Hot events/);
  assert.match(manualOutfitPieceIssue({...base,scenarioIds:[]},hot,'base')!,/No occasion tags/);
  assert.match(manualOutfitPieceIssue({...base,weatherMode:'Cold'},hot,'base')!,/Weather mismatch/);
});
test('manual outfit editor preserves confirmation, ownership-stage, rejection and layer gates',()=>{
  assert.match(manualOutfitPieceIssue({...base,status:'Unconfirmed'},hot,'base')!,/not confirmed/);
  assert.match(manualOutfitPieceIssue({...base,stage:'watchlist'},hot,'base')!,/not confirmed/);
  assert.match(manualOutfitPieceIssue({...base,isRejected:true},hot,'base')!,/rejected/);
  assert.match(manualOutfitPieceIssue({...base,layer:'Warm'},hot,'base')!,/Move/);
  assert.match(manualOutfitPieceIssue(undefined,hot,'base')!,/unavailable/);
  assert.match(manualOutfitPieceIssue(base,{...hot,isActive:false},'base')!,/active occasion/);
});
