'use client';
/** Dec 24 (his comment, now built): every big photo zooms. Tap to zoom in where you tapped, tap again to fit;
 *  pinch to zoom, drag to look around, swipe sideways for the next photo, swipe down or X to close. */
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Icon} from './StylistIcons';
import {photoBlob,shareBlob} from './share-photo';

/** src: the photo's full-size address, for Share (Dec 30). */
export type ZoomPhoto={key:string;content:ReactNode;src?:string};

export function ZoomView({photos,start,onClose,name='photo'}:{photos:ZoomPhoto[];start:number;onClose:()=>void;name?:string}){
 const [sharing,setSharing]=useState(false),[shareMsg,setShareMsg]=useState('');
 const share=async(src:string)=>{setSharing(true);setShareMsg('');const r=await shareBlob(await photoBlob(src),name);setSharing(false);if(r==='failed')setShareMsg("Couldn't share this photo. Try again.");else if(r==='saved')setShareMsg('Photo saved')};
 const [i,setI]=useState(Math.max(0,Math.min(start,photos.length-1)));
 const box=useRef<HTMLDivElement>(null),layer=useRef<HTMLDivElement>(null),root=useRef<HTMLElement>(null);
 const st=useRef({s:1,x:0,y:0});
 const close=useRef(onClose);close.current=onClose;
 const paint=(ease=false,dx=0,dy=0,op=1)=>{const el=layer.current;if(!el)return;const {s,x,y}=st.current;el.classList.toggle('ease',ease);el.style.transform=s>1?`translate(${x}px,${y}px) scale(${s})`:`translate(${dx}px,${dy}px)`;el.style.opacity=String(op);box.current?.classList.toggle('in',s>1)};
 const clamp=()=>{const b=box.current;if(!b)return;const c=st.current;if(c.s<=1){c.s=1;c.x=0;c.y=0;return}const W=b.clientWidth,H=b.clientHeight;c.x=Math.min(0,Math.max(W-W*c.s,c.x));c.y=Math.min(0,Math.max(H-H*c.s,c.y))};
 const zoomAt=(px:number,py:number,ns:number,ease=false)=>{const c=st.current;ns=Math.max(1,Math.min(4,ns));c.x=px-(px-c.x)*(ns/c.s);c.y=py-(py-c.y)*(ns/c.s);c.s=ns;clamp();paint(ease)};
 useEffect(()=>{st.current={s:1,x:0,y:0};paint()},[i]);
 useEffect(()=>{root.current?.focus({preventScroll:true});const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopImmediatePropagation();close.current()}if(e.key==='ArrowRight')setI(v=>(v+1)%photos.length);if(e.key==='ArrowLeft')setI(v=>(v-1+photos.length)%photos.length)};document.addEventListener('keydown',key,true);return()=>document.removeEventListener('keydown',key,true)},[photos.length]);
 useEffect(()=>{const b=box.current;if(!b)return;
  const pts=new Map<number,{x:number;y:number}>();
  let g:null|{pinch:true;d:number;s:number;mx:number;my:number;x:number;y:number}|{pinch:false;sx:number;sy:number;x:number;y:number;moved:boolean}=null;
  const rel=(e:PointerEvent)=>{const r=b.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
  const down=(e:PointerEvent)=>{b.setPointerCapture(e.pointerId);pts.set(e.pointerId,rel(e));const c=st.current;
   if(pts.size===2){const [a,q]=[...pts.values()];g={pinch:true,d:Math.hypot(a.x-q.x,a.y-q.y)||1,s:c.s,mx:(a.x+q.x)/2,my:(a.y+q.y)/2,x:c.x,y:c.y}}
   else if(pts.size===1){const p=rel(e);g={pinch:false,sx:p.x,sy:p.y,x:c.x,y:c.y,moved:false}}};
  const move=(e:PointerEvent)=>{if(!pts.has(e.pointerId)||!g)return;pts.set(e.pointerId,rel(e));const c=st.current;
   if(g.pinch&&pts.size>=2){const [a,q]=[...pts.values()];const ns=Math.max(1,Math.min(4,g.s*Math.hypot(a.x-q.x,a.y-q.y)/g.d));const mx=(a.x+q.x)/2,my=(a.y+q.y)/2;c.x=mx-(g.mx-g.x)*(ns/g.s);c.y=my-(g.my-g.y)*(ns/g.s);c.s=ns;clamp();paint();return}
   if(!g.pinch){const p=rel(e),dx=p.x-g.sx,dy=p.y-g.sy;if(Math.abs(dx)+Math.abs(dy)>6)g.moved=true;
    if(c.s>1){c.x=g.x+dx;c.y=g.y+dy;clamp();paint()}else paint(false,dx,Math.max(0,dy),dy>0?Math.max(.4,1-dy/400):1)}};
  const end=(e:PointerEvent)=>{if(!pts.has(e.pointerId))return;const p=rel(e);pts.delete(e.pointerId);if(!g)return;
   if(g.pinch){if(!pts.size)g=null;else{const q=[...pts.values()][0];g={pinch:false,sx:q.x,sy:q.y,x:st.current.x,y:st.current.y,moved:true}}return}
   const dx=p.x-g.sx,dy=p.y-g.sy;const c=st.current;
   if(!g.moved){if(c.s>1){c.s=1;clamp();paint(true)}else zoomAt(p.x,p.y,2.5,true)}
   else if(c.s<=1){if(dy>90&&Math.abs(dy)>Math.abs(dx))close.current();else if(Math.abs(dx)>60&&photos.length>1)setI(v=>(v+(dx<0?1:-1)+photos.length)%photos.length);else paint(true)}
   g=null};
  const wheel=(e:WheelEvent)=>{e.preventDefault();const r=b.getBoundingClientRect();zoomAt(e.clientX-r.left,e.clientY-r.top,st.current.s*(e.deltaY<0?1.15:1/1.15))};
  b.addEventListener('pointerdown',down);b.addEventListener('pointermove',move);b.addEventListener('pointerup',end);b.addEventListener('pointercancel',end);b.addEventListener('wheel',wheel,{passive:false});
  return()=>{b.removeEventListener('pointerdown',down);b.removeEventListener('pointermove',move);b.removeEventListener('pointerup',end);b.removeEventListener('pointercancel',end);b.removeEventListener('wheel',wheel)};
 },[photos.length]);
 const p=photos[i];
 return <section className="zv" ref={root} role="dialog" aria-modal="true" aria-label="Photo" tabIndex={-1}>
  <div className="ztop"><button className="ib" onClick={onClose} aria-label="Close"><Icon name="x"/></button><span className="zc" aria-live="polite">{shareMsg||(photos.length>1?`${i+1} / ${photos.length}`:'')}</span>{p?.src&&<button className="ib" onClick={()=>void share(p.src!)} disabled={sharing} aria-label="Share this photo"><Icon name="share"/></button>}</div>
  <div className="zt" ref={box}><div className="zl" ref={layer} key={p?.key}>{p?.content}</div></div>
  <div className="zdots">{photos.length>1&&photos.map((x,j)=><i key={x.key} className={j===i?'on':''}/>)}</div>
 </section>;
}
