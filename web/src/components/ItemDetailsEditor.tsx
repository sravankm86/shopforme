'use client';

import { useEffect, useRef, useState } from 'react';
import { categoryGlyph, mediaUrl, primaryMediaId, uploadMediaFile, shortPieceLabel } from './format';
import { ScenarioIcon } from './Icons';
import { GARMENT_CATEGORIES, GARMENT_LAYERS, type ItemRecord, type ScenarioRecord, type PieceStatus, type GarmentCategory, type GarmentLayer, type WeatherMode } from './types';

export function Field({label,children}: {label:string;children:React.ReactNode}) {
  return <label className="form-field"><span>{label}</span>{children}</label>;
}

/** Read-only item imagery is available without entering edit mode. */
export function ItemPhotoGallery({item}: {item:ItemRecord}) {
  const [selected,setSelected]=useState(primaryMediaId(item.media));
  const photo=item.media.find(m=>m.id===selected)??item.media.find(m=>m.isPrimary)??item.media[0];
  return <div className="space-y-2">
    <div className="product-photo flex w-full items-center justify-center overflow-hidden rounded-2xl bg-[var(--collage)] p-3">
      {photo?<img src={mediaUrl(photo.id)} alt={shortPieceLabel(item)} className="h-full w-full object-contain"/>:<span className="text-4xl text-[var(--collage-ink)]">{categoryGlyph(item.category)}</span>}
    </div>
    {item.media.length>1&&<div className="no-scrollbar flex gap-2 overflow-x-auto" aria-label="Product photos">{item.media.map((m,i)=><button type="button" aria-label={`Photo ${i+1}${m.isPrimary?' (main)':''}`} aria-pressed={m.id===photo?.id} key={m.id} className="ui-chip shrink-0 p-1" onClick={()=>setSelected(m.id)}><img src={mediaUrl(m.id)} alt="" className="h-12 w-12 rounded-lg object-contain"/></button>)}</div>}
  </div>;
}

