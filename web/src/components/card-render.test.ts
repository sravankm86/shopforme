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
const {Action,Viewer,Chip,FilterChips,LookPhoto,ownedLook,itemLooks,toBuyLook,toBuyCount,Caption,wardrobeVisible,shopVisible,matchText}=require('./StylistUI.tsx');
const {changedItemFields}=require('./StylistForms.tsx');
const noop=()=>{};
const asyncNoop=async()=>{};
const scenario:ScenarioRecord={id:'sc',userId:'qa',name:'Casual',slug:'casual',icon:'',brief:'',kind:'Standing',weatherBand:'Both',targetOutfits:15,repeatCap:3,sortOrder:0,startDate:null,endDate:null,location:null,isActive:true};
const piece=(id:string,partial:Partial<ItemRecord>={}):ItemRecord=>({id,userId:'qa',stage:'owned',status:'Kept',wasWatchlisted:false,brandName:'Example',name:'Synthetic '+id,shortName:id,category:'Shirts',layer:'Base',color:'Navy',sizeLabel:'M',weatherMode:'All',priceCents:1200,originalPriceCents:null,currency:'USD',purchasedOn:null,productUrl:null,orderRef:null,sku:null,decision:null,recommendation:null,reason:'',isRejected:false,rejectReason:'',rejectionReasons:[],notes:'',scenarioIds:['sc'],media:[{id:'photo-'+id,isPrimary:true,isGenerated:false}],liveUsageCount:1,...partial});
const shirt=piece('shirt'), pants=piece('pants',{category:'Pants'}), pick=piece('pick',{stage:'watchlist',decision:'Liked'});
const outfit:OutfitRecord={id:'look',userId:'qa',scenarioId:'sc',outfitNumber:42,name:'Old name',isLocked:false,isRejected:false,rejectReason:'',rejectionReasons:[],isRetired:false,isTentative:false,isBroken:false,isLive:true,tryonSignature:null,tryonGeneratedBy:null,lastUpdatedBy:'Manual',items:[{itemId:shirt.id,role:'base'},{itemId:pants.id,role:'base'}],media:[]};
const items=[shirt,pants,pick],itemById=new Map(items.map(i=>[i.id,i])),scenarioById=new Map([[scenario.id,scenario]]);
const render=(component:unknown,props:Record<string,unknown>)=>renderToStaticMarkup(React.createElement(component,props)) as string;
test('one action pattern stays neutral except the kept heart',()=>{
 const markup=render(Action,{icon:'heart',label:'Keep',primary:true,kept:false,onClick:noop});
 assert.match(markup,/class="qa pri"/);assert.match(markup,/aria-pressed="false"/);
 assert.match(render(Action,{icon:'heart',label:'Keep',primary:true,kept:true,onClick:noop}),/class="qa pri on"/);
 assert.match(render(Action,{icon:'pen',label:'Edit',disabled:true,onClick:noop}),/disabled/);
 assert.doesNotMatch(render(Action,{icon:'eyeoff',label:'Hide',onClick:noop}),/pri on/);
});
test('Dec 24: an item lists owned looks first, then looks with items to buy; hidden, archived and broken looks never browse',()=>{
 assert.equal(ownedLook(outfit,itemById),true);
 for(const patch of [{isRejected:true},{isRetired:true},{isBroken:true},{isTentative:true}])assert.equal(ownedLook({...outfit,...patch},itemById),false);
 const tentative={...outfit,id:'tent',isTentative:true,items:[...outfit.items,{itemId:pick.id,role:'base' as const}]};
 assert.deepEqual(itemLooks(shirt,[tentative,outfit],itemById).map((o:OutfitRecord)=>o.id),['look','tent']);
 assert.equal(toBuyLook(tentative,itemById),true);assert.equal(toBuyLook(outfit,itemById),false);assert.equal(toBuyCount(tentative,itemById),1);
 assert.deepEqual(itemLooks(pick,[outfit,tentative],itemById).map((o:OutfitRecord)=>o.id),['tent']);
 assert.equal(shopVisible({...pick,decision:'Passed'}),false);
 assert.equal(wardrobeVisible({...shirt,stage:'archived'}),false);
 assert.equal(wardrobeVisible({...shirt,stage:'ordered',status:'Unconfirmed'}),true);
});
test('a look with items to buy carries the tag cue in its caption',()=>{
 assert.match(render(Caption,{text:'Look',toBuy:2}),/class="nw tbuy" role="img" aria-label="Has 2 items to buy"/);
 assert.doesNotMatch(render(Caption,{text:'Look'}),/nw tb/);
 // Dec 27: the badge used the tab bar's class name and drew with its padding and border over the photo.
 assert.doesNotMatch(render(Caption,{text:'Look',toBuy:2}),/class="nw tb"/);
});
test('filter chips rank by count; extra categories get More',()=>{
 const options=[{id:'a',label:'A',count:4},{id:'b',label:'B',count:8},{id:'c',label:'C',count:3},{id:'d',label:'D',count:5},{id:'e',label:'E',count:2}];
 const markup=render(FilterChips,{options,selected:'',onChange:noop});
 assert.ok(markup.indexOf('B<span')<markup.indexOf('D<span'));
 assert.match(markup,/More/);assert.doesNotMatch(markup,/E<span/);
 assert.equal(matchText('Blue cotton Shirt','shirt blue'),true);
});
test('viewer shows an image strip outside slides and stable actions',()=>{
 const slides=[{key:'one',title:'Try on',content:React.createElement('img',{src:'/example.png'}),thumb:'One'},{key:'two',title:'Collage',content:'Collage',thumb:'Two'}];
 const markup=render(Viewer,{slides,title:'Outfit',onClose:noop,actions:React.createElement(Action,{icon:'heart',label:'Keep',primary:true,kept:false,onClick:noop})});
 assert.match(markup,/class="sw"/);assert.match(markup,/class="strip"/);assert.match(markup,/class="acts"/);
 assert.ok(markup.indexOf('class="strip"')>markup.indexOf('class="sw"'));assert.ok(markup.indexOf('class="acts"')>markup.indexOf('class="strip"'));
});
test('a try-on redo animates over the photos it replaces without adding thumbnails',()=>{
 const slides=[{key:'warm',title:'Warm try-on',content:'W',thumb:'w',busy:true},{key:'base',title:'Base try-on',content:'B',thumb:'b',busy:true},{key:'collage',title:'Collage',content:'C',thumb:'c'}];
 const markup=render(Viewer,{slides,title:'Outfit',onClose:noop,actions:null});
 assert.equal((markup.match(/<button class="[^"]*busy/g)||[]).length,2);
 assert.equal((markup.match(/class="strip"[\s\S]*$/)?.[0].match(/<button/g)||[]).length,3);
 assert.equal((markup.match(/class="scan"/g)||[]).length,4);
 assert.match(markup,/Warm try-on, being redone/);
});
test('Easy Add correction PATCH contains only changed item fields',()=>{
 const d={name:shirt.name,shortName:shirt.shortName,productUrl:'',brandName:shirt.brandName,color:'Red',category:shirt.category,layer:shirt.layer,sizeLabel:shirt.sizeLabel,weatherMode:shirt.weatherMode,priceCents:'12',originalPriceCents:'',currency:shirt.currency,stage:shirt.stage,status:shirt.status,purchasedOn:'',orderRef:'',sku:'',scenarioIds:shirt.scenarioIds,notes:shirt.notes};
 assert.deepEqual(changedItemFields(d,shirt),{color:'Red'});
 assert.deepEqual(changedItemFields({...d,color:shirt.color,category:'Shoes'},shirt),{category:'Shoes',layer:'Shoes'});
});

