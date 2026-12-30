'use client';
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {Icon,type IconName} from './StylistIcons';
import {Action,AiWorking,Caption,Chip,Collage,FieldMessage,FilterChips,LookPhoto,Loom,Overlay,Photo,SafeImage,Price,Search,Viewer,ItemViewer,WeatherChips,itemLabel,itemLooks,itemMedia,itemText,lookCold,lookLabel,lookText,lookVisible,matchText,matchesLookWeather,ownedLook,toBuyCount,toBuyLook,request,shopVisible,foundPending,itemVisible,sortedMedia,wardrobeVisible,type Slide} from './StylistUI';
import {AddComposer,ItemForm,NoteSheet,OutfitEditor,ReasonSheet,TryonSheet,type Trigger} from './StylistForms';
import {AddOutfits,type BuildExtra} from './AddOutfits';
import {findNote,shortRuns} from './add-outfits';
import {byOrder,moveKey,type ListOrder,type OrderTab} from './list-order';
import {useReorder} from './useReorder';
import {barLine,barScoresFrom,howClose} from './bar-view';
import {inspirationNotesFor} from '../lib/stylist-prefs';
import {collageBlob,photoBlob,shareBlob} from './share-photo';
import {priceDropped} from '../lib/price-watch';
import {similarNote} from '../lib/similar-find';
import {SettingsModal} from './SettingsModal';
// REMOVE WITH TRYON_BLIND_GRADING
import {TryonGradingModal} from './TryonGradingModal';
import {combinedRun,generationPlan,tryonSlots,type GenerationTarget} from './generation-plan';
import {groupOccasions,occasionGroupId,occasionMatchesWeather} from './occasion-groups';
import {runIsActive,canCancelQueuedRun,runDelayed,statusLabel,visibleRunCount,hasUnseenNewPick,profileLoadTarget,outfitHideRestore,newTaskIssues,taskHasIssue,taskIssueResolved} from './ui-model';
import {estimateGeminiCostUsd,mediaUrl,sortedOutfitMedia,sortedTryonCandidates} from './format';
import {isPolicyBlockReason} from '../lib/ai/brief-d-guards';
import {prefillWear,rememberedWear} from '../lib/wear';
import {wardrobeSections} from '../lib/usage-groups';
import {isTypingField} from '../lib/typing-field';
import {emptyBatch,itemsKey,type ClosestOutfit,type EmptyFix} from '../lib/empty-generate';
import {GARMENT_CATEGORIES,type ActivityRecord,type ClientGradingSet,type ItemRecord,type OutfitRecord,type WardrobePayload} from './types';

