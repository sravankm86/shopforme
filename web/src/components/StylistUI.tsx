'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ZoomView,type ZoomPhoto } from './Zoom';
import { Icon, type IconName } from './StylistIcons';
import { formatMoney, mediaUrl, primaryMediaId, outfitMatchesWeather, sortedMedia, outfitCoverMediaId } from './format';
import { wasCents } from '../lib/price-watch';
import { occasionLabel } from './occasion-groups';
import { Photo,PhotoPriorityContext,SafeImage } from './Photo';
import { slidePriority } from './image-loading';
import { cleanMediaId } from '../lib/ai/clean-photo';
export { Photo,SafeImage } from './Photo';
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
// Dec 29 (his pick "Ask first"): an item found for a Generate stays out of Shop (Unconfirmed) until he keeps an outfit with it.
export const foundPending=(i:ItemRecord)=>i.stage==='watchlist'&&i.status==='Unconfirmed';
export const shopVisible=(i:ItemRecord)=>itemVisible(i)&&i.stage==='watchlist'&&!foundPending(i);
export const lookVisible=(o:OutfitRecord)=>!o.isRejected&&!o.isRetired;
export function ownedLook(o:OutfitRecord,items:Map<string,ItemRecord>){
  return lookVisible(o)&&!o.isBroken&&!o.isTentative&&o.items.length>0&&o.items.every(e=>items.get(e.itemId)?.stage==='owned'&&itemVisible(items.get(e.itemId)!));
}
/** Dec 24 (his words): "An outfit can contain to buy items or owned items." A to-buy look holds at least one item on Watching. */
export function toBuyCount(o:OutfitRecord,items:Map<string,ItemRecord>){return o.items.filter(e=>items.get(e.itemId)?.stage==='watchlist').length}
export function toBuyLook(o:OutfitRecord,items:Map<string,ItemRecord>){
  return lookVisible(o)&&!o.isBroken&&o.items.length>0&&toBuyCount(o,items)>0&&o.items.every(e=>{const it=items.get(e.itemId);return !!it&&itemVisible(it)&&(it.stage==='owned'||it.stage==='watchlist')});
}
export function itemLooks(item:ItemRecord,looks:OutfitRecord[],items:Map<string,ItemRecord>){
  // Owned looks first, then looks with items to buy.
  return looks.filter(o=>o.items.some(e=>e.itemId===item.id)&&(ownedLook(o,items)||toBuyLook(o,items))).sort((a,b)=>Number(toBuyLook(a,items))-Number(toBuyLook(b,items)));
}
export function matchText(text:string,query:string){return query.toLowerCase().trim().split(/\s+/).every(w=>text.toLowerCase().includes(w))}
export function itemText(i:ItemRecord){return [i.name,i.shortName,i.brandName,i.color,i.category,i.notes].join(' ')}
export function lookText(o:OutfitRecord,items:Map<string,ItemRecord>,scenarios:ScenarioRecord[]){return [o.name,o.notes,scenarios.filter(s=>s.id===o.scenarioId).map(occasionLabel).join(' '),...o.items.map(e=>items.get(e.itemId)).filter((i):i is ItemRecord=>!!i).map(itemText)].join(' ')}
export function lookLabel(o:OutfitRecord,items:Map<string,ItemRecord>){return o.name||o.items.map(e=>items.get(e.itemId)).filter((i):i is ItemRecord=>!!i).slice(0,3).map(itemLabel).join(' · ')||'Outfit #'+o.outfitNumber}
export const lookCold=(o:OutfitRecord,items:Map<string,ItemRecord>)=>o.items.some(e=>e.role==='warm'||items.get(e.itemId)?.weatherMode==='Cold');
export function matchesLookWeather(o:OutfitRecord,items:Map<string,ItemRecord>,weather:'All'|'Hot'|'Cold'){return outfitMatchesWeather(o,items,weather)}
export { sortedMedia };
export function itemMedia(item?:ItemRecord){return item?primaryMediaId(item.media):null}
/** Dec 27 (his words): "This clean image is used in the collages." Falls back to the main photo until it's ready. */
export function collageMedia(item:ItemRecord){return cleanMediaId(item.collageCutoutUrl)??itemMedia(item)}
export function Collage({outfit,items}:{outfit:OutfitRecord;items:Map<string,ItemRecord>}){
  const ids=outfit.items.map(e=>items.get(e.itemId)).filter((i):i is ItemRecord=>!!i);
  return <div className={'col n'+Math.min(ids.length,6)+(ids.length<2?' one':'')}>{ids.map(i=><Photo key={i.id} id={collageMedia(i)} alt={itemLabel(i)} w={400}/>)}</div>
}
export function LookPhoto({outfit,items,full=false}:{outfit:OutfitRecord;items:Map<string,ItemRecord>;full?:boolean}){
  const id=outfitCoverMediaId(outfit);
  return <span className="look-cover">{id?<Photo id={id} lazy={!full} w={full?undefined:400} progressive={full}/>:<Collage outfit={outfit} items={items}/>}</span>;
}
export function Chip({on=false,children,onClick,ariaLabel,icon=false,disabled=false}:{on?:boolean;children:ReactNode;onClick:()=>void;ariaLabel?:string;icon?:boolean;disabled?:boolean}){
  return <button type="button" className={'chip'+(on?' on':'')+(icon?' ic':'')} aria-label={ariaLabel} aria-pressed={on} disabled={disabled} onClick={onClick}>{children}</button>;
}
export function Search({query,setQuery,placeholder,children}:{query:string;setQuery:(q:string)=>void;placeholder:string;children?:ReactNode}){
  return <div className="srow"><label className="sbox"><Icon name="search" size={18}/><input aria-label={placeholder} placeholder={placeholder} autoComplete="off" value={query} onChange={e=>setQuery(e.target.value)}/></label>{children}</div>;
}
export function FilterChips({options,selected,onChange}:{options:{id:string;label:string;count:number}[];selected:string;onChange:(value:string)=>void}){
  const [more,setMore]=useState(false);const [fit,setFit]=useState(4);const row=useRef<HTMLDivElement>(null);
  const sorted=[...options].filter(x=>x.count>0).sort((a,b)=>b.count-a.count);
  const sig=sorted.map(x=>x.id+x.count).join('|');
  // The row is one line, always: show as many chips as fit and put the rest under More.
  useLayoutEffect(()=>{setFit(4)},[sig]);
  useLayoutEffect(()=>{const el=row.current;if(!el||fit<=1)return;const kids=[...el.children].filter(c=>c.classList.contains('chip')) as HTMLElement[];const last=kids.at(-1);const pad=parseFloat(getComputedStyle(el).paddingRight)||0;if(last&&last.offsetLeft+last.offsetWidth>el.clientWidth-pad+1)setFit(f=>f-1)});
  useEffect(()=>{const el=row.current;if(!el||typeof ResizeObserver==='undefined')return;let w=el.clientWidth;const ro=new ResizeObserver(()=>{if(Math.abs(el.clientWidth-w)>2){w=el.clientWidth;setFit(4)}});ro.observe(el);return()=>ro.disconnect()},[]);
  // A tap anywhere outside the open More menu closes it and does nothing else.
  useEffect(()=>{if(!more)return;const close=(e:Event)=>{if(row.current&&!row.current.contains(e.target as Node)){e.stopPropagation();e.preventDefault();setMore(false)}};document.addEventListener('click',close,true);return()=>document.removeEventListener('click',close,true)},[more]);
  const visible=sorted.slice(0,fit),overflow=sorted.slice(fit);
  const choose=(id:string)=>{onChange(selected===id?'':id);setMore(false)};
  const chosen=overflow.find(x=>x.id===selected);
  return <div className="fl" ref={row}>{visible.map(x=><Chip key={x.id} on={selected===x.id} onClick={()=>choose(x.id)}>{x.label}<span className="n">{x.count}</span></Chip>)}{overflow.length>0&&<button className={'chip'+(chosen?' on':'')} aria-expanded={more} onClick={()=>chosen?choose(chosen.id):setMore(!more)}>{chosen?<>{chosen.label}<span className="n">{chosen.count}</span></>:'More'}<Icon name="down" size={14}/></button>}{more&&overflow.length>0&&<div className="menu" role="menu">{overflow.map(x=><button key={x.id} role="menuitem" onClick={()=>choose(x.id)}>{x.label}<span>{x.count}</span></button>)}</div>}</div>
}
export function WeatherChips({value,onChange}:{value:'All'|'Hot'|'Cold';onChange:(v:'All'|'Hot'|'Cold')=>void}){
  return <>{(['Hot','Cold'] as const).map(w=><Chip key={w} on={value===w} onClick={()=>onChange(value===w?'All':w)}><Icon name={w==='Hot'?'sun':'snow'} size={17}/>{w}</Chip>)}</>
}
export function Action({icon,label,onClick,primary=false,kept=false,dot=false,disabled=false}:{icon:IconName;label:string;onClick:()=>void;primary?:boolean;kept?:boolean;dot?:boolean;disabled?:boolean}){
 return <button type="button" className={'qa'+(primary?' pri':'')+(kept?' on':'')} disabled={disabled} aria-pressed={primary?kept:undefined} onClick={onClick}><span className="c"><Icon name={icon} size={21} filled={primary&&kept}/></span>{label}{dot&&<span className="nd"/>}</button>;
}
/** Dec 22: the one "AI is working" look everywhere: a light passes top to bottom over the thing being made
 *  (a photo, a collage, or an empty frame where the result will land). */
