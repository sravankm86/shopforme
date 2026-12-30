/** Dec 25 (his words "Build them"): Add outfits, one page for Generate and Put one together.
 *  Six tiles (Inspiration + five kinds). Each kind is kept (an item he picked), left to the stylist,
 *  or left out (None, for Layer, Shoes and Extras only). Any kind left to the stylist means Generate;
 *  every kind set means Save as is. Pure helpers here so the page and its tests share one model. */
import {anchorWeather,generationPlan,type GenerationTarget,type GenerationWeather} from './generation-plan.ts';
import {groupOccasions} from './occasion-groups.ts';
import type {ItemRecord,OutfitRecord,ScenarioRecord} from './types.ts';
import type {WearKinds} from '../lib/wear.ts';

export type Slot='Top'|'Bottom'|'Layer'|'Shoes'|'Extras';
export const SLOTS:readonly [Slot,string][]=[['Top','Top'],['Bottom','Bottom'],['Layer','Layer'],['Shoes','Shoes'],['Extras','Extras']];
/** Kinds that can be left out. A top and a bottom are always in an outfit. */
export const OPTIONAL:ReadonlySet<Slot>=new Set(['Layer','Shoes','Extras']);
export type SlotState={m:'pick'}|{m:'out'}|{m:'keep';id:string};
export type Slots=Record<Slot,SlotState>;
export type SkipKind='warm'|'shoes'|'accessory';

export function slotOf(i?:Pick<ItemRecord,'category'|'layer'>):Slot{
 if(!i)return 'Extras';
 if(i.category==='Shoes')return 'Shoes';
 if(i.category==='Accessories')return 'Extras';
 if(i.layer==='Warm'||i.layer==='Dress Jacket'||i.category==='Outerwear')return 'Layer';
 if(i.category==='Pants'||i.category==='Shorts')return 'Bottom';
 return 'Top';
}
export const defaultSlots=():Slots=>({Top:{m:'pick'},Bottom:{m:'pick'},Layer:{m:'pick'},Shoes:{m:'pick'},Extras:{m:'pick'}});
export const keptIds=(s:Slots)=>SLOTS.flatMap(([k])=>{const x=s[k];return x.m==='keep'?[x.id]:[]});
export const openSlots=(s:Slots)=>SLOTS.filter(([k])=>s[k].m==='pick').map(([k])=>k);
/** Save as is needs a top and a bottom he picked; Generate needs at least one kind left to the stylist. */
export const canSave=(s:Slots)=>s.Top.m==='keep'&&s.Bottom.m==='keep';
const SKIP:Record<'Layer'|'Shoes'|'Extras',SkipKind>={Layer:'warm',Shoes:'shoes',Extras:'accessory'};
export const skipKinds=(s:Slots):SkipKind[]=>(['Layer','Shoes','Extras'] as const).filter(k=>s[k].m==='out').map(k=>SKIP[k]);

/** Generate from this outfit: its items fill their tiles; kinds it doesn't have are None, except a top and a bottom. */
export function slotsFromItems(items:Pick<ItemRecord,'id'|'category'|'layer'>[]):Slots{
 const s:Slots={Top:{m:'pick'},Bottom:{m:'pick'},Layer:{m:'out'},Shoes:{m:'out'},Extras:{m:'out'}};
 const set=new Set<Slot>();
 for(const it of items){const k=slotOf(it);if(set.has(k))continue;set.add(k);s[k]={m:'keep',id:it.id}}
 return s;
}
/** Put an item in its kind's tile; tapping the same kept item again gives the tile back to the stylist. */
export function setSlot(s:Slots,slot:Slot,next:SlotState):Slots{
 const cur=s[slot];
 if(next.m==='out'&&!OPTIONAL.has(slot))return s;
 if(next.m==='keep'&&cur.m==='keep'&&cur.id===next.id)return {...s,[slot]:{m:'pick'}};
 return {...s,[slot]:next};
}

/** Weather the kept items allow (a warm layer means Cold), narrowed by his pick. */
export function allowedWeather(kept:ItemRecord[],pick:''|GenerationWeather):GenerationWeather[]{
 let w:GenerationWeather[]=['Hot','Cold'];
 for(const it of kept)w=w.filter(x=>anchorWeather(it).includes(x));
 return pick?w.filter(x=>x===pick):w;
}