type Tab='outfits'|'wardrobe'|'shop';
type Selection={type:'outfit'|'item';id:string};
type Sheet={type:'people'|'settings'|'tasks'|'generate'|'add'|'edit-item'|'edit-outfit'|'hide'|'retire'|'note'|'tryon'|'more'|'new';id?:string;stage?:'owned'|'watchlist';kind?:'outfit'|'item';qid?:string};
type Toast={message:string;label?:string;action?:()=>Promise<unknown>;cancel?:()=>Promise<unknown>;persistent?:boolean;runId?:string};
const jobs=new Set(['build_outfits','judge_watchlist','generate_tryon','easy_intake','check_connection']);
const dateToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const runTitle=(r:ActivityRecord)=>r.jobName==='judge_watchlist'?'Generating outfits':r.jobName==='discover_shopping'?'Find items':r.title||r.jobName||'Task';
export function WardrobeApp({onSignOut}:{onSignOut:()=>void}){
 const deepLinkHandled=useRef(false);
 const [reviewedLooks,setReviewedLooks]=useState<Set<string>>(new Set());
 const [seenPicks,setSeenPicks]=useState<Set<string>>(new Set());
 // Dec 30: the price he last saw on each kept item, so a drop shows "Lower price" until he opens it.
 const [priceSeen,setPriceSeen]=useState<Record<string,number>>({});
 // REMOVE WITH TRYON_BLIND_GRADING
 const [activeGradingSetId,setActiveGradingSetId]=useState<string|null>(null);
 const [replacePrompt,setReplacePrompt]=useState<{outfitId:string;gradingSet:ClientGradingSet}|null>(null);
 const [startingTryons,setStartingTryons]=useState<Record<string,boolean>>({});
 const [data,setData]=useState<WardrobePayload|null>(null),[error,setError]=useState(''),[tab,setTab]=useState<Tab>('outfits'),[queries,setQueries]=useState<Record<Tab,string>>({outfits:'',wardrobe:'',shop:''}),[weather,setWeather]=useState<'All'|'Hot'|'Cold'>('All'),[category,setCategory]=useState(''),[shopFilter,setShopFilter]=useState(''),[selection,setSelection]=useState<Selection[]>([]),[sheet,setSheet]=useState<Sheet|null>(null),[toast,setToast]=useState<Toast|null>(null),[parentMediaId,setParentMediaId]=useState<string|undefined>(),[redoLayers,setRedoLayers]=useState<Record<string,('Base'|'Warm')[]|undefined>>({}),[openSec,setOpenSec]=useState<{tab:Tab;id:string}|null>(null),[pendingRunIds,setPendingRunIds]=useState<Record<string,{job:string;count:number;outfitId?:string}>>({});
 const user=useRef(''),version=useRef(0),seen=useRef(new Set<string>()),pending=useRef(new Set<string>()),failedSeen=useRef(new Set<string>()),failedInitFor=useRef(''),doneSeen=useRef(new Set<string>()),doneInitFor=useRef(''),main=useRef<HTMLDivElement>(null),scroll=useRef<Record<Tab,number>>({outfits:0,wardrobe:0,shop:0});
 useEffect(()=>{setOpenSec(null)},[category,weather,queries]);
 const notify=useCallback((message:string,label?:string,action?:()=>Promise<unknown>)=>{setToast({message,label,action})},[]);
 useEffect(()=>{if(!toast)return;if(toast.persistent)return;const t=setTimeout(()=>setToast(null),toast.label?8500:3500);return()=>clearTimeout(t)},[toast]);
 const load=useCallback(async(uid?:string)=>{const target=profileLoadTarget(uid,user.current,localStorage.getItem('shopforme:userId'));if(user.current&&target!==user.current)return;const v=++version.current;try{const result=await request<WardrobePayload>('/api/wardrobe?ui=2'+(target?'&userId='+encodeURIComponent(target):''));if(v!==version.current||(user.current&&target!==user.current))return;user.current=result.activeUserId;localStorage.setItem('shopforme:userId',result.activeUserId);setData(result);setError('')}catch(e){if(v===version.current)setError(e instanceof Error?e.message:'Could not load wardrobe')}},[]);
 useEffect(()=>{void load(localStorage.getItem('shopforme:userId')||undefined);if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>undefined)},[load]);
 const uid=data?.activeUserId??'';
 const refresh=useCallback(()=>load(uid||undefined),[load,uid]);
 const activeRuns=data?.agentRuns.filter(r=>runIsActive(r)&&!runDelayed(r))??[];
 useEffect(()=>{if(!uid)return;try{setReviewedLooks(new Set(JSON.parse(localStorage.getItem('shopforme:reviewed-looks:'+uid)||'[]')))}catch{setReviewedLooks(new Set())}},[uid]);
 useEffect(()=>{if(!uid)return;try{setPriceSeen(JSON.parse(localStorage.getItem('shopforme:price-seen:'+uid)||'{}'))}catch{setPriceSeen({})}},[uid]);
 useEffect(()=>{if(!uid)return;try{setSeenPicks(new Set(JSON.parse(localStorage.getItem('shopforme:seen:'+uid)||'[]')))}catch{setSeenPicks(new Set())}},[uid]);
 useEffect(()=>{if(!uid)return;const timer=setInterval(()=>{if(!document.hidden)void load(uid)},activeRuns.length||Object.keys(pendingRunIds).length?2500:15000);return()=>clearInterval(timer)},[uid,activeRuns.length,pendingRunIds,load]);
 useEffect(()=>{if(!data)return;setPendingRunIds(old=>{const next=Object.fromEntries(Object.entries(old).filter(([id])=>!data.agentRuns.some(r=>r.id===id&&(!runIsActive(r)||runDelayed(r)))));return Object.keys(next).length===Object.keys(old).length?old:next})},[data]);
 const switchMember=(id:string)=>{user.current=id;doneInitFor.current='';doneSeen.current.clear();failedInitFor.current='';failedSeen.current.clear();localStorage.setItem('shopforme:userId',id);setData(null);setTab('outfits');setQueries({outfits:'',wardrobe:'',shop:''});setWeather('All');setCategory('');setShopFilter('');setSelection([]);setSheet(null);setToast(null);setPendingRunIds({});setStartingTryons({});setSeenPicks(new Set());setActiveGradingSetId(null);setReplacePrompt(null);scroll.current={outfits:0,wardrobe:0,shop:0};void load(id)};
 const trigger:Trigger=useCallback(async(job,extra={},quiet=false)=>{const target=user.current;const key=JSON.stringify([target,job,extra]);if(pending.current.has(key))throw new Error('Task already starting');pending.current.add(key);const tryonId=job==='generate_tryon'&&typeof extra.outfitId==='string'?extra.outfitId:undefined;if(tryonId)setStartingTryons(p=>({...p,[tryonId]:true}));try{const r=await request<{runId:string}>('/api/agents/trigger','POST',{userId:target,job,...extra});if(user.current===target){setPendingRunIds(p=>({...p,[r.runId]:{job,count:Number(extra.count??(job==='discover_shopping'?2:5)),outfitId:tryonId}}));await load(target)}return r.runId}finally{pending.current.delete(key);if(tryonId&&user.current===target)setStartingTryons(p=>{const n={...p};delete n[tryonId];return n})}},[load]);
 const triggerBuild=async(targets:GenerationTarget[],anchor?:ItemRecord,note?:string,autoTryon=true,extra:BuildExtra={})=>{
  const target=user.current;const ids:string[]=[];const batchId=crypto.randomUUID();let failure:unknown;
  for(const t of targets){if(user.current!==target)return;try{ids.push(await trigger('build_outfits',{...t,anchorItemId:anchor?.id,autoTryon,batchId,...(note?{note}:{}),...(extra.keepItemIds?.length?{keepItemIds:extra.keepItemIds}:{}),...(extra.skipKinds?.length?{skipKinds:extra.skipKinds}:{}),...(extra.wearKinds?{wearKinds:extra.wearKinds}:{}),...(extra.inspired?{inspired:true}:{})},true))}catch(e){failure=e;break}}
  if(user.current!==target)return;
  if(!ids.length){if(failure)throw failure;return}
  // Dec 27 (his model): with a taste bar, a Generate that falls short starts one find for items to buy.
  if(extra.barBuy)autoBuy.current.set(batchId,new Set(ids));
  // Dec 27 (his "Build as mocked"): every Generate groups under "Just made" at the top of Outfits until he leaves Outfits,
  // split into Ready to wear and Needs items to buy.
  setFromLook(batchId);
  // Dec 23 (his words): with or without an item, Generate "should similar show loaders in placeholder
  // thumbnails in outfits page". No waiting screen; Outfits opens at the top with lit tiles.
  // Looks with a to-buy item he added only show with Owned off, so turn it off for them.
  if([anchor?.id,...(extra.keepItemIds??[])].some(id=>id&&itemMap.get(id)?.stage==='watchlist'))setOwnedOnly(false);
  scroll.current.outfits=0;setSelection([]);setOpenSec(null);if(tab!=='outfits')changeTab('outfits');else main.current?.scrollTo({top:0});
  if(failure)notify('Some outfits could not be queued. The tasks that started will continue.');
 };
 const retry=useCallback((r:ActivityRecord)=>trigger(r.jobName??'',{retryRunId:r.id,...(r.jobName==='generate_tryon'&&r.outfitId?{outfitId:r.outfitId}:{})}),[trigger]);
 useEffect(()=>{
  if(!data||!uid)return;
  const initial=failedInitFor.current!==uid;
  if(initial){failedInitFor.current=uid;failedSeen.current.clear()}
  const issues=newTaskIssues(data.agentRuns,failedSeen.current,jobs,initial);
  setToast(current=>{if(!current?.runId)return current;const r=data.agentRuns.find(r=>r.id===current.runId);return r&&!taskHasIssue(r,data.agentRuns)?null:current});
  const failed=issues[0];if(!failed)return;
  const timeout=failed.status==='queued'||failed.body.includes('never claimed');
  const cancel=async()=>{if(failed.status==='queued'){try{await request('/api/agents/'+failed.id+'/cancel','POST',{userId:uid})}catch(e){await load(uid);throw e}}await load(uid)};
  setToast({runId:failed.id,message:timeout?(failed.jobName==='build_outfits'?'Generating outfits':runTitle(failed))+' is taking too long':runTitle(failed)+' failed',label:'Retry',action:async()=>{if(failed.status==='queued')await cancel();await retry(failed)},cancel:failed.status==='queued'?cancel:undefined});
 },[data,retry,load,uid]);
 useEffect(()=>{if(!data||!uid)return;if(doneInitFor.current!==uid){doneInitFor.current=uid;for(const r of data.agentRuns){if(r.status==='succeeded'||r.status==='partial')doneSeen.current.add(r.id)}return}const doneBuild=data.agentRuns.find(r=>r.jobName==='build_outfits'&&(r.status==='succeeded'||r.status==='partial')&&!doneSeen.current.has(r.id));if(doneBuild){doneSeen.current.add(doneBuild.id);const reqCount=doneBuild.payload?.requestedCount??doneBuild.payload?.count;const madeCount=doneBuild.payload?.createdCount;if(doneBuild.body&&(doneBuild.status==='partial'||(typeof reqCount==='number'&&typeof madeCount==='number'&&madeCount<reqCount))){notify(doneBuild.body)}}const doneGrade=data.agentRuns.find(r=>r.jobName==='generate_tryon'&&r.status==='succeeded'&&r.payload?.gradingSetId&&!doneSeen.current.has(r.id));if(doneGrade?.payload?.gradingSetId){doneSeen.current.add(doneGrade.id);if(data.openGradingSets?.some(s=>s.id===doneGrade.payload?.gradingSetId)){const gradeId=doneGrade.payload.gradingSetId;notify('Try-ons are ready to grade','Grade',async()=>setActiveGradingSetId(gradeId))}}},[data,uid,notify]);

 useEffect(()=>{if(!data||!uid)return;for(const r of data.agentRuns){if(r.jobName!=='generate_tryon'||r.payload?.parentRunId||!['succeeded','partial'].includes(r.status)||r.payload?.gradingSetId||doneSeen.current.has(r.id))continue;doneSeen.current.add(r.id);if(r.outfitId&&r.payload?.createdMediaIds?.length&&selection.at(-1)?.id!==r.outfitId){const id=r.outfitId;notify('Your try-ons are ready','View',async()=>setSelection([{type:'outfit',id}]))}}},[data,uid,selection,notify]);
 const feedback=useCallback((payload:Record<string,unknown>,target=uid)=>request('/api/feedback','POST',{userId:target,...payload}),[uid]);
 const items=data?.items??[],outfits=data?.outfits??[],scenarios=data?.scenarios??[];
 const itemMap=useMemo(()=>new Map(items.map(i=>[i.id,i])),[data?.items]);
 // Dec 24 (his words): looks with items to buy show on Outfits too, "with a filter to just see owned items. This should be selected by default."
 const autoBuy=useRef(new Map<string,Set<string>>());
 const [ownedOnly,setOwnedOnly]=useState(true),[offersSeen,setOffersSeen]=useState<string[]>([]);
 // Dec 29 (his pick "Ask first"): a Generate that falls short offers one Find, never starts it by itself.
 const [localOrder,setLocalOrder]=useState<Record<string,ListOrder>>({});
 const dropRef=useRef<((key:string,over:string)=>void)|null>(null);
 useReorder(main,dropRef,!!data);
 const [shortOffer,setShortOffer]=useState<{batch:string;runs:ActivityRecord[];made:number;asked:number}|null>(null);
 const [fromLook,setFromLook]=useState<string|null>(null);
 // Dec 27: "How close" for one occasion group, from the scores each Generate gives its outfits against the bar.
 const [howOpen,setHowOpen]=useState<string|null>(null);
 // Dec 29 (his ask, "All three"): each list keeps the order he gives it by press and hold; new ones come first.
 const savedOrder:ListOrder={...(data?.members.find(m=>m.id===uid)?.order??{}),...(localOrder[uid]??{})};
 const byNumber=(a:OutfitRecord,b:OutfitRecord)=>b.outfitNumber-a.outfitNumber;
 const visibleOutfits=byOrder(outfits.filter(o=>ownedLook(o,itemMap)||(!ownedOnly&&toBuyLook(o,itemMap))).sort(byNumber),o=>o.id,savedOrder.outfits);
 // Broken but non-hidden outfits can still be repaired through an explicit editor entry.
 const repairOutfits=outfits.filter(o=>lookVisible(o)&&o.isBroken&&!o.isTentative&&!o.isLocked);
 const watched=byOrder(items.filter(shopVisible),i=>i.id,savedOrder.shop),wardrobe=byOrder(items.filter(wardrobeVisible),i=>i.id,savedOrder.wardrobe);
 const filteredLooks=visibleOutfits.filter(o=>occasionMatchesWeather(scenarios,o.scenarioId,weather)&&matchesLookWeather(o,itemMap,weather)&&matchText(lookText(o,itemMap,scenarios),queries.outfits));
 const filteredItems=wardrobe.filter(i=>(weather==='All'||i.weatherMode==='All'||i.weatherMode===weather)&&matchText(itemText(i),queries.wardrobe));
 useEffect(()=>{if(category&&!filteredItems.some(i=>i.category===category))setCategory('')},[category,data,weather,queries]);
 const shownLooks=filteredLooks;
 const shownItems=filteredItems.filter(i=>!category||i.category===category);
 // The whole list for the tab, hidden filters included, so a move keeps every other tile in its place.
 const fullOrder=(t:OrderTab)=>t==='shop'?watched.map(i=>i.id):t==='wardrobe'?wardrobe.map(i=>i.id):byOrder(outfits.filter(lookVisible).sort(byNumber),o=>o.id,savedOrder.outfits).map(o=>o.id);
 dropRef.current=(key,over)=>{const t:OrderTab=tab==='outfits'?'outfits':tab==='wardrobe'?'wardrobe':'shop';const target=uid;const before=localOrder[target]?.[t];const next=moveKey(fullOrder(t),key,over);
  setLocalOrder(v=>({...v,[target]:{...v[target],[t]:next}}));
  request('/api/users/'+target,'PATCH',{order:{[t]:next}}).then(()=>notify('Order saved')).catch(e=>{setLocalOrder(v=>({...v,[target]:{...v[target],[t]:before}}));notify(e instanceof Error?e.message:'Could not save the order.')})};
 const shownShop=watched.filter(i=>(!shopFilter||(shopFilter==='New'?i.decision===null:i.decision==='Liked'))&&matchText(itemText(i),queries.shop));
 // Only log seen once a card actually enters the visible grid (not every row downloaded).
 useEffect(()=>{const el=main.current;if(!el||!uid||typeof IntersectionObserver==='undefined')return;const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;const target=entry.target as HTMLElement;const id=target.dataset.seenId;const kind=target.dataset.seenKind;if(!id||!kind)continue;const key=uid+':'+kind+':'+id;if(seen.current.has(key))continue;seen.current.add(key);observer.unobserve(target);if(kind==='pick'){setSeenPicks(prev=>{const next=new Set(prev).add(id);try{localStorage.setItem('shopforme:seen:'+uid,JSON.stringify([...next]))}catch{}return next})}void feedback({kind,event:'seen',surface:kind==='pick'?'discovery':'outfits_grid',...(kind==='pick'?{itemId:id}:{outfitId:id})}).catch(()=>seen.current.delete(key));if(kind==='look'&&target.dataset.tryon)void feedback({kind:'tryon_image',event:'seen',surface:'outfits_grid',outfitId:id}).catch(()=>undefined)}},{root:el,threshold:0.25});el.querySelectorAll('[data-seen-id]').forEach(x=>observer.observe(x));return()=>observer.disconnect()},[uid,tab,queries,weather,openSec,shopFilter,category,data,feedback]);
 const changeTab=(next:Tab)=>{if(tab===next)return;if(next!=='outfits')setFromLook(null);scroll.current[tab]=main.current?.scrollTop??0;setTab(next);setSelection([]);requestAnimationFrame(()=>{if(main.current)main.current.scrollTop=scroll.current[next]})};
 const open=(type:Selection['type'],id:string)=>{setParentMediaId(undefined);setSelection(prev=>[...prev,{type,id}])};
 const closeView=()=>{setParentMediaId(undefined);setSelection(prev=>prev.slice(0,-1))};
 const closeSheet=()=>setSheet(null);
 // Back is back: every page or sheet that opens adds one history step, and the phone's Back closes the top one.
 const layers=selection.length+(sheet?1:0);
 const hist=useRef({depth:0,pushed:0,skip:0,popping:false});
 const closeTop=useRef<()=>void>(()=>undefined);
 closeTop.current=()=>{if(sheet)setSheet(null);else if(selection.length)closeView()};
 useEffect(()=>{const h=hist.current;if(layers>h.depth){for(let n=h.depth;n<layers;n++){try{history.pushState({sfm:h.pushed+1},'');h.pushed++}catch{}}}else if(layers<h.depth&&!h.popping){const back=Math.min(h.pushed,h.depth-layers);if(back>0){h.skip++;h.pushed-=back;try{history.go(-back)}catch{h.skip--;h.pushed+=back}}}h.popping=false;h.depth=layers},[layers]);
 useEffect(()=>{const onPop=()=>{const h=hist.current;if(h.skip>0){h.skip--;return}if(h.pushed>0)h.pushed--;if(h.depth===0)return;h.popping=true;closeTop.current()};addEventListener('popstate',onPop);return()=>removeEventListener('popstate',onPop)},[]);
 // Keep pages above the on-screen keyboard: size the app to the visible part of the screen.
 useEffect(()=>{const vv=window.visualViewport;if(!vv)return;const root=document.documentElement;
  // Dec 26 (his words): "When i click on the text box, the keyboard is covering the text box". Once the page has
  // shrunk to the space above the keyboard, bring the focused box back into view inside its scrolling page.
  const keep=()=>{const el=document.activeElement;if(el instanceof HTMLElement&&isTypingField(el)&&el.closest('.stylist'))requestAnimationFrame(()=>el.scrollIntoView({block:'nearest',inline:'nearest'}))};
  const set=()=>{root.style.setProperty('--vvh',vv.height+'px');root.style.setProperty('--vvt',vv.offsetTop+'px');keep()};
  const focus=()=>{window.setTimeout(keep,320)};
  set();vv.addEventListener('resize',set);vv.addEventListener('scroll',set);document.addEventListener('focusin',focus);
  return()=>{vv.removeEventListener('resize',set);vv.removeEventListener('scroll',set);document.removeEventListener('focusin',focus)}},[]);
 const update=async(kind:'item'|'outfit',id:string,body:Record<string,unknown>)=>{
  const target=user.current;const key=kind+id;if(pending.current.has(key))throw new Error('Update already in progress');pending.current.add(key);
  const original=kind==='item'?items.find(i=>i.id===id):outfits.find(o=>o.id===id);++version.current;
  setData(d=>d?{...d,[kind==='item'?'items':'outfits']:(kind==='item'?d.items:d.outfits).map(r=>r.id===id?{...r,...body}:r)}:d);
  try{await request('/api/'+(kind==='item'?'items':'outfits')+'/'+id,'PATCH',body);await load(target)}
  catch(e){if(user.current===target&&original)setData(d=>d?{...d,[kind==='item'?'items':'outfits']:(kind==='item'?d.items:d.outfits).map(r=>r.id===id?original:r)}:d);throw e}finally{pending.current.delete(key)}
 };
 const handle=async(fn:()=>Promise<unknown>)=>{try{await fn()}catch(e){notify(e instanceof Error?e.message:'Could not save')}};
 const selectSheet=(type:Sheet['type'],id?:string,kind?:Sheet['kind'])=>setSheet({type,id,kind});
 const watchedAction=async(i:ItemRecord,decision:'Liked'|null)=>{notify(decision==='Liked'?'Kept':'No longer kept');await update('item',i.id,{decision,isRejected:false});await feedback({kind:'pick',itemId:i.id,event:decision?'liked':'cleared',surface:'shop'}).catch(()=>undefined)};
 const lowerPrice=(it:ItemRecord)=>priceDropped(it)&&priceSeen[it.id]!==it.priceCents;
 const seePrice=(it:ItemRecord)=>{if(!lowerPrice(it)||it.priceCents==null)return;setPriceSeen(prev=>{const next={...prev,[it.id]:it.priceCents!};try{localStorage.setItem('shopforme:price-seen:'+uid,JSON.stringify(next))}catch{}return next})};
 // Dec 30: share a photo to the phone's share sheet (a computer downloads it).
 const sharePhoto=async(src:string|null,name:string,collage?:string[])=>{closeSheet();const r=await shareBlob(collage?await collageBlob(collage):src?await photoBlob(src):null,name);if(r==='failed')notify("Couldn't share this photo. Try again.");else if(r==='saved')notify('Photo saved')};
 const shareOutfitPhoto=(look:OutfitRecord)=>{const m=parentMediaId&&look.media.find(x=>x.id===parentMediaId);if(m)return sharePhoto(mediaUrl(m.id),lookLabel(look,itemMap));const srcs=look.items.flatMap(e=>{const it=itemMap.get(e.itemId);const mid=it&&itemMedia(it);return mid?[mediaUrl(mid,800)]:[]});return sharePhoto(null,lookLabel(look,itemMap),srcs)};
 // Dec 30: Find similar from a Shop item's ••• menu: one search (about 1.5¢); the finds land in New.
 const findSimilar=(it:ItemRecord)=>handle(async()=>{closeSheet();await trigger('discover_shopping',{category:it.category,weatherMode:it.weatherMode,note:similarNote(it)});notify('Finding similar items')});
 const toWardrobe=async(i:ItemRecord)=>{await update('item',i.id,{stage:'owned',status:'Kept',purchasedOn:i.purchasedOn??dateToday()});if(i.stage==='watchlist')await feedback({kind:'pick',itemId:i.id,event:'bought',surface:'shop'}).catch(()=>undefined);closeView();const nowOwned=i.stage==='watchlist'?outfits.filter(o=>toBuyLook(o,itemMap)&&o.items.some(e=>e.itemId===i.id)&&o.items.every(e=>e.itemId===i.id||itemMap.get(e.itemId)?.stage==='owned')).length:0;notify(nowOwned?`Added to wardrobe. ${nowOwned} outfit${nowOwned>1?'s are':' is'} now owned`:'Added to wardrobe')};
 const hide=async(kind:'item'|'outfit',id:string,reasons:string[],note:string)=>{
  const target=user.current;
  const i=items.find(x=>x.id===id),o=outfits.find(x=>x.id===id);
  const linked=kind==='item'&&i?itemLooks(i,outfits,itemMap):[];
  const linkedIds=new Set(linked.map(l=>l.id));
  const original=kind==='item'?{decision:i?.decision??null,isRejected:i?.isRejected??false,rejectionReasons:i?.rejectionReasons??[],rejectReason:i?.rejectReason??''}:(o?outfitHideRestore(o):{});
  const patchBody={isRejected:true,rejectionReasons:reasons,rejectReason:note,...(kind==='item'?{decision:'Passed'}:{isLocked:false})};
  const snapshot=data;
  ++version.current;
  setData(d=>d?{
   ...d,
   items:kind==='item'?d.items.map(r=>r.id===id?{...r,decision:'Passed',isRejected:true,rejectionReasons:reasons as ItemRecord['rejectionReasons'],rejectReason:note}:r):d.items,
   outfits:kind==='outfit'?d.outfits.map(r=>r.id===id?{...r,isRejected:true,isLocked:false,rejectionReasons:reasons as OutfitRecord['rejectionReasons'],rejectReason:note}:r):d.outfits.map(r=>linkedIds.has(r.id)?{...r,isRetired:true,isLocked:false}:r),
  }:d);
  closeView();
  const persist=(async()=>{
   try{
    await request('/api/'+(kind==='item'?'items':'outfits')+'/'+id,'PATCH',patchBody);
    if(kind==='item')await feedback({kind:'pick',itemId:id,event:'passed',reasons,surface:'shop'}).catch(()=>undefined);
    await load(target);
   }catch(e){
    if(user.current===target&&snapshot)setData(snapshot);
    notify(e instanceof Error?e.message:'Could not hide '+kind);
   }
  })();
  notify(kind==='item'?'Item hidden':'Outfit hidden','Undo',async()=>{
   await persist;
   await update(kind,id,original);
   if(kind==='item'){for(const l of linked)await request('/api/outfits/'+l.id,'PATCH',{isRetired:false});await refresh()}
   if(kind==='item')await feedback({kind:'pick',itemId:id,event:'cleared',surface:'shop'}).catch(()=>undefined);
  });
 };
 const retire=async(i:ItemRecord,reason:string)=>{const linked=itemLooks(i,outfits,itemMap);await update('item',i.id,{stage:'archived',status:reason});closeView();notify('Item retired','Undo',async()=>{await update('item',i.id,{stage:i.stage,status:i.status,isRejected:i.isRejected,rejectionReasons:i.rejectionReasons});for(const l of linked){await request('/api/outfits/'+l.id,'PATCH',{isRetired:false});if(l.isLocked)await request('/api/outfits/'+l.id,'PATCH',{isLocked:true})}if(linked.length)await refresh()})};
 useEffect(()=>{if(!data||deepLinkHandled.current)return;deepLinkHandled.current=true;const id=new URLSearchParams(location.search).get('outfit');if(id&&data.outfits.some(o=>o.id===id&&lookVisible(o)&&!o.isTentative))setSelection([{type:'outfit',id}])},[data]);
 const member=data?.members.find(m=>m.id===uid);
 // Dec 27 (his model): "As long as I meet the bar, an outfit should be attempted to construct with as many wardrobe items
 // as possible." The stylist builds with what he owns. Dec 29 (his pick "Ask first"): when a Generate with a taste bar comes
 // back short, a sheet says how many it made and offers one Find for items to buy, about 1.5 cents an occasion. Nothing is
 // bought or added to Shop unless he taps it, and found items reach Shop only once he keeps an outfit with one.
 useEffect(()=>{if(!data)return;for(const [batch,runIds] of [...autoBuy.current]){const runs=data.agentRuns.filter(r=>runIds.has(r.id));if(runs.length<runIds.size||runs.some(r=>runIsActive(r)))continue;autoBuy.current.delete(batch);const short=shortRuns(runs);if(!short.length)continue;setOffersSeen(v=>[...v,...runIds]);
  const made=runs.reduce((n,r)=>n+(r.payload?.createdOutfitIds?.length??0),0),asked=Math.max(made,...runs.map(r=>r.payload?.requestedCount??r.payload?.count??0));
  setShortOffer({batch,runs:short,made,asked})}},[data]);
 const findShort=async()=>{const o=shortOffer;if(!o||!data)return;setShortOffer(null);
  // Dec 27 (his pick): one find per occasion that fell short, each told that occasion's saved inspirations and what was missing.
  try{await Promise.all(o.runs.map(r=>trigger('discover_shopping',{...(r.payload?.scenarioId?{scenarioId:r.payload.scenarioId}:{}),...(r.payload?.weather?{weatherMode:r.payload.weather}:{}),batchId:o.batch,note:findNote({why:r.payload?.emptyWhy?.text,looks:r.payload?.scenarioId?inspirationNotesFor(data.inspirations??[],r.payload.scenarioId):[]})},true)));setFromLook(o.batch);if(tab!=='outfits')changeTab('outfits');notify('Finding items to buy. Their outfits show in Just made, and an item goes to Shop when you keep an outfit with it.')}catch(e){notify(e instanceof Error?e.message:'Could not start the find.')}};
 if(!data||!member)return <main className="stylist"><div className="empty">{error?<><FieldMessage>{error}</FieldMessage><button className="btn" style={{width:'auto',padding:'0 22px'}} onClick={()=>load(user.current||undefined)}>Retry</button></>:<div className="loom" style={{width:70}}><i/><i/><i/></div>}</div></main>;
 const current=selection.at(-1);const o=current?.type==='outfit'?outfits.find(x=>x.id===current.id):undefined;const i=current?.type==='item'?items.find(x=>x.id===current.id):undefined;
 const sheetItem=sheet?.id?items.find(x=>x.id===sheet.id):undefined,sheetOutfit=sheet?.id?outfits.find(x=>x.id===sheet.id):undefined;
 const openQuestion=(it:ItemRecord)=>data.questions.find(q=>q.status==='open'&&q.itemId===it.id);
 // Outfits from recent runs that you have not opened yet show "New" under the tile.
 // Dec 24 (his yes): each item remembers how he last wore it, from the newest try-on that held it.
 const wearMemory=(ids:string[])=>rememberedWear(ids,data.agentRuns.filter(r=>r.jobName==='generate_tryon'&&r.payload?.wear).map(r=>({outfitId:r.outfitId,createdAt:r.createdAt,wear:r.payload?.wear})),new Map(outfits.map(o=>[o.id,o.items.map(e=>e.itemId)])));
 const savedWearFor=(o:OutfitRecord)=>{const ids=o.items.map(e=>e.itemId);return prefillWear(data.agentRuns.filter(r=>r.jobName==='generate_tryon'&&r.outfitId===o.id&&r.payload?.wear).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]?.payload?.wear,wearMemory(ids),ids)};
 // Dec 23 idea, folded into Suggest items to buy on Dec 25: when a Generate finds nothing he owns that fits, offer finds.
 // The usual Shop find runs for that occasion and weather; each find gets its two outfits, which show with Owned off.
 const lastBuild=data.agentRuns.filter(r=>r.jobName==='build_outfits').sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0];
 // Dec 26 (his words): "When an outfit are not generated, we need explain why and we need a clear workflow for suggest an outfit".
 // One Generate can be several runs (one per occasion). When the whole Generate finished and made nothing, a sheet says why
 // and offers a fix, the closest outfit the stylist made, and items to buy. It replaces the "Nothing you own fits" banner.
 const emptyGen=lastBuild&&!offersSeen.includes(lastBuild.id)&&![...autoBuy.current.values()].some(v=>v.has(lastBuild.id))?emptyBatch(data.agentRuns,lastBuild,Date.now()):null;
 const closestRules=new Map(data.agentRuns.filter(r=>r.jobName==='build_outfits'&&r.payload?.closest&&Date.now()-Date.parse(r.createdAt)<7*864e5).map(r=>[itemsKey(r.payload!.closest!.items),r.payload!.closest!.rule]));
 const closestRule=(o:OutfitRecord)=>o.isLocked?undefined:closestRules.get(itemsKey(o.items));
 const barScores=barScoresFrom(data.agentRuns);
 const occOf=(scenarioId:string)=>groupOccasions(scenarios).find(g=>g.variants.some(v=>v.id===scenarioId));
 const findCloser=async(groupId:string,gap:string)=>{const g=groupOccasions(scenarios).find(x=>x.id===groupId);if(!g)return;const batchId=crypto.randomUUID();
  try{await trigger('discover_shopping',{scenarioId:g.variants[0].id,batchId,note:findNote({why:`To bring the outfits closer to the ${g.label} inspirations: ${gap}.`,looks:inspirationNotesFor(data.inspirations??[],g.variants[0].id)})});setHowOpen(null);setFromLook(batchId);changeTab('outfits');notify('Finding '+gap.replace(/\.$/,'').toLowerCase()+'. Its outfits show in Just made, and an item goes to Shop when you keep an outfit with it.')}catch(e){notify(e instanceof Error?e.message:'Could not start the find.')}};
 const dismissEmpty=()=>{if(lastBuild)setOffersSeen(v=>[...v,lastBuild.id])};
 const fixEmpty=async(r:ActivityRecord,fix:EmptyFix)=>{dismissEmpty();
  if(fix.kind==='item'){setSheet({type:'edit-item',id:fix.itemId});return}
  if(fix.kind==='limits'){selectSheet('settings');return}
  const g=groupOccasions(scenarios).find(x=>x.variants.some(v=>v.id===r.payload?.scenarioId));const anchor=r.payload?.anchorItemId?itemMap.get(r.payload.anchorItemId):undefined;
  const targets=g?generationPlan(scenarios,[g.id],[fix.weather],emptyGen?.count||3,anchor):[];
  if(!targets.length){notify('Open Add outfits to try again with '+fix.weather.toLowerCase()+' weather.');return}
  try{await triggerBuild(targets,anchor,r.payload?.note,r.payload?.autoTryon??true,{keepItemIds:r.payload?.keepItemIds,skipKinds:r.payload?.skipKinds,wearKinds:r.payload?.wearKinds})}catch(e){notify(e instanceof Error?e.message:'Could not start Generate.')}};
 const suggestClosest=async(cl:ClosestOutfit)=>{dismissEmpty();try{const r=await request<{outfit:{id:string}}>('/api/outfits','POST',{userId:uid,scenarioId:cl.scenarioId,items:cl.items});await refresh();if(cl.items.some(e=>itemMap.get(e.itemId)?.stage==='watchlist'))setOwnedOnly(false);scroll.current.outfits=0;if(tab!=='outfits')changeTab('outfits');if(r.outfit?.id)setSelection([{type:'outfit',id:r.outfit.id}])}catch(e){notify(e instanceof Error?e.message:'Could not save the outfit.')}};
 const freshIds=new Set(data.agentRuns.filter(r=>['build_outfits','judge_watchlist'].includes(r.jobName??'')&&['succeeded','partial'].includes(r.status)&&Date.now()-Date.parse(r.createdAt)<3*864e5).flatMap(r=>r.payload?.createdOutfitIds??[]).filter(id=>!reviewedLooks.has(id)));
 const clearFilters=()=>{setQueries(v=>({...v,[tab]:''}));setWeather('All');setCategory('');setShopFilter('');if(tab==='outfits')setOwnedOnly(false)};
 const empty=(text:string,filtered:boolean,cta?:{label:string;go:()=>void})=><div className="es"><Icon name={filtered?'search':tab==='shop'?'bag':tab==='wardrobe'?'hanger':'looks'} size={30}/><p>{text}</p>{filtered?<button className="btn ghost" onClick={clearFilters}>Clear filters</button>:cta&&<button className="btn" onClick={cta.go}><Icon name="plus" size={18} width={2}/>{cta.label}</button>}</div>;
 const filtersOn=(t:Tab)=>!!queries[t].trim()||(t!=='shop'&&weather!=='All')||(t==='outfits'&&ownedOnly&&outfits.some(o=>toBuyLook(o,itemMap)))||(t==='wardrobe'&&!!category)||(t==='shop'&&!!shopFilter);
 const title=tab==='outfits'?'Outfits':tab==='wardrobe'?'Wardrobe':'Shop';
 const loomCount=visibleRunCount(data.agentRuns,pendingRunIds,'build_outfits');
 // Dec 22: items being added and Shop finds show where they will land, with the same light pass.
 const intakeRuns=data.agentRuns.filter(r=>r.jobName==='easy_intake'&&runIsActive(r)&&!runDelayed(r));
 const intakeTiles=(stage:'owned'|'watchlist')=>intakeRuns.filter(r=>((r.payload as {stage?:string}|undefined)?.stage??'watchlist')===stage).map(r=>{const ph=(r.payload as {photoMediaId?:string|null}|undefined)?.photoMediaId;return <div className="grid-cell cell" key={'intake-'+r.id}><AiWorking className="pc" label="Adding an item">{ph&&<Photo id={ph} w={400}/>}</AiWorking><span className="cap" aria-hidden="true">&nbsp;</span></div>});
 const findCount=visibleRunCount(data.agentRuns,pendingRunIds,'discover_shopping',Date.now(),3);
 const tryonState=(look:OutfitRecord)=>{
  const run=activeRuns.find(r=>r.jobName==='generate_tryon'&&r.outfitId===look.id);
  const queued=Object.entries(pendingRunIds).find(([,p])=>p.job==='generate_tryon'&&p.outfitId===look.id);
  const pendingId=run?.id??queued?.[0]??(startingTryons[look.id]?'starting':undefined);
  const grading=run?.payload?.tryonMode?run.payload.tryonMode==='grading':!!data.tryonGradingAvailable&&!!member.aiCompareEnabled;
  const layers=run?.payload?.layers??(pendingId?redoLayers[look.id]:undefined);
  return {pendingId,grading,layers};
 };
 const outfitSlides=(look:OutfitRecord):Slide[]=>{
  const {pendingId,grading,layers}=tryonState(look);
  // A redo plays its progress over the try-on photos it will replace; only a first try-on adds placeholder slots.
  const redo=!!pendingId&&sortedOutfitMedia(look).some(m=>m.isGenerated);
  const placeholders:Slide[]=pendingId&&!redo?tryonSlots(look,grading).map(({layer,index})=>{
   const edges=look.items.filter(e=>layer==='Warm'||e.role!=='warm');const fixed=(edges.length?edges:look.items).flatMap(e=>itemMap.get(e.itemId)??[]);
   const title=layer+' try-on'+(grading?' '+(index+1):'');
   const draft={...look,media:[],items:edges.length?edges:look.items};return {key:'pending-'+layer+'-'+index,title,content:<AiWorking label="Making the try-on"><Collage outfit={draft} items={itemMap}/></AiWorking>,thumb:<AiWorking><Collage outfit={draft} items={itemMap}/></AiWorking>};
  }):[];
  const grade=data.openGradingSets?.find(s=>s.outfitId===look.id);
  const candidateSlides:Slide[]=!pendingId&&grade?sortedTryonCandidates(grade.candidates).flatMap(c=>c.imageUrl&&!c.failed?[{key:'grade-'+c.label,title:'Try-on '+c.label,content:<SafeImage src={c.imageUrl} alt={'Try-on '+c.label}/>,thumb:<SafeImage src={c.imageUrl} alt="" priority="low" lazy/>}]:[]):[];
  return [...placeholders,...candidateSlides,...sortedOutfitMedia(look).map(m=>({key:m.id,title:lookLabel(look,itemMap),content:<Photo id={m.id} alt={lookLabel(look,itemMap)} progressive/>,thumb:<Photo id={m.id} w={400}/>,mediaId:m.id,busy:redo&&m.isGenerated&&(!layers?.length||layers.includes(m.sortOrder===1?'Warm':'Base'))})),{key:'collage',title:lookLabel(look,itemMap),content:<Collage outfit={look} items={itemMap}/>,thumb:<Collage outfit={look} items={itemMap}/>}];
 };
 const itemSlides=(it:ItemRecord):Slide[]=> (it.media.length?sortedMedia(it.media):[{id:'',isPrimary:true,isGenerated:false}]).map((m,idx)=>({key:m.id||'empty',title:itemLabel(it)+(idx?' · Photo '+(idx+1):''),content:<Photo id={m.id} alt={itemLabel(it)} progressive/>,thumb:<Photo id={m.id} w={400}/>,product:true,mediaId:m.id||undefined}));
 const itemRuns=(it:ItemRecord)=>data.agentRuns.filter(r=>(r.jobName==='build_outfits'&&r.payload?.anchorItemId===it.id)||(r.jobName==='judge_watchlist'&&r.itemId===it.id)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 const linkedState=(it:ItemRecord)=>{
  const runs=itemRuns(it),latest=runs[0],batch=latest?runs.filter(r=>latest.payload?.batchId?r.payload?.batchId===latest.payload.batchId:r.id===latest.id):[];
  const generated=new Set(batch.flatMap(r=>r.payload?.createdOutfitIds??[]));
  const linked=itemLooks(it,outfits,itemMap).sort((a,b)=>b.outfitNumber-a.outfitNumber);
  const fresh=linked.filter(l=>generated.has(l.id)&&!l.isLocked);
  const showNew=fresh.some(l=>!reviewedLooks.has(l.id));
  const newIds=new Set(showNew?fresh.map(l=>l.id):[]);
  const ordered=[...linked.filter(l=>newIds.has(l.id)),...linked.filter(l=>!newIds.has(l.id))];
  const pendingSlots=runs.filter(r=>runIsActive(r)&&!runDelayed(r)).flatMap(r=>Array.from({length:r.jobName==='judge_watchlist'?2:(r.payload?.count??2)*(r.payload?.outfitMode==='compare'?2:1)},()=>r.payload?.weather));
  const pendingCount=pendingSlots.length;
  const rendering=ordered.some(l=>!!tryonState(l).pendingId);
  return {ordered,newIds,pendingCount,pendingSlots,rendering};
 };
 const review=(id:string)=>setReviewedLooks(prev=>{const next=new Set(prev).add(id);try{localStorage.setItem('shopforme:reviewed-looks:'+uid,JSON.stringify([...next]))}catch{}return next});
 const parent=selection.length>1&&selection.at(-2)?.type==='item'?items.find(x=>x.id===selection.at(-2)?.id):undefined;
 const siblings=parent?linkedState(parent).ordered:[];
 const siblingIndex=o?siblings.findIndex(x=>x.id===o.id):-1;
 const goSibling=(id:string)=>{review(id);setParentMediaId(undefined);setSelection(prev=>[...prev.slice(0,-1),{type:'outfit',id}])};
 const itemDetails=(it:ItemRecord)=>{
  const state=linkedState(it),watch=it.stage==='watchlist',busy=state.pendingCount>0||state.rendering;
  const labels=groupOccasions(scenarios).filter(g=>g.variants.some(s=>it.scenarioIds.includes(s.id))).map(g=>g.label);
  const q=openQuestion(it);
  return <><div className="info">{watch&&<div><strong><Price item={it}/></strong></div>}{watch&&priceDropped(it)&&<div className="t">Lower than when you kept it.</div>}<div>{[it.brandName,it.sizeLabel,it.color].filter(Boolean).join(' · ')}</div><div className="t">{[it.weatherMode==='All'?'All weather':it.weatherMode,it.category,it.layer].filter(Boolean).join(' · ')}{labels.length?' · '+labels.join(', '):''}</div>{it.productUrl&&/^https?:\/\//i.test(it.productUrl)&&<a className="lnk" href={it.productUrl} target="_blank" rel="noreferrer"><Icon name="link" size={14}/>{it.productUrl.replace(/^https?:\/\//,'').split('/')[0].replace(/^www\./,'')}</a>}
  {q&&<div className="draft"><span>{q.body||q.title}</span><button className="f" onClick={()=>setSheet({type:'edit-item',id:it.id,qid:q.id})}>Answer</button></div>}</div>
  {watch&&!state.ordered.length&&isPolicyBlockReason(it.reason)&&<div className="warn" role="status">{it.reason}</div>}
  {foundPending(it)&&<p className="secs" style={{margin:'10px 2px 0'}}>Found for your outfits. It goes to Shop when you keep an outfit with it.</p>}
  <div className="ohd">Outfits with this item<small>{state.ordered.length+state.pendingCount}{state.newIds.size?' · '+state.newIds.size+' new':''}</small></div>
  <div className="orow2" aria-label="Outfits with this item"><div className="cell"><button className="gen" disabled={busy} aria-busy={busy} aria-label="Style this item" onClick={()=>selectSheet('generate',it.id,'item')}><Icon name="spark" size={22}/><span>Style this</span></button></div>{state.pendingSlots.map((weather,idx)=><div className="cell" key={'working-'+idx}><AiWorking className="linked-pending" label={'Generating a '+(weather||'')+' outfit'}/><span className="cap" aria-hidden="true">&nbsp;</span></div>)}{state.ordered.map(l=><div className="cell" key={l.id}><button className="tile" aria-label={lookLabel(l,itemMap)} onClick={()=>{review(l.id);open('outfit',l.id)}}><LookPhoto outfit={l} items={itemMap}/>{tryonState(l).pendingId&&<span className="scan"/>}</button><Caption text={lookLabel(l,itemMap)} kept={l.isLocked} fresh={state.newIds.has(l.id)} toBuy={toBuyCount(l,itemMap)} meta={closestRule(l)?'Closest':undefined}/></div>)}</div></>;
 };
 // Dec 30 (his words "I want simplicity there"): a Shop item uses the outfit pattern. New: Hide and Keep. Kept: adds I bought it.
 // Find similar, Share this photo, Edit and Note sit in the item's ••• menu.
 const itemActions=(it:ItemRecord)=>{const watch=it.stage==='watchlist';return <><div className="grp">{watch?(it.decision==='Liked'&&<Action icon="hanger" label="I bought it" onClick={()=>void handle(()=>toWardrobe(it))}/>):<>{it.stage==='ordered'&&<Action icon="hanger" label="To wardrobe" onClick={()=>void handle(()=>toWardrobe(it))}/>}<Action icon="pen" label="Edit" onClick={()=>selectSheet('edit-item',it.id)}/><Action icon="note" label="Note" dot={!!it.notes} onClick={()=>selectSheet('note',it.id,'item')}/></>}</div><div className="dec">{watch?<><Action icon="eyeoff" label="Hide" onClick={()=>selectSheet('hide',it.id,'item')}/><Action icon="heart" label="Keep" primary kept={it.decision==='Liked'} onClick={()=>void handle(()=>watchedAction(it,it.decision==='Liked'?null:'Liked'))}/></>:<Action icon="retire" label="Retire" onClick={()=>selectSheet('retire',it.id,'item')}/>}</div></>};
 const outfitTile=(look:OutfitRecord)=><div className="grid-cell cell" key={look.id}><button className="tile" data-ord={look.id} data-seen-id={look.id} data-seen-kind="look" data-tryon={look.media.length?'1':undefined} aria-label={'Open '+lookLabel(look,itemMap)} onClick={()=>{review(look.id);open('outfit',look.id)}}><LookPhoto outfit={look} items={itemMap}/>{tryonState(look).pendingId&&<span className="scan"/>}</button><Caption text={lookLabel(look,itemMap)} kept={look.isLocked} fresh={freshIds.has(look.id)} toBuy={toBuyCount(look,itemMap)} meta={closestRule(look)?'Closest':look.lastUpdatedBy==='Muse'?'Muse':undefined}/></div>;
 return <div className="stylist">
 <header className="hd"><button className="av" aria-label={member.displayName+': switch person and settings'} onClick={()=>selectSheet('people')}>{member.referenceMedia.length?<Photo id={member.referenceMedia[0].id} w={400}/>:member.displayName[0]}</button><h2>{title}</h2></header>
 <Search query={queries[tab]} setQuery={q=>setQueries(v=>({...v,[tab]:q}))} placeholder={tab==='outfits'?'Search outfits':tab==='wardrobe'?'Search items':'Search watching'}>{tab==='shop'?['New','Kept'].map(v=><Chip key={v} on={shopFilter===v} onClick={()=>setShopFilter(shopFilter===v?'':v)}>{v}</Chip>):<><WeatherChips value={weather} onChange={setWeather}/>{tab==='outfits'&&<Chip on={ownedOnly} onClick={()=>setOwnedOnly(v=>!v)}><Icon name="hanger" size={17}/>Owned</Chip>}</>}</Search>
 {error&&<FieldMessage>{error} <button onClick={refresh}>Retry</button></FieldMessage>}
 <main className="main" ref={main}>
 {tab==='outfits'?<>{(()=>{
  // Dec 22: outfits grouped by occasion (the groups replace occasion chips); a plain grid when searching or with 3 or fewer.
  if(queries.outfits.trim()||shownLooks.length<=3)return <div className="g3"><Loom count={loomCount}/>{shownLooks.map(outfitTile)}</div>;
  // Dec 27: every Generate's outfits sit together at the top (whatever the chips say), until he leaves Outfits.
  // Outfits from a find that run started (same batch) join them under Needs items to buy.
  const lookIds=new Set(fromLook&&!openSec?data.agentRuns.filter(r=>(r.jobName==='build_outfits'||r.jobName==='judge_watchlist')&&r.payload?.batchId===fromLook).flatMap(r=>r.payload?.createdOutfitIds??[]):[]);
  const fromLookLooks=outfits.filter(o=>lookIds.has(o.id)&&(ownedLook(o,itemMap)||toBuyLook(o,itemMap)));
  const rest0=shownLooks.filter(o=>!lookIds.has(o.id));
  const groups=groupOccasions(scenarios);
  const secs=groups.map(g=>{const its=rest0.filter(o=>g.variants.some(v=>v.id===o.scenarioId));const hc=howClose(outfits.filter(o=>lookVisible(o)&&g.variants.some(v=>v.id===o.scenarioId)),barScores);return {id:g.id,name:g.label,items:its,action:false,extra:hc?<button className="barln" onClick={()=>setHowOpen(g.id)}><Icon name="spark" size={15}/><span>How close to your inspirations: best {hc.score.s} of 5</span><span className="chev"><Icon name="back" size={14}/></span></button>:undefined}}).filter(x=>x.items.length).sort((a,b)=>b.items.length-a.items.length);
  const rest=rest0.filter(o=>!secs.some(x=>x.items.includes(o)));if(rest.length)secs.push({id:'other',name:'Other',items:rest,action:false,extra:undefined});
  const ready=fromLookLooks.filter(o=>!toBuyLook(o,itemMap)),needs=fromLookLooks.filter(o=>toBuyLook(o,itemMap));
  const lookSec=fromLookLooks.length?<section className="sec"><button className="sech" disabled aria-label={'Just made, '+fromLookLooks.length}><b>Just made</b><span className="n">{fromLookLooks.length}</span></button>{needs.length?<><div className="flh">Ready to wear<span className="n">{ready.length}</span></div><div className="g3">{ready.map(outfitTile)}</div><div className="flh">Needs items to buy<span className="n">{needs.length}</span></div><div className="g3">{needs.map(outfitTile)}</div></>:<div className="g3">{fromLookLooks.map(outfitTile)}</div>}</section>:null;
  return <>{loomCount>0&&<div className="g3"><Loom count={loomCount}/></div>}{lookSec}<SectionList tab="outfits" secs={secs} cls="g3" tile={outfitTile} open={openSec} setOpen={setOpenSec}/></>})()}{!shownLooks.length&&!loomCount&&(filtersOn('outfits')?empty('No outfits match these filters.',true):empty('No outfits yet. Generate a few from what you own.',false,{label:'Generate',go:()=>selectSheet('generate')}))}{repairOutfits.length>0&&<details className="lbl"><summary>Outfits with unavailable items ({repairOutfits.length})</summary>{repairOutfits.map(l=><button key={l.id} className="mrow" onClick={()=>selectSheet('edit-outfit',l.id)}>{lookLabel(l,itemMap)}<Icon name="pen" size={16}/></button>)}</details>}</>:tab==='wardrobe'?<>{(()=>{const itemTile=(it:ItemRecord)=><div className="grid-cell cell" key={it.id}><button className="pc" data-ord={it.id} aria-label={itemLabel(it)} onClick={()=>open('item',it.id)}>{itemMedia(it)?<Photo id={itemMedia(it)} lazy w={400}/>:<span className="no-photo-name"><Icon name="camera" size={20}/><small>No photo yet</small></span>}</button><Caption text={itemLabel(it)} check={!!openQuestion(it)} meta={it.stage==='ordered'?'Ordered':it.status==='Unconfirmed'?'Unconfirmed':undefined}/></div>;
  // Dec 23: grouped by category after "Not in an outfit", unless searching or only a few items show.
  // Dec 26: any look on screen counts, kept or not, and to-buy looks count whatever the Owned chip shows.
  if(queries.wardrobe.trim()||shownItems.length<=3)return <div className="g4">{intakeTiles('owned')}{shownItems.map(itemTile)}</div>;
  const secs=wardrobeSections({shown:shownItems,looks:outfits.filter(o=>ownedLook(o,itemMap)||toBuyLook(o,itemMap)).map(o=>({id:o.id,scenarioId:o.scenarioId,kept:o.isLocked,itemIds:o.items.map(e=>e.itemId)})),order:GARMENT_CATEGORIES});
  return <>{intakeTiles('owned').length>0&&<div className="g4">{intakeTiles('owned')}</div>}<SectionList tab="wardrobe" secs={secs} cls="g4" tile={itemTile} open={openSec} setOpen={setOpenSec}/></>})()}{!shownItems.length&&!intakeTiles('owned').length&&(filtersOn('wardrobe')?empty('No items match these filters.',true):empty('Your wardrobe is empty. Add what you own with a link, a photo or by hand.',false,{label:'Add an item',go:()=>setSheet({type:'add',stage:'owned'})}))}</>:<><div className="g2">{intakeTiles('watchlist')}{Array.from({length:findCount},(_,i)=><div className="wi" key={'find-'+i}><AiWorking className="pc" label="Finding items"/><span className="cap" aria-hidden="true">&nbsp;</span></div>)}{shownShop.map(it=><button className="wi" key={it.id} data-ord={it.id} data-seen-id={it.id} data-seen-kind="pick" aria-label={itemLabel(it)} onClick={()=>{seePrice(it);open('item',it.id)}}><span className="pc"><Photo id={itemMedia(it)} lazy w={400}/></span><Caption text={itemLabel(it)} kept={it.decision==='Liked'} lower={lowerPrice(it)}/><span className="pr"><Price item={it}/></span></button>)}</div>{!shownShop.length&&!findCount&&!intakeTiles('watchlist').length&&(filtersOn('shop')?empty('Nothing matches these filters.',true):empty('Nothing on your watch list. Add a link or photo of something you might buy.',false,{label:'Watch an item',go:()=>setSheet({type:'add',stage:'watchlist'})}))}</>}
 </main><nav className="tb" aria-label="Primary navigation">{(()=>{const tabBtn=([k,icon,label]:[Tab,IconName,string])=><button key={k} className={tab===k?'on':''} aria-current={tab===k?'page':undefined} onClick={()=>changeTab(k)}><Icon name={icon} size={24} width={tab===k?1.9:1.5}/>{label}{k==='shop'&&hasUnseenNewPick(watched,seenPicks,data.seenPickIds)&&<span className="dot"/>}</button>;return <>{tabBtn(['outfits','looks','Outfits'])}{tabBtn(['wardrobe','hanger','Wardrobe'])}<button className="plus" aria-label="New: generate or add" aria-haspopup="dialog" onClick={()=>selectSheet('new')}><Icon name="plus" size={24} width={1.5}/>New</button>{tabBtn(['shop','bag','Shop'])}</>})()}</nav>
 {o&&lookVisible(o)&&(()=>{const openSet=data.openGradingSets?.find(s=>s.outfitId===o.id);return <Viewer key={o.id} twoLine below={closestRule(o)||barScores.get(o.id)?<>{closestRule(o)&&<div className="nearl">The closest outfit the stylist made. {closestRule(o)}. Keep it to save it anyway.</div>}{barScores.get(o.id)&&<div className="nearl">{barLine(occOf(o.scenarioId)?.label??'occasion',barScores.get(o.id)!)}</div>}</>:undefined} title={lookLabel(o,itemMap)} locked={o.isLocked} strip={o.items.flatMap(e=>{const it=itemMap.get(e.itemId);return it?[<button key={'it-'+it.id} className={'pp it'+(it.stage==='watchlist'?' tbo':'')} aria-label={itemLabel(it)+(it.stage==='watchlist'?', to buy':'')+', open item'} onClick={()=>open('item',it.id)}><Photo id={itemMedia(it)} w={400}/></button>]:[]})} zoom={[...sortedOutfitMedia(o).map(m=>({key:m.id,content:<Photo id={m.id} alt={lookLabel(o,itemMap)}/>,src:mediaUrl(m.id)})),...o.items.flatMap(e=>{const it=itemMap.get(e.itemId);const mid=it&&itemMedia(it);return it&&mid?[{key:'zitem-'+it.id,content:<Photo id={mid} alt={itemLabel(it)}/>,src:mediaUrl(mid)}]:[]})]} weather={lookCold(o,itemMap)?'Cold':'Hot'} slides={outfitSlides(o)} above={parent&&siblingIndex>=0?<div className="outfit-context"><button onClick={closeView}><Icon name="back" size={16}/><span>{itemLabel(parent)}<small>Outfits with this item</small></span></button><div><button aria-label="Previous outfit" disabled={siblingIndex===0} onClick={()=>goSibling(siblings[siblingIndex-1].id)}><Icon name="back" size={18}/></button><span>{siblingIndex+1} / {siblings.length}</span><button aria-label="Next outfit" disabled={siblingIndex===siblings.length-1} onClick={()=>goSibling(siblings[siblingIndex+1].id)}><span className="next-chevron"><Icon name="back" size={18}/></span></button></div></div>:undefined} onClose={closeView} onSlide={s=>setParentMediaId(s.mediaId)} more={()=>selectSheet('more',o.id,'outfit')} focusKey={tryonState(o).pendingId?'pending-'+tryonSlots(o,false)[0].layer+'-0':undefined} actions={<><div className="grp">{/* REMOVE WITH TRYON_BLIND_GRADING */}{openSet&&<Action icon="check" label="Grade" dot onClick={()=>setActiveGradingSetId(openSet.id)}/>}<Action icon="spark" label="Try on" dot={!!o.staleTryonId} disabled={!!tryonState(o).pendingId} onClick={()=>openSet?setReplacePrompt({outfitId:o.id,gradingSet:openSet}):selectSheet('tryon',o.id,'outfit')}/><Action icon="pen" label="Edit" onClick={()=>selectSheet('edit-outfit',o.id)}/></div><div className="dec"><Action icon="eyeoff" label="Hide" onClick={()=>selectSheet('hide',o.id,'outfit')}/><Action icon="heart" label="Keep" primary kept={o.isLocked} onClick={()=>handle(()=>update('outfit',o.id,{isLocked:!o.isLocked}))}/></div></>}/>})()}
 {i&&(wardrobeVisible(i)||shopVisible(i)||(itemVisible(i)&&foundPending(i)))&&<ItemViewer key={i.id} item={i} slides={itemSlides(i)} onClose={closeView} actions={itemActions(i)} below={itemDetails(i)} more={i.stage==='watchlist'?()=>selectSheet('more',i.id,'item'):undefined}/>}

 {shortOffer&&!sheet&&!current&&(()=>{const names=[...new Set(shortOffer.runs.map(r=>occOf(r.payload?.scenarioId??'')?.label).filter((x):x is string=>!!x))];const info=shortOffer.made?null:emptyBatch(data.agentRuns,shortOffer.runs[0],Date.now());const r=info?.run??shortOffer.runs[0],fix=shortOffer.made?undefined:r.payload?.emptyWhy?.fix;const row=(icon:IconName,t:string,sub:string,go:()=>void)=><button key={t} className="mrow pm" onClick={go}><Icon name={icon} size={22}/><span className="t">{t}<small>{sub}</small></span></button>;const cents=String(shortOffer.runs.length*1.5);
  return <Overlay title={shortOffer.made?`Made ${shortOffer.made} of ${shortOffer.asked}`:'No outfits made'} onClose={()=>setShortOffer(null)}><p className="emw">{r.payload?.emptyWhy?.text??shortOffer.runs.map(x=>x.payload?.emptyWhy?.text).find(Boolean)??(r.body||'').replace(/^Made \d+ of \d+\.\s*/,'')}</p>
  {fix&&row(fix.kind==='weather'?(fix.weather==='Hot'?'sun':'snow'):fix.kind==='item'?'pen':'gear',fix.label,fix.kind==='weather'?'Same items and words':fix.kind==='item'?'Change its occasions or weather':'In Settings',()=>{setShortOffer(null);void fixEmpty(r,fix)})}
  {info?.closest&&row('looks','Suggest an outfit','The closest the stylist got, and the one rule it breaks',()=>{setShortOffer(null);void suggestClosest(info.closest!)})}
  {row('bag','Find items to buy',`${names.length?'For '+names.join(' and ')+' · ':''}about ${cents}¢. They go to Shop only if you keep an outfit with one.`,()=>void findShort())}
</Overlay>})()}
 {emptyGen&&!sheet&&!current&&!shortOffer&&(()=>{const r=emptyGen.run,fix=r.payload?.emptyWhy?.fix;const row=(icon:IconName,t:string,sub:string,go:()=>void)=><button key={t} className="mrow pm" onClick={go}><Icon name={icon} size={22}/><span className="t">{t}<small>{sub}</small></span></button>;
  return <Overlay title="No outfits made" onClose={dismissEmpty}><p className="emw">{r.payload?.emptyWhy?.text??r.body}</p>
  {fix&&row(fix.kind==='weather'?(fix.weather==='Hot'?'sun':'snow'):fix.kind==='item'?'pen':'gear',fix.label,fix.kind==='weather'?'Same items and words':fix.kind==='item'?'Change its occasions or weather':'In Settings',()=>void fixEmpty(r,fix))}
  {emptyGen.closest&&row('looks','Suggest an outfit','The closest the stylist got, and the one rule it breaks',()=>void suggestClosest(emptyGen.closest!))}
</Overlay>})()}
 {sheet?.type==='people'&&<Overlay title="People" onClose={closeSheet}>{data.members.filter(m=>m.isActive).map(m=><button key={m.id} className="mrow" onClick={()=>m.id===uid?closeSheet():switchMember(m.id)}><span className="av">{m.referenceMedia.length?<Photo id={m.referenceMedia[0].id} w={400}/>:m.displayName[0]}</span>{m.displayName}{m.id===uid&&<span className="r"><Icon name="check"/></span>}</button>)}<button className="mrow" onClick={()=>selectSheet('settings')}><Icon name="gear"/>Settings</button></Overlay>}
 {sheet?.type==='new'&&<Overlay title="New" onClose={closeSheet}>{([['looks','Add outfits','Let the stylist fill them, or pick every item',()=>selectSheet('generate')],['hanger','Add items','A photo or a product link',()=>setSheet({type:'add',stage:tab==='shop'?'watchlist':'owned'})]] as [IconName,string,string,()=>void][]).map(([icon,t,sub,go])=><button key={t} className="mrow pm" onClick={go}><Icon name={icon} size={22}/><span className="t">{t}<small>{sub}</small></span></button>)}</Overlay>}
 {howOpen&&(()=>{const g=groupOccasions(scenarios).find(x=>x.id===howOpen);if(!g)return null;const looks=outfits.filter(o=>lookVisible(o)&&g.variants.some(v=>v.id===o.scenarioId));const hc=howClose(looks,barScores);const ins=(data.inspirations??[]).filter(x=>x.mediaId&&(x.scenarioIds.some(id=>g.variants.some(v=>v.id===id))||!x.scenarioIds.length)).slice(0,6);
  return <Overlay title={'How close: '+g.label} onClose={()=>setHowOpen(null)}>
   {ins.length>0&&<><div className="lbl" style={{marginTop:0}}>Your inspirations</div><div className="insg">{ins.map(x=><div className="cell" key={x.id}><span className="insT"><Photo id={x.mediaId!} w={400} alt=""/></span></div>)}</div></>}
   {hc&&<><div className="lbl">Your closest outfit</div><div className="g3">{outfitTile(hc.best)}</div><p className="secs" style={{margin:'8px 0 0'}}>{barLine(g.label,hc.score)}</p>
   {hc.gaps.length>0&&<><div className="lbl">What would bring the rest closer</div>{hc.gaps.map(gap=><div className="orw" key={gap}><div><b>{gap}</b></div><span className="ras"><button type="button" className="ra" aria-label={'Find: '+gap} onClick={()=>void findCloser(g.id,gap)}><Icon name="search" size={17}/><small>Find</small></button></span></div>)}</>}
   <p className="secs" style={{margin:'10px 0 0'}}>From the last {hc.count} scored outfit{hc.count===1?'':'s'}, {hc.avg} of 5 on average. Each Find costs about 1.5¢.</p></>}
  </Overlay>})()}
 {sheet?.type==='settings'&&<SettingsModal inspirations={data.inspirations??[]} authEmail={data.authEmail} members={data.members} activeMember={member} scenarios={scenarios} onSelectMember={switchMember} onClose={closeSheet} onRefresh={refresh} onSignOut={onSignOut} onOpenTasks={()=>selectSheet('tasks')} aiCompareAvailable={data.aiCompareAvailable} tryonGradingAvailable={data.tryonGradingAvailable}/>}
  {sheet?.type==='tasks'&&<Tasks userId={uid} runs={data.agentRuns} onClose={()=>selectSheet('settings')} refresh={refresh} trigger={trigger} retry={retry}/>}
 {sheet?.type==='generate'&&member&&<AddOutfits inspirations={data.inspirations??[]} member={member} wearMemory={wearMemory} initialAnchor={sheet.kind==='outfit'?undefined:sheetItem} fromOutfit={sheet.kind==='outfit'?sheetOutfit:undefined} initialOccasion={openSec?.tab==='outfits'&&openSec.id!=='other'?occasionGroupId(scenarios,openSec.id):''} initialWeather={weather==='Hot'||weather==='Cold'?weather:''} items={items} outfits={outfits} scenarios={scenarios} onClose={closeSheet} trigger={trigger} triggerBuild={triggerBuild} onSaved={async(id,toBuy)=>{await refresh();if(toBuy)setOwnedOnly(false);scroll.current.outfits=0;if(tab!=='outfits')changeTab('outfits');setSelection([{type:'outfit',id}])}}/>}
 {sheet?.type==='add'&&<AddComposer member={member} stage={sheet.stage??'owned'} scenarios={scenarios} items={items} runs={data.agentRuns} onClose={closeSheet} onRefresh={refresh} onRetry={retry}/>}
 {sheet?.type==='edit-item'&&sheetItem&&(()=>{const q=sheet.qid?data.questions.find(x=>x.id===sheet.qid):openQuestion(sheetItem);return <ItemForm item={sheetItem} stage={sheetItem.stage} member={member} scenarios={scenarios} question={q?{text:q.body||q.title}:undefined} onClose={closeSheet} onSaved={async()=>{if(q)await request('/api/questions/'+q.id,'PATCH',{status:'answered',answerText:'Updated the item'}).catch(()=>undefined);await refresh()}}/>})()}
 {sheet?.type==='edit-outfit'&&<OutfitEditor existing={sheetOutfit} savedWear={sheetOutfit?savedWearFor(sheetOutfit):undefined} wearMemory={wearMemory} member={member} scenarios={scenarios} items={items} runs={data.agentRuns} onClose={closeSheet} onSaved={async toBuy=>{await refresh();if(toBuy)setOwnedOnly(false)}} trigger={trigger}/>}
 {sheet?.type==='hide'&&sheet.id&&sheet.kind&&<ReasonSheet kind={sheet.kind} keptLook={sheet.kind==='outfit'&&!!sheetOutfit?.isLocked} onClose={closeSheet} onSubmit={(r,n)=>hide(sheet.kind!,sheet.id!,r,n)}/>}
 {sheet?.type==='retire'&&sheetItem&&<ReasonSheet kind="retire" uses={itemLooks(sheetItem,outfits,itemMap).length} kept={itemLooks(sheetItem,outfits,itemMap).filter(l=>l.isLocked).length} onClose={closeSheet} onSubmit={r=>retire(sheetItem,r[0])}/>}
 {sheet?.type==='note'&&sheet.id&&sheet.kind&&<NoteSheet value={sheet.kind==='item'?sheetItem?.notes??'':sheetOutfit?.notes??''} onClose={closeSheet} onSave={n=>update(sheet.kind!,sheet.id!,{notes:n})}/>}
 {sheet?.type==='tryon'&&sheetOutfit&&(()=>{const gen=sortedOutfitMedia(sheetOutfit).filter(m=>m.isGenerated&&(m.sortOrder===0||m.sortOrder===1));const photos=gen.map(m=>({id:m.id,layer:(m.sortOrder===1?'Warm':'Base') as 'Base'|'Warm'}));const viewed=photos.find(p=>p.id===parentMediaId);const savedWear=savedWearFor(sheetOutfit);const lookItems=sheetOutfit.items.flatMap(e=>itemMap.get(e.itemId)??[]);return <TryonSheet items={lookItems} warmIds={sheetOutfit.items.filter(e=>e.role==='warm').map(e=>e.itemId)} photos={photos} initialLayers={viewed?[viewed.layer]:undefined} savedWear={savedWear} hasLayer={sheetOutfit.items.some(e=>e.role==='warm')} onClose={closeSheet} onSubmit={(fixNote,fixTags,layers,wear)=>{setRedoLayers(p=>({...p,[sheetOutfit.id]:layers}));return trigger('generate_tryon',{outfitId:sheetOutfit.id,fixNote,fixTags,parentMediaAssetId:(viewed?.id&&layers?.includes(viewed.layer)?viewed.id:undefined)??(layers?.length===1?photos.find(p=>p.layer===layers[0])?.id:undefined)??parentMediaId??sheetOutfit.verifiedTryonId??sortedOutfitMedia(sheetOutfit)[0]?.id,...(layers?.length?{layers}:{}),wear})}}/>})()}
 {sheet?.type==='more'&&sheet.kind==='item'&&sheetItem&&<Overlay title={itemLabel(sheetItem)} onClose={closeSheet}><button className="mrow" onClick={()=>void findSimilar(sheetItem)}><Icon name="copy"/>Find similar<small className="r">about 1.5¢</small></button><button className="mrow" onClick={()=>void sharePhoto(itemMedia(sheetItem)?mediaUrl(itemMedia(sheetItem)!):null,itemLabel(sheetItem))}><Icon name="share"/>Share this photo</button><button className="mrow" onClick={()=>selectSheet('edit-item',sheetItem.id)}><Icon name="pen"/>Edit</button><button className="mrow" onClick={()=>selectSheet('note',sheetItem.id,'item')}><Icon name="note"/>{sheetItem.notes?'Your note':'Note for the stylist'}</button></Overlay>}
 {sheet?.type==='more'&&sheet.kind!=='item'&&sheetOutfit&&<Overlay title={lookLabel(sheetOutfit,itemMap)} onClose={closeSheet}><button className="mrow" onClick={()=>void shareOutfitPhoto(sheetOutfit)}><Icon name="share"/>Share this photo</button><button className="mrow" onClick={()=>handle(async()=>{await navigator.clipboard.writeText(window.location.origin+'/?outfit='+sheetOutfit.id);closeSheet();notify('Link copied')})}><Icon name="link"/>Copy link</button>{!sheetOutfit.isTentative&&<button className="mrow" onClick={()=>setSheet({type:'generate',id:sheetOutfit.id,kind:'outfit'})}><Icon name="spark"/>Generate from this outfit</button>}<button className="mrow" onClick={()=>selectSheet('note',sheetOutfit.id,'outfit')}><Icon name="note"/>{sheetOutfit.notes?'Your note':'Note for the stylist'}</button></Overlay>}
 {/* REMOVE WITH TRYON_BLIND_GRADING */}
 {replacePrompt&&<Overlay title="Try-on waiting to grade" onClose={()=>setReplacePrompt(null)}><p style={{fontSize:13,margin:'0 0 12px'}}>This outfit has images waiting to be graded.</p><div className="btns"><button type="button" className="btn ghost" onClick={()=>{const id=replacePrompt.gradingSet.id;setReplacePrompt(null);setActiveGradingSetId(id)}}>Grade first</button><button type="button" className="btn" onClick={()=>{const oid=replacePrompt.outfitId;setReplacePrompt(null);void handle(()=>trigger('generate_tryon',{outfitId:oid,replaceOpenGradingSet:true}))}}>Replace</button></div></Overlay>}
 {/* REMOVE WITH TRYON_BLIND_GRADING */}
 {activeGradingSetId&&data.openGradingSets?.find(s=>s.id===activeGradingSetId)&&<TryonGradingModal gradingSet={data.openGradingSets.find(s=>s.id===activeGradingSetId)!} onClose={()=>setActiveGradingSetId(null)} onSaved={async published=>{await refresh();if(!published)notify('Grades saved. Generate again for a complete try-on set.')}}/>}
 {toast&&<div className={'toast'+(!toast.label?' solo':'')} role="status">{toast.message}{toast.cancel&&<button onClick={()=>{const t=toast;setToast(null);void handle(()=>t.cancel?.()??Promise.resolve())}}>Cancel</button>}{toast.label&&<button onClick={()=>{const t=toast;setToast(null);void handle(()=>t.action?.()??Promise.resolve())}}>{toast.label}</button>}</div>}
 </div>
}
function Tasks({userId,runs,onClose,refresh,trigger,retry}:{userId:string;runs:ActivityRecord[];onClose:()=>void;refresh:()=>Promise<unknown>;trigger:Trigger;retry:(r:ActivityRecord)=>Promise<string>}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);setError('');try{await fn();await refresh()}catch(e){setError(String(e))}finally{setBusy(false)}};
 return <Overlay title="Tasks" onClose={onClose}><div className="wrap"><Chip onClick={()=>run(refresh)}>Refresh</Chip><Chip onClick={()=>run(()=>trigger('check_connection'))}>Test worker connection</Chip></div><FieldMessage>{error}</FieldMessage>{runs.map(r=><div className="task" key={r.id}>{runIsActive(r)?<span className="sp"/>:<span className="ok"><Icon name={r.status==='failed'?'x':'check'} size={15}/></span>}<div style={{flex:1}}><strong>{runTitle(r)}</strong><div><small>{statusLabel(r.status)}{r.status==='failed'&&taskIssueResolved(r,runs)?' · Superseded':''}{runDelayed(r)?' · Delayed':''} · {new Date(r.createdAt).toLocaleString()}</small></div><details><summary>Details</summary><p>{r.body}</p><small>{r.inputTokens+r.outputTokens} tokens · {estimateGeminiCostUsd(r.inputTokens,r.outputTokens,r.modelName)}</small></details>{canCancelQueuedRun(r)&&<button className="chip" disabled={busy} onClick={()=>run(()=>request('/api/agents/'+r.id+'/cancel','POST',{userId}))}>Cancel queued task</button>}{['failed','dismissed'].includes(r.status)&&jobs.has(r.jobName??'')&&!taskIssueResolved(r,runs)&&<button className="chip" disabled={busy} onClick={()=>run(()=>retry(r))}>Retry</button>}</div></div>)}{!runs.length&&<div className="empty">All quiet</div>}</Overlay>
}

