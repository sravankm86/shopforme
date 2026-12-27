'use client';
import { brandRules } from '../lib/brand-rules';
import { useEffect,useRef,useState,type ReactNode } from 'react';
import { Icon } from './StylistIcons';
import { CardDrawing,Chip,FieldMessage,Overlay,Photo,Price,SafeImage,itemLabel,itemMedia,itemText,matchText,request,shopVisible,sortedMedia,wardrobeVisible } from './StylistUI';
import { uploadMediaFile } from './format';
import { runIsActive } from './ui-model';
import { groupOccasions,occasionGroup,occasionGroupId,resolveOccasion,groupedWeather,occasionContext } from './occasion-groups';
import {anchorWeather,generationPlan,type GenerationWeather,type GenerationTarget} from './generation-plan';
import { GARMENT_CATEGORIES,GARMENT_LAYERS,REJECTION_REASONS,type ActivityRecord,type ItemRecord,type MemberRecord,type OutfitRecord,type OutfitEdge,type ScenarioRecord,type ItemStage,type PieceStatus } from './types';
import { manualOutfitPieceIssue,manualOutfitPieceWarnings } from '../lib/manual-outfit-validation';
import { autoOutfitName,itemsChanged,nameFollowsItems } from '../lib/outfit-name';
import { POSE_GROUP,prefillWear,sanitizeWear,wearGroups,type WearChoice,type WearItem } from '../lib/wear';

export type Trigger=(job:string,extra?:Record<string,unknown>,quiet?:boolean)=>Promise<string>;
const statuses:PieceStatus[]=['Unconfirmed','Kept','Return started','Returned','Worn out','Outgrown','Passed on','Out of style'];
export const retireReasons:PieceStatus[]=['Outgrown','Worn out','Returned','Passed on','Out of style'];
// Dec 24 (built Dec 25): what's off with the photo, in plain words. They go to the try-on as "Issues flagged".
const fixes=['Face looks different','Fit','Color or print','Extra item','Missing item','Shoes cut off'];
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
/** Dec 24 (his comment "archaic and overwhelming", built Dec 25): one row per item that has choices, showing how it's worn now;
 *  tap the row for that item's choices in a sheet. A new kind of item only adds its own row, never a new section. */
const SHORT_WEAR:Record<string,string>={'Tucked in':'tucked in','Untucked':'untucked','Rolled':'sleeves rolled','Down':'sleeves down','Pushed up':'sleeves pushed up','Full length':'full length','Cuffed':'cuffed','Open':'open','Buttoned':'buttoned','Zipped':'zipped','Relaxed':'arms relaxed','In pockets':'hands in pockets','Folded':'arms folded'};
export function WearRows({items,warmIds,hasLayer,wear,setWear}:{items:ItemRecord[];warmIds:string[];hasLayer:boolean;wear:WearChoice;setWear:(f:(w:WearChoice)=>WearChoice)=>void}){
 const [open,setOpen]=useState<string|null>(null);
 const wItems:WearItem[]=items.map(i=>({id:i.id,name:i.name,shortName:i.shortName,category:i.category,layer:i.layer,wearTraits:i.wearTraits}));
 const pick=(scope:'pose'|'item',id:string,key:string,v:string)=>setWear(w=>{const next:WearChoice=JSON.parse(JSON.stringify(w));if(scope==='pose'){const cur=next.pose?.Arms;next.pose=cur===v?{}:{Arms:v}}else{const items=next.items??(next.items={});const row=items[id]??(items[id]={});const k=key as keyof typeof row;if(row[k]===v)delete row[k];else row[k]=v;if(!Object.keys(row).length)delete items[id]}return next});
 const sum=(vals:(string|undefined)[])=>{const v=vals.filter((x):x is string=>!!x).map(x=>SHORT_WEAR[x]??x.toLowerCase());return v.length?v.join(', '):'Stylist picks'};
 const rows=items.flatMap(i=>{const gs=wearGroups(wItems.find(w=>w.id===i.id)!);return gs.length?[{i,gs}]:[]});
 const sel=open==='pose'?null:rows.find(r=>r.i.id===open);
 const chips=(scope:'pose'|'item',id:string,key:string,options:string[],value:string|undefined)=><div className="wrap">{options.map(o=><button key={o} type="button" className={'chip'+(value===o?' on':'')} aria-pressed={value===o} onClick={()=>pick(scope,id,key,o)}>{o}</button>)}</div>;
 return <><div className="lbl">How it&apos;s worn</div>
  <button type="button" className="srw wit" onClick={()=>setOpen('pose')}><span className="wth pose"><Icon name="hanger" size={20}/></span><span className="t">Pose<small>{sum([wear.pose?.Arms])}</small></span><span className="chev"><Icon name="back" size={16}/></span></button>
  {rows.map(({i,gs})=><button type="button" key={i.id} className="srw wit" onClick={()=>setOpen(i.id)}><span className="wth"><Photo id={itemMedia(i)} w={400}/></span><span className="t">{itemLabel(i)}<small>{warmIds.includes(i.id)&&hasLayer?'With the layer only · ':''}{sum(gs.map(g=>wear.items?.[i.id]?.[g.key]))}</small></span><span className="chev"><Icon name="back" size={16}/></span></button>)}
  {open==='pose'&&<Overlay title="Pose" onClose={()=>setOpen(null)}><div className="lbl" style={{marginTop:0}}>{POSE_GROUP.label}</div>{chips('pose','',POSE_GROUP.key,POSE_GROUP.options,wear.pose?.Arms)}<div className="sub" style={{marginTop:12}}>Tap again to let the stylist pick.</div><div className="btns"><button className="btn" onClick={()=>setOpen(null)}>Done</button></div></Overlay>}
  {sel&&<Overlay title={itemLabel(sel.i)} onClose={()=>setOpen(null)}>{sel.gs.map(g=><div key={g.key}><div className="lbl">{g.label}</div>{chips('item',sel.i.id,g.key,g.options,wear.items?.[sel.i.id]?.[g.key])}</div>)}<div className="sub" style={{marginTop:12}}>Tap again to let the stylist pick.</div><div className="btns"><button className="btn" onClick={()=>setOpen(null)}>Done</button></div></Overlay>}</>;
}

