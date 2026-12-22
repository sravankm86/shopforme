'use client';
import { useEffect,useRef,useState,type ReactNode } from 'react';
import { Icon } from './StylistIcons';
import { CardDrawing,Chip,FieldMessage,Overlay,Photo,SafeImage,itemLabel,itemMedia,itemText,matchText,request,sortedMedia,wardrobeVisible } from './StylistUI';
import { uploadMediaFile } from './format';
import { groupOccasions,occasionGroup,occasionGroupId,resolveOccasion,groupedWeather,occasionContext } from './occasion-groups';
import {anchorWeather,generationPlan,type GenerationWeather,type GenerationTarget} from './generation-plan';
import { GARMENT_CATEGORIES,GARMENT_LAYERS,REJECTION_REASONS,type ActivityRecord,type ItemRecord,type MemberRecord,type OutfitRecord,type OutfitEdge,type ScenarioRecord,type ItemStage,type PieceStatus } from './types';
import { manualOutfitPieceIssue,manualOutfitPieceWarnings } from '../lib/manual-outfit-validation';
import { autoOutfitName,itemsChanged,nameFollowsItems } from '../lib/outfit-name';
import { POSE_GROUP,sanitizeWear,wearGroups,wearLines,type WearChoice,type WearItem } from '../lib/wear';

export type Trigger=(job:string,extra?:Record<string,unknown>,quiet?:boolean)=>Promise<string>;
const statuses:PieceStatus[]=['Unconfirmed','Kept','Return started','Returned','Worn out','Outgrown','Passed on','Out of style'];
export const retireReasons:PieceStatus[]=['Outgrown','Worn out','Returned','Passed on','Out of style'];
const fixes=['Face changed','Color','Print','Fit','Item missing','Item added','Other'];
const toggle=(values:string[],value:string)=>values.includes(value)?values.filter(x=>x!==value):[...values,value];
/** Cost shown before you spend: one try-on photo costs 1¢ (Meta Muse Image 2), two when a warm layer is tried on too. */
export const TRYON_CENTS=1;
const errorText=(e:unknown)=>e instanceof Error?e.message:'Something went wrong';
function useSubmit(onClose:()=>void){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const run=async(fn:()=>Promise<unknown>,close=true)=>{if(busy)return;setBusy(true);setError('');try{await fn();if(close)onClose()}catch(e){setError(errorText(e))}finally{setBusy(false)}};
 return {busy,error,run,setError};
}
function Err({text}:{text:string}){return <FieldMessage>{text}</FieldMessage>}
function Choices({values,selected,onClick,locked}:{values:{value:string;label:ReactNode}[];selected:string[];onClick:(v:string)=>void;locked?:string}){return <div className="wrap">{values.map(v=><Chip key={v.value} on={selected.includes(v.value)} disabled={!!locked&&v.value!==locked} onClick={()=>{if(!locked)onClick(v.value)}}>{v.label}</Chip>)}</div>}
const opts=(values:string[])=>values.map(value=>({value,label:value}));
export function occasionWeather(scenarios:ScenarioRecord[],id:string){return groupedWeather(scenarios,id)}
const scOpts=(scenarios:ScenarioRecord[])=>groupOccasions(scenarios).map(g=>({value:g.id,label:g.label}));
export function ReasonSheet({kind,onClose,onSubmit,uses=0,kept=0,keptLook=false}:{kind:'outfit'|'item'|'retire';onClose:()=>void;onSubmit:(reasons:string[],note:string)=>Promise<unknown>;uses?:number;kept?:number;keptLook?:boolean}){
 const [reasons,setReasons]=useState<string[]>([]),[note,setNote]=useState('');const {busy,error,run}=useSubmit(onClose);
 const retire=kind==='retire';
 const go=<button className={'btn'+(retire?' red':'')} disabled={busy||(retire&&!reasons.length)} onClick={()=>run(()=>onSubmit(reasons,note))}>{retire?'Retire':'Hide'}</button>;
 if(retire)return <Overlay title="Retire item" onClose={onClose}><div className="lbl">Why retire it</div><Choices values={opts(retireReasons)} selected={reasons} onClick={v=>setReasons([v])}/>{uses>0&&<div className="warn"><Icon name="looks"/><span>Removes {uses} outfit{uses!==1?'s':''}{kept?', '+kept+' of them kept':''}.</span></div>}<Err text={error}/><div className="btns">{go}</div></Overlay>;
 return <Overlay full title={'Hide this '+kind} onClose={onClose} footer={go}>
 {keptLook&&<div className="sub">This outfit is kept. Hiding it also removes the Keep.</div>}
 <div className="lbl" style={{marginTop:0}}>Why</div><Choices values={opts(REJECTION_REASONS)} selected={reasons} onClick={v=>setReasons(toggle(reasons,v))}/>
 <div className="lbl">Note</div><textarea className="inp" value={note} onChange={e=>setNote(e.target.value)} placeholder={kind==='item'?'Anything else, e.g. too pricey for how often it would be worn':'Anything else, e.g. too formal for a playdate'} aria-label="Reason note" maxLength={1000}/>
 <Err text={error}/></Overlay>
}
export function NoteSheet({value,onClose,onSave}:{value:string;onClose:()=>void;onSave:(note:string)=>Promise<unknown>}){
 const [note,setNote]=useState(value);const {busy,error,run}=useSubmit(onClose);
 return <Overlay full title="Note for the stylist" onClose={onClose} footer={<button className="btn" disabled={busy} onClick={()=>run(()=>onSave(note))}>Save</button>}><textarea className="inp" autoFocus style={{height:140}} aria-label="Note" placeholder="What should the stylist know?" value={note} maxLength={1000} onChange={e=>setNote(e.target.value)}/><Err text={error}/></Overlay>
}
/** Dec 22: "How it's worn" rows, the same on New try-on and Edit outfit. Only rows that fit an item show. */
export function WearRows({items,warmIds,hasLayer,wear,setWear}:{items:ItemRecord[];warmIds:string[];hasLayer:boolean;wear:WearChoice;setWear:(f:(w:WearChoice)=>WearChoice)=>void}){
 const wItems:WearItem[]=items.map(i=>({id:i.id,name:i.name,shortName:i.shortName,category:i.category,layer:i.layer,wearTraits:i.wearTraits}));
 const pick=(scope:'pose'|'item',id:string,key:string,v:string)=>setWear(w=>{const next:WearChoice=JSON.parse(JSON.stringify(w));if(scope==='pose'){const cur=next.pose?.Arms;next.pose=cur===v?{}:{Arms:v}}else{const items=next.items??(next.items={});const row=items[id]??(items[id]={});const k=key as keyof typeof row;if(row[k]===v)delete row[k];else row[k]=v;if(!Object.keys(row).length)delete items[id]}return next});
 const row=(id:string,key:string,label:string,options:string[],value:string|undefined,scope:'pose'|'item')=><div className="wg" key={key}><span className="wl">{label}</span><div className="wrap">{options.map(o=><button key={o} type="button" className={'chip'+(value===o?' on':'')} aria-pressed={value===o} onClick={()=>pick(scope,id,key,o)}>{o}</button>)}</div></div>;
 return <><div className="lbl">How it&apos;s worn</div><div className="sub" style={{margin:'-4px 0 8px'}}>Leave a row blank and the stylist picks. Saved with this outfit.</div>
  <div className="wrow"><span className="wth pose"><Icon name="hanger" size={20}/></span><div className="wb"><b>Pose</b>{row('',POSE_GROUP.key,POSE_GROUP.label,POSE_GROUP.options,wear.pose?.Arms,'pose')}</div></div>
  {items.map(i=>{const gs=wearGroups(wItems.find(w=>w.id===i.id)!);if(!gs.length)return null;const isL=warmIds.includes(i.id);return <div className="wrow" key={i.id}><span className="wth"><Photo id={itemMedia(i)} w={400}/></span><div className="wb"><b>{itemLabel(i)}</b>{isL&&hasLayer&&<small>Only in the photo with the layer</small>}{gs.map(g=>row(i.id,g.key,g.label,g.options,wear.items?.[i.id]?.[g.key],'item'))}</div></div>})}</>;
}

