import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import type { ItemRecord, OutfitRecord, ScenarioRecord } from './types';

const require = createRequire(import.meta.url);
// Render real shared React cards in an isolated synthetic data fixture, without a DB or model call.
for (const extension of ['.tsx','.ts']) {
  require.extensions[extension]=(module,filename)=>{
    const js=ts.transpileModule(readFileSync(filename,'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    (module as NodeJS.Module & {_compile:(s:string,p:string)=>void})._compile(js,filename);
  };
}
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const {OutfitGallery}=require('./OutfitGallery.tsx');
const {OutfitCard}=require('./OutfitCard.tsx');
const {WardrobeTab}=require('./WardrobeTab.tsx');
const {ShoppingTab}=require('./ShoppingTab.tsx');
const {Explore}=require('./Explore.tsx');
const noop=()=>{};
const asyncNoop=async()=>{};
const scenario:ScenarioRecord={id:'sc',userId:'qa',name:'Casual',slug:'casual',icon:'',brief:'',kind:'Standing',weatherBand:'Both',targetOutfits:15,repeatCap:3,sortOrder:0,startDate:null,endDate:null,location:null,isActive:true};
const piece=(id:string,partial:Partial<ItemRecord>={}):ItemRecord=>({id,userId:'qa',stage:'owned',status:'Kept',wasWatchlisted:false,brandName:'Example',name:'Synthetic '+id,shortName:id,category:'Shirts',layer:'Base',color:'Navy',sizeLabel:'M',weatherMode:'All',priceCents:1200,originalPriceCents:null,currency:'USD',purchasedOn:null,productUrl:null,orderRef:null,sku:null,decision:null,recommendation:null,reason:'',isRejected:false,rejectReason:'',rejectionReasons:[],notes:'',scenarioIds:['sc'],media:[{id:'photo-'+id,isPrimary:true,isGenerated:false}],liveUsageCount:1,...partial});
const shirt=piece('shirt'), pants=piece('pants',{category:'Pants'}), pick=piece('pick',{stage:'watchlist',decision:'Liked'});
const outfit:OutfitRecord={id:'look',userId:'qa',scenarioId:'sc',outfitNumber:42,name:'Old name',isLocked:false,isRejected:false,rejectReason:'',rejectionReasons:[],isRetired:false,isTentative:false,isBroken:false,isLive:true,tryonSignature:null,tryonGeneratedBy:null,lastUpdatedBy:'Manual',items:[{itemId:shirt.id,role:'base'},{itemId:pants.id,role:'base'}],media:[]};
const items=[shirt,pants,pick],itemById=new Map(items.map(i=>[i.id,i])),scenarioById=new Map([[scenario.id,scenario]]);
const handlers={onToggleLock:asyncNoop,onOpenReject:noop,onUndoReject:asyncNoop,onSaveNote:asyncNoop,onEdit:noop,onGenerateTryon:asyncNoop};
const shared={userId:'qa',items,outfits:[outfit],scenarios:[scenario],itemById,scenarioById,outfitCardHandlers:handlers,onRefresh:asyncNoop};
const render=(component:unknown,props:Record<string,unknown>)=>renderToStaticMarkup(React.createElement(component,props)) as string;
const input={outfit,scenario,itemById,...handlers,onSelectItem:noop,onOpen:noop};
const assertGroups=(markup:string,left:RegExp,right:RegExp)=>{
  const groups=[...markup.matchAll(/class="card-(primary-slot|action-icons)" role="group" aria-label="(?:Change|Feedback) actions">([\s\S]*?)<\/div>/g)];
  const change=groups.find(g=>g[1]==='primary-slot'),feedback=groups.find(g=>g[1]==='action-icons');
  assert.ok(change&&feedback&&change.index!<feedback.index!);
  assert.match(change[2],left);assert.match(feedback[2],right);
};
const assertNoView=(markup:string)=>assert.doesNotMatch(markup,/>\s*View (?:outfit|details|piece)\s*</i);
test('normal and compact outfit cards open from media and title instead of a View button',()=>{
  const normal=render(OutfitGallery,{outfits:[outfit],scenarioById,itemById,handlers,onSelectItem:noop});
  assertNoView(normal); assert.match(normal,/aria-label="Open outfit #42"/);
  assert.match(normal,/card-primary-action[^>]*>.*Try on/);
  assertGroups(normal,/Try on[\s\S]*aria-label="Edit outfit"/,/aria-label="Reject outfit"[\s\S]*aria-label="Lock outfit"[\s\S]*aria-label="Add comment"/);
  assert.doesNotMatch(normal,/aria-label="More actions for Outfit|bg-\[var\(--positive\)\]/);
  const compact=render(OutfitGallery,{outfits:[outfit],scenarioById,itemById,handlers,onSelectItem:noop,compact:true});
  assertNoView(compact);assert.match(compact,/aria-label="Open outfit #42"/);assert.doesNotMatch(compact,/card-primary-action/);
});
test('outfit detail links exact garments; locked/rejected states use neutral action icons and correct gates',()=>{
  const detail=render(OutfitCard,{...input,onOpen:undefined});
  assert.match(detail,/aria-label="Open shirt"/);assert.match(detail,/aria-label="Open pants"/);assert.match(detail,/>Pieces</);
  const locked=render(OutfitCard,{...input,outfit:{...outfit,isLocked:true}});
  assert.match(locked,/aria-label="Unlock outfit"[^>]*aria-pressed="true"/);
  assert.match(locked,/aria-label="Reject outfit"[^>]*disabled/);
  assert.match(locked,/aria-label="Edit outfit"[^>]*disabled/);
  assert.match(locked,/aria-label="Add comment"[^>]*disabled/);
  assertGroups(locked,/Try on[\s\S]*aria-label="Edit outfit"/,/aria-label="Reject outfit"[\s\S]*aria-label="Unlock outfit"[\s\S]*aria-label="Add comment"/);
  const commented=render(OutfitCard,{...input,outfit:{...outfit,rejectReason:'Example note'}});
  assert.match(commented,/aria-label="Edit comment"/);
  assert.doesNotMatch(locked,/bg-\[var\(--positive\)\]/);
  const rejected=render(OutfitCard,{...input,outfit:{...outfit,isRejected:true,isLive:false}});
  assert.match(rejected,/aria-label="Undo rejection"/);assert.doesNotMatch(rejected,/card-primary-action/);
});
test('wardrobe cards separate editing and feedback without invented locks',()=>{
  const markup=render(WardrobeTab,{...shared,selectedItem:null,onSelectItem:noop,backLabel:'Wardrobe',onOpenAdd:noop});
  assertNoView(markup);assert.match(markup,/aria-label="Open shirt"/);assertGroups(markup,/aria-label="Edit piece"/,/aria-label="Out of style"[\s\S]*aria-label="Add comment"/);assert.doesNotMatch(markup,/aria-label="More actions for shirt"/);
  assert.doesNotMatch(markup,/aria-label="Lock outfit"|aria-label="Lock item/);
  const detail=render(WardrobeTab,{...shared,selectedItem:shirt,onSelectItem:noop,backLabel:'Wardrobe',onOpenAdd:noop});
  assertGroups(detail,/aria-label="Edit piece"/,/aria-label="Out of style"[\s\S]*aria-label="Add comment"/);assert.doesNotMatch(detail,/Save Changes/);
});
test('shopping separates Evaluate and Edit from Pass, Lock and Comment in browse and detail',()=>{
  const props={...shared,insights:[],selectedWatchlist:null,onSelectWatchlist:noop,onSelectLinkedItem:noop,backLabel:'Shopping',onOpenAddWatchlist:noop,onTriggerAgent:asyncNoop};
  const markup=render(ShoppingTab,props);
  assertNoView(markup);assert.match(markup,/aria-label="Open pick"/);assert.match(markup,/card-primary-action[^>]*>.*Evaluate/);
  assertGroups(markup,/Evaluate[\s\S]*aria-label="Edit item"/,/aria-label="Pass on item"[\s\S]*aria-label="Unlock item"[^>]*aria-pressed="true"[\s\S]*aria-label="Add comment"/);assert.doesNotMatch(markup,/aria-label="More actions for pick"/);
  const detail=render(ShoppingTab,{...props,selectedWatchlist:pick});
  assertNoView(detail);assertGroups(detail,/Evaluate[\s\S]*aria-label="Edit item"/,/aria-label="Pass on item"[\s\S]*aria-label="Unlock item"[\s\S]*aria-label="Add comment"/);assert.match(detail,/aria-label="More actions for pick"/);assert.doesNotMatch(detail,/aria-label="Open pick"/);
});
