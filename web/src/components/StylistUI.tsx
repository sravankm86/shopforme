'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './StylistIcons';
import { formatMoney, mediaUrl, primaryMediaId, outfitMatchesWeather, sortedMedia, outfitCoverMediaId } from './format';
import { occasionLabel } from './occasion-groups';
import type { ItemRecord, OutfitRecord, MediaThumb, ScenarioRecord } from './types';

export async function request<T = Record<string,unknown>>(url:string,method='GET',body?:unknown):Promise<T> {
  const response=await fetch(url,{method,cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'Request failed ('+response.status+')');
  return data as T;
}
export const itemLabel=(i:ItemRecord)=>(i.shortName||i.name||'').replace(/^Untitled piece$/i,'Untitled item')||'Untitled item';
export const itemVisible=(i:ItemRecord)=>!i.isRejected&&i.decision!=='Passed'&&i.stage!=='archived'&&!['Returned','Worn out','Outgrown','Passed on','Out of style'].includes(i.status);
export const wardrobeVisible=(i:ItemRecord)=>itemVisible(i)&&['owned','ordered'].includes(i.stage);
export const shopVisible=(i:ItemRecord)=>itemVisible(i)&&i.stage==='watchlist';
export const lookVisible=(o:OutfitRecord)=>!o.isRejected&&!o.isRetired;
export function ownedLook(o:OutfitRecord,items:Map<string,ItemRecord>){
  return lookVisible(o)&&!o.isBroken&&!o.isTentative&&o.items.length>0&&o.items.every(e=>items.get(e.itemId)?.stage==='owned'&&itemVisible(items.get(e.itemId)!));
}
export function itemLooks(item:ItemRecord,looks:OutfitRecord[],items:Map<string,ItemRecord>){
  return looks.filter(o=>lookVisible(o)&&!o.isBroken&&o.items.some(e=>e.itemId===item.id)&&(item.stage==='watchlist'?o.items.every(e=>e.itemId===item.id||(items.get(e.itemId)?.stage==='owned'&&itemVisible(items.get(e.itemId)!))):ownedLook(o,items)));
}
export function matchText(text:string,query:string){return query.toLowerCase().trim().split(/\s+/).every(w=>text.toLowerCase().includes(w))}
export function itemText(i:ItemRecord){return [i.name,i.shortName,i.brandName,i.color,i.category,i.notes].join(' ')}
export function lookText(o:OutfitRecord,items:Map<string,ItemRecord>,scenarios:ScenarioRecord[]){return [o.name,o.notes,scenarios.filter(s=>s.id===o.scenarioId).map(occasionLabel).join(' '),...o.items.map(e=>items.get(e.itemId)).filter((i):i is ItemRecord=>!!i).map(itemText)].join(' ')}
export function lookLabel(o:OutfitRecord,items:Map<string,ItemRecord>){return o.name||o.items.map(e=>items.get(e.itemId)).filter((i):i is ItemRecord=>!!i).slice(0,3).map(itemLabel).join(' · ')||'Outfit #'+o.outfitNumber}
export const lookCold=(o:OutfitRecord,items:Map<string,ItemRecord>)=>o.items.some(e=>e.role==='warm'||items.get(e.itemId)?.weatherMode==='Cold');
export function matchesLookWeather(o:OutfitRecord,items:Map<string,ItemRecord>,weather:'All'|'Hot'|'Cold'){return outfitMatchesWeather(o,items,weather)}
export { sortedMedia };
export function itemMedia(item?:ItemRecord){return item?primaryMediaId(item.media):null}
export function Photo({id,alt='',lazy=false}:{id?:string|null;alt?:string;lazy?:boolean}){
  return id?<img src={mediaUrl(id)} alt={alt} loading={lazy?'lazy':undefined} draggable={false}/>:<span className="photo-empty"><Icon name="image" size={30}/></span>;
}
export function Collage({outfit,items}:{outfit:OutfitRecord;items:Map<string,ItemRecord>}){
  const ids=outfit.items.map(e=>items.get(e.itemId)).filter((i):i is ItemRecord=>!!i);
  return <div className={'col'+(ids.length<2?' one':'')} style={ids.length>4?{gridTemplateRows:'repeat('+Math.ceil(ids.length/2)+',minmax(0,1fr))'}:undefined}>{ids.map(i=><Photo key={i.id} id={itemMedia(i)} alt={itemLabel(i)}/>)}</div>
}
export function LookPhoto({outfit,items}:{outfit:OutfitRecord;items:Map<string,ItemRecord>}){
  const id=outfitCoverMediaId(outfit);
  return <span className="look-cover">{id?<Photo id={id} lazy/>:<Collage outfit={outfit} items={items}/>} {outfit.isLocked&&<span className="look-lock" aria-label="Locked outfit"><Icon name="lock" size={14}/></span>}</span>;
}
export function Chip({on=false,children,onClick,ariaLabel,icon=false,disabled=false}:{on?:boolean;children:ReactNode;onClick:()=>void;ariaLabel?:string;icon?:boolean;disabled?:boolean}){
  return <button type="button" className={'chip'+(on?' on':'')+(icon?' ic':'')} aria-label={ariaLabel} aria-pressed={on} disabled={disabled} onClick={onClick}>{children}</button>;
}
export function Search({query,setQuery,placeholder,children}:{query:string;setQuery:(q:string)=>void;placeholder:string;children?:ReactNode}){
  return <div className="srow"><label className="sbox"><Icon name="search" size={18}/><input aria-label={placeholder} placeholder={placeholder} autoComplete="off" value={query} onChange={e=>setQuery(e.target.value)}/></label>{children}</div>;
}
export function FilterChips({options,selected,onChange}:{options:{id:string;label:string;count:number}[];selected:string;onChange:(value:string)=>void}){
  const [more,setMore]=useState(false);
  const sorted=[...options].filter(x=>x.count>0).sort((a,b)=>b.count-a.count);
  const visible=sorted.slice(0,4),overflow=sorted.slice(4);
  const choose=(id:string)=>{onChange(selected===id?'':id);setMore(false)};
  const chosen=overflow.find(x=>x.id===selected);
  return <div className="fl">{visible.map(x=><Chip key={x.id} on={selected===x.id} onClick={()=>choose(x.id)}>{x.label}<span className="n">{x.count}</span></Chip>)}{overflow.length>0&&<button className={'chip'+(chosen?' on':'')} aria-expanded={more} onClick={()=>chosen?choose(chosen.id):setMore(!more)}>{chosen?<>{chosen.label}<span className="n">{chosen.count}</span></>:'More'}<Icon name="down" size={14}/></button>}{more&&overflow.length>0&&<div className="menu" role="menu">{overflow.map(x=><button key={x.id} role="menuitem" onClick={()=>choose(x.id)}>{x.label}<span>{x.count}</span></button>)}</div>}</div>
}
export function WeatherChips({value,onChange}:{value:'All'|'Hot'|'Cold';onChange:(v:'All'|'Hot'|'Cold')=>void}){
  return <>{(['Hot','Cold'] as const).map(w=><Chip key={w} icon ariaLabel={w+' weather'} on={value===w} onClick={()=>onChange(value===w?'All':w)}><Icon name={w==='Hot'?'sun':'snow'} size={19}/></Chip>)}</>
}
export function Action({icon,label,onClick,primary=false,kept=false,dot=false,disabled=false}:{icon:IconName;label:string;onClick:()=>void;primary?:boolean;kept?:boolean;dot?:boolean;disabled?:boolean}){
 return <button type="button" className={'qa'+(primary?' pri':'')+(kept?' on':'')} disabled={disabled} aria-pressed={primary?kept:undefined} onClick={onClick}><span className="c"><Icon name={icon} size={21} filled={primary&&kept}/></span>{label}{dot&&<span className="nd"/>}</button>;
}
export function Loom({count=1}:{count?:number}){return <>{Array.from({length:count},(_,i)=><div className="loom" key={i} role="status" aria-label="Working"><i/><i/><i/></div>)}</>}
export function CardDrawing(){return <div className="extract" style={{height:440}} role="status" aria-label="Reading item"><svg className="card" viewBox="0 0 120 150"><rect x="1" y="1" width="118" height="148" rx="16"/></svg><span className="dots"><i/><i/><i/></span></div>}
export function Price({item}:{item:ItemRecord}){return <span>{formatMoney(item.priceCents,item.currency)} {item.originalPriceCents!=null&&<s>{formatMoney(item.originalPriceCents,item.currency)}</s>}</span>}
export function Overlay({title,onClose,children,full=false,save,saveLabel='Save',disabled=false}:{title:string;onClose:()=>void;children:ReactNode;full?:boolean;save?:()=>void;saveLabel?:string;disabled?:boolean}){
 const root=useRef<HTMLElement>(null);const close=useRef(onClose);close.current=onClose;
 useEffect(()=>{const prev=document.activeElement as HTMLElement|null;root.current?.focus({preventScroll:true});function key(e:KeyboardEvent){if(document.querySelectorAll('.stylist [role=dialog]')[document.querySelectorAll('.stylist [role=dialog]').length-1]!==root.current)return;if(e.key==='Escape'){e.stopPropagation();close.current()}if(e.key==='Tab'){const els=[...root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea,select,a[href]')??[]].filter(x=>x.getClientRects().length);const first=els[0],last=els.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}}document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);prev?.focus({preventScroll:true})}},[]);
 const x=<button className="ib" onClick={onClose} aria-label="Close"><Icon name="x" size={20}/></button>;
 return full?<section className="fs" ref={root} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}><div className="top">{x}<h3>{title}</h3>{save?<button className="sv" disabled={disabled} onClick={save}>{saveLabel}</button>:<span style={{width:60}}/>}</div><div className="bd">{children}</div></section>:<><div className="scrim" onClick={onClose}/><section className="sh" ref={root} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}><div className="gr"/><div className="sb"><h3>{title}<span className="x">{x}</span></h3>{children}</div></section></>;
}
export interface Slide {key:string; title:string;content:ReactNode;thumb:ReactNode;product?:boolean;open?:()=>void;mediaId?:string}
export function Viewer({slides,title,weather,onClose,actions,below,more,onSlide,busy=false,focusKey,headerActions,above,hideThumbs=false,locked=false}:{slides:Slide[];title:string;weather?:'Hot'|'Cold';onClose:()=>void;actions:ReactNode;below?:ReactNode;more?:()=>void;onSlide?:(s:Slide)=>void;busy?:boolean;focusKey?:string;headerActions?:ReactNode;above?:ReactNode;hideThumbs?:boolean;locked?:boolean}){
 const [index,setIndex]=useState(0);const scroller=useRef<HTMLDivElement>(null);
 const root=useRef<HTMLElement>(null);const close=useRef(onClose);close.current=onClose;
 useEffect(()=>{function key(e:KeyboardEvent){if(e.key==='Escape'&&Array.from(document.querySelectorAll('.stylist [role=dialog]')).at(-1)===root.current){e.stopImmediatePropagation();close.current()}}document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[]);
 const lastKey=useRef<string|undefined>(undefined);const previousFocus=useRef<string|undefined>(undefined);
 const signature=slides.map(s=>s.key).join('|');
 useLayoutEffect(()=>{
  const nextFocus=focusKey&&focusKey!==previousFocus.current?focusKey:lastKey.current;
  previousFocus.current=focusKey;
  const found=slides.findIndex(s=>s.key===nextFocus);
  const next=found>=0?found:Math.min(index,Math.max(0,slides.length-1));
  setIndex(next);if(scroller.current)scroller.current.scrollLeft=next*scroller.current.clientWidth;
  lastKey.current=slides[next]?.key;
 },[signature,focusKey]);
 const active=slides[Math.min(index,slides.length-1)];
 useEffect(()=>{if(active){lastKey.current=active.key;onSlide?.(active)}},[active?.key]); // notify only on slide changes
 const go=(n:number)=>{setIndex(n);scroller.current?.scrollTo({left:n*(scroller.current.clientWidth||0),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})};
 return <section className="lv" ref={root} role="dialog" aria-modal="true" aria-label={title}><div className="top"><button className="ib" aria-label="Back" onClick={onClose}><Icon name="back"/></button><div className="tt">{weather&&<Icon name={weather==='Hot'?'sun':'snow'} size={16}/>}<span>{active?.title||title}</span>{locked&&<span aria-label="Locked outfit"><Icon name="lock" size={15}/></span>}</div>{headerActions??(more?<button className="ib" aria-label="More" onClick={more}><Icon name="more"/></button>:<span style={{width:40}}/>)}</div>{above}<div className="sw" ref={scroller} onScroll={e=>{const el=e.currentTarget;setIndex(Math.round(el.scrollLeft/Math.max(1,el.clientWidth)))}}>{slides.map(s=><div key={s.key}><div className={'fr'+(s.product?' pp':'')} onClick={s.open} role={s.open?'button':undefined} tabIndex={s.open?0:undefined} onKeyDown={s.open?e=>{if(e.key==='Enter'||e.key===' ')s.open?.()}:undefined}>{s.content}</div></div>)}</div>{busy&&<div className="scan-status" aria-label="Generating" role="status"><div className="scan"/></div>}{!hideThumbs&&slides.length>1&&<div className="strip">{slides.map((s,i)=><button className={(s.product?'pp ':'')+(i===index?'on':'')} key={s.key} aria-label={s.title} aria-pressed={index===i} onClick={()=>go(i)}>{s.thumb}</button>)}</div>}{below}{actions&&<div className="acts">{actions}</div>}</section>
}

/** Both Wardrobe and Shop use this item shell. Only the removal verb/icon differs. */
export function ItemViewer({item,slides,onClose,onEdit,onNote,onRemove,below}:{item:ItemRecord;slides:Slide[];onClose:()=>void;onEdit:()=>void;onNote:()=>void;onRemove:()=>void;below:ReactNode}){
 const watch=item.stage==='watchlist';
 const headerActions=<div className="item-header-icons">
  <button className="ib" aria-label="Edit item" onClick={onEdit}><Icon name="pen" size={19}/></button>
  <button className="ib" aria-label="Note on item" onClick={onNote}><Icon name="note" size={19}/>{item.notes&&<span className="nd"/>}</button>
  <button className="ib" aria-label={watch?'Hide item':'Retire item'} onClick={onRemove}><Icon name={watch?'eyeoff':'retire'} size={19}/></button>
 </div>;
 return <Viewer title={itemLabel(item)} slides={slides} onClose={onClose} hideThumbs headerActions={headerActions} below={below} actions={null}/>;
}