/** Dec 22: redo one try-on photo or both, and say how each item is worn. Choices are saved with the outfit. */
export function TryonSheet({items=[],warmIds=[],photos=[],initialLayers,savedWear,hasLayer=false,onClose,onSubmit}:{items?:ItemRecord[];/** Items worn only in the photo with the layer. */warmIds?:string[];photos?:{id:string;layer:'Base'|'Warm'}[];initialLayers?:('Base'|'Warm')[];savedWear?:WearChoice|null;hasLayer?:boolean;onClose:()=>void;onSubmit:(note:string,tags:string[],layers:('Base'|'Warm')[]|undefined,wear:WearChoice)=>Promise<unknown>}){
 const two=photos.length>1;
 const [note,setNote]=useState(''),[tags,setTags]=useState<string[]>([]),[sel,setSel]=useState<('Base'|'Warm')[]>(()=>two?(initialLayers?.length?initialLayers:photos.map(p=>p.layer)):photos.map(p=>p.layer)),[wear,setWear]=useState<WearChoice>(()=>JSON.parse(JSON.stringify(savedWear??{})));const {busy,error,run}=useSubmit(onClose);
 const wItems:WearItem[]=items.map(i=>({id:i.id,name:i.name,shortName:i.shortName,category:i.category,layer:i.layer,wearTraits:i.wearTraits}));
 const photoCount=photos.length?(two?sel.length:1):(hasLayer?2:1);
 const told=(two?sel:photos.length?photos.map(p=>p.layer):(hasLayer?['Warm','Base'] as const:['Base'] as const)).slice().sort((a,b)=>a==='Warm'?-1:b==='Warm'?1:0).map(l=>{const lines=wearLines(wItems.filter(w=>l==='Warm'||!warmIds.includes(w.id)),wear,true);return <li key={l}><b>{hasLayer?(l==='Warm'?'With layer':'Base only'):'Try-on'}:</b> {lines.join(' ')||'The stylist decides how everything is worn.'}</li>});
 return <Overlay full title="New try-on" onClose={onClose} footer={<button className="btn" disabled={busy||(two&&!sel.length)} onClick={()=>run(()=>onSubmit(note,tags,two?sel:undefined,sanitizeWear(wear,wItems)))}><Icon name="spark" size={18}/>Try on · {photoCount*TRYON_CENTS}¢</button>}>
  {two&&<><div className="lbl" style={{marginTop:4}}>Photos to redo</div><div className="rph">{photos.map(p=>{const on=sel.includes(p.layer);return <div className="cell" key={p.id}><button type="button" className={'rtile'+(on?' on':'')} aria-pressed={on} aria-label={p.layer==='Warm'?'With layer':'Base only'} onClick={()=>setSel(s=>on?(s.length>1?s.filter(x=>x!==p.layer):s):[...s,p.layer])}><Photo id={p.id} w={400}/></button><div className="rcap">{on&&<Icon name="check" size={14} width={2.4}/>}<span>{p.layer==='Warm'?'With layer':'Base only'}</span></div></div>})}</div></>}
  <WearRows items={items} warmIds={warmIds} hasLayer={hasLayer} wear={wear} setWear={setWear}/>
  {photos.length>0&&<><div className="lbl">What was wrong</div><Choices values={opts(fixes)} selected={tags} onClick={v=>setTags(toggle(tags,v))}/></>}
  <div className="lbl">Note</div><textarea className="inp" value={note} placeholder="The shirt should be pale blue, not white" aria-label="Fix note" maxLength={2000} onChange={e=>setNote(e.target.value)}/>
  <details className="outfit-guidance"><summary>What the try-on is told</summary><ul>{told}</ul></details>
  <Err text={error}/></Overlay>
}
export function GenerateSheet({scenarios,items,initialAnchor,initialScenario='',initialWeather='All',onClose,trigger,triggerBuild}:{scenarios:ScenarioRecord[];items:ItemRecord[];initialAnchor?:ItemRecord;initialScenario?:string;initialWeather?:string;onClose:()=>void;trigger:Trigger;triggerBuild:(targets:GenerationTarget[],anchor?:ItemRecord,note?:string,autoTryon?:boolean)=>Promise<unknown>}){
 const initialBand=occasionWeather(scenarios,initialScenario);
 const [occasions,setOccasions]=useState<string[]>(initialScenario?[occasionGroupId(scenarios,initialScenario)]:[]),[weather,setWeather]=useState<GenerationWeather[]>(anchorWeather(initialAnchor).length===1?anchorWeather(initialAnchor):initialBand?[initialBand]:initialWeather==='Hot'||initialWeather==='Cold'?[initialWeather]:[]),[anchor,setAnchor]=useState(initialAnchor),[count,setCount]=useState(2),[autoTryon,setAutoTryon]=useState(true),[note,setNote]=useState(''),[picking,setPicking]=useState(false),[query,setQuery]=useState('');
 const {busy,error,run}=useSubmit(onClose);const watched=anchor?.stage==='watchlist';
 const groupBands=occasions.map(id=>occasionWeather(scenarios,id));
 const allowed=anchorWeather(anchor).filter(w=>!occasions.length||groupBands.some(b=>!b||b===w));
 const available=weather.filter(w=>allowed.includes(w));
 const targets=generationPlan(scenarios,occasions,available,watched?2:count,watched?undefined:anchor);
 const chooseOccasion=(id:string)=>{const next=watched?(occasions.includes(id)?[]:[id]):toggle(occasions,id);setOccasions(next);const bands=next.map(g=>occasionWeather(scenarios,g));if(bands.length&&bands.every(b=>b===bands[0])&&bands[0]&&anchorWeather(anchor).includes(bands[0]))setWeather([bands[0]])};
 const setItem=(i?:ItemRecord)=>{setAnchor(i);if(anchorWeather(i).length===1)setWeather(anchorWeather(i));setPicking(false)};
 const both=available.length===2;
 const n=watched?2:count;const cents=autoTryon?targets.reduce((a,t)=>a+t.count*(t.weather==='Cold'?2:1),0)*TRYON_CENTS:0;
 const go=<button className="btn" disabled={busy||!targets.length} onClick={()=>run(()=>watched?trigger('judge_watchlist',{itemId:anchor!.id,scenarioId:targets[0].scenarioId,autoTryon,batchId:crypto.randomUUID()},true):triggerBuild(targets,anchor,note.trim(),autoTryon))}><Icon name="spark" size={18}/>Generate{cents?' · '+cents+'¢':''}</button>;
 return <Overlay full title={picking?'Build around an item':'Generate'} onClose={picking?()=>setPicking(false):onClose} footer={picking?<button className="btn ghost" onClick={()=>setItem(undefined)}>Any item</button>:go}>
 {picking?<><input className="inp" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search items"/><div className="g4" style={{marginTop:12}}>{items.filter(i=>wardrobeVisible(i)&&i.stage==='owned'&&i.status==='Kept'&&matchText(itemText(i),query)).map(i=><div className="cell" key={i.id}><button className="pc" aria-label={itemLabel(i)} onClick={()=>setItem(i)}><Photo id={itemMedia(i)} w={400}/></button><span className="cap"><span>{itemLabel(i)}</span></span></div>)}</div></>:<>
 <div className="lbl" style={{marginTop:0}}>Occasion</div><Choices values={scOpts(scenarios)} selected={occasions} onClick={chooseOccasion}/>
 <div className="lbl">Weather</div><div className="wrap">{(['Hot','Cold'] as const).map(w=><Chip key={w} on={available.includes(w)} disabled={!allowed.includes(w)} onClick={()=>setWeather(old=>watched?[w]:old.includes(w)?old.filter(x=>x!==w):[...old,w])}><Icon name={w==='Hot'?'sun':'snow'} size={16}/>{w}</Chip>)}{!watched&&<Chip on={both} disabled={allowed.length<2} onClick={()=>setWeather(both?[]:['Hot','Cold'])}>Both</Chip>}</div>
 {occasions.length>0&&(!allowed.length||weather.length>0&&!available.length||available.length>0&&!targets.length)&&<FieldMessage>{!allowed.length?'This item and occasion have no matching weather. Change the occasion or item.':'Choose weather that matches the occasion and item.'}</FieldMessage>}
 <div className="lbl">Build around</div><button className="pick1" disabled={watched} onClick={()=>setPicking(true)}>{anchor?<span className="pc"><Photo id={itemMedia(anchor)} w={400}/></span>:<span className="pl"><Icon name="plus"/></span>}<span>{anchor?itemLabel(anchor):'Any item'}<small>{watched?'Watched item':anchor?'Tap to change':'Optional'}</small></span></button>
 <label className="lbl" htmlFor="outfit-count">How many</label>{watched?<div className="sld"><span className="sv2">2</span></div>:<div className="sld"><input id="outfit-count" type="range" min={1} max={5} step={1} value={count} onChange={e=>setCount(Number(e.target.value))} aria-label="How many outfits"/><span className="sv2">{n}</span></div>}
 

 <div className="tcard"><label className="th"><Icon name="spark" size={18}/><span>Try on each outfit<small>{TRYON_CENTS}¢ a photo, 2 with a warm layer</small></span><input type="checkbox" role="switch" className="sw2" checked={autoTryon} onChange={e=>setAutoTryon(e.target.checked)} aria-label="Try on each outfit"/></label></div>
 {!watched&&<><div className="lbl">Note</div><textarea className="inp" style={{height:64}} placeholder="Keep it dressy, no sneakers" value={note} onChange={e=>setNote(e.target.value)} maxLength={1000}/></>}<Err text={error}/></>}
 </Overlay>
}
export function FindSheet({member,scenarios,onClose,trigger}:{member:MemberRecord;scenarios:ScenarioRecord[];onClose:()=>void;trigger:Trigger}){
 const [category,setCategory]=useState(''),[occasion,setOccasion]=useState(''),[weather,setWeather]=useState(''),[budget,setBudget]=useState('any'),[brands,setBrands]=useState<string[]>([]),[note,setNote]=useState('');
 const {busy,error,run}=useSubmit(onClose);
 const lockedWeather=occasionWeather(scenarios,occasion);const effectiveWeather=lockedWeather??weather;const split=(occasionGroup(scenarios,occasion)?.variants.length??0)>1;const resolved=resolveOccasion(scenarios,occasion,effectiveWeather);
 const saved=[...new Set(member.brands.map(b=>String(b.name??b.brandName??b.brand??'')).filter(Boolean))];
 return <Overlay title="Find items" onClose={onClose}><label className="fld"><small>Category</small><select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Choose</option>{GARMENT_CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label>
 <div className="lbl">Occasion</div><Choices values={scOpts(scenarios)} selected={[occasion]} onClick={v=>{const next=occasion===v?'':v;setOccasion(next);const band=occasionWeather(scenarios,next);if(band)setWeather(band)}}/>
 <div className="lbl">Weather</div><Choices values={[{value:'Hot',label:<><Icon name="sun" size={16}/>Hot</>},{value:'Cold',label:<><Icon name="snow" size={16}/>Cold</>},...(split?[]:[{value:'All',label:'All weather'}])]} selected={[effectiveWeather]} locked={lockedWeather} onClick={v=>setWeather(weather===v?'':v)}/>

 {occasion&&!resolved&&<FieldMessage>Choose weather for this occasion.</FieldMessage>}
 <div className="lbl">Budget</div><Choices values={[25,50,100].map(n=>({value:String(n),label:'Up to $'+n})).concat([{value:'any',label:'Any'}])} selected={[budget]} onClick={setBudget}/>
 {saved.length>0&&<><div className="lbl">Brand</div><Choices values={opts(saved)} selected={brands} onClick={v=>setBrands(toggle(brands,v))}/></>}
 <textarea className="inp" style={{height:56,marginTop:12}} placeholder="Anything else: colors, fabric, other brands" value={note} maxLength={1000} onChange={e=>setNote(e.target.value)}/>
 <Err text={error}/><div className="btns"><button className="btn" disabled={busy||!category||!!occasion&&!resolved} onClick={()=>run(()=>trigger('discover_shopping',{category,scenarioId:resolved?.id,weatherMode:effectiveWeather||undefined,maxPriceCents:budget==='any'?null:Number(budget)*100,brands,note}))}><Icon name="spark" size={18}/>Find items</button></div></Overlay>
}
type Draft={name:string;shortName:string;productUrl:string;brandName:string;color:string;category:string;layer:string;sizeLabel:string;weatherMode:string;priceCents:string;originalPriceCents:string;currency:string;stage:ItemStage;status:PieceStatus;purchasedOn:string;orderRef:string;sku:string;scenarioIds:string[];notes:string};
function draftFrom(item:ItemRecord|undefined,stage:ItemStage,currency:string):Draft{return {name:item?.name??'',shortName:item?.shortName??'',productUrl:item?.productUrl??'',brandName:item?.brandName??'',color:item?.color??'',category:item?.category??'',layer:item?.layer??'',sizeLabel:item?.sizeLabel??'',weatherMode:item?.weatherMode??'All',priceCents:item?.priceCents==null?'':String(item.priceCents/100),originalPriceCents:item?.originalPriceCents==null?'':String(item.originalPriceCents/100),currency:item?.currency??currency,stage:item?.stage??stage,status:item?.status??'Kept',purchasedOn:item?.purchasedOn??'',orderRef:item?.orderRef??'',sku:item?.sku??'',scenarioIds:item?.scenarioIds??[],notes:item?.notes??''}}
function bodyFrom(d:Draft){return {...d,name:d.name.trim(),productUrl:d.productUrl.trim()||null,priceCents:d.priceCents.trim()?Math.round(Number(d.priceCents)*100):null,originalPriceCents:d.originalPriceCents.trim()?Math.round(Number(d.originalPriceCents)*100):null,purchasedOn:d.purchasedOn||null,orderRef:d.orderRef||null,sku:d.sku||null,layer:d.category==='Shoes'?'Shoes':d.layer}}
export function changedItemFields(d:Draft,item:ItemRecord){const before=bodyFrom(draftFrom(item,item.stage,item.currency));return Object.fromEntries(Object.entries(bodyFrom(d)).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(before[k as keyof typeof before])))}
const SYM:Record<string,string>={USD:'$',INR:'₹',EUR:'€',GBP:'£',CAD:'C$'};
const STAGE_LABEL:Record<string,string>={watchlist:'Watching',ordered:'Ordered',owned:'Owned',archived:'Archived'};
type RowKey='category'|'layer'|'weatherMode'|'sizeLabel'|'scenarioIds'|'brandName'|'color'|'shortName'|'notes'|'productUrl'|'price'|'purchasedOn'|'orderRef'|'sku'|'status';
const ROWS:{k:RowKey;label:string;sec:'About it'|'Details'|'Purchase';core?:boolean}[]=[
 {k:'category',label:'Category',sec:'About it',core:true},{k:'layer',label:'Layer',sec:'About it',core:true},{k:'weatherMode',label:'Weather',sec:'About it',core:true},{k:'sizeLabel',label:'Size',sec:'About it',core:true},{k:'scenarioIds',label:'Occasions',sec:'About it',core:true},
 {k:'brandName',label:'Brand',sec:'Details'},{k:'color',label:'Color',sec:'Details'},{k:'shortName',label:'Short name',sec:'Details'},{k:'notes',label:'Notes',sec:'Details'},
 {k:'productUrl',label:'Product link',sec:'Purchase'},{k:'price',label:'Price',sec:'Purchase'},{k:'purchasedOn',label:'Bought on',sec:'Purchase'},{k:'orderRef',label:'Order number',sec:'Purchase'},{k:'sku',label:'SKU',sec:'Purchase'},{k:'status',label:'Status',sec:'Purchase'}];
