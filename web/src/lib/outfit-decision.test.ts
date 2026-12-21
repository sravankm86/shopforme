import {test} from 'node:test';
import assert from 'node:assert/strict';
import {humanOutfitDecisionPatch} from './outfit-decision.ts';
test('human note and composition edits leave a kept outfit kept; hide atomically unkeeps and undo restores',()=>{
 assert.deepEqual(humanOutfitDecisionPatch({}),{});
 const existing={isLocked:true,isRejected:false,notes:'Separate stylist note',rejectionReasons:[]};
 const hidden={...existing,...humanOutfitDecisionPatch({isRejected:true}),rejectReason:'Hide reason'};
 assert.equal(hidden.isLocked,false);assert.equal(hidden.isRejected,true);assert.equal(hidden.notes,existing.notes);
 const restored={...hidden,...humanOutfitDecisionPatch({isLocked:true,isRejected:false,rejectionReasons:[]}),rejectReason:''};
 assert.equal(restored.isLocked,true);assert.equal(restored.isRejected,false);assert.equal(restored.notes,existing.notes);
});