export function ItemDetailsEditor({item,scenarios,userId,onRefresh,onReject,focusNotes=0,hideLifecycleActions=false}: {item:ItemRecord;scenarios:ScenarioRecord[];userId:string;onRefresh:()=>Promise<void>;onReject?:()=>void;focusNotes?:number;hideLifecycleActions?:boolean}) {
  const notesRef=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{if(focusNotes){notesRef.current?.focus({preventScroll:true});notesRef.current?.scrollIntoView({block:"center"});}},[focusNotes]);
  const [draft,setDraft]=useState({
    name:item.name,shortName:item.shortName,brandName:item.brandName,category:item.category,layer:item.layer,color:item.color,
    sizeLabel:item.sizeLabel,weatherMode:item.weatherMode,status:item.status,notes:item.notes,scenarioIds:item.scenarioIds,
    price:item.priceCents==null?'':(item.priceCents/100).toFixed(2),productUrl:item.productUrl??'',
  });
  const [selected,setSelected]=useState(primaryMediaId(item.media));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [msg,setMsg]=useState('');
  const isWatch=item.stage==='watchlist';
  const photo = item.media.find(m=>m.id===selected) ?? item.media.find(m=>m.isPrimary) ?? item.media[0];
  const edit=<K extends keyof typeof draft>(key:K,value:(typeof draft)[K])=>setDraft(d=>({...d,[key]:value}));
  async function run(action:()=>Promise<void>,success:string){
    if(busy)return;setBusy(true);setError('');setMsg('');
    try{await action();await onRefresh();setMsg(success)}catch(e){setError(e instanceof Error?e.message:'Something went wrong. Try again.')}finally{setBusy(false)}
  }
  async function patch(body:Record<string,unknown>){
    const r=await fetch('/api/items/'+item.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const json=await r.json();if(!r.ok)throw new Error(json.error||'Could not save changes');
  }
  function save(){
    if(!draft.name.trim()){setError('Enter an item name.');return}
    if(draft.price.trim()&&(!Number.isFinite(Number(draft.price))||Number(draft.price)<0)){setError('Price must be a non-negative number.');return}
    if(draft.productUrl.trim()&&!/^https?:\/\//i.test(draft.productUrl.trim())){setError('Enter a product URL starting with https://');return}
    const {price,productUrl,status,...body}=draft;
    const changed=Object.fromEntries(Object.entries(body).filter(([key,val])=>JSON.stringify(val)!==JSON.stringify(item[key as keyof ItemRecord])));
    run(()=>patch({...changed,...(!isWatch&&status!==item.status?{status}:{}),priceCents:price.trim()?Math.round(Number(price)*100):null,productUrl:productUrl.trim()||null}),'Saved!');
  }
  return <section className="ui-panel space-y-4">
    <div className="space-y-2">
      {photo?<div className="flex h-52 items-center justify-center rounded-xl bg-[var(--surface)]"><img src={mediaUrl(photo.id)} alt={item.name} className="h-full max-w-full object-contain"/></div>:<div className="empty-state">{categoryGlyph(item.category)} · No photos yet</div>}
      {item.media.length>1&&<div className="flex gap-2 overflow-x-auto">{item.media.map((m,i)=><button key={m.id} aria-label={'Photo '+(i+1)+(m.isPrimary?' (main)':'')} aria-pressed={photo?.id===m.id} type="button" className="ui-chip shrink-0 p-1" onClick={()=>setSelected(m.id)}><img src={mediaUrl(m.id)} alt={'Photo '+(i+1)} className="h-14 w-14 rounded-lg object-contain"/></button>)}</div>}
      <div className="toolbar">
        <label className="ui-button cursor-pointer">{busy?'Working…':'Add photo'}<input type="file" accept="image/*" disabled={busy} className="sr-only" onChange={e=>{const f=e.target.files?.[0];if(f)void run(async()=>{setSelected(await uploadMediaFile(f,'item',item.id,userId,item.media.length===0))},'Photo uploaded');e.target.value=''}}/></label>
        {photo&&!photo.isPrimary&&<button type="button" className="ui-button" disabled={busy} onClick={()=>run(async()=>{const r=await fetch('/api/media/'+photo.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({isPrimary:true})});const j=await r.json();if(!r.ok)throw new Error(j.error||'Could not set main photo')},'Main photo updated')}>Set main photo</button>}
      </div>
    </div>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Brand"><input value={draft.brandName} onChange={e=>edit('brandName',e.target.value)}/></Field>
      <Field label="Short name"><input value={draft.shortName} onChange={e=>edit('shortName',e.target.value)}/></Field>
      <div className="col-span-2"><Field label="Full item name *"><input required value={draft.name} onChange={e=>edit('name',e.target.value)}/></Field></div>
      <Field label="Category"><select value={draft.category} onChange={e=>edit('category',e.target.value as GarmentCategory)}>{GARMENT_CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></Field>
      <Field label="Layer"><select value={draft.layer} onChange={e=>edit('layer',e.target.value as GarmentLayer)}>{GARMENT_LAYERS.map(c=><option key={c}>{c}</option>)}</select></Field>
      <Field label="Color"><input value={draft.color} onChange={e=>edit('color',e.target.value)}/></Field>
      <Field label="Size"><input value={draft.sizeLabel} onChange={e=>edit('sizeLabel',e.target.value)}/></Field>
      <Field label="Weather"><select value={draft.weatherMode} onChange={e=>edit('weatherMode',e.target.value as WeatherMode)}><option>All</option><option>Hot</option><option>Cold</option></select></Field>
      {!isWatch&&<Field label="Condition"><select value={draft.status} onChange={e=>edit('status',e.target.value as PieceStatus)}>{(['Kept','Unconfirmed','Return started','Returned','Worn out','Outgrown','Passed on','Out of style'] as const).map(c=><option key={c}>{c}</option>)}</select></Field>}
      <Field label={'Price ('+item.currency+')'}><input type="number" min="0" step=".01" value={draft.price} onChange={e=>edit('price',e.target.value)}/></Field>
      <div className="col-span-2"><Field label="Product URL"><input type="url" value={draft.productUrl} onChange={e=>edit('productUrl',e.target.value)}/></Field></div>
    </div>
    <div className="space-y-2"><p className="text-xs font-semibold">Occasions</p>
      <div className="toolbar">{scenarios.filter(s=>s.isActive).map(s=><button key={s.id} type="button" aria-pressed={draft.scenarioIds.includes(s.id)} className="ui-chip" onClick={()=>edit('scenarioIds',draft.scenarioIds.includes(s.id)?draft.scenarioIds.filter(id=>id!==s.id):[...draft.scenarioIds,s.id])}><ScenarioIcon name={s.name} slug={s.slug}/>{s.name}</button>)}</div>
      {!draft.scenarioIds.length&&<p className="text-xs text-[var(--muted)]">Untagged · not eligible for automated styling until tagged.</p>}
    </div>
    <Field label="Notes"><textarea ref={notesRef} rows={3} value={draft.notes} onChange={e=>edit('notes',e.target.value)}/></Field>
    {error&&<p role="alert" className="text-sm text-[var(--caution)]">{error}</p>}{msg&&<p role="status" className="text-sm text-[var(--positive)]">{msg}</p>}
    <div className="toolbar"><button type="button" className="ui-button ui-primary flex-1" disabled={busy} onClick={save}>{busy?'Saving…':'Save Changes'}</button>
      {!hideLifecycleActions&&item.stage==='ordered'&&<button type="button" className="ui-button" disabled={busy} onClick={()=>run(async()=>{await patch({stage:'owned',status:'Kept'});edit('status','Kept')},'Marked received')}>Mark received</button>}
      {!hideLifecycleActions&&!isWatch&&item.isRejected&&item.status==='Out of style'&&<button type="button" className="ui-button" disabled={busy} onClick={()=>run(async()=>{await patch({stage:'owned',status:'Kept',isRejected:false,rejectionReasons:[]});edit('status','Kept')},'Restored to wardrobe')}>Undo rejection</button>}
      {!hideLifecycleActions&&!isWatch&&!item.isRejected&&onReject&&<button type="button" className="ui-button text-[var(--caution)]" disabled={busy} onClick={onReject}>Out of Style</button>}
    </div>
  </section>
}