/** The item form is a page you check, not a form you fill in: one quiet row per field, tap a row to edit just that field. Every field of the item stays one tap away. */
export function ItemForm({item,stage,member,scenarios,onClose,onSaved,aiFields=[],clarification,confirm=false,initialText='',initialPhoto,question}:{item?:ItemRecord;stage:ItemStage;member:MemberRecord;scenarios:ScenarioRecord[];onClose:()=>void;onSaved:()=>Promise<unknown>;aiFields?:string[];clarification?:unknown;confirm?:boolean;initialText?:string;initialPhoto?:File;question?:{text:string}}){
 const [draft,setDraft]=useState(()=>({...draftFrom(item,stage,member.defaultCurrency),...(!item&&initialText?{productUrl:initialText.match(/https?:\/\/\S+/)?.[0]??'',notes:initialText.replace(/https?:\/\/\S+/,'').trim()}:{})})),[fixed,setFixed]=useState<string[]>([]),[photo,setPhoto]=useState<File|undefined>(initialPhoto),[gallery,setGallery]=useState(false),[media,setMedia]=useState(item?.media??[]),[createdId,setCreatedId]=useState(item?.id);
 const [open,setOpen]=useState<RowKey|null>(null),[shown,setShown]=useState<RowKey[]>([]);
 const [preview,setPreview]=useState('');useEffect(()=>{if(!photo){setPreview('');return}const url=URL.createObjectURL(photo);setPreview(url);return()=>URL.revokeObjectURL(url)},[photo]);
 const {busy,error,run,setError}=useSubmit(onClose);const [attempted,setAttempted]=useState(false);
 const edit=<K extends keyof Draft>(key:K,value:Draft[K])=>{setError('');setFixed(f=>[...f,key]);setDraft(d=>({...d,[key]:value,...(key==='category'&&value==='Shoes'?{layer:'Shoes'}:key==='category'&&d.layer==='Shoes'?{layer:'Base'}:{})}));if(key==='category')setFixed(f=>[...f,'layer'])};
 const ai=(k:string)=>aiFields.includes(k)&&!fixed.includes(k)?<span className="ai" aria-label="Filled by AI"><Icon name="spark" size={12}/></span>:null;
 const occasionGroups=groupOccasions(scenarios);
 const selectedGroups=occasionGroups.filter(g=>g.variants.some(v=>draft.scenarioIds.includes(v.id)));
 const sizes=[...new Set(member.sizes.map(r=>String(r.size??r.sizeLabel??r.value??'')).filter(Boolean))];
 const brands=[...new Set(member.brands.map(b=>String(b.name??b.brandName??b.brand??'')).filter(Boolean))];
 const money=(v:string)=>v.trim()?(SYM[draft.currency]??draft.currency+' ')+v.trim():'';
 const value=(k:RowKey):string=>{switch(k){
  case 'weatherMode':return draft.weatherMode==='All'?'All weather':draft.weatherMode;
  case 'scenarioIds':return selectedGroups.map(g=>g.label).join(', ');
  case 'productUrl':return draft.productUrl?draft.productUrl.replace(/^https?:\/\//,'').split('/')[0].replace(/^www\./,''):'';
  case 'price':return draft.priceCents.trim()?money(draft.priceCents)+(draft.originalPriceCents.trim()?' · was '+money(draft.originalPriceCents):''):'';
  case 'purchasedOn':return draft.purchasedOn?new Date(draft.purchasedOn+'T12:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'';
  case 'status':return STAGE_LABEL[draft.stage]+(draft.stage==='owned'&&draft.status?' · '+draft.status:'');
  default:return String(draft[k]??'');}};
 const has=(k:RowKey)=>k==='status'?draft.stage!==stage||draft.status!=='Kept':k==='price'?!!(draft.priceCents.trim()||draft.originalPriceCents.trim()):value(k).trim()!=='';
 const required=(k:RowKey)=>(k==='category'||k==='layer')&&!draft[k];
 const rowIssue=(k:RowKey)=>!attempted?'':required(k)?'Choose '+(k==='category'?'a category.':'a layer.'):k==='price'&&[draft.priceCents,draft.originalPriceCents].some(v=>v.trim()&&(!Number.isFinite(Number(v))||Number(v)<0))?'Enter a valid price.':k==='productUrl'&&draft.productUrl&&!/^https?:\/\//i.test(draft.productUrl)?'Enter a product link starting with https://.':'';
 const nameIssue=attempted&&!draft.name.trim()?'Enter a name.':'';
 const chips=(opts:{value:string;label:ReactNode}[],selected:string[],pick:(v:string)=>void,locked?:string)=><Choices values={opts} selected={selected} locked={locked} onClick={pick}/>;
 const text=(k:'sizeLabel'|'brandName'|'color'|'shortName'|'orderRef'|'sku'|'productUrl'|'purchasedOn',type='text',placeholder='')=><label className="fld"><small>{ROWS.find(r=>r.k===k)?.label}</small><input autoFocus type={type} value={draft[k]} placeholder={placeholder} autoComplete="off" onChange={e=>edit(k,e.target.value)}/></label>;
 const done=<button className="quiet dn" onClick={()=>setOpen(null)}>Done</button>;
 const editor=(k:RowKey):ReactNode=>{switch(k){
  case 'category':return chips(opts(GARMENT_CATEGORIES),[draft.category],v=>{edit('category',v);setOpen(null)});
  case 'layer':return chips(opts(GARMENT_LAYERS),[draft.layer],v=>{edit('layer',v);setOpen(null)},draft.category==='Shoes'?'Shoes':undefined);
  case 'weatherMode':return chips([{value:'All',label:'All weather'},{value:'Hot',label:<><Icon name="sun" size={16}/>Hot</>},{value:'Cold',label:<><Icon name="snow" size={16}/>Cold</>}],[draft.weatherMode],v=>{edit('weatherMode',v);setOpen(null)});
  case 'sizeLabel':return <>{text('sizeLabel')}{sizes.filter(x=>x!==draft.sizeLabel).length>0&&<div className="wrap sg">{sizes.filter(x=>x!==draft.sizeLabel).map(x=><Chip key={x} onClick={()=>{edit('sizeLabel',x);setOpen(null)}}>{x}</Chip>)}</div>}{done}</>;
  case 'brandName':return <>{text('brandName')}{brands.filter(x=>x!==draft.brandName).length>0&&<div className="wrap sg">{brands.filter(x=>x!==draft.brandName).slice(0,6).map(x=><Chip key={x} onClick={()=>{edit('brandName',x);setOpen(null)}}>{x}</Chip>)}</div>}{done}</>;
  case 'color':return <>{text('color')}{done}</>;
  case 'shortName':return <>{text('shortName','text','Shown under the photo')}{done}</>;
  case 'orderRef':return <>{text('orderRef')}{done}</>;
  case 'sku':return <>{text('sku')}{done}</>;
  case 'productUrl':return <>{text('productUrl','url','https://')}{done}</>;
  case 'purchasedOn':return <>{text('purchasedOn','date')}{done}</>;
  case 'notes':return <><label className="fld"><small>Notes</small><textarea autoFocus rows={3} value={draft.notes} placeholder="Fit, care, what it goes with" onChange={e=>edit('notes',e.target.value)}/></label>{done}</>;
  case 'price':return <><div className="g"><label className="fld"><small>Price</small><input autoFocus type="number" inputMode="decimal" min={0} step="0.01" value={draft.priceCents} onChange={e=>edit('priceCents',e.target.value)}/></label><label className="fld"><small>Was</small><input type="number" inputMode="decimal" min={0} step="0.01" value={draft.originalPriceCents} onChange={e=>edit('originalPriceCents',e.target.value)}/></label></div>{chips(opts([...new Set([draft.currency,'USD','INR','EUR','GBP','CAD'])]),[draft.currency],v=>edit('currency',v))}{done}</>;
  case 'status':return <><div className="lbl">Stage</div>{chips(Object.entries(STAGE_LABEL).map(([value,label])=>({value,label})),[draft.stage],v=>edit('stage',v as ItemStage))}{draft.stage==='owned'&&<><div className="lbl">Status</div>{chips(opts(statuses),[draft.status],v=>edit('status',v as PieceStatus))}</>}{done}</>;
  case 'scenarioIds':return <>{chips(scOpts(scenarios),selectedGroups.map(g=>g.id),v=>{const g=occasionGroup(scenarios,v);if(!g)return;const all=g.variants.map(x=>x.id);const on=all.some(id=>draft.scenarioIds.includes(id));edit('scenarioIds',on?draft.scenarioIds.filter(id=>!all.includes(id)):[...draft.scenarioIds,...g.variants.filter(x=>g.variants.length===1||draft.weatherMode==='All'||x.weatherBand==='Both'||x.weatherBand===draft.weatherMode).map(x=>x.id)])})}{selectedGroups.filter(g=>g.variants.length>1).map(g=><div key={g.id}><div className="lbl">{g.label} preferences</div>{chips(g.variants.map((v,i)=>({value:v.id,label:g.variants.filter(x=>x.weatherBand===v.weatherBand).length>1?v.weatherBand+' · '+occasionContext(v,i):v.weatherBand})),draft.scenarioIds,v=>edit('scenarioIds',toggle(draft.scenarioIds,v)))}</div>)}{done}</>;
 }};
 const aiKey=(k:RowKey)=>k==='price'?'priceCents':k==='status'?'stage':k;
 const row=(r:(typeof ROWS)[number])=>{const v=value(r.k),isOpen=open===r.k,miss=required(r.k),issue=rowIssue(r.k);return <div className={'frw'+(isOpen?' open':'')+(issue?' invalid':'')} key={r.k}><button className="rh" aria-expanded={isOpen} aria-invalid={issue?true:undefined} aria-describedby={issue?'item-'+r.k+'-issue':undefined} onClick={()=>setOpen(isOpen?null:r.k)}><span className="l">{r.label}{ai(aiKey(r.k))}</span><span className={'v'+(v?'':' e')+(miss?' need':'')}>{v||(miss?'Needed':'Add')}</span><Icon name="down" size={14} width={2}/></button>{issue&&<FieldMessage id={'item-'+r.k+'-issue'}>{issue}</FieldMessage>}{isOpen&&<div className="fed">{editor(r.k)}</div>}</div>};
 const visible=(r:(typeof ROWS)[number])=>r.core||has(r.k)||shown.includes(r.k);
 const hidden=ROWS.filter(r=>!visible(r));
 const ask=question?.text??(clarification!=null&&clarification!==false?(typeof clarification==='string'?clarification:Array.isArray(clarification)?clarification.join(' · '):'Check the item details.'):'');
 const save=()=>{setAttempted(true);setError('');if(!draft.name.trim()||!draft.category||!draft.layer||[draft.priceCents,draft.originalPriceCents].some(v=>v.trim()&&(!Number.isFinite(Number(v))||Number(v)<0))||draft.productUrl&&!/^https?:\/\//i.test(draft.productUrl))return;
  void run(async()=>{let id=createdId;if(id){const changes=item?changedItemFields(draft,item):bodyFrom(draft);if(Object.keys(changes).length)await request('/api/items/'+id,'PATCH',changes)}else{const result=await request<{item:{id:string}}>('/api/items','POST',{userId:member.id,...bodyFrom(draft)});id=result.item.id;setCreatedId(id)}if(photo){await uploadMediaFile(photo,'item',id,member.id,true);setPhoto(undefined)}await onSaved()})};
 const close=()=>{if(fixed.length||photo){if(!window.confirm('Discard unsaved changes?'))return}onClose()};
 return <><Overlay full title={item?(confirm?'Check this item':'Edit'):(stage==='watchlist'?'Watch an item':'Add an item')} onClose={close} save={save} disabled={busy} saveLabel={item?'Save':stage==='watchlist'?'Watch':'Save'}>
 <div className="ifm2">
 <div className="hero"><button className={'ph'+(!preview&&!media.length?' add':'')} aria-label={preview||media.length?'Photos':'Add a photo'} onClick={()=>setGallery(true)}>{preview?<SafeImage src={preview} alt="Photo"/>:media.length?<Photo id={sortedMedia(media)[0].id} w={800}/>:<><Icon name="camera" size={26}/><small>Add a photo</small></>}</button>
 <label className={'nm'+(attempted&&!draft.name.trim()?' invalid':'')}><small>Name{ai('name')}</small><input value={draft.name} placeholder="What is it?" autoComplete="off" aria-required aria-invalid={nameIssue?true:undefined} aria-describedby={nameIssue?'item-name-issue':undefined} onChange={e=>edit('name',e.target.value)}/>{nameIssue&&<FieldMessage id="item-name-issue">{nameIssue}</FieldMessage>}</label></div>
 {ask&&<div className="ask" role="note"><div className="q"><Icon name="spark" size={16}/><span>{ask}</span></div></div>}
 {(['About it','Details','Purchase'] as const).map(sec=>{const rs=ROWS.filter(r=>r.sec===sec&&visible(r));return rs.length?<div className="fsec" key={sec}><div className="sgrp">{sec}</div>{rs.map(row)}</div>:null})}
 {hidden.length>0&&<div className="fsec"><div className="sgrp">Add details</div><div className="wrap">{hidden.map(r=><Chip key={r.k} onClick={()=>{setShown(x=>[...x,r.k]);setOpen(r.k)}}><Icon name="plus" size={14} width={2}/>{r.label}</Chip>)}</div></div>}
 <Err text={error}/></div></Overlay>
 {gallery&&<Overlay title="Photos" onClose={()=>setGallery(false)}><div className="g4">{sortedMedia(media).map(m=><div key={m.id}><span className="pc"><Photo id={m.id} w={400}/></span>{m.isPrimary?<small>Main</small>:<button className="quiet" disabled={busy} onClick={()=>run(async()=>{await request('/api/media/'+m.id,'PATCH',{isPrimary:true});setMedia(prev=>prev.map(p=>({...p,isPrimary:p.id===m.id})));await onSaved()},false)}>Set main</button>}</div>)}</div><label className="btn ghost" style={{marginTop:12}}>Add photo<input type="file" accept="image/*" className="sr-only" onChange={e=>{const f=e.target.files?.[0];if(!f)return;if(createdId){void run(async()=>{const id=await uploadMediaFile(f,'item',createdId,member.id,media.length===0);setMedia(m=>[...m,{id,isPrimary:!m.length,isGenerated:false}]);await onSaved()},false)}else{setPhoto(f);setGallery(false)}}}/></label><Err text={error}/></Overlay>}</>
}
export function AddComposer({member,stage:defaultStage,scenarios,items,runs,onClose,onRefresh,onRetry}:{member:MemberRecord;stage:'owned'|'watchlist';scenarios:ScenarioRecord[];items:ItemRecord[];runs:ActivityRecord[];onClose:()=>void;onRefresh:()=>Promise<unknown>;onRetry:(run:ActivityRecord)=>Promise<string>}){
 const [stage,setStage]=useState(defaultStage),[text,setText]=useState(''),[photo,setPhoto]=useState<File>(),[preview,setPreview]=useState(''),[runId,setRunId]=useState(''),[manual,setManual]=useState(false);
 const cam=useRef<HTMLInputElement>(null),lib=useRef<HTMLInputElement>(null),uploaded=useRef<{file:File;id:string}|null>(null);const {busy,error,run,setError}=useSubmit(onClose);
 useEffect(()=>{if(!photo){setPreview('');return}const url=URL.createObjectURL(photo);setPreview(url);return()=>URL.revokeObjectURL(url)},[photo]);
 const task=runs.find(r=>r.id===runId);const result=task?.result??task?.payload?.result??(task?{itemId:task.itemId??undefined,aiFilledFields:task.aiFilledFields,needsClarification:task.needsClarification}:undefined);
 const completedItem=items.find(i=>i.id===(result?.itemId??task?.itemId));
 useEffect(()=>{if(!runId||completedItem||task?.status==='failed'||task?.status==='dismissed'||task?.status==='succeeded'||task?.status==='partial')return;const t=setInterval(()=>{void onRefresh()},2500);return()=>clearInterval(t)},[runId,completedItem,task?.status,onRefresh]);
 const start=()=>run(async()=>{const url=text.match(/https?:\/\/\S+/)?.[0];const note=url?text.replace(url,'').trim():text.trim();
 const photoMediaId=photo?(uploaded.current?.file===photo?uploaded.current.id:await uploadMediaFile(photo,'item',crypto.randomUUID(),member.id,true)):undefined;if(photo&&photoMediaId)uploaded.current={file:photo,id:photoMediaId};
 const r=await request<{runId:string}>('/api/intake','POST',{userId:member.id,stage,url,text:note||undefined,photoMediaId});setRunId(r.runId);await onRefresh()},false);
 if(manual||completedItem)return <ItemForm item={completedItem} confirm={!manual} member={member} stage={stage} scenarios={scenarios} aiFields={result?.aiFilledFields??[]} clarification={result?.needsClarification} initialText={manual?text:''} initialPhoto={manual?photo:undefined} onClose={onClose} onSaved={onRefresh}/>;
 return <Overlay full title={stage==='watchlist'?'Watch an item':'Add an item'} onClose={onClose}>
 {runId||busy?<>{task?.status==='failed'||task?.status==='dismissed'?<><FieldMessage>{task.body||'Task failed'}</FieldMessage><button className="btn" disabled={busy} onClick={()=>run(async()=>{setRunId(await onRetry(task));await onRefresh()},false)}>Retry</button></>:task?.status==='succeeded'||task?.status==='partial'?<><FieldMessage>{task.body||'The task finished without an item to confirm.'}</FieldMessage><button className="btn ghost" onClick={()=>setRunId('')}>Back</button></>:<CardDrawing src={preview||undefined}/>}</>:<>
 <div className="wrap" style={{margin:'4px 0 14px'}}><Chip on={stage==='owned'} onClick={()=>setStage('owned')}>Owned</Chip><Chip on={stage==='watchlist'} onClick={()=>setStage('watchlist')}>Watching</Chip></div><div className="cmp">{preview&&<div className="att" style={{display:'flex',gap:4,overflow:'visible'}}><SafeImage src={preview} alt="Selected photo"/><button aria-label="Remove photo" style={{position:'static'}} onClick={()=>setPhoto(undefined)}><Icon name="x" size={13}/></button></div>}<textarea placeholder="Paste a link, add a photo or a note" aria-label="Link or note" value={text} onChange={e=>setText(e.target.value)}/>
 <div className="crow"><button className="ib" aria-label="Take a photo" onClick={()=>cam.current?.click()}><Icon name="camera" size={21}/></button><button className="ib" aria-label="Choose a photo" onClick={()=>lib.current?.click()}><Icon name="image" size={21}/></button><button className="ib" aria-label="Paste a link" onClick={async()=>{try{const v=await navigator.clipboard.readText();setText(t=>[t,v].filter(Boolean).join(' '))}catch{setError('Paste the link into the box.')}}}><Icon name="link" size={21}/></button><button className="send" aria-label="Read it" disabled={busy||(!text.trim()&&!photo)} onClick={start}><Icon name="up" width={2} size={19}/></button></div></div>
 <input type="file" ref={cam} accept="image/*" capture="environment" hidden onChange={e=>setPhoto(e.target.files?.[0])}/><input type="file" ref={lib} accept="image/*" hidden onChange={e=>setPhoto(e.target.files?.[0])}/>
 <button className="quiet" disabled={busy} onClick={()=>setManual(true)}>Fill in myself</button></>}
 <Err text={error}/></Overlay>
}
type Slot='Top'|'Bottom'|'Shoes'|'Layer'|'Extras';
function slotOf(i?:ItemRecord):Slot{if(!i)return 'Extras';if(i.category==='Shoes')return 'Shoes';if(i.category==='Accessories')return 'Extras';if(i.layer==='Warm'||i.layer==='Dress Jacket'||i.category==='Outerwear')return 'Layer';if(i.category==='Pants'||i.category==='Shorts')return 'Bottom';return 'Top'}
export function OutfitEditor({existing,member,scenarios,items,savedWear,onClose,onSaved,trigger}:{existing?:OutfitRecord;member:MemberRecord;scenarios:ScenarioRecord[];items:ItemRecord[];savedWear?:WearChoice|null;onClose:()=>void;onSaved:()=>Promise<unknown>;trigger:Trigger}){
 const map=new Map(items.map(i=>[i.id,i]));const [edges,setEdges]=useState<OutfitEdge[]>(existing?.items??[]),[occasion,setOccasion]=useState(occasionGroupId(scenarios,existing?.scenarioId??scenarios.find(s=>s.isActive)?.id??'')),[occasionWeatherMode,setOccasionWeatherMode]=useState(scenarios.find(s=>s.id===existing?.scenarioId)?.weatherBand??''),[name,setName]=useState(existing?.name??''),[nameEdited,setNameEdited]=useState(false),[wear,setWear]=useState<WearChoice>(()=>JSON.parse(JSON.stringify(savedWear??{}))),[tryonPick,setTryonPick]=useState<boolean|null>(null),[slot,setSlot]=useState<Slot|null>(null),[query,setQuery]=useState(''),[saved,setSaved]=useState(existing?.id),[persisted,setPersisted]=useState(false);
 const {busy,error,run}=useSubmit(onClose);
 const group=occasionGroup(scenarios,occasion);const editorLockedWeather=occasionWeather(scenarios,occasion);
 const defaultWeather=edges.some(e=>e.role==='warm'||map.get(e.itemId)?.weatherMode==='Cold')?'Cold':'Hot';
 const editorWeather=editorLockedWeather??(occasionWeatherMode==='Hot'||occasionWeatherMode==='Cold'?occasionWeatherMode:occasionWeatherMode==='Both'&&group?.variants.some(v=>v.weatherBand==='Both')?'Both':defaultWeather);
 const sc=resolveOccasion(scenarios,occasion,editorWeather,existing?.scenarioId,edges.flatMap(e=>map.get(e.itemId)?.scenarioIds??[]));
 const split=(group?.variants.length??0)>1;
 // The occasion is a form-level requirement, never a reason to reject individual items.
 const itemIssue=(item:ItemRecord|undefined,role:OutfitEdge['role'])=>{
  const issue=manualOutfitPieceIssue(item,sc??scenarios.find(s=>s.isActive),role);
  return issue==='Choose an active occasion.'?null:issue?.replaceAll('Piece','Item').replaceAll('piece','item')??null;
 };
 const primary=new Map<Slot,OutfitEdge>();const extras:OutfitEdge[]=[];for(const edge of edges){const s=slotOf(map.get(edge.itemId));if(s==='Extras'||primary.has(s))extras.push(edge);else primary.set(s,edge)}
 const issues=new Map(edges.flatMap(e=>{const issue=itemIssue(map.get(e.itemId),e.role);return issue?[[e.itemId,issue] as const]:[]}));
 const warnings=edges.flatMap(e=>{
  const item=map.get(e.itemId);if(!item||!sc||issues.has(e.itemId))return [];
  const groupMatch=group?.variants.some(v=>item.scenarioIds.includes(v.id));
  const normalized=groupMatch?{...item,scenarioIds:[...item.scenarioIds,sc.id]}:item;
  return manualOutfitPieceWarnings(normalized,sc).map(w=>({name:itemLabel(item),message:w.startsWith('Occasion mismatch')?'Not tagged for '+group?.label:w.replace('Weather mismatch: ','').replaceAll('piece','item')}));
 });
 const choose=(i:ItemRecord)=>{if(!slot)return;const current=primary.get(slot);setEdges(prev=>slot==='Extras'?(prev.some(e=>e.itemId===i.id)?prev.filter(e=>e.itemId!==i.id):[...prev,{itemId:i.id,role:i.layer==='Warm'?'warm':'base'}]):[...prev.filter(e=>e.itemId!==current?.itemId&&e.itemId!==i.id),{itemId:i.id,role:i.layer==='Warm'?'warm':'base'}]);if(slot!=='Extras')setSlot(null)};
 const hasOnePiece=edges.some(e=>['One-pieces','Sets'].includes(map.get(e.itemId)?.category??''));const hasCore=hasOnePiece||(primary.has('Top')&&primary.has('Bottom'));
 // The name follows the items unless the person typed one; while it follows, it updates live as slots change.
 const labelsOf=(es:OutfitEdge[])=>es.flatMap(e=>{const i=map.get(e.itemId);return i?[itemLabel(i)]:[]});
 const autoName=autoOutfitName(labelsOf(edges));
 const follows=!existing||nameFollowsItems(existing.name,labelsOf(existing.items),existing.lastUpdatedBy);
 const renaming=follows&&!nameEdited&&(!existing||itemsChanged(existing.items,edges));
 const shownName=renaming?(existing?autoName:''):name;
 const savedName=renaming?'':name;
 // Dec 22: send the name only when it changes, so an old name never blocks a save of something else.
 const sendName=!existing||renaming||nameEdited;
 // Dec 22: a new try-on only when the items change (or the person turns it on); occasion, name or weather alone don't need one.
 const tryon=tryonPick??(!existing||itemsChanged(existing.items,edges));
 const edgeItems=edges.flatMap(e=>map.get(e.itemId)??[]);
 const save=()=>run(async()=>{let id=saved;if(!persisted){const r=await request<{outfit:{id:string}}>(id?'/api/outfits/'+id:'/api/outfits',id?'PATCH':'POST',{...(id?{deferTryon:true}:{userId:member.id}),scenarioId:sc!.id,...(sendName?{name:savedName}:{}),items:edges});id=r.outfit?.id??id;setSaved(id);setPersisted(true);await onSaved()}if(tryon&&id)await trigger('generate_tryon',{outfitId:id,wear:sanitizeWear(wear,edgeItems.map(i=>({id:i.id,name:i.name,shortName:i.shortName,category:i.category,layer:i.layer,wearTraits:i.wearTraits})))});},true);
 return <Overlay full title={slot??(existing?'Edit outfit':'New outfit')} onClose={slot?()=>setSlot(null):onClose} save={slot?()=>setSlot(null):save} saveLabel={slot?'Done':existing?'Save':'Create'} disabled={busy||(!slot&&(!sc||!hasCore||issues.size>0))}>
 {slot?<><input className="inp" placeholder="Search items" value={query} onChange={e=>setQuery(e.target.value)}/><div className="g4" style={{marginTop:12}}>{items.filter(i=>!itemIssue(i,i.layer==='Warm'?'warm':'base')&&(slot==='Extras'?['Extras','Layer','Shoes'].includes(slotOf(i))&&!Array.from(primary.values()).some(e=>e.itemId===i.id):slotOf(i)===slot)&&matchText(itemText(i),query)).map(i=><button key={i.id} className={'pc'+(edges.some(e=>e.itemId===i.id)?' on':'')} aria-label={itemLabel(i)} onClick={()=>choose(i)}><Photo id={itemMedia(i)} w={400} lazy/></button>)}</div>{slot!=='Extras'&&primary.get(slot)&&<button className="btn ghost" onClick={()=>{setEdges(e=>e.filter(x=>x.itemId!==primary.get(slot)?.itemId));setSlot(null)}}>Remove {slot.toLowerCase()}</button>}</>:<>
 <div className="slots">{(['Top','Bottom','Shoes','Layer'] as const).map(s=>{const edge=primary.get(s);const i=edge&&map.get(edge.itemId);const issue=edge&&issues.get(edge.itemId);const id='slot-'+s+'-issue';return <div className="slot-field" key={s}><button className={'slot'+(issue?' invalid':'')} aria-invalid={issue?true:undefined} aria-describedby={issue?id:undefined} onClick={()=>{setSlot(s);setQuery('')}}><b>{s}</b>{i?<Photo id={itemMedia(i)} alt={itemLabel(i)} w={400}/>:<span className="slot-empty"><Icon name="plus"/></span>}</button>{issue&&<FieldMessage id={id}>{issue} Tap to replace.</FieldMessage>}</div>})}</div>
 {!hasCore&&<FieldMessage tone="hint">Choose a top and bottom, or a one-piece outfit.</FieldMessage>}
 <div className="lbl">Extras</div><div className="xr">{extras.map(e=>{const issue=issues.get(e.itemId);return <div className={'extra-field'+(issue?' invalid-extra':'')} key={e.itemId}><button className={'slot'+(issue?' invalid':'')} aria-invalid={issue?true:undefined} aria-describedby={issue?'extra-'+e.itemId:undefined} aria-label={'Remove '+(map.get(e.itemId)?.name??'unavailable item')} onClick={()=>setEdges(prev=>prev.filter(x=>x.itemId!==e.itemId))}><Photo id={itemMedia(map.get(e.itemId))} w={400}/></button>{issue&&<FieldMessage id={'extra-'+e.itemId}>{issue} Tap to remove.</FieldMessage>}</div>})}<button className="slot" aria-label="Add extras" onClick={()=>{setSlot('Extras');setQuery('')}}><Icon name="plus"/></button></div>
 <div className="lbl">Occasion</div><Choices values={scOpts(scenarios)} selected={[occasion]} onClick={setOccasion}/>
 {!group&&<FieldMessage>Choose an active occasion.</FieldMessage>}
 {split&&<><div className="lbl">Weather</div><Choices values={opts(['Hot','Cold',...(group?.variants.some(v=>v.weatherBand==='Both')?['Both']:[])])} selected={[editorWeather]} locked={editorLockedWeather} onClick={v=>setOccasionWeatherMode(v as 'Hot'|'Cold'|'Both')}/></>}
 {group&&!sc&&<FieldMessage>Choose weather for this occasion.</FieldMessage>}
 <div className="lbl">Details</div><input className="inp" placeholder={autoName||'Name'} value={shownName} maxLength={120} aria-label="Name" onChange={e=>{setNameEdited(true);setName(e.target.value)}}/>
 {warnings.length>0&&<details className="outfit-guidance"><summary>Styling preferences · {warnings.length}</summary><FieldMessage tone="hint">You can still save this outfit.</FieldMessage><ul>{warnings.map((w,i)=><li key={i}>{w.name}: {w.message}</li>)}</ul></details>}
 <div className="tcard"><label className="th"><Icon name="spark" size={18}/><span>{existing?'Update try-on':'Try-on'}</span><input type="checkbox" role="switch" className="sw2" checked={tryon} onChange={e=>setTryonPick(e.target.checked)}/></label>{tryon&&<div className="tb2"><WearRows items={edgeItems} warmIds={edges.filter(e=>e.role==='warm').map(e=>e.itemId)} hasLayer={edges.some(e=>e.role==='warm')} wear={wear} setWear={setWear}/></div>}</div><Err text={error}/></>}
 </Overlay>
}
