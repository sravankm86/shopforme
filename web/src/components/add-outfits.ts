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

export interface Parsed{occasionId?:string;weather?:GenerationWeather;wear:WearKinds|null;keep:Partial<Record<Slot,string>>;pick:Slot[];out:Slot[];count?:number;toBuy?:boolean;rare?:boolean}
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
 if(/\b(to buy|buy|shop|store|new piece)\b/.test(t))res.toBuy=true;
 // Dec 26: words like "rarely worn" turn on Use unused items first for this one Generate.
 if(/(rarely|haven'?t worn|never worn|not worn|unused|forgotten|neglected)/.test(t))res.rare=true;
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

/** Dec 26 (his pick "Prototype 1 + 2"): one line above the words box says what the stylist will do with what he gave,
 *  so the one page reads the same whether he started from a photo, an item or nothing. Null when there's nothing to say. */
export interface IntentInput{look:boolean;kept:string[];open:number;canSave:boolean;toBuyAsked:boolean;buyOn:boolean;rareOn:boolean;saved:number;occasion:string}
export function intentLine(o:IntentInput):{text:string;saveAsIs:boolean}|null{
 const savedT=o.saved&&!o.look?`Following your ${o.saved===1?'saved inspiration':o.saved+' saved inspirations'}${o.occasion?' for '+o.occasion:''}.`:'';
 const join=(...p:string[])=>p.filter(Boolean).join(' ');
 if(!o.look&&!o.kept.length){
  if(o.toBuyAsked)return {text:join(savedT,'Items to buy need an inspiration photo. Tap Inspire to add one.'),saveAsIs:false};
  return savedT?{text:savedT,saveAsIs:false}:null;
 }
 const names=o.kept.length>2?o.kept.slice(0,2).join(', ')+' and '+(o.kept.length-2)+' more':o.kept.join(' and ');
 let t=!o.open?'Every tile is set. Save keeps this outfit as it is.'
  :o.look&&!o.kept.length?(o.buyOn?'Recreating this look. If nothing you own fits, the stylist finds items to buy.':'Recreating this look with what you own.')
  :o.look?`Recreating this look around your ${names}.`
  :`Building around your ${names}. The stylist fills the rest.`;
 if(o.open&&o.rareOn)t+=' Unused items go first.';
 else if(o.open&&o.toBuyAsked&&!o.look)t+=' Items to buy need an inspiration photo.';
 return {text:join(savedT,t),saveAsIs:o.open>0&&o.canSave};
}