/** Dec 22: one look for every group: a name and count, two rows of tiles, and All when there are more. */
function SectionList<T extends {id:string}>({tab,secs,cls,tile,open,setOpen,onAll}:{tab:Tab;secs:{id:string;name:string;sub?:string;items:T[];action:boolean;extra?:ReactNode}[];cls:string;tile:(x:T)=>ReactNode;open:{tab:Tab;id:string}|null;setOpen:(v:{tab:Tab;id:string}|null)=>void;onAll?:(id:string)=>boolean}){
 const cur=open?.tab===tab?secs.find(x=>x.id===open.id):undefined;
 if(cur)return <><button className="secb" onClick={()=>setOpen(null)}><Icon name="back" size={18}/><b>{cur.name}</b><span className="n">{cur.items.length}</span></button>{cur.sub&&<div className="secs">{cur.sub}</div>}{cur.extra}<div className={cls}>{cur.items.map(tile)}</div></>;
 return <>{secs.map(x=>{const more=x.items.length>6;return <section className="sec" key={x.id}><button className="sech" disabled={!more} aria-label={x.name+', '+x.items.length} onClick={()=>{if(onAll?.(x.id))return;setOpen({tab,id:x.id});document.querySelector('.stylist .main')?.scrollTo({top:0})}}><b>{x.name}</b><span className="n">{x.items.length}</span>{more&&<span className="go">All<Icon name="back" size={15}/></span>}</button>{x.sub&&<div className="secs">{x.sub}</div>}{x.extra}<div className={cls}>{x.items.slice(0,6).map(tile)}</div></section>})}</>;
}