/** Dec 22: redo one try-on photo or both, and say how each item is worn. Choices are saved with the outfit. */
export function TryonSheet({items=[],warmIds=[],photos=[],initialLayers,savedWear,hasLayer=false,onClose,onSubmit}:{items?:ItemRecord[];/** Items worn only in the photo with the layer. */warmIds?:string[];photos?:{id:string;layer:'Base'|'Warm'}[];initialLayers?:('Base'|'Warm')[];savedWear?:WearChoice|null;hasLayer?:boolean;onClose:()=>void;onSubmit:(note:string,tags:string[],layers:('Base'|'Warm')[]|undefined,wear:WearChoice)=>Promise<unknown>}){
 const two=photos.length>1;
 const [note,setNote]=useState(''),[tags,setTags]=useState<string[]>([]),[sel,setSel]=useState<('Base'|'Warm')[]>(()=>two?(initialLayers?.length?initialLayers:photos.map(p=>p.layer)):photos.map(p=>p.layer)),[wear,setWear]=useState<WearChoice>(()=>JSON.parse(JSON.stringify(savedWear??{})));const {busy,error,run}=useSubmit(onClose);
 const wItems:WearItem[]=items.map(i=>({id:i.id,name:i.name,shortName:i.shortName,category:i.category,layer:i.layer,wearTraits:i.wearTraits}));
 const photoCount=photos.length?(two?sel.length:1):(hasLayer?2:1);
 return <Overlay full title={photos.length?'Redo try-on':'Try on'} onClose={onClose} footer={<button className="btn" disabled={busy||(two&&!sel.length)} onClick={()=>run(()=>onSubmit(note,tags,two?sel:undefined,sanitizeWear(wear,wItems)))}><Icon name="spark" size={18}/>Try on · {photoCount*TRYON_CENTS}¢</button>}>
  {two&&<><div className="lbl" style={{marginTop:4}}>Redo</div><div className="rph">{photos.map(p=>{const on=sel.includes(p.layer);return <div className="cell" key={p.id}><button type="button" className={'rtile'+(on?' on':'')} aria-pressed={on} aria-label={p.layer==='Warm'?'With layer':'Base only'} onClick={()=>setSel(s=>on?(s.length>1?s.filter(x=>x!==p.layer):s):[...s,p.layer])}><Photo id={p.id} w={400}/></button><div className="rcap">{on&&<Icon name="check" size={14} width={2.4}/>}<span>{p.layer==='Warm'?'With layer':'Base only'}</span></div></div>})}</div></>}
  {photos.length>0&&<><div className="lbl">What&apos;s off</div><Choices values={opts(fixes)} selected={tags} onClick={v=>setTags(toggle(tags,v))}/></>}
  <WearRows items={items} warmIds={warmIds} hasLayer={hasLayer} wear={wear} setWear={setWear}/>
  <div className="lbl">{photos.length?'Anything else':'Note'}</div><textarea className="inp" value={note} placeholder={photos.length?'Leave the sweater outside, not tucked in':'Optional'} aria-label={photos.length?'Anything else':'Note'} maxLength={2000} onChange={e=>setNote(e.target.value)}/>
  <Err text={error}/></Overlay>
}
export function FindSheet({member,scenarios,onClose,trigger}:{member:MemberRecord;scenarios:ScenarioRecord[];onClose:()=>void;trigger:Trigger}){
 const [category,setCategory]=useState(''),[occasion,setOccasion]=useState(''),[weather,setWeather]=useState(''),[budget,setBudget]=useState('any'),[brands,setBrands]=useState<string[]>([]),[note,setNote]=useState('');
 const {busy,error,run}=useSubmit(onClose);
 const lockedWeather=occasionWeather(scenarios,occasion);const effectiveWeather=lockedWeather??weather;const split=(occasionGroup(scenarios,occasion)?.variants.length??0)>1;const resolved=resolveOccasion(scenarios,occasion,effectiveWeather);
 const saved=[...new Set(brandRules(member.brands).filter(r=>!r.avoid&&(!r.categories.length||r.categories.includes(category))).map(r=>r.name))];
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
 const brands=[...new Set(brandRules(member.brands).filter(r=>!r.avoid).map(r=>r.name))];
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
 const text=(k:'sizeLabel'|'brandName'|'color'|'shortName'|'orderRef'|'sku'|'productUrl'|'purchasedOn',type='text',placeholder='')=><label className="fld"><small>{ROWS.find(r=>r.k===k)?.label}</small><input autoFocus type={type} value={draft[k]} placeholder={placeholder} autoComplete="off" enterKeyHint="done" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();setOpen(null)}}} onChange={e=>edit(k,e.target.value)}/></label>;
 // Dec 27 (his words: "Format of the occasions is not good. Correct it."): no Done link under an open row. A row closes the
 // way every row does, by tapping its title or another row; Return closes a one-line text row.
 const editor=(k:RowKey):ReactNode=>{switch(k){
  case 'category':return chips(opts(GARMENT_CATEGORIES),[draft.category],v=>{edit('category',v);setOpen(null)});
  case 'layer':return chips(opts(GARMENT_LAYERS),[draft.layer],v=>{edit('layer',v);setOpen(null)},draft.category==='Shoes'?'Shoes':undefined);
  case 'weatherMode':return chips([{value:'All',label:'All weather'},{value:'Hot',label:<><Icon name="sun" size={16}/>Hot</>},{value:'Cold',label:<><Icon name="snow" size={16}/>Cold</>}],[draft.weatherMode],v=>{edit('weatherMode',v);setOpen(null)});
  case 'sizeLabel':return <>{text('sizeLabel')}{sizes.filter(x=>x!==draft.sizeLabel).length>0&&<div className="wrap sg">{sizes.filter(x=>x!==draft.sizeLabel).map(x=><Chip key={x} onClick={()=>{edit('sizeLabel',x);setOpen(null)}}>{x}</Chip>)}</div>}</>;
  case 'brandName':return <>{text('brandName')}{brands.filter(x=>x!==draft.brandName).length>0&&<div className="wrap sg">{brands.filter(x=>x!==draft.brandName).slice(0,6).map(x=><Chip key={x} onClick={()=>{edit('brandName',x);setOpen(null)}}>{x}</Chip>)}</div>}</>;
  case 'color':return <>{text('color')}</>;
  case 'shortName':return <>{text('shortName','text','Shown under the photo')}</>;
  case 'orderRef':return <>{text('orderRef')}</>;
  case 'sku':return <>{text('sku')}</>;
  case 'productUrl':return <>{text('productUrl','url','https://')}</>;
  case 'purchasedOn':return <>{text('purchasedOn','date')}</>;
  case 'notes':return <><label className="fld"><small>Notes</small><textarea autoFocus rows={3} value={draft.notes} placeholder="Fit, care, what it goes with" onChange={e=>edit('notes',e.target.value)}/></label></>;
  case 'price':return <><div className="g"><label className="fld"><small>Price</small><input autoFocus type="number" inputMode="decimal" min={0} step="0.01" value={draft.priceCents} onChange={e=>edit('priceCents',e.target.value)}/></label><label className="fld"><small>Was</small><input type="number" inputMode="decimal" min={0} step="0.01" value={draft.originalPriceCents} onChange={e=>edit('originalPriceCents',e.target.value)}/></label></div>{chips(opts([...new Set([draft.currency,'USD','INR','EUR','GBP','CAD'])]),[draft.currency],v=>edit('currency',v))}</>;
  case 'status':return <><div className="lbl">Stage</div>{chips(Object.entries(STAGE_LABEL).map(([value,label])=>({value,label})),[draft.stage],v=>edit('stage',v as ItemStage))}{draft.stage==='owned'&&<><div className="lbl">Status</div>{chips(opts(statuses),[draft.status],v=>edit('status',v as PieceStatus))}</>}</>;
  case 'scenarioIds':return <>{chips(scOpts(scenarios),selectedGroups.map(g=>g.id),v=>{const g=occasionGroup(scenarios,v);if(!g)return;const all=g.variants.map(x=>x.id);const on=all.some(id=>draft.scenarioIds.includes(id));edit('scenarioIds',on?draft.scenarioIds.filter(id=>!all.includes(id)):[...draft.scenarioIds,...g.variants.filter(x=>g.variants.length===1||draft.weatherMode==='All'||x.weatherBand==='Both'||x.weatherBand===draft.weatherMode).map(x=>x.id)])})}{selectedGroups.filter(g=>g.variants.length>1).map(g=><div key={g.id}><div className="lbl">{g.label} preferences</div>{chips(g.variants.map((v,i)=>({value:v.id,label:g.variants.filter(x=>x.weatherBand===v.weatherBand).length>1?v.weatherBand+' · '+occasionContext(v,i):v.weatherBand})),draft.scenarioIds,v=>edit('scenarioIds',toggle(draft.scenarioIds,v)))}</div>)}</>;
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
 // Dec 23 (his words): "add items has to be a photo or product link".
 const hasLink=/https?:\/\/\S+\.\S+/.test(text),addReady=!!photo||hasLink;
 const start=()=>run(async()=>{const url=text.match(/https?:\/\/\S+/)?.[0];const note=url?text.replace(url,'').trim():text.trim();
 const photoMediaId=photo?(uploaded.current?.file===photo?uploaded.current.id:await uploadMediaFile(photo,'item',crypto.randomUUID(),member.id,true)):undefined;if(photo&&photoMediaId)uploaded.current={file:photo,id:photoMediaId};
 const r=await request<{runId:string}>('/api/intake','POST',{userId:member.id,stage,url,text:note||undefined,photoMediaId});setRunId(r.runId);await onRefresh()},false);
 if(manual||completedItem)return <ItemForm item={completedItem} confirm={!manual} member={member} stage={stage} scenarios={scenarios} aiFields={result?.aiFilledFields??[]} clarification={result?.needsClarification} initialText={manual?text:''} initialPhoto={manual?photo:undefined} onClose={onClose} onSaved={onRefresh}/>;
 return <Overlay full title={stage==='watchlist'?'Watch an item':'Add an item'} onClose={onClose}>
 {runId||busy?<>{task?.status==='failed'||task?.status==='dismissed'?<><FieldMessage>{task.body||'Task failed'}</FieldMessage><button className="btn" disabled={busy} onClick={()=>run(async()=>{setRunId(await onRetry(task));await onRefresh()},false)}>Retry</button></>:task?.status==='succeeded'||task?.status==='partial'?<><FieldMessage>{task.body||'The task finished without an item to confirm.'}</FieldMessage><button className="btn ghost" onClick={()=>setRunId('')}>Back</button></>:<CardDrawing src={preview||undefined}/>}</>:<>
 <div className="wrap" style={{margin:'4px 0 14px'}}><Chip on={stage==='owned'} onClick={()=>setStage('owned')}>Owned</Chip><Chip on={stage==='watchlist'} onClick={()=>setStage('watchlist')}>Watching</Chip></div><div className="cmp">{preview&&<div className="att" style={{display:'flex',gap:4,overflow:'visible'}}><SafeImage src={preview} alt="Selected photo"/><button aria-label="Remove photo" style={{position:'static'}} onClick={()=>setPhoto(undefined)}><Icon name="x" size={13}/></button></div>}<textarea placeholder={photo?'Add a note (optional)':'Paste a product link or add a photo'} aria-label={photo?'Note':'Product link'} value={text} onChange={e=>setText(e.target.value)}/>
 <div className="crow"><span className="lb"><button className="ib" aria-label="Take a photo" onClick={()=>cam.current?.click()}><Icon name="camera" size={21}/></button>Camera</span><span className="lb"><button className="ib" aria-label="Choose a photo" onClick={()=>lib.current?.click()}><Icon name="image" size={21}/></button>Photos</span><span className="lb"><button className="ib" aria-label="Paste a link" onClick={async()=>{try{const v=await navigator.clipboard.readText();setText(t=>[t,v].filter(Boolean).join(' '))}catch{setError('Paste the link into the box.')}}}><Icon name="link" size={21}/></button>Paste</span><button className="send" aria-label="Read it" disabled={busy||!addReady} onClick={start}><Icon name="up" width={2} size={19}/></button></div></div>
 {!photo&&text.trim()&&!hasLink&&<FieldMessage tone="hint">Add a photo or paste a product link.</FieldMessage>}
 <input type="file" ref={cam} accept="image/*" capture="environment" hidden onChange={e=>setPhoto(e.target.files?.[0])}/><input type="file" ref={lib} accept="image/*" hidden onChange={e=>setPhoto(e.target.files?.[0])}/>
 <button className="quiet" disabled={busy} onClick={()=>setManual(true)}>Fill in myself</button></>}
 <Err text={error}/></Overlay>
}
type Slot='Top'|'Bottom'|'Shoes'|'Layer'|'Extras';
const FIND_CATEGORY:Record<Slot,string>={Top:'Shirts',Bottom:'Pants',Layer:'Outerwear',Shoes:'Shoes',Extras:'Accessories'};
const FIND_WORD:Record<Slot,string>={Top:'a top',Bottom:'a bottom',Layer:'a layer',Shoes:'shoes',Extras:'an extra'};
function slotOf(i?:ItemRecord):Slot{if(!i)return 'Extras';if(i.category==='Shoes')return 'Shoes';if(i.category==='Accessories')return 'Extras';if(i.layer==='Warm'||i.layer==='Dress Jacket'||i.category==='Outerwear')return 'Layer';if(i.category==='Pants'||i.category==='Shorts')return 'Bottom';return 'Top'}
export function OutfitEditor({existing,member,scenarios,items,runs=[],savedWear,wearMemory,onClose,onSaved,trigger}:{existing?:OutfitRecord;member:MemberRecord;scenarios:ScenarioRecord[];items:ItemRecord[];runs?:ActivityRecord[];savedWear?:WearChoice|null;wearMemory?:(ids:string[])=>Record<string,Record<string,string>>;onClose:()=>void;onSaved:(toBuy?:boolean)=>Promise<unknown>;trigger:Trigger}){
 const map=new Map(items.map(i=>[i.id,i]));const [edges,setEdges]=useState<OutfitEdge[]>(existing?.items??[]),[occasion,setOccasion]=useState(occasionGroupId(scenarios,existing?.scenarioId??scenarios.find(s=>s.isActive)?.id??'')),[occasionWeatherMode,setOccasionWeatherMode]=useState(scenarios.find(s=>s.id===existing?.scenarioId)?.weatherBand??''),[name,setName]=useState(existing?.name??''),[nameEdited,setNameEdited]=useState(false),[wear,setWear]=useState<WearChoice>(()=>JSON.parse(JSON.stringify(savedWear??{}))),[tryonPick,setTryonPick]=useState<boolean|null>(null),[slot,setSlot]=useState<Slot|null>(null),[query,setQuery]=useState(''),[saved,setSaved]=useState(existing?.id),[persisted,setPersisted]=useState(false),[findRuns,setFindRuns]=useState<Partial<Record<Slot,string>>>({});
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
 const choose=(i:ItemRecord)=>{if(!slot)return;const current=primary.get(slot);setEdges(prev=>slot==='Extras'?(prev.some(e=>e.itemId===i.id)?prev.filter(e=>e.itemId!==i.id):[...prev,{itemId:i.id,role:i.layer==='Warm'?'warm':'base'}]):[...prev.filter(e=>e.itemId!==current?.itemId&&e.itemId!==i.id),{itemId:i.id,role:i.layer==='Warm'?'warm':'base'}]);if(wearMemory)setWear(w=>prefillWear(w,wearMemory([i.id]),[i.id]));if(slot!=='Extras')setSlot(null)};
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
 // Dec 26 (his words): "In this try during outfit creation, i am not seeing an optional text box". The same optional Note as the Try on page.
 const [tryonNote,setTryonNote]=useState('');
 const edgeItems=edges.flatMap(e=>map.get(e.itemId)??[]);
 const save=()=>run(async()=>{let id=saved;if(!persisted){const r=await request<{outfit:{id:string}}>(id?'/api/outfits/'+id:'/api/outfits',id?'PATCH':'POST',{...(id?{deferTryon:true}:{userId:member.id}),scenarioId:sc!.id,...(sendName?{name:savedName}:{}),items:edges});id=r.outfit?.id??id;setSaved(id);setPersisted(true);await onSaved(edges.some(e=>map.get(e.itemId)?.stage==='watchlist'))}if(tryon&&id)await trigger('generate_tryon',{outfitId:id,...(tryonNote.trim()?{fixNote:tryonNote.trim()}:{}),wear:sanitizeWear(wear,edgeItems.map(i=>({id:i.id,name:i.name,shortName:i.shortName,category:i.category,layer:i.layer,wearTraits:i.wearTraits})))});},true);
 return <Overlay full title={slot??(existing?'Edit outfit':'New outfit')} onClose={slot?()=>setSlot(null):onClose} save={slot?()=>setSlot(null):save} saveLabel={slot?'Done':existing?'Save':'Create'} disabled={busy||(!slot&&(!sc||!hasCore||issues.size>0))}>
 {slot?<><input className="inp" placeholder="Search items" value={query} onChange={e=>setQuery(e.target.value)}/>{(()=>{
  const fits=(i:ItemRecord)=>!itemIssue(i,i.layer==='Warm'?'warm':'base')&&(slot==='Extras'?['Extras','Layer','Shoes'].includes(slotOf(i))&&!Array.from(primary.values()).some(e=>e.itemId===i.id):slotOf(i)===slot)&&matchText(itemText(i),query);
  const tile=(i:ItemRecord)=><div className="cell" key={i.id}><button className={'pc'+(edges.some(e=>e.itemId===i.id)?' on':'')} aria-pressed={edges.some(e=>e.itemId===i.id)} aria-label={itemLabel(i)+(i.stage==='watchlist'?', to buy':'')} onClick={()=>choose(i)}><Photo id={itemMedia(i)} w={400} lazy/></button>{i.stage==='watchlist'&&<><span className="cap"><span>{itemLabel(i)}</span></span><span className="cap"><span className="wn"><Price item={i}/></span></span></>}</div>;
  const own=items.filter(i=>i.stage==='owned'&&fits(i)),buy=items.filter(i=>shopVisible(i)&&fits(i));
  const findRun=findRuns[slot]?runs.find(r=>r.id===findRuns[slot]):undefined;const finding=!!findRuns[slot]&&(!findRun||runIsActive(findRun));
  // Dec 25 (proposed, now built): Find on any slot. Runs the usual Shop find for this kind, with the rest of the outfit as context; finds land in Shop as New and show here under To buy.
  const find=()=>run(async()=>{const others=edges.filter(e=>slotOf(map.get(e.itemId))!==slot).flatMap(e=>map.get(e.itemId)?[itemLabel(map.get(e.itemId)!)]:[]);const id=await trigger('discover_shopping',{category:FIND_CATEGORY[slot],scenarioId:sc?.id,weatherMode:occasionWeatherMode==='Hot'||occasionWeatherMode==='Cold'?occasionWeatherMode:undefined,note:others.length?'To go with: '+others.join(', ')+'.':undefined},true);setFindRuns(v=>({...v,[slot]:id}))},false);
  return <><div className="lbl">You own</div><div className="g4">{own.map(tile)}</div>
  <div className="lbl">To buy</div>
  {finding?<div className="g4">{Array.from({length:4},(_,k)=><div className="cell" key={k}><div className="loom" role="status" aria-label="Finding items"><span className="scan"/></div></div>)}</div>
   :<button className="mrow pm" disabled={busy} onClick={find}><Icon name="search" size={22}/><span className="t">Find {FIND_WORD[slot]} for this outfit<small>Ones that suit the rest of it, the occasion and the weather</small></span></button>}
  {buy.length>0&&<div className="g4" style={{marginTop:8}}>{buy.map(tile)}</div>}</>;
 })()}{slot!=='Extras'&&primary.get(slot)&&<button className="btn ghost" onClick={()=>{setEdges(e=>e.filter(x=>x.itemId!==primary.get(slot)?.itemId));setSlot(null)}}>Remove {slot.toLowerCase()}</button>}</>:<>
 <div className="slots">{(['Top','Bottom','Shoes','Layer'] as const).map(s=>{const edge=primary.get(s);const i=edge&&map.get(edge.itemId);const issue=edge&&issues.get(edge.itemId);const id='slot-'+s+'-issue';return <div className="slot-field" key={s}><button className={'slot'+(issue?' invalid':'')} aria-invalid={issue?true:undefined} aria-describedby={issue?id:undefined} onClick={()=>{setSlot(s);setQuery('')}}><b>{s}</b>{i?<Photo id={itemMedia(i)} alt={itemLabel(i)} w={400}/>:<span className="slot-empty"><Icon name="plus"/></span>}</button>{issue&&<FieldMessage id={id}>{issue} Tap to replace.</FieldMessage>}</div>})}</div>
 {!hasCore&&<FieldMessage tone="hint">Choose a top and bottom, or a one-piece outfit.</FieldMessage>}
 <div className="lbl">Extras</div><div className="xr">{extras.map(e=>{const issue=issues.get(e.itemId);return <div className={'extra-field'+(issue?' invalid-extra':'')} key={e.itemId}><button className={'slot'+(issue?' invalid':'')} aria-invalid={issue?true:undefined} aria-describedby={issue?'extra-'+e.itemId:undefined} aria-label={'Remove '+(map.get(e.itemId)?.name??'unavailable item')} onClick={()=>setEdges(prev=>prev.filter(x=>x.itemId!==e.itemId))}><Photo id={itemMedia(map.get(e.itemId))} w={400}/></button>{issue&&<FieldMessage id={'extra-'+e.itemId}>{issue} Tap to remove.</FieldMessage>}</div>})}<button className="slot" aria-label="Add extras" onClick={()=>{setSlot('Extras');setQuery('')}}><Icon name="plus"/></button></div>
 <div className="lbl">Occasion</div><Choices values={scOpts(scenarios)} selected={[occasion]} onClick={setOccasion}/>
 {!group&&<FieldMessage>Choose an active occasion.</FieldMessage>}
 {split&&<><div className="lbl">Weather</div><Choices values={opts(['Hot','Cold',...(group?.variants.some(v=>v.weatherBand==='Both')?['Both']:[])])} selected={[editorWeather]} locked={editorLockedWeather} onClick={v=>setOccasionWeatherMode(v as 'Hot'|'Cold'|'Both')}/></>}
 {group&&!sc&&<FieldMessage>Choose weather for this occasion.</FieldMessage>}
 <div className="lbl">Details</div><input className="inp" placeholder={autoName||'Name'} value={shownName} maxLength={120} aria-label="Name" onChange={e=>{setNameEdited(true);setName(e.target.value)}}/>
 {warnings.length>0&&<details className="outfit-guidance"><summary>Styling preferences · {warnings.length}</summary><FieldMessage tone="hint">You can still save this outfit.</FieldMessage><ul>{warnings.map((w,i)=><li key={i}>{w.name}: {w.message}</li>)}</ul></details>}
 <div className="tcard"><label className="th"><Icon name="spark" size={18}/><span>{existing?'Update try-on':'Try-on'}</span><input type="checkbox" role="switch" className="sw2" checked={tryon} onChange={e=>setTryonPick(e.target.checked)}/></label>{tryon&&<div className="tb2"><WearRows items={edgeItems} warmIds={edges.filter(e=>e.role==='warm').map(e=>e.itemId)} hasLayer={edges.some(e=>e.role==='warm')} wear={wear} setWear={setWear}/><div className="lbl">Note</div><textarea className="inp" value={tryonNote} placeholder="Optional" aria-label="Try-on note" maxLength={2000} onChange={e=>setTryonNote(e.target.value)}/></div>}</div><Err text={error}/></>}
 </Overlay>
}