const liveOutfit=(o:OutfitRecord)=>!o.isRejected&&!o.isRetired;
/** "Any" occasion: spread the outfits over the occasions with the fewest outfits, rotating weather. */
export function anyOccasionPlan(scenarios:ScenarioRecord[],outfits:OutfitRecord[],weather:GenerationWeather[],count:number,anchor?:ItemRecord):GenerationTarget[]{
 const groups=groupOccasions(scenarios);
 if(!groups.length||!weather.length)return [];
 const n=(g:typeof groups[number])=>outfits.filter(o=>liveOutfit(o)&&g.variants.some(v=>v.id===o.scenarioId)).length;
 const sorted=groups.map((g,i)=>({g,i,n:n(g)})).sort((a,b)=>a.n-b.n||a.i-b.i).map(x=>x.g);
 const out=new Map<string,GenerationTarget>();
 for(let k=0;k<count;k++){
  const g=sorted[k%sorted.length];
  const order=[weather[k%weather.length],...weather.filter((_,j)=>j!==k%weather.length)];
  let t:GenerationTarget|undefined;
  for(const w of order){t=generationPlan(scenarios,[g.id],[w],1,anchor)[0];if(t)break}
  if(!t){for(const other of sorted){for(const w of order){t=generationPlan(scenarios,[other.id],[w],1,anchor)[0];if(t)break}if(t)break}}
  if(!t)continue;
  const key=t.scenarioId+'|'+t.weather;const prev=out.get(key);
  out.set(key,prev?{...prev,count:prev.count+1}:t);
 }
 return [...out.values()];
}

export function buildPlan(scenarios:ScenarioRecord[],outfits:OutfitRecord[],occasionId:string,weather:GenerationWeather[],count:number,anchor?:ItemRecord):GenerationTarget[]{
 return occasionId?generationPlan(scenarios,[occasionId],weather,count,anchor):anyOccasionPlan(scenarios,outfits,weather,count,anchor);
}

/** The occasion to save a hand-made outfit under: his pick, else the first kept item's saved occasion, else the first active. */
export function saveScenarioId(scenarios:ScenarioRecord[],occasionId:string,weather:GenerationWeather[],kept:ItemRecord[]):string|undefined{
 const w=weather.length===1?weather:allowedWeather(kept,'');
 const anchor=kept[0];
 if(occasionId){const t=generationPlan(scenarios,[occasionId],w.length?w:['Hot','Cold'],1,anchor)[0];if(t)return t.scenarioId}
 const active=scenarios.filter(s=>s.isActive);
 const fromItem=kept.flatMap(i=>i.scenarioIds).find(id=>active.some(s=>s.id===id));
 return fromItem??active[0]?.id;
}

export interface Parsed{occasionId?:string;weather?:GenerationWeather;wear:WearKinds|null;keep:Partial<Record<Slot,string>>;pick:Slot[];out:Slot[];count?:number}
const WORD_N:Record<string,number>={one:1,two:2,three:3,four:4,five:5};
const OCC_HINTS:[RegExp,string[]][]=[[/\b(party|event|wedding|birthday|dinner|dressy)\b/,['events','event','dressy']],[/\b(home|indoors|lounge)\b/,['home']],[/\b(outing|park|play|errand|mall|weekend)\b/,['outings','outing','casual outing']]];
const KIND_WORDS:[Slot,RegExp][]=[['Extras',/accessor|belt|hat|cap|socks?/],['Shoes',/shoe|sneaker|sandal|boot|loafer|wingtip/],['Layer',/layer|jacket|cardigan|vest|sweater|coat/],['Top',/\btop\b|shirt|tee|polo/],['Bottom',/bottom|pants|shorts|jeans|chinos|cords/]];

