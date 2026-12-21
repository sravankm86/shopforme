import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextWaitingMode,tastePair,previewItems,resultIds,waitingIsTerminal,colorFamily} from './waiting-style.ts';
import type {ItemRecord,ActivityRecord,OutfitRecord} from '../components/types.ts';

const item=(id:string,category:ItemRecord['category'],color:string,extra:Partial<ItemRecord>={}):ItemRecord=>({id,category,color,stage:'owned',status:'Kept',isRejected:false,decision:null,layer:category==='Shoes'?'Shoes':'Base',media:[{id:'media-'+id,isPrimary:true,isGenerated:false}],weatherMode:'All',...extra} as ItemRecord);
test('waiting rotation is 55/20/15/10 before eligibility and cooldown',()=>{
 const counts:Record<string,number>={};for(let i=0;i<20;i++){const mode=nextWaitingMode(i,0,0);counts[mode]=(counts[mode]??0)+1}
 assert.deepEqual(counts,{passive:11,snack:4,pairing:3,taste:2});
 assert.equal(nextWaitingMode(5,0,1000,2000),'passive');
 assert.equal(nextWaitingMode(1,3,0),'passive');
});
test('taste choices are from visible owned items of the same category with a color contrast',()=>{
 const a=item('a','Shirts','navy'),b=item('b','Shirts','sage'),hidden=item('h','Shirts','cream',{isRejected:true});
 assert.deepEqual(tastePair([hidden,a,b])?.map(x=>x.id),['a','b']);
 assert.equal(tastePair([a,b],new Set(['Shirts'])),null);
 assert.equal(tastePair([a,item('p','Pants','green')]),null);
 assert.equal(colorFamily('Navy'), 'blue');
});
test('exact try-on illustration does not invent extra wardrobe items',()=>{
 const a=item('a','Shirts','white'),b=item('b','Pants','navy'),c=item('c','Shoes','cream');
 const fit={items:[{itemId:'a',role:'base'},{itemId:'b',role:'base'}]} as OutfitRecord;
 assert.deepEqual(previewItems([a,b,c],fit,undefined,1).map(x=>x.id),['a','b']);
});
test('result ids are taken only from the completed run and its matching job',()=>{
 const run={status:'succeeded',payload:{createdOutfitIds:['o','o','p'],createdItemIds:['i'],createdMediaIds:['m']}} as ActivityRecord;
 assert.deepEqual(resultIds(run,'build_outfits'),['o','p']);
 assert.deepEqual(resultIds(run,'discover_shopping'),['i']);
 assert.deepEqual(resultIds(run,'generate_tryon'),['m']);
 assert.deepEqual(resultIds({...run,status:'queued'},'build_outfits'),[]);
 assert.deepEqual(resultIds({...run,status:'failed'},'build_outfits'),[]);
 assert.equal(waitingIsTerminal({...run,status:'partial'}),true);
 assert.equal(waitingIsTerminal({...run,status:'running'}),false);
});
