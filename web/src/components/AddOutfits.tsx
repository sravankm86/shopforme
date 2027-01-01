'use client';
import {isToBuyState} from '../lib/item-state';
/** Dec 25 (his words "Build them"): Add outfits. Generate and Put one together on one page.
 *  Six tiles fill the screen (Inspiration, Top, Bottom, Layer, Shoes, Extras), a words box sits at the bottom
 *  with Inspire, Items, For and Weather, and one button: Generate N while any tile is left to the stylist,
 *  Save once every tile is set. Nothing is drawn over a photo; tap a tile to change it. */
import {useEffect,useMemo,useRef,useState} from 'react';
import {Icon,type IconName} from './StylistIcons';
import {Chip,FieldMessage,Overlay,Photo,Price,itemLabel,itemMedia,itemText,matchText,request,shopVisible,wardrobeVisible} from './StylistUI';
import {groupOccasions} from './occasion-groups';
import type {GenerationTarget,GenerationWeather} from './generation-plan';
import type {InspirationRecord,ItemRecord,MemberRecord,OutfitRecord,ScenarioRecord} from './types';
import {OPTIONAL,SLOTS,allowedWeather,applyParsed,buildPlan,canSave,defaultSlots,intentLine,keptIds,nextOpenSlot,openSlots,parseWords,saveScenarioId,setSlot,sitOutLine,sitsOut,skipKinds,slotOf,slotsFromItems,tasteBar,wearSummary,type Parsed,type Slot,type SlotState,type Slots} from './add-outfits';
import {prefillWear,sanitizeWear,wearFromKinds} from '../lib/wear';

type Trigger=(job:string,extra?:Record<string,unknown>,quiet?:boolean)=>Promise<string>;
/** withoutIds / allowOnceId: the short sheet's "Make N more without the X" and "Allow the X once more" (Dec 30). */
export type BuildExtra={keepItemIds?:string[];skipKinds?:string[];wearKinds?:Record<string,unknown>;inspired?:boolean;withoutIds?:string[];allowOnceId?:string};
type LookPhoto={key:string;url:string;status:'reading'|'done'|'failed';look:string;owned:string[];file:File};
const MAX_PHOTOS=4;
const errorText=(e:unknown)=>e instanceof Error?e.message:'Something went wrong';