test('Add outfits opens on the sketch intro with one Generate button; weather of an occasion is still known',()=>{
 const {occasionWeather}=require('./StylistForms.tsx');const {AddOutfits}=require('./AddOutfits.tsx');
 const scenarios=[{...scenario,weatherBand:'Hot' as const},{...scenario,id:'cold',name:'Cold outing',weatherBand:'Cold' as const}];
 assert.equal(occasionWeather(scenarios,'sc'),'Hot');assert.equal(occasionWeather([scenario],'sc'),undefined);
 const markup=render(AddOutfits,{member:{id:'qa'},scenarios,items,outfits:[],onClose:noop,trigger:asyncNoop,triggerBuild:asyncNoop,onSaved:noop});
 assert.match(markup,/class="gdemo2"/);assert.match(markup,/Add a look you like/);
 assert.match(markup,/class="send gpill"[^>]*>.*Generate 3</);
 assert.match(markup,/aria-label="For: Any"/);assert.match(markup,/aria-label="Weather: Any"/);
 assert.match(markup,/aria-label="Inspire: add a photo of a look you like"/);
 assert.doesNotMatch(markup,/¢/);
 const opts=Array.from({length:5},(_,i)=>({id:String(i),label:'Category'+i,count:10-i}));
 const chips=render(FilterChips,{options:opts,selected:'',onChange:noop});
 assert.match(chips,/Category3/);assert.doesNotMatch(chips,/Category4/);assert.match(chips,/More/);
});
test('legacy untitled item label is normalized without changing source data',()=>{
 const {itemLabel}=require('./StylistUI.tsx');
 const item=piece('empty',{name:'Untitled piece',shortName:''});
 assert.equal(itemLabel(item),'Untitled item');assert.equal(item.name,'Untitled piece');
});