/** Read the words box: occasion, weather, how things are worn, items he names, kinds to change or leave out, and how many. */
export function parseWords(text:string,scenarios:ScenarioRecord[],items:ItemRecord[]):Parsed{
 const t=' '+text.toLowerCase().replace(/\s+/g,' ')+' ';
 const res:Parsed={wear:null,keep:{},pick:[],out:[]};
 if(!t.trim())return res;
 const groups=groupOccasions(scenarios);
 const exact=groups.find(g=>t.includes(' '+g.label.toLowerCase()));
 if(exact)res.occasionId=exact.id;
 else for(const [re,names] of OCC_HINTS){if(re.test(t)){const g=groups.find(x=>names.includes(x.label.toLowerCase()));if(g){res.occasionId=g.id;break}}}
 if(/\b(warm|winter|chilly|cold|freezing|cozy)\b/.test(t))res.weather='Cold';
 else if(/\b(hot|summer|sunny|beach)\b/.test(t))res.weather='Hot';
 const wear:WearKinds={};const put=(k:keyof WearKinds,g:'Front'|'Sleeves'|'Hem'|'Tuck',v:string)=>{(wear[k]??={})[g]=v};
 if(/\buntuck/.test(t))put('Shirts','Tuck','Untucked');else if(/\btuck(ed)?( in)?\b/.test(t))put('Shirts','Tuck','Tucked in');
 if(/\b(rolled|roll(ed)? up|sleeves up)\b/.test(t))put('Shirts','Sleeves','Rolled');
 const lay='(cardigan|jacket|vest|layer|overshirt|blazer)';
 if(new RegExp(lay+'\\s+(open|unbuttoned)|\\bopen\\s+'+lay).test(t))put('Layers','Front','Open');
 else if(new RegExp(lay+'\\s+(buttoned|closed)|\\bbuttoned\\s+'+lay).test(t))put('Layers','Front','Buttoned');
 else if(/\bzipped\b/.test(t))put('Layers','Front','Zipped');
 if(/\bpushed up\b/.test(t))put('Layers','Sleeves','Pushed up');
 if(/\bcuff(ed|s)?\b/.test(t))put('Pants','Hem','Cuffed');
 res.wear=Object.keys(wear).length?wear:null;
 for(const it of items){
  if(it.stage!=='owned')continue;
  const name=(it.shortName||it.name).toLowerCase();const words=name.split(/\s+/).filter(w=>w.length>2);const last=words.at(-1);const col=(it.color??'').toLowerCase();
  const hit=t.includes(name)||(!!last&&!!col&&t.includes(col+' '+last))||(words.length>1&&(t.includes(words.slice(-2).join(' '))||t.includes(words[0]+' '+last)));
  const s=slotOf(it);if(hit&&!res.keep[s])res.keep[s]=it.id;
 }
 const change=t.match(/\b(different|new|other|swap|change|another|find)\b(.*)$/);
 if(change)for(const [s,re] of KIND_WORDS)if(re.test(change[2])&&!res.pick.includes(s))res.pick.push(s);
 for(const m of t.matchAll(/\bno\s+(layers?|jackets?|shoes|accessor(?:y|ies)|belts?)\b/g)){const s:Slot=/layer|jacket/.test(m[1])?'Layer':/shoe/.test(m[1])?'Shoes':'Extras';if(!res.out.includes(s))res.out.push(s)}
 // Words like "to buy" or "shop": if nothing he owns fits, suggest items to buy without asking.
 const nm=t.match(/\b([1-5]|one|two|three|four|five)\s*(outfits?|looks?|options?|ideas?)\b/);if(nm)res.count=Number(nm[1])||WORD_N[nm[1]];
 return res;
}

/** Apply what the words found. His own taps win: a tile he set by hand is not changed by the words. */
export function applyParsed(s:Slots,p:Parsed,touched:ReadonlySet<Slot>):{slots:Slots;lit:Slot[]}{
 const next={...s};const lit:Slot[]=[];
 for(const [k,id] of Object.entries(p.keep) as [Slot,string][]){if(touched.has(k))continue;const cur=next[k];if(cur.m!=='keep'||cur.id!==id){next[k]={m:'keep',id};lit.push(k)}}
 for(const k of p.pick)if(!touched.has(k)&&!p.keep[k])next[k]={m:'pick'};
 for(const k of p.out)if(!touched.has(k)&&OPTIONAL.has(k))next[k]={m:'out'};
 return {slots:next,lit};
}

/** Short words for the "Worn:" line. */
export function wearSummary(w:WearKinds|null):string{
 if(!w)return '';
 const kind:Record<string,string>={Shirts:'shirt',Layers:'layer',Pants:'pants'};
 return Object.entries(w).map(([k,g])=>kind[k]+' '+Object.values(g??{}).map(v=>String(v).toLowerCase()).join(', ')).join(' · ');
}

/** Dec 26: after he picks an item in Items, move to the next kind still left to the stylist, so a whole outfit takes
 *  one tap per item. Stays put when every later kind is already set. */