export function AddOutfits({inspirations=[],wearMemory,member,scenarios,items,outfits,initialAnchor,fromOutfit,initialOccasion='',initialWeather='',onClose,trigger,triggerBuild,onSaved}:{inspirations?:InspirationRecord[];wearMemory?:(ids:string[])=>Record<string,Record<string,string>>;member:MemberRecord;scenarios:ScenarioRecord[];items:ItemRecord[];outfits:OutfitRecord[];initialAnchor?:ItemRecord;fromOutfit?:OutfitRecord;initialOccasion?:string;initialWeather?:''|GenerationWeather;onClose:()=>void;trigger:Trigger;triggerBuild:(targets:GenerationTarget[],anchor?:ItemRecord,note?:string,autoTryon?:boolean,extra?:BuildExtra)=>Promise<unknown>;onSaved:(outfitId:string,toBuy:boolean)=>Promise<unknown>|void}){
 const map=useMemo(()=>new Map(items.map(i=>[i.id,i])),[items]);
 const owned=useMemo(()=>items.filter(wardrobeVisible),[items]);
 // Dec 24 (his words): to-buy items join only when he adds them, from the To buy group on the Items page.
 const toBuy=useMemo(()=>items.filter(shopVisible),[items]);
 const groups=useMemo(()=>groupOccasions(scenarios),[scenarios]);
 const fromItems=fromOutfit?fromOutfit.items.flatMap(e=>map.get(e.itemId)??[]):[];
 const [slots,setSlots]=useState<Slots>(()=>fromItems.length?slotsFromItems(fromItems):initialAnchor?setSlot(defaultSlots(),slotOf(initialAnchor),{m:'keep',id:initialAnchor.id}):defaultSlots());
 const touched=useRef(new Set<Slot>(!fromItems.length&&initialAnchor?[slotOf(initialAnchor)]:[]));
 const fromWords=useRef(new Set<Slot>()),fromPhotos=useRef(new Map<Slot,string>());
 const [words,setWords]=useState(''),[parsed,setParsed]=useState<Parsed|null>(null);
 const startOcc=fromOutfit?groups.find(g=>g.variants.some(v=>v.id===fromOutfit.scenarioId))?.id??initialOccasion:initialOccasion;
 const [occ,setOcc]=useState(startOcc),[occByUser,setOccByUser]=useState(!!startOcc);
 const [wx,setWx]=useState<''|GenerationWeather>(initialWeather),[wxByUser,setWxByUser]=useState(!!initialWeather);
 const [count,setCount]=useState(3),[countByUser,setCountByUser]=useState(false),[tryon,setTryon]=useState(true);
 const [photos,setPhotos]=useState<LookPhoto[]>([]);
 const [view,setView]=useState<'main'|'items'>('main'),[tab,setTab]=useState<Slot>('Top'),[query,setQuery]=useState('');
 const [sheet,setSheet]=useState<null|'for'|'weather'|'looks'|{photo:string}>(null);
 const [lit,setLit]=useState<string[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const fileRef=useRef<HTMLInputElement>(null);
 const urls=useRef<string[]>([]);
 useEffect(()=>()=>{for(const u of urls.current)URL.revokeObjectURL(u)},[]);
 // The glow on a tile that just filled lasts one pulse, then clears.
 useEffect(()=>{if(!lit.length)return;const l=lit;const t=setTimeout(()=>setLit(cur=>cur===l?[]:cur),1200);return()=>clearTimeout(t)},[lit]);

 const glow=(keys:string[])=>{if(keys.length)setLit(keys)};
 const userSet=(slot:Slot,next:SlotState)=>{touched.current.add(slot);fromWords.current.delete(slot);fromPhotos.current.delete(slot);const n=setSlot(slots,slot,next);setSlots(n);if(n[slot].m==='keep')glow([slot]);return n};

 // The words box: read it as he types. What the words set is undone when the words no longer say it; his own taps always win.
 const readWords=(text:string)=>{
  setWords(text);
  const p=parseWords(text,scenarios,owned);setParsed(p);
  const base={...slots};
  for(const k of fromWords.current)if(!touched.current.has(k))base[k]={m:'pick'};
  const r=applyParsed(base,p,touched.current);
  fromWords.current=new Set(SLOTS.map(([k])=>k).filter(k=>!touched.current.has(k)&&(JSON.stringify(r.slots[k])!==JSON.stringify(base[k])||!!p.keep[k]||p.out.includes(k))));
  setSlots(r.slots);
  glow(r.lit.filter(k=>JSON.stringify(slots[k])!==JSON.stringify(r.slots[k])));
  if(!occByUser)setOcc(p.occasionId??startOcc);
  if(!wxByUser)setWx(p.weather??initialWeather);
  if(!countByUser&&p.count)setCount(p.count);
 };

 // Inspire: each photo is read once for the look and for any of his own items in it.
 const addPhotos=async(files:FileList|null)=>{
  if(!files?.length)return;
  const room=MAX_PHOTOS-photos.length;
  const list=[...files].filter(f=>f.type.startsWith('image/')).slice(0,Math.max(0,room));
  if(!list.length){setError(room<=0?'Up to 4 photos.':'Choose a photo.');return}
  setError('');
  for(const file of list){
   const key=crypto.randomUUID();const url=URL.createObjectURL(file);urls.current.push(url);
   setPhotos(p=>[...p,{key,url,status:'reading',look:'',owned:[],file}]);
   const form=new FormData();form.set('file',file);form.set('userId',member.id);
   try{
    const res=await fetch('/api/outfits/inspire',{method:'POST',body:form});
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(data.error||'Could not read that photo.');
    const ownedIds:string[]=(data.owned??[]).filter((id:string)=>map.has(id));
    setPhotos(p=>p.map(x=>x.key===key?{...x,status:'done',look:String(data.look??''),owned:ownedIds}:x));
    const filled:Slot[]=[];
    setSlots(s=>{const n={...s};for(const id of ownedIds){const k=slotOf(map.get(id));if(touched.current.has(k)||n[k].m==='keep')continue;n[k]={m:'keep',id};fromPhotos.current.set(k,key);filled.push(k)}return n});
    glow(['Look',...filled]);
   }catch(e){
    setPhotos(p=>p.map(x=>x.key===key?{...x,status:'failed'}:x));
    setError(errorText(e));
   }
  }
 };
 const removePhoto=(key:string)=>{
  setPhotos(p=>p.filter(x=>x.key!==key));
  setSlots(s=>{const n={...s};for(const [k,pk] of fromPhotos.current)if(pk===key){n[k]={m:'pick'};fromPhotos.current.delete(k)}return n});
  setSheet(null);
 };

 // Dec 30 (his words): "occasion mismatch seems to be causing problems". A board item joins only the occasions it's
 // tagged for. One tagged only for others sits out, the board says so, and Add tags it in one tap.
 const [tagged,setTagged]=useState<Record<string,string[]>>({});
 const occScope=occ?groups.find(g=>g.id===occ||g.variants.some(v=>v.id===occ))?.variants.map(v=>v.id)??[occ]:null;
 const onBoard=keptIds(slots).flatMap(id=>map.get(id)??[]).map(i=>tagged[i.id]?{...i,scenarioIds:tagged[i.id]}:i);
 const off=sitsOut(onBoard,occScope);
 const kept=onBoard.filter(i=>!off.includes(i));
 const weather=allowedWeather(kept,wx);
 const anchor=kept[0];
 const n=count;
 const targets=buildPlan(scenarios,outfits,occ,weather,n,anchor);
 const open=openSlots(slots).length;
 const looks=photos.filter(p=>p.status!=='failed');
 const lookNotes=looks.filter(p=>p.look).map(p=>'Follow the look in this photo: '+p.look);
 const note=[words.trim(),...lookNotes].filter(Boolean).join('\n').slice(0,1000);
 const wearKinds=parsed?.wear??null;
 // Dec 26 (his words): "Don't display the images thumbnails when i type. Do it only when i add images." Words alone keep the
 // sketch intro, as in the prototype; the tile board shows once a photo or an item (or None) is set.
 const blank=!photos.length&&SLOTS.every(([k])=>slots[k].m==='pick');
 const reading=photos.some(p=>p.status==='reading');
 const occLabel=occ?groups.find(g=>g.id===occ||g.variants.some(v=>v.id===occ))?.label??'Any':'Any';
 const hasLook=looks.length>0;
 // Dec 27 (his model): the taste bar is his saved inspirations plus his kept outfits for these occasions.
 const bar=tasteBar({scenarioIds:occScope,inspirations,outfits,owned:id=>items.find(x=>x.id===id)?.state==='owned'});
 const intent=intentLine({saveLook:true,look:hasLook,kept:kept.map(i=>itemLabel(i)),open,canSave:canSave(slots),bar,occasion:occ?occLabel:''});

 // Dec 27 (his words): "Anything uploaded in inspirations should be stored even when is is uploaded as a part of generate
 // flow". On Generate each read look photo is saved to Inspirations with the note it already has (no second read),
 // tagged with this run's occasion, or untagged when For is Any. The same photo is kept once (the server checks).
 const saveLooks=()=>{for(const ph of looks){if(ph.status!=='done'||!ph.look)continue;const form=new FormData();form.set('file',ph.file);form.set('userId',member.id);form.set('scenarioIds',JSON.stringify(occScope??[]));form.set('note',ph.look);void fetch('/api/inspirations',{method:'POST',body:form}).catch(()=>undefined)}};
 const go=async(asIs=false)=>{
  if(busy)return;setBusy(true);setError('');
  try{
   if(open&&!asIs){
    if(!targets.length)throw new Error(!weather.length?'These items need different weather. Change Weather or an item.':'No occasion fits this weather. Change For or Weather.');
    saveLooks();
    await triggerBuild(targets,anchor,note,tryon,{keepItemIds:kept.filter(i=>i.id!==anchor?.id).map(i=>i.id),skipKinds:skipKinds(slots),...(wearKinds?{wearKinds}:{}),...(hasLook?{inspired:true}:{})});
    onClose();
   }else{
    if(!canSave(slots))throw new Error('Pick a top and a bottom to save this outfit, or leave one to the stylist.');
    const scenarioId=saveScenarioId(scenarios,occ,wx?[wx]:[],kept);
    if(!scenarioId)throw new Error('Add an occasion in Settings first.');
    const r=await request<{outfit:{id:string}}>('/api/outfits','POST',{userId:member.id,scenarioId,items:kept.map(i=>({itemId:i.id,role:i.layer==='Warm'?'warm':'base'}))});
    const id=r.outfit?.id;
    if(id&&tryon)await trigger('generate_tryon',{outfitId:id,wear:(()=>{const wi=kept.map(i=>({id:i.id,name:i.name,shortName:i.shortName,category:i.category,layer:i.layer,wearTraits:i.wearTraits}));const fromWords=wearFromKinds(wi,wearKinds);return sanitizeWear(prefillWear(fromWords,wearMemory?.(kept.map(i=>i.id))??{},kept.map(i=>i.id)),wi)})()},true);
    if(id)await onSaved(id,kept.some(i=>isToBuyState(i.state)));
    onClose();
   }
  }catch(e){setError(errorText(e))}finally{setBusy(false)}
 };

 const openItems=(slot:Slot)=>{setTab(slot);setQuery('');setView('items')};
 const tile=(slot:Slot,label:string)=>{
  const x=slots[slot];const it=x.m==='keep'?map.get(x.id):undefined;
  const cls='gtile'+(it?'':x.m==='out'?' gnone':' gph')+(lit.includes(slot)?' lit':'');
  return <button key={slot} className={cls} onClick={()=>openItems(slot)} aria-label={label+': '+(it?itemLabel(it):x.m==='out'?'none':'stylist picks')}>
   <span className="gim">{it?<Photo id={itemMedia(it)} w={400} alt=""/>:x.m==='out'?<span className="gin"><Icon name="x" size={18}/>None</span>:<span className="gin"><Icon name="spark" size={18}/>Stylist picks</span>}</span>
   <small>{it?itemLabel(it):label}</small></button>;
 };
 const lookTile=looks.length
  ?<button className={'gtile'+(lit.includes('Look')?' lit':'')} onClick={()=>setSheet(looks.length>1?'looks':{photo:looks[0].key})} aria-label={'Looks you like: '+looks.length}><span className="gim" style={{position:'relative'}}><img src={looks[0].url} alt=""/>{reading&&<span className="scan"/>}</span><small>{looks.length>1?'Looks · '+looks.length:'Look'}</small></button>
  :<button className="gtile gph" onClick={()=>fileRef.current?.click()} aria-label="Add a look you like"><span className="gim"><span className="gin"><Icon name="image" size={18}/>A look you like</span></span><small>Inspiration</small></button>;

 // Dec 26 (his pick "Prototype 1 + 2"): the page reads what he gave it and says what the stylist will do, in one line.
 // Save as is shows once a top and a bottom are set; kinds still left to the stylist are left out.
 const ruleLine=<div className="secs gline grule gint"><span>{intent.text}</span>{intent.saveAsIs&&<button className="chip xs gsa" disabled={busy||reading} onClick={()=>void go(true)}><Icon name="check" size={13} width={2}/>Save as is</button>}</div>;
 const addTag=async()=>{const g=groups.find(x=>x.id===occ||x.variants.some(v=>v.id===occ));if(!g)return;setError('');
  try{for(const i of off){const ids=[...new Set([...i.scenarioIds,...g.variants.filter(v=>g.variants.length===1||i.weatherMode==='All'||v.weatherBand==='Both'||v.weatherBand===i.weatherMode).map(v=>v.id)])];await request('/api/items/'+i.id,'PATCH',{scenarioIds:ids});setTagged(t=>({...t,[i.id]:ids}))}}catch(e){setError(errorText(e))}};
 const warnLine=off.length>0&&<div className="secs gline gint gwarn"><span>{sitOutLine(off.map(i=>itemLabel(i)),occLabel)}</span><button className="chip xs gsa" disabled={busy} onClick={()=>void addTag()}><Icon name="plus" size={13} width={2}/>Add {occLabel}</button></div>;
 const worn=wearSummary(wearKinds);
 const label=(a:string,icon:IconName,text:string,onClick:()=>void,aria?:string)=><span className="lb on" key={a}><button className="ib" onClick={onClick} aria-label={aria??text}><Icon name={icon} size={21}/></button>{text}</span>;

 if(view==='items'){
  const x=slots[tab];
  const pool=owned.filter(i=>slotOf(i)===tab&&matchText(itemText(i),query));
  const buy=toBuy.filter(i=>slotOf(i)===tab&&matchText(itemText(i),query));
  const cell=(i:ItemRecord)=><div className="cell" key={i.id}><button className={'pc'+(x.m==='keep'&&x.id===i.id?' on':'')} aria-pressed={x.m==='keep'&&x.id===i.id} aria-label={itemLabel(i)+(isToBuyState(i.state)?', to buy':'')} onClick={()=>{const n=userSet(tab,{m:'keep',id:i.id});const nx=n[tab].m==='keep'?nextOpenSlot(n,tab):undefined;if(nx){setTab(nx);setQuery('')}}}><Photo id={itemMedia(i)} w={400}/></button><span className="cap"><span>{itemLabel(i)}</span></span>{isToBuyState(i.state)&&<span className="cap"><span className="wn"><Price item={i}/></span></span>}</div>;
  return <Overlay full title="Items" onClose={onClose} onBack={()=>setView('main')} footer={<button className="btn" onClick={()=>setView('main')}>Done</button>}>
   <div className="wrap" style={{margin:'2px 0 12px'}} role="tablist">{SLOTS.map(([k,l])=><Chip key={k} on={tab===k} onClick={()=>{setTab(k);setQuery('')}}>{slots[k].m==='keep'&&<Icon name="check" size={14} width={2}/>}{l}</Chip>)}</div>
   <div className="wrap" style={{marginBottom:12}}><Chip on={x.m==='pick'} onClick={()=>userSet(tab,{m:'pick'})}><Icon name="spark" size={16}/>Stylist picks</Chip>{OPTIONAL.has(tab)&&<Chip on={x.m==='out'} onClick={()=>userSet(tab,{m:'out'})}><Icon name="x" size={16}/>None</Chip>}</div>
   {pool.length+buy.length>8&&<input className="inp" style={{marginBottom:12}} placeholder="Search items" value={query} onChange={e=>setQuery(e.target.value)}/>}
   {buy.length>0&&<div className="lbl" style={{marginTop:0}}>You own</div>}
   <div className="g4">{pool.map(cell)}</div>
   {!pool.length&&<FieldMessage>{query?'No items match.':'No '+(SLOTS.find(s=>s[0]===tab)?.[1]??'').toLowerCase()+' items yet.'}</FieldMessage>}
   {buy.length>0&&<><div className="lbl">To buy</div><div className="g4">{buy.map(cell)}</div></>}
  </Overlay>;
 }

 const photoSheet=sheet&&typeof sheet==='object'?photos.find(p=>p.key===sheet.photo):undefined;
 return <>
  <Overlay full title="Add outfits" onClose={onClose}>
   <div className="gwrap lay-board">
    <div className="gstage">{blank?<SketchIntro/>:<div className="gboard">{lookTile}{SLOTS.map(([k,l])=>tile(k,l))}</div>}</div>
    <div className="gctl"><div className="stp sm" role="group" aria-label="How many outfits to generate"><button onClick={()=>{setCountByUser(true);setCount(c=>Math.max(1,c-1))}} aria-label="Fewer" disabled={count<=1}><Icon name="minus" size={16} width={2}/></button><b>{n}</b><button onClick={()=>{setCountByUser(true);setCount(c=>Math.min(5,c+1))}} aria-label="More" disabled={count>=5}><Icon name="plus" size={16} width={2}/></button></div><span className="gctl-l">{n===1?'outfit':'outfits'}</span><label className="gtry">Try on<input type="checkbox" role="switch" className="sw2" checked={tryon} onChange={e=>setTryon(e.target.checked)} aria-label="Try on each outfit"/></label></div>
    {worn&&<div className="secs gline"><Icon name="spark" size={13}/><span>Worn: {worn}</span></div>}
    {ruleLine}{warnLine}
    {error&&<FieldMessage>{error}</FieldMessage>}
    <div className="cmp gcmp">
     <textarea value={words} onChange={e=>readWords(e.target.value)} placeholder="Describe it, like “dressy, shirt untucked”" maxLength={600} aria-label="Describe the outfit" autoComplete="off"/>
     <div className="crow">
      {label('inspire','image','Inspire',()=>fileRef.current?.click(),'Inspire: add a photo of a look you like')}
      {label('items','hanger','Items',()=>openItems(openSlots(slots)[0]??'Top'))}
      {label('for','calendar',occLabel,()=>setSheet('for'),'For: '+occLabel)}
      {label('wx',wx==='Cold'?'snow':'sun',wx||'Any',()=>setSheet('weather'),'Weather: '+(wx||'Any'))}
      <button className="send gpill" disabled={busy||reading} aria-busy={busy} onClick={()=>void go()}>{open?<><Icon name="spark" size={16}/>Generate {n}</>:<><Icon name="check" size={16} width={2}/>Save</>}</button>
     </div>
    </div>
    <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={e=>{void addPhotos(e.target.files);e.target.value=''}}/>
   </div>
  </Overlay>
  {sheet==='for'&&<Overlay title="For" onClose={()=>setSheet(null)}><div className="wrap" style={{paddingBottom:8}}>{[{id:'',label:'Any'},...groups].map(g=><Chip key={g.id||'any'} on={occ===g.id} onClick={()=>{setOcc(g.id);setOccByUser(!!g.id);setSheet(null)}}>{g.label}</Chip>)}</div></Overlay>}
  {sheet==='weather'&&<Overlay title="Weather" onClose={()=>setSheet(null)}><div className="wrap" style={{paddingBottom:8}}>{([['','Any'],['Hot','Hot'],['Cold','Cold']] as const).map(([v,t])=><Chip key={t} on={wx===v} onClick={()=>{setWx(v);setWxByUser(!!v);setSheet(null)}}>{v&&<Icon name={v==='Hot'?'sun':'snow'} size={15}/>}{t}</Chip>)}</div></Overlay>}
  {sheet==='looks'&&<Overlay title="Looks you like" onClose={()=>setSheet(null)}><div className="glsh">{looks.map(p=><div className="gtile" key={p.key}><span className="gim" style={{position:'relative'}}><img src={p.url} alt="A look you like"/>{p.status==='reading'&&<span className="scan"/>}</span><button className="chip xs gsave" onClick={()=>removePhoto(p.key)}>Remove</button></div>)}</div><div className="btns" style={{paddingBottom:6}}><button className="btn ghost" disabled={photos.length>=MAX_PHOTOS} onClick={()=>{setSheet(null);fileRef.current?.click()}}><Icon name="image" size={18}/>Add a photo</button></div></Overlay>}
  {photoSheet&&<Overlay title="A look you like" onClose={()=>setSheet(null)}><div className="gphv"><img src={photoSheet.url} alt=""/></div><div className="btns" style={{paddingBottom:6}}><button className="btn ghost" onClick={()=>removePhoto(photoSheet.key)}>Remove photo</button>{photos.length<MAX_PHOTOS&&<button className="btn ghost" onClick={()=>{setSheet(null);fileRef.current?.click()}}><Icon name="image" size={18}/>Add a photo</button>}</div></Overlay>}
 </>;
}

/** Dec 25 (his picks "fun pencil sketches of clothes. I don't want actual clothes" and "Keep them"):
 *  three hand-drawn scenes, one at a time, each drawing itself. 9s loop; still pictures with reduced motion. */
function SketchIntro(){
 return <div className="gdemo2" aria-label="How it works: add a look you like, pick any items, and the stylist does the rest" dangerouslySetInnerHTML={{__html:SKETCH_HTML}}/>;
}
const sk=(d:string,cls='')=>`<path d="${d}" pathLength="1" class="dr ${cls}"/><path d="${d}" pathLength="1" class="dr gh ${cls}" transform="translate(1.6 1.1)"/>`;
const star=(x:number,y:number,r:number,c='')=>`<path class="tw ${c}" d="M${x} ${y-r}c${r*.15} ${r*.6} ${r*.4} ${r*.85} ${r} ${r}c${-r*.6} ${r*.15} ${-r*.85} ${r*.4} ${-r} ${r}c${-r*.15} ${-r*.6} ${-r*.4} ${-r*.85} ${-r} ${-r}c${r*.6} ${-r*.15} ${r*.85} ${-r*.4} ${r} ${-r}z"/>`;
const svg=(body:string)=>`<svg viewBox="0 0 220 170" class="skv" aria-hidden="true"><g filter="url(#pencil)">${body}</g></svg>`;
const S1=svg(`<g transform="rotate(-6 110 85)"><path class="fillA" d="M62 30h96v86H62z"/>${sk('M50 18h120a6 6 0 0 1 6 6v118a6 6 0 0 1-6 6H50a6 6 0 0 1-6-6V24a6 6 0 0 1 6-6z')}${sk('M62 30h96v86H62z')}${sk('M110 42c0-7 9-7 9 0c0 4-9 6-9 11')}${sk('M110 53L84 67h52z')}${sk('M92 67l-9 10 7 6 5-4v30h30V79l5 4 7-6-9-10')}${sk('M104 67q6 8 12 0')}</g>${sk('M162 118h38a5 5 0 0 1 5 5v24a5 5 0 0 1-5 5h-38a5 5 0 0 1-5-5v-24a5 5 0 0 1 5-5z')}${sk('M170 118l4-7h14l4 7')}${sk('M181 136m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0')}${star(206,104,7)}`);
const S2=svg(`<path class="fillB" d="M34 56l22-12q11 9 22 0l22 12-9 18-9-5v56H52V69l-9 5z"/>${sk('M34 56l22-12q11 9 22 0l22 12-9 18-9-5v56H52V69l-9 5z')}${sk('M62 46q5 6 10 0')}${sk('M128 40h50l7 88h-22l-9-58-9 58h-23z')}${sk('M128 50h51')}${sk('M152 40v10')}${sk('M76 18m-12 0a12 12 0 1 0 24 0a12 12 0 1 0-24 0','tk')}${sk('M70 18l4 5 9-10','tk')}${sk('M182 18m-12 0a12 12 0 1 0 24 0a12 12 0 1 0-24 0','tk2')}${sk('M176 18l4 5 9-10','tk2')}`);
const S3=svg(`<path class="fillC" d="M28 132c0-16 12-22 28-22h12c11 0 25 11 41 15 11 3 11 18-2 18H38c-7 0-10-4-10-11z"/>${sk('M28 132c0-16 12-22 28-22h12c11 0 25 11 41 15 11 3 11 18-2 18H38c-7 0-10-4-10-11z')}${sk('M28 136h90')}${sk('M58 112l6 9M68 112l6 10M78 115l5 10')}<path class="fillD" d="M156 70l-30-18v36zM156 70l30-18v36z"/>${sk('M156 70l-30-18v36z')}${sk('M156 70l30-18v36z')}${sk('M156 70m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0')}${sk('M136 62l8 4M136 78l8-4M176 62l-8 4M176 78l-8-4')}${sk('M150 150l44-44','wd')}${star(200,100,9,'wd')}${star(104,52,10)}${star(70,82,6,'b')}${star(190,140,6,'c')}`);
const scene=(n:number,body:string,h:string,sub:string)=>`<div class="dsc s${n}">${body}<div class="dtx"><span class="dn">${n}</span><b>${h}</b><span>${sub}</span></div></div>`;
const SKETCH_HTML=`<svg width="0" height="0" style="position:absolute"><filter id="pencil"><feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="2.2"/></filter></svg>${scene(1,S1,'Add a look you like','Snap one or pick a photo with Inspire')}${scene(2,S2,'Pick what you want in it','Tap Items. Keep a shirt, the pants, anything')}${scene(3,S3,'The stylist does the rest','It fills the empty spots. Tap Generate')}<div class="ddots"><i></i><i></i><i></i></div>`;
