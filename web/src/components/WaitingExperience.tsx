'use client';
import {OutfitSketch} from './OutfitSketch';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {ActivityRecord,ItemRecord,OutfitRecord,WardrobePayload} from './types';
import {Icon} from './StylistIcons';
import {LookPhoto,Photo,SafeImage,itemLabel,itemMedia,itemVisible,lookLabel,lookVisible,request,shopVisible} from './StylistUI';
import {runDelayed} from './ui-model';
import {sortedOutfitMedia,sortedTryonCandidates} from './format';
import {resultIds,waitingIsTerminal,snackItems,pairingOptions,pairingTip,tastePair,type WaitingJob,type WaitingMode} from '../lib/waiting-style';

export interface WaitingSession {id:string;runIds?:string[];weathers?:string[];job:WaitingJob;startedAt:number;mode:WaitingMode;outfitId?:string;anchorId?:string;weather?:string;used?:boolean}
const quotes=['Your clothes are having a very productive group meeting.','Plot twist: the perfect outfit was already in your closet.','Behind every great outfit is a chair covered in rejected ones.','Just browsing. A phrase with extraordinary plot potential.','A good shopping day is finding one thing you’ll wear fifty times.','Getting dressed deserves a little magic.'];
const jobTitle:Record<WaitingJob,string>={build_outfits:'Generating outfits',judge_watchlist:'Generating outfits',discover_shopping:'Finding items',generate_tryon:'Preparing your try-on'};