export function nextOpenSlot(s:Slots,after:Slot):Slot|undefined{
 const i=SLOTS.findIndex(([k])=>k===after);
 return SLOTS.slice(i+1).find(([k])=>s[k].m==='pick')?.[0];
}
/** Dec 26: Save as is. Kinds still left to the stylist are left out, so he never has to set None by hand. */
export const saveAsIsSlots=(s:Slots):Slots=>Object.fromEntries(SLOTS.map(([k])=>[k,s[k].m==='pick'?(OPTIONAL.has(k)?{m:'out'}:s[k]):s[k]])) as Slots;

/** Dec 27 (his model): "The bar is inspirations and existing kept outfits. As long as I meet the bar, an outfit should be
 *  attempted to construct with as many wardrobe items as possible." The bar for a Generate is the saved inspirations for
 *  its occasions (tagged with one of them, or untagged) and its kept outfits made only of owned items. With no occasion
 *  picked, every inspiration and kept outfit counts. */
export interface TasteBar{inspirations:number;kept:number}
export function tasteBar(o:{scenarioIds:string[]|null;inspirations:{scenarioIds:string[]}[];outfits:Pick<OutfitRecord,'scenarioId'|'isLocked'|'items'>[];owned:(itemId:string)=>boolean}):TasteBar{
 const inScope=(id:string|null|undefined)=>!o.scenarioIds||(!!id&&o.scenarioIds.includes(id));
 const inspirations=o.inspirations.filter(x=>!o.scenarioIds||!x.scenarioIds.length||x.scenarioIds.some(inScope)).length;
 const kept=o.outfits.filter(x=>x.isLocked&&inScope(x.scenarioId)&&x.items.length>0&&x.items.every(e=>o.owned(e.itemId))).length;
 return {inspirations,kept};
}
export const hasBar=(b:TasteBar,look:boolean)=>look||b.inspirations+b.kept>0;
const barWords=(b:TasteBar)=>[b.inspirations?b.inspirations+(b.inspirations===1?' inspiration':' inspirations'):'',b.kept?b.kept+(b.kept===1?' kept outfit':' kept outfits'):''].filter(Boolean).join(' and ');
/** Dec 26 (his pick "Prototype 1 + 2"): one line above the words box says what the stylist will do with what he gave.
 *  Dec 27: it names the taste bar, and says items to buy come only when what he owns falls short. */
export interface IntentInput{saveLook?:boolean;look:boolean;kept:string[];open:number;canSave:boolean;bar:TasteBar;occasion:string}
export function intentLine(o:IntentInput):{text:string;saveAsIs:boolean}{
 if(!o.open)return {text:'Every tile is set. Save keeps this outfit as it is.',saveAsIs:false};
 const names=o.kept.length>2?o.kept.slice(0,2).join(', ')+' and '+(o.kept.length-2)+' more':o.kept.join(' and ');
 const occ=o.occasion?' for '+o.occasion:'';
 const lead=o.look?(o.kept.length?`Recreating this look around your ${names}.`:'Recreating this look.')+(o.saveLook?` It saves to Inspirations${occ}.`:''):o.kept.length?`Building around your ${names}.`:'';
 const any=hasBar(o.bar,o.look);
 const bar=o.look?'':any?`Matching your ${barWords(o.bar)}${occ}.`:`No inspirations or kept outfits${occ} yet, so only what you own.`;
 // Dec 30 (his words): to-buy items join "Only on the board", so the line no longer promises items to buy.
 return {text:[lead,bar].filter(Boolean).join(' '),saveAsIs:o.canSave};
}
/** A Generate run falls short when it finished with fewer outfits than it asked for (Dec 30: the short sheet). */
export function fellShort(r:{status:string;payload?:{createdCount?:number;requestedCount?:number;count?:number;createdOutfitIds?:string[]}|null}):boolean{
 if(r.status!=='succeeded'&&r.status!=='partial')return false;
 const p=r.payload??{};const made=p.createdCount??p.createdOutfitIds?.length??0;const asked=p.requestedCount??p.count??0;
 return made<asked||(r.status==='partial'&&made===0);
}
/** Dec 27 (his pick "Kept outfits widen tags"): the find for items to buy follows the occasion's saved inspirations
 *  and says what the run was missing, so it looks for the pieces that close the gap. Fits the 1000-character note. */