test('try-on grading uses shared theme-aware chips, input and primary button',()=>{
 const {TryonGradingModal}=require('./TryonGradingModal.tsx');
 const markup=render(TryonGradingModal,{gradingSet:{id:'synthetic',outfitId:'look',status:'open',createdAt:'',candidates:[{label:'A',imageUrl:'/example.png',failed:false}]},onClose:noop,onSaved:asyncNoop});
 assert.equal((markup.match(/class="chip"/g)??[]).length,12); // Use, three face, three clothes, five overall
 assert.match(markup,/class="inp grade-note grade-add-note"/);
 assert.match(markup,/disabled="" class="btn grade-save"/);
 assert.doesNotMatch(markup,/(?:color|background):#(?:fff|ffffff|d4d4ce)(?:;|")/i);
 const css=readFileSync(new URL('../app/globals.css',import.meta.url),'utf8');
 assert.match(css,/\.chip\.on\{background:var\(--ink\);color:var\(--paper\)/);
 assert.match(css,/\.btn\{[^}]*background:var\(--ink\);color:var\(--paper\)/);
 assert.match(css,/\.grade-note\{[^}]*color:var\(--ink\)/);
 assert.match(css,/\.grade-save:disabled\{background:var\(--surf2\);color:var\(--mute\)/);
 // Both theme palettes must maintain readable text, including disabled save and note placeholder.
 const themes=['light','dark'].map((_,i)=>Object.fromEntries([...css.matchAll(/--(paper|surf|surf2|ink|mute):light-dark\((#[0-9a-f]{6}),(#[0-9a-f]{6})\)/g)].map(m=>[m[1],m[i+2]])));
 function luminance(hex:string){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0)}
 for(const theme of themes)for(const [fg,bg] of [['ink','surf'],['paper','ink'],['mute','surf'],['mute','surf2']]){
   const a=luminance(theme[fg]),b=luminance(theme[bg]);assert.ok((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)>=4.5,`${fg}/${bg} contrast`);
 }
});

test('generated outfits show the fullest try-on first, even when base is primary',()=>{
 const look={...outfit,verifiedTryonId:'base',media:[{id:'base',isPrimary:true,isGenerated:true,sortOrder:0},{id:'warm',isPrimary:false,isGenerated:true,sortOrder:1}]};
 const {sortedOutfitMedia,sortedTryonCandidates}=require('./format.ts');
 const markup=render(LookPhoto,{outfit:look,items:itemById});
 assert.match(markup,/\/api\/media\/warm/);
 assert.doesNotMatch(markup,/\/api\/media\/base/);
 assert.deepEqual(sortedOutfitMedia(look).map((m:{id:string})=>m.id),['warm','base']);
 assert.match(render(LookPhoto,{outfit:{...look,media:[look.media[0]]},items:itemById}),/\/api\/media\/base/);
 assert.deepEqual(sortedTryonCandidates([{label:'A',layer:'Base'},{label:'B',layer:'Warm'},{label:'C',layer:'Base'},{label:'D',layer:'Warm'}]).map((c:{label:string})=>c.label),['B','D','A','C']);
});
test('Add outfits from an item shows six tiles, try-on on, and nothing drawn over photos; item carousel can omit thumbnails',()=>{
 const {AddOutfits}=require('./AddOutfits.tsx');
 const markup=render(AddOutfits,{member:{id:'qa'},scenarios:[scenario],items,outfits:[],initialAnchor:shirt,onClose:noop,trigger:asyncNoop,triggerBuild:asyncNoop,onSaved:noop});
 assert.equal((markup.match(/class="gtile/g)??[]).length,6);
 assert.match(markup,/aria-label="Top: shirt"/);
 assert.equal((markup.match(/Stylist picks/g)??[]).length,4);
 assert.match(markup,/class="gtry">Try on<input[^>]*checked/);
 // Dec 26: one line says what the stylist will do with what he gave it. Dec 27: it names the taste bar, or says there is none yet.
 assert.match(markup,/Building around your shirt\. No inspirations or kept outfits yet, so only what you own\./);
 assert.doesNotMatch(markup,/Save as is/);
 assert.doesNotMatch(markup,/class="gim"><img[^>]*\/><(button|span class="x)/);
 const slides=[{key:'a',title:'Item',content:'A',thumb:'A'},{key:'b',title:'Item',content:'B',thumb:'B'}];
 assert.doesNotMatch(render(Viewer,{slides,title:'Item',hideThumbs:true,onClose:noop,actions:null}),/class="strip"/);
});

test('item actions sit in the bottom bar, not the header',()=>{
 const {ItemViewer,Action}=require('./StylistUI.tsx');
 const React=require('react');
 const slides=[{key:'photo',title:'Item',content:'Photo',thumb:'Photo'}];
 const actions=React.createElement(Action,{icon:'pen',label:'Edit',onClick:noop});
 const markup=render(ItemViewer,{item:shirt,slides,onClose:noop,actions,below:'Item details'});
 const header=markup.slice(0,markup.indexOf('class="sw"'));
 assert.doesNotMatch(header,/item-header-icons|>Edit</);
 assert.match(markup.slice(markup.indexOf('class="sw"')),/class="acts".*>Edit</);
});

test('anything you type in opens as a full page with its button at the bottom; tap-only stays a sheet',()=>{
 const {NoteSheet,ReasonSheet}=require('./StylistForms.tsx');
 const note=render(NoteSheet,{value:'',onClose:noop,onSave:asyncNoop});
 assert.match(note,/class="fs"/);assert.match(note,/class="ft"><button class="btn"[^>]*>Save/);
 const hide=render(ReasonSheet,{kind:'outfit',keptLook:true,onClose:noop,onSubmit:asyncNoop});
 assert.match(hide,/class="fs"/);assert.match(hide,/Hiding it also removes the Keep/);
 const retire=render(ReasonSheet,{kind:'retire',onClose:noop,onSubmit:asyncNoop});
 assert.match(retire,/class="sh"/);assert.doesNotMatch(retire,/textarea/);
});

test('every tile caption has a fixed shape: name first, then New, Check or the heart',()=>{
 const {Caption}=require('./StylistUI.tsx');
 const m=render(Caption,{text:'Navy cords',kept:true,fresh:true,check:true});
 assert.match(m,/^<span class="cap"><span>Navy cords<\/span>.*Check.*New.*aria-label="Kept"/);
});

test('outfit editor keeps a valid legacy cold outing and does not expose styling context',()=>{
 const {OutfitEditor}=require('./StylistForms.tsx');
 const variants=[{...scenario,id:'outdoor',name:'Cold, outdoors',weatherBand:'Cold',sortOrder:2},{...scenario,id:'hot',name:'Hot, outing',weatherBand:'Hot',sortOrder:3},{...scenario,id:'everyday',name:'Warm, everyday outing',weatherBand:'Cold',sortOrder:4}];
 const markup=render(OutfitEditor,{existing:{...outfit,scenarioId:'outdoor'},member:{id:'qa'},scenarios:variants,items,onClose:noop,onSaved:asyncNoop,trigger:asyncNoop});
 assert.doesNotMatch(markup,/Choose an active occasion|Styling context|Tap to remove|class="slot invalid"/);
 assert.match(markup,/class="ft"><button class="btn">Save/);
 assert.match(markup,/You can still save this outfit/);
});
test('missing occasion shows one field error, not per-item removal suggestions',()=>{
 const {OutfitEditor}=require('./StylistForms.tsx');
 const markup=render(OutfitEditor,{existing:outfit,member:{id:'qa'},scenarios:[],items,onClose:noop,onSaved:asyncNoop,trigger:asyncNoop});
 assert.equal((markup.match(/Choose an active occasion/g)||[]).length,1);
 assert.doesNotMatch(markup,/Tap to remove|class="slot invalid"/);
 assert.match(markup,/class="ft"><button class="btn" disabled="">Save/);
});
test('only a genuinely unavailable item gets an inline slot error',()=>{
 const {OutfitEditor}=require('./StylistForms.tsx');
 const markup=render(OutfitEditor,{existing:outfit,member:{id:'qa'},scenarios:[scenario],items:[shirt,{...pants,status:'Returned'}],onClose:noop,onSaved:asyncNoop,trigger:asyncNoop});
 assert.equal((markup.match(/class="slot invalid"/g)||[]).length,1);
 assert.match(markup,/Item is not confirmed as owned. Tap to replace/);
 assert.doesNotMatch(markup,/Choose an active occasion/);
 assert.match(markup,/class="ft"><button class="btn" disabled="">Save/);
});

test('viewer starts with cached-size previews and requests only the selected original',()=>{
 const {Photo}=require('./StylistUI.tsx');
 const slides=['a','b','c'].map(id=>({key:id,title:id,content:React.createElement(Photo,{id,alt:id,progressive:true}),thumb:React.createElement(Photo,{id,w:400})}));
 const markup=render(Viewer,{slides,title:'Outfit',onClose:noop,actions:null});
 assert.match(markup,/src="\/api\/media\/a\?w=400"/);
 assert.match(markup,/src="\/api\/media\/a"/);
 assert.doesNotMatch(markup,/src="\/api\/media\/[bc]"/);
 assert.match(markup,/src="\/api\/media\/b\?w=400"/);
 assert.match(markup,/photo-full photo-undecoded/);
 assert.match(markup,/photo-preview photo-undecoded/);
 const css=readFileSync(new URL('../app/globals.css',import.meta.url),'utf8');
 assert.match(css,/img\.photo-undecoded\{opacity:0;pointer-events:none\}/);
 assert.match(css,/photo-stage\[data-ready="true"\]>.photo-preview\{visibility:hidden\}/);
});

test('a selected item in any picker gets the same ring on the tile edge (Dec 26)',()=>{
 const css=readFileSync(new URL('../app/globals.css',import.meta.url),'utf8');
 assert.match(css,/\.stylist \.pc\{outline:2px solid transparent;outline-offset:2px\}/);
 assert.match(css,/\.stylist \.rph \.rtile\{outline-offset:2px\}/); // outside the tile, so the ring shows in dark mode
 assert.match(css,/\.stylist \.pc\.on\{outline-color:var\(--ink\)\}/);
 assert.match(css,/\.stylist \.rph \.rtile\.on\{outline-color:var\(--ink\)\}/);
 const add=readFileSync(new URL('./AddOutfits.tsx',import.meta.url),'utf8'),edit=readFileSync(new URL('./StylistForms.tsx',import.meta.url),'utf8');
 assert.match(add,/className=\{'pc'\+\([^)]*\?' on':''\)\} aria-pressed=/);
 assert.match(edit,/className=\{'pc'\+\(edges\.some\([^}]*\?' on':''\)\} aria-pressed=/);
});

test('Dec 27: Settings lists Inspirations as the taste bar with no stylist switches, and Add outfits names the bar',()=>{
 const {SettingsModal}=require('./SettingsModal.tsx');
 const member={id:'qa',userKey:'qa',displayName:'QA',isActive:true,defaultCurrency:'USD',repeatCapOverall:5,repeatExemptCats:['Shoes'],tryonMode:'ai',homeLocation:'',sizes:[],brands:[],budgetRules:[],referenceMedia:[],stylist:{preferUnused:true,suggestToBuy:false}};
 const insp=[{id:'i1',scenarioIds:['sc'],note:'Navy shirt, khaki pants; casual',mediaId:'m1',createdAt:'2026-12-26'},{id:'i2',scenarioIds:[],note:'Any day look',mediaId:'m2',createdAt:'2026-12-25'}];
 const settings=render(SettingsModal,{inspirations:insp,authEmail:'qa@example.com',members:[member],activeMember:member,scenarios:[scenario],onSelectMember:noop,onClose:noop,onRefresh:asyncNoop,onSignOut:noop});
 assert.match(settings,/Inspirations<small>2 photos · with kept outfits, your taste bar/);
 assert.doesNotMatch(settings,/How the stylist picks|Suggest items to buy|Use unused items first/);
 const {AddOutfits}=require('./AddOutfits.tsx');
 const page=render(AddOutfits,{inspirations:insp,member,scenarios:[scenario],items,outfits:[],initialAnchor:shirt,onClose:noop,trigger:asyncNoop,triggerBuild:asyncNoop,onSaved:noop});
 assert.match(page,/Building around your shirt\. Matching your 2 inspirations\. Items to buy only if what you own falls short\./);
});

test('Dec 26: a big photo in a sheet fits whole (one grid cell the size of the box)',()=>{
 const css=readFileSync(new URL('../app/globals.css',import.meta.url),'utf8');
 assert.match(css,/\.gphv\{[^}]*grid-template:100%\/100%/);
 assert.match(css,/\.gphv img\{[^}]*object-fit:contain/);
});

test('Dec 27: an open item row has no Done link (it closes like every row), and Return closes a text row',()=>{
 const src=readFileSync(new URL('./StylistForms.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(src,/className="quiet dn"/);
 assert.match(src,/enterKeyHint="done" onKeyDown=\{e=>\{if\(e\.key==='Enter'\)\{e\.preventDefault\(\);setOpen\(null\)\}\}\}/);
});