export function AiWorking({children,label='Working',className=''}:{children?:ReactNode;label?:string;className?:string}){return <div className={'aiw '+className} role="status" aria-label={label}>{children}<span className="scan"/></div>}
export function Loom({count=1}:{count?:number}){return <>{Array.from({length:count},(_,i)=><AiWorking key={i} className="loom" label="Working"/>)}</>}
export function CardDrawing({src}:{src?:string}){return <div className="extract" style={{height:440}}><AiWorking className="card-ph" label="Reading item">{src&&<SafeImage src={src} alt=""/>}</AiWorking></div>}
/** Validation feedback belongs beside the affected control; warnings never look like blockers. */
export function FieldMessage({children,id,tone='error'}:{children:ReactNode;id?:string;tone?:'error'|'hint'}){
 return children?<p id={id} className={'field-message '+(tone==='error'?'err':'hint')} role={tone==='error'?'alert':undefined}>{children}</p>:null;
}
export function Price({item}:{item:ItemRecord}){const was=wasCents(item);return <span>{formatMoney(item.priceCents,item.currency)} {was!=null&&<s>{formatMoney(was,item.currency)}</s>}</span>}
/** Sheets are for taps only. Anything you type in is a full page (full), with its main button at the bottom so it sits above the keyboard. */
export function Overlay({title,onClose,children,full=false,save,saveLabel='Save',disabled=false,footer,onBack}:{title:string;onClose:()=>void;children:ReactNode;full?:boolean;save?:()=>void;saveLabel?:ReactNode;disabled?:boolean;footer?:ReactNode;/** A sub-page: the top-left button goes back instead of closing. */onBack?:()=>void}){
 const root=useRef<HTMLElement>(null);const close=useRef(onClose);close.current=onClose;const back=useRef(onBack);back.current=onBack;
 useEffect(()=>{const prev=document.activeElement as HTMLElement|null;root.current?.focus({preventScroll:true});function key(e:KeyboardEvent){if(document.querySelectorAll('.stylist [role=dialog]')[document.querySelectorAll('.stylist [role=dialog]').length-1]!==root.current)return;if(e.key==='Escape'){e.stopPropagation();(back.current??close.current)()}if(e.key==='Tab'){const els=[...root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea,select,a[href]')??[]].filter(x=>x.getClientRects().length);const first=els[0],last=els.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}}document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);prev?.focus({preventScroll:true})}},[]);
 const x=onBack?<button className="ib" onClick={onBack} aria-label="Back"><Icon name="back" size={20}/></button>:<button className="ib" onClick={onClose} aria-label="Close"><Icon name="x" size={20}/></button>;
 const foot=footer??(save?<button className="btn" disabled={disabled} onClick={save}>{saveLabel}</button>:null);
 return full?<section className="fs" ref={root} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}><div className="top">{x}<h3>{title}</h3><span style={{width:40}}/></div><div className="bd">{children}</div>{foot&&<div className="ft">{foot}</div>}</section>:<><div className="scrim" onClick={onClose}/><section className="sh" ref={root} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}><div className="gr"/><div className="sb"><h3>{title}<span className="x">{x}</span></h3>{children}</div></section></>;
}
export interface Slide {key:string; title:string;content:ReactNode;thumb:ReactNode;product?:boolean;open?:()=>void;mediaId?:string;/** Being replaced by a running job: shows the progress scan over it. */busy?:boolean}
export function Viewer({slides,title,weather,onClose,actions,below,more,onSlide,busy=false,focusKey,headerActions,above,hideThumbs=false,locked=false,twoLine=false,strip,zoom}:{slides:Slide[];title:string;weather?:'Hot'|'Cold';onClose:()=>void;actions:ReactNode;below?:ReactNode;more?:()=>void;onSlide?:(s:Slide)=>void;busy?:boolean;focusKey?:string;headerActions?:ReactNode;above?:ReactNode;hideThumbs?:boolean;locked?:boolean;/** Dec 24: a long title wraps to two lines. */twoLine?:boolean;/** Dec 24: buttons after the photo thumbnails, such as one per item. */strip?:ReactNode;/** Dec 24: photos a tap on a big photo opens, zoomable. */zoom?:ZoomPhoto[]}){
 const [index,setIndex]=useState(0);const [zoomAt,setZoomAt]=useState(-1);const scroller=useRef<HTMLDivElement>(null);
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
 const [readyKey,setReadyKey]=useState<string>(),[preloadKey,setPreloadKey]=useState<string>();
 useEffect(()=>{if(!active)return;const t=setTimeout(()=>setPreloadKey(active.key),1500);return()=>clearTimeout(t)},[active?.key]);
 const preload=!!active&&(readyKey===active.key||preloadKey===active.key);
 useEffect(()=>{if(active){lastKey.current=active.key;onSlide?.(active)}},[active?.key]); // notify only on slide changes
 const go=(n:number)=>{setIndex(n);scroller.current?.scrollTo({left:n*(scroller.current.clientWidth||0),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})};
 return <section className="lv" ref={root} role="dialog" aria-modal="true" aria-label={title}><div className="top"><button className="ib" aria-label="Back" onClick={onClose}><Icon name="back"/></button><div className={'tt'+(twoLine?' t2':'')}>{weather&&<Icon name={weather==='Hot'?'sun':'snow'} size={16}/>}<span>{active?.title||title}</span>{locked&&<span aria-label="Locked outfit"><Icon name="lock" size={15}/></span>}</div>{headerActions??(more?<button className="ib" aria-label="More" onClick={more}><Icon name="more"/></button>:<span style={{width:40}}/>)}</div>{above}<div className="sw" ref={scroller} onScroll={e=>{const el=e.currentTarget;setIndex(Math.round(el.scrollLeft/Math.max(1,el.clientWidth)))}}>{slides.map((s,i)=>{const zi=!s.open&&!s.busy&&zoom?zoom.findIndex(z=>z.key===s.key):-1;const tap=s.open??(zi>=0?()=>setZoomAt(zi):undefined);return <div key={s.key}><div className={'fr'+(s.product?' pp':'')+(zi>=0?' zoomable':'')} onClick={tap} role={tap?'button':undefined} aria-label={zi>=0?'Zoom photo':undefined} tabIndex={tap?0:undefined} onKeyDown={tap?e=>{if(e.key==='Enter'||e.key===' ')tap()}:undefined}><PhotoPriorityContext.Provider value={{priority:slidePriority(i,index,preload),onReady:i===index?()=>setReadyKey(s.key):undefined}}>{s.content}</PhotoPriorityContext.Provider>{s.busy&&<span className="scan" aria-hidden="true"/>}</div></div>})}</div>{busy&&<div className="scan-status" aria-label="Generating" role="status"><div className="scan"/></div>}{!hideThumbs&&(slides.length>1||!!strip)&&<div className="strip">{slides.map((s,i)=><button className={(s.product?'pp ':'')+(i===index?'on':'')+(s.busy?' busy':'')} key={s.key} aria-label={s.busy?s.title+', being redone':s.title} aria-busy={s.busy||undefined} aria-pressed={index===i} onClick={()=>go(i)}>{s.thumb}{s.busy&&<span className="scan" aria-hidden="true"/>}</button>)}{strip&&<><i aria-hidden="true"/>{strip}</>}</div>}{below}{actions&&<div className="acts">{actions}</div>}{zoomAt>=0&&zoom&&<ZoomView photos={zoom} start={zoomAt} name={title} onClose={()=>setZoomAt(-1)}/>}</section>
}

/** Both Wardrobe and Shop use this item shell. Actions on the item sit in the bottom bar, within thumb reach. */
export function ItemViewer({item,slides,onClose,actions,below,more}:{item:ItemRecord;slides:Slide[];onClose:()=>void;actions:ReactNode;below:ReactNode;more?:()=>void}){
 return <Viewer title={itemLabel(item)} slides={slides} onClose={onClose} hideThumbs below={below} actions={actions} more={more} zoom={slides.filter(s=>!s.open&&!s.busy).map(s=>({key:s.key,content:s.content,src:s.mediaId?mediaUrl(s.mediaId):undefined}))}/>;
}

/** One caption under every tile: the name, then markers (New, Check, heart). Fixed height so rows never shift. */
export function Caption({text,kept=false,fresh=false,check=false,meta,toBuy=0,lower=false}:{text:string;kept?:boolean;fresh?:boolean;check?:boolean;meta?:string;toBuy?:number;/** Dec 30: a kept item's price dropped and he hasn't opened it since. */lower?:boolean}){
 return <span className="cap"><span>{text}</span>{meta&&<small className="cm">{meta}</small>}{toBuy>0&&<span className="nw tbuy" role="img" aria-label={'Has '+toBuy+' item'+(toBuy>1?'s':'')+' to buy'}><Icon name="tag" size={14}/></span>}{check&&<span className="nw"><i/>Check</span>}{lower&&<span className="nw"><i/>Lower price</span>}{fresh&&<span className="nw"><i/>New</span>}{kept&&<span className="h" role="img" aria-label="Kept"><Icon name="heart" filled size={13}/></span>}</span>;
}