export function findNote(o:{why?:string;looks:string[]}):string{
 const parts=['Pieces that make new outfits with what they already own.'];
 if(o.looks.length)parts.push('Match the looks they love: '+o.looks.map(l=>l.trim().replace(/\.$/,'')).join('; ')+'.');
 if(o.why)parts.push('What was missing: '+o.why.trim());
 return parts.join(' ').slice(0,1000);
}
/** The short runs of one Generate that each get a find: one per occasion, at most three. */
export function shortRuns<R extends {status:string;payload?:{scenarioId?:string|null;createdCount?:number;requestedCount?:number;count?:number;createdOutfitIds?:string[]}|null}>(runs:R[],max=3):R[]{
 const seen=new Set<string>();const out:R[]=[];
 for(const r of runs){if(!fellShort(r))continue;const k=r.payload?.scenarioId??'';if(seen.has(k))continue;seen.add(k);out.push(r);if(out.length>=max)break}
 return out;
}

/** Dec 30 (his words): "We need a better experience for fell Short". One sheet for any Generate that made fewer outfits
 *  than he asked for: an honest count, the one rule that stopped the rest, and fixes that make the missing outfits again
 *  without a web search. */
type ShortCause={text:string;itemId?:string;cause:string};
type ShortRun={status:string;payload?:{scenarioId?:string|null;weather?:'Hot'|'Cold';count?:number;createdCount?:number;requestedCount?:number;createdOutfitIds?:string[];anchorItemId?:string;keepItemIds?:string[];skipKinds?:string[];wearKinds?:Record<string,unknown>;note?:string;autoTryon?:boolean;withoutIds?:string[];shortWhy?:ShortCause;emptyWhy?:{text:string};closest?:unknown}|null};
const madeOf=(r:ShortRun)=>r.payload?.createdCount??r.payload?.createdOutfitIds?.length??0;
const askedOf=(r:ShortRun)=>Math.max(madeOf(r),r.payload?.requestedCount??r.payload?.count??0);
export function shortSummary<R extends ShortRun>(runs:R[]){
 const made=runs.reduce((n,r)=>n+madeOf(r),0),asked=runs.reduce((n,r)=>n+askedOf(r),0);
 const short=runs.filter(fellShort);
 const lead=short.find(r=>r.payload?.shortWhy?.itemId)??short.find(r=>r.payload?.shortWhy)??short[0];
 const why=lead?.payload?.shortWhy;
 const text=why?.text??short.map(r=>r.payload?.emptyWhy?.text).find(Boolean)??'';
 const closest=short.find(r=>r.payload?.closest)?.payload?.closest;
 return {made,asked,text,itemId:why?.itemId,cause:why?.cause,closest,short};
}
/** The runs that make the missing outfits again: same occasion, weather, items and words, with the item left out
 *  ("without") or let past its repeat limits once ("once"). An item can't be both kept and left out. */
export function retryRuns<R extends ShortRun>(short:R[],itemId:string,mode:'without'|'once'){
 return short.flatMap(r=>{const p=r.payload??{};const missing=askedOf(r)-madeOf(r);if(missing<=0||!p.scenarioId)return [];
  const keep=(p.keepItemIds??[]).filter(id=>mode==='once'||id!==itemId);const anchor=mode==='without'&&p.anchorItemId===itemId?undefined:p.anchorItemId;
  return [{scenarioId:p.scenarioId,weather:p.weather,count:Math.min(5,missing),anchorItemId:anchor,keepItemIds:keep.filter(id=>id!==anchor),skipKinds:p.skipKinds??[],wearKinds:p.wearKinds,note:p.note,autoTryon:p.autoTryon??true,
   ...(mode==='without'?{withoutIds:[...new Set([...(p.withoutIds??[]),itemId])]}:{allowOnceId:itemId})}]});
}
/** Board items tagged only for other occasions sit out of this Generate; the board names them before he taps Generate. */
export function sitsOut<I extends {id:string;scenarioIds:string[]}>(kept:I[],occasionIds:string[]|null):I[]{
 if(!occasionIds?.length)return [];
 return kept.filter(i=>i.scenarioIds.length>0&&!i.scenarioIds.some(id=>occasionIds.includes(id)));
}
/** "The Navy Sneakers aren't tagged Outing, so they sit out." */
export function sitOutLine(names:string[],occasion:string):string{
 const many=names.length>1||/[^s]s$/i.test(names[0]??'');
 const list=names.length>2?names.slice(0,-1).join(', ')+' and '+names.at(-1):names.join(' and ');
 return `The ${list} ${many?"aren't":"isn't"} tagged ${occasion}, so ${many?'they sit':'it sits'} out.`;
}