export function WaitingExperience({session,run,data,onBackground,onContinue,onOffer,onSeen}:{session:WaitingSession;run?:ActivityRecord;data:WardrobePayload;onBackground:()=>void;onContinue:()=>void;onOffer:(engaged:boolean)=>void;onSeen:(kind:'look'|'pick'|'tryon_image',id:string)=>void}){
 const [elapsed,setElapsed]=useState(()=>Math.max(0,Math.floor((Date.now()-session.startedAt)/1000)));
 const [activity,setActivity]=useState(false),[consumed,setConsumed]=useState(!!session.used),[choice,setChoice]=useState(''),[answer,setAnswer]=useState(''),[saving,setSaving]=useState(false),[resultIndex,setResultIndex]=useState(0);
 const root=useRef<HTMLElement>(null),closeRef=useRef(onBackground),continueRef=useRef(onContinue),offerRef=useRef(onOffer);
 closeRef.current=onBackground;continueRef.current=onContinue;offerRef.current=onOffer;
 const terminal=waitingIsTerminal(run)||!!run&&runDelayed(run),success=!!run&&['succeeded','partial'].includes(run.status);
 const fit=useMemo(()=>data.outfits.find(o=>o.id===(session.outfitId??run?.outfitId)),[data.outfits,session.outfitId,run?.outfitId]);
 const anchor=data.items.find(i=>i.id===(session.anchorId??run?.itemId));
 const map=useMemo(()=>new Map(data.items.map(i=>[i.id,i])),[data.items]);
 const [option]=useState(()=>{
  const learned=new Set(data.policies.filter(p=>p.status==='active'&&p.title.startsWith('Waiting taste: ')).map(p=>p.title.slice(15)));
  if(session.mode==='taste'){const pair=tastePair(data.items,learned);return pair?{kind:'taste' as const,pair}:null}
  if(session.mode==='pairing'){const pair=pairingOptions(data.items);return pair?{kind:'pairing' as const,pair}:null}
  if(session.mode==='snack'){const snack=snackItems(data.items);return snack?{kind:'snack' as const,snack}:null}
  return null;
 });
 const offer=!!option&&elapsed>=5&&!consumed&&!terminal;
 const offerEligible=useRef(false);offerEligible.current=offer;
 const terminalRef=useRef(terminal);terminalRef.current=terminal;
 useEffect(()=>{const prev=document.activeElement as HTMLElement|null;root.current?.focus({preventScroll:true});const key=(e:KeyboardEvent)=>{if(Array.from(document.querySelectorAll('.stylist [role=dialog]')).at(-1)!==root.current)return;if(e.key==='Escape'){e.stopImmediatePropagation();if(offerEligible.current)offerRef.current(false);(terminalRef.current?continueRef.current:closeRef.current)()}if(e.key==='Tab'){const els=[...root.current?.querySelectorAll<HTMLElement>('button:not(:disabled)')??[]].filter(x=>x.getClientRects().length);if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1)?.focus()}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0]?.focus()}}};document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);prev?.focus({preventScroll:true})}},[]);
 useEffect(()=>{if(terminal)return;const timer=setInterval(()=>setElapsed(Math.max(0,Math.floor((Date.now()-session.startedAt)/1000))),1000);return()=>clearInterval(timer)},[session.startedAt,terminal]);
 useEffect(()=>{if(terminal&&option&&!consumed&&elapsed>=5){setConsumed(true);offerRef.current(false)}},[terminal,option,consumed,elapsed]);
 const ids=resultIds(run,session.job);
 const grading=success&&run?.payload?.gradingSetId?data.openGradingSets?.find(g=>g.id===run.payload?.gradingSetId):undefined;
 const results=useMemo(()=>{
  if(!success)return [];
  if(session.job==='generate_tryon'){
   if(!fit||!lookVisible(fit)||fit.isBroken||!fit.items.every(e=>{const i=map.get(e.itemId);return !!i&&itemVisible(i)}))return [];
   if(grading)return sortedTryonCandidates(grading.candidates).flatMap(c=>c.imageUrl&&!c.failed?[{key:c.label,kind:'grade' as const,id:fit.id,label:c.layer?c.layer+' · '+c.label:'Try-on '+c.label,url:c.imageUrl}]:[]);
   return sortedOutfitMedia(fit).filter(m=>ids.includes(m.id)).map(m=>({key:m.id,kind:'tryon_image' as const,id:fit.id,label:lookLabel(fit,map),media:m.id}));
  }
  if(session.job==='discover_shopping')return ids.flatMap(id=>{const i=map.get(id);return i&&shopVisible(i)?[{key:id,kind:'pick' as const,id,label:itemLabel(i),media:itemMedia(i)}]:[]});
  return ids.flatMap(id=>{const o=data.outfits.find(x=>x.id===id);return o&&lookVisible(o)&&!o.isBroken&&!o.isTentative&&o.items.every(e=>{const i=map.get(e.itemId);return !!i&&itemVisible(i)})?[{key:id,kind:'look' as const,id,label:lookLabel(o,map),outfit:o}]:[]});
 },[success,session.job,fit,grading,ids.join(','),map,data.outfits]);
 const result=results[Math.min(resultIndex,Math.max(0,results.length-1))];
 const [settled,setSettled]=useState(false);
 useEffect(()=>{if(!terminal)return;const t=setTimeout(()=>setSettled(true),5500);return()=>clearTimeout(t)},[terminal]);
 const fetching=success&&!result&&!settled&&(ids.length>0||!!run?.payload?.gradingSetId);
 const touch=useRef<number|null>(null);
 const seenRef=useRef(new Set<string>());
 useEffect(()=>{if(result&&result.kind!=='grade'&&!seenRef.current.has(result.key)){seenRef.current.add(result.key);onSeen(result.kind,result.id);if(result.kind==='look'&&result.outfit.media.length)onSeen('tryon_image',result.id)}},[result?.key,onSeen]);
 const finish=()=>{if(offerEligible.current)onOffer(false);onContinue()};
 const leave=()=>{if(offerEligible.current)onOffer(false);onBackground()};
 const previewWeather=session.weathers?.length?session.weathers[Math.floor(elapsed/5)%session.weathers.length]:session.weather;
 const chooseTaste=async(a:ItemRecord,b:ItemRecord)=>{if(saving||choice)return;setSaving(true);setAnswer('');try{const saved=await request<{recorded:boolean}>('/api/taste-choice','POST',{userId:data.activeUserId,chosenId:a.id,otherId:b.id});setChoice(a.id);setAnswer(saved.recorded?'Preference noted for future styling.':'You’ve already answered a similar question.')}catch{setAnswer('Couldn’t save this choice. You can try again.')}finally{setSaving(false)}};
 const label=option?.kind==='taste'?'Which feels more like you?':option?.kind==='snack'?'Style snack':'Guess the pairing';
 return <section className="wait-screen" role="dialog" aria-modal="true" aria-label={terminal?'Generation results':jobTitle[session.job]} tabIndex={-1} ref={root}>
  <header className="wait-head"><button className="ib" aria-label={terminal?'Continue':'Continue browsing'} onClick={terminal?finish:leave}><Icon name="back" size={20}/></button><strong>{terminal?(result?(session.job==='discover_shopping'?'Your items are ready':session.job==='generate_tryon'?'Your try-ons are ready':'Your outfits are ready'):'Task update'):jobTitle[session.job]}</strong><span className="wait-spark"><Icon name="spark" size={19}/></span></header>
  {terminal?<><div className="wait-body wait-results">
   {result?<><div className="wait-result-photo" onTouchStart={e=>{touch.current=e.touches[0]?.clientX??null}} onTouchEnd={e=>{const x=touch.current;touch.current=null;if(x===null)return;const dx=(e.changedTouches[0]?.clientX??x)-x;if(Math.abs(dx)>45)setResultIndex(i=>Math.max(0,Math.min(results.length-1,i+(dx<0?1:-1))))}}>{result.kind==='look'?<LookPhoto outfit={result.outfit} items={map} full/>:result.kind==='grade'?<SafeImage src={result.url} alt={result.label} priority="high"/>:<Photo id={result.media} alt={result.label} progressive/>}</div><div className="wait-result-label">{result.label}{results.length>1&&<span>{Math.min(resultIndex+1,results.length)} / {results.length}</span>}</div>{results.length>1&&<div className="wait-thumbs">{results.map((r,i)=><button key={r.key} aria-label={r.label} aria-pressed={r.key===result.key} className={r.key===result.key?'on':''} onClick={()=>setResultIndex(i)}>{r.kind==='look'?<LookPhoto outfit={r.outfit} items={map}/>:r.kind==='grade'?<SafeImage src={r.url} alt="" priority="low" lazy/>:<Photo id={r.media} w={400}/>}</button>)}</div>}{grading&&<p className="wait-secondary">You can grade these images from the outfit’s Grade action.</p>}{run?.status==='partial'&&<p className="wait-secondary">{run.body}</p>}</>:fetching?<div className="wait-message" role="status"><div className="sp"/><p>Loading your results…</p></div>:<div className="wait-message"><Icon name={success?'check':'x'} size={28}/><h3>{success?'No new results to show':run&&runDelayed(run)?'Taking longer than expected':'Task not completed'}</h3><p>{run?.body||'You can return to your previous screen and check Tasks.'}</p></div>}
  </div><footer className="wait-footer"><button className="btn" onClick={finish}>Continue</button></footer></>:<>
  <div className="wait-body"><div className="wait-status" role="status"><i/>Working in the background</div>
   {activity&&option?<div className="wait-activity">
    {option.kind==='snack'?<><h3>{option.snack.title}</h3><div className="wait-pair">{option.snack.items.map(i=><div key={i.id}><Photo id={itemMedia(i)} alt={itemLabel(i)} w={400}/></div>)}</div><p>{option.snack.tip}</p></>:option.kind==='pairing'?<><h3>What would you pair this with?</h3><div className="wait-anchor"><Photo id={itemMedia(option.pair.anchor)} alt={itemLabel(option.pair.anchor)} w={400}/></div><div className="wait-pair">{option.pair.choices.map(i=><button key={i.id} aria-pressed={choice===i.id} onClick={()=>{setChoice(i.id);setAnswer(pairingTip(option.pair.anchor,i))}}><Photo id={itemMedia(i)} alt={itemLabel(i)} w={400}/><span>{itemLabel(i)}</span></button>)}</div></>:<><h3>Which feels more like you?</h3><div className="wait-pair">{option.pair.map((i,j)=><button key={i.id} disabled={saving||!!choice} aria-pressed={choice===i.id} onClick={()=>void chooseTaste(i,option.pair[1-j])}><Photo id={itemMedia(i)} alt={itemLabel(i)} w={400}/><span>{itemLabel(i)}</span></button>)}</div><p className="wait-secondary">Your choice is a soft preference for future styling.</p></>}
    {answer&&<p role="status" className="wait-secondary">{answer}</p>}<button className="chip" onClick={()=>setActivity(false)}>Back to animation</button>
   </div>:<><div className="wait-illustration"><OutfitSketch items={data.items} anchor={anchor} weather={previewWeather} fixed={fit?fit.items.flatMap(e=>map.get(e.itemId)??[]):undefined} quote={false}/></div><p className="wait-quote">{quotes[(Math.floor(elapsed/8)+session.id.charCodeAt(0))%quotes.length]}</p>{offer&&<button className="chip wait-offer" onClick={()=>{setConsumed(true);onOffer(true);setActivity(true)}}>{label}<Icon name="down" size={14}/></button>}</>}
  </div><footer className="wait-footer"><button className="btn" onClick={leave}>Continue browsing</button><span className="wait-secondary">We’ll let you know when it’s ready.</span></footer></>}
 </section>;
}
