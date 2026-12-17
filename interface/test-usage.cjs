// Node 24+: node interface/test-usage.cjs
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {stripTypeScriptTypes} = require('node:module');
const source = fs.readFileSync(__dirname + '/source.tsx', 'utf8');
const helpers = source.slice(source.indexOf('function isActiveLook('), source.indexOf('function Deck('));
const {isActiveLook, outfitSignature, liveLookRows, usageOf} = new Function(stripTypeScriptTypes(helpers) + '; return {isActiveLook, outfitSignature, liveLookRows, usageOf};')();
const a = {id:'a',name:'A'}, b = {id:'b',name:'B'}, c = {id:'c',name:'C'};
assert.equal(outfitSignature([b,a],[c],[]), 'v1:[["a","b"],["c"],[]]');
assert.equal(outfitSignature([a,b],[c],[]), outfitSignature([b,a],[c],[]));
assert.notEqual(outfitSignature([a,b],[c],[]), outfitSignature([a,b],[],[c]));
const props = {retired:'r',reject:'x',picks:'p',items:'items',warm:'warm',insul:'insul',purpose:'occ',personImage:'image',personSignature:'sig',locked:'lock'};
const rec = (v,id='look') => ({id,name:id,getCellValue:k=>v[k],getCellValueAsString:k=>v[k] || ''});
assert.equal(isActiveLook(rec({}),props),true);
for (const v of [{r:true},{x:true},{p:[a]}]) assert.equal(isActiveLook(rec(v),props),false);
const valid = {items:[a,b],warm:[c],occ:'Event',image:[{url:'image'}],sig:outfitSignature([a,b],[c],[]),lock:true};
const {rows} = liveLookRows(props, [rec(valid),rec({...valid,x:true},'rejected'),rec({...valid,sig:'stale'},'stale')], [], {});
assert.equal(rows.length,2);
assert.equal(rows[0].aiImage,'image');
assert.equal(rows[1].aiImage,null);
assert.equal(rows[0].isLocked,true);
assert.equal(usageOf(rows).c.length,2);
assert.equal(usageOf([{pieces:[a,b],warmPieces:[a],insulPieces:[c]}]).a.length,1);
console.log('Active filters, signature validation, locks and deduplicated usage tests pass.');

// Image gate regression tests for both lock states and invalid/stale media.
const check = (v) => liveLookRows(props,[rec(v)],[],{}).rows[0]?.aiImage;
assert.equal(check({...valid,lock:false}),'image');
assert.equal(check({...valid,image:[]}),null);
assert.equal(check({...valid,image:[{url:'one'},{url:'two'}]}),null);
assert.equal(check({...valid,warm:[],insul:[c]}),null);
assert.equal(check({...valid,image:[{url:'full',thumbnails:{large:{url:'thumb'}}}]}),'thumb');
assert.equal(check({...valid,image:[{}]}),null);
console.log('Additional image gate tests pass.');
