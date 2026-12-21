import type {ItemRecord,OutfitRecord,ActivityRecord} from '../components/types';

export type WaitingJob='build_outfits'|'judge_watchlist'|'discover_shopping'|'generate_tryon';
export type WaitingMode='passive'|'snack'|'pairing'|'taste';
export const waitingJob=(job:string):job is WaitingJob=>['build_outfits','judge_watchlist','discover_shopping','generate_tryon'].includes(job);
// A fixed 20-request cycle gives 55/20/15/10% before eligibility and cooldown gates.
const rotation:WaitingMode[]=['passive','snack','passive','pairing','passive','taste','passive','snack','passive','pairing','passive','snack','passive','taste','passive','pairing','passive','snack','passive','passive'];
export function nextWaitingMode(index:number,ignored:number,tasteLast:number,now=Date.now()):WaitingMode{
 const mode=rotation[Math.max(0,Math.floor(index))%rotation.length]??'passive';
 if(ignored>=3&&index%3!==0)return 'passive';
 if(mode==='taste'&&tasteLast>0&&now-tasteLast<24*60*60*1000)return 'passive';
 return mode;
}
export const availableItem=(i:ItemRecord)=>i.stage==='owned'&&i.status==='Kept'&&!i.isRejected&&i.decision!=='Passed';
export const colorFamily=(value:string):string|null=>{
 const color=value.toLowerCase();
 for(const [key,pattern] of Object.entries({
  cream:/\b(cream|ivory|white|off.white|ecru)\b/,tan:/\b(tan|beige|khaki|camel|brown|chocolate|taupe)\b/,
  blue:/\b(navy|blue|indigo|denim|cobalt)\b/,green:/\b(green|sage|olive|mint|teal)\b/,
  red:/\b(red|burgundy|wine|pink|coral|maroon|rose|orange|rust)\b/,gray:/\b(gray|grey|charcoal|silver|black)\b/,
  purple:/\b(purple|lavender|lilac|violet)\b/,yellow:/\b(yellow|mustard|gold)\b/,
 }))if(pattern.test(color))return key;
 return null;
};
export const colorLabel:Record<string,string>={cream:'cream and white',tan:'tan and brown',blue:'blue',green:'green',red:'red and warm accents',gray:'gray and black',purple:'purple',yellow:'yellow'};
export function tastePair(items:ItemRecord[],alreadyLearned:Set<string>=new Set()){
 const pool=items.filter(i=>availableItem(i)&&i.media.length&&colorFamily(i.color)&&!alreadyLearned.has(i.category));
 for(const a of pool){const b=pool.find(x=>x.category===a.category&&x.id!==a.id&&colorFamily(x.color)!==colorFamily(a.color));if(b)return [a,b] as const;}
 return null;
}
export function pairingOptions(items:ItemRecord[]){
 const pool=items.filter(i=>availableItem(i)&&i.media.length);
 const anchor=pool.find(i=>['Shirts','Sweaters','Outerwear'].includes(i.category));
 const bottoms=pool.filter(i=>['Pants','Shorts'].includes(i.category));
 return anchor&&bottoms.length>=2?{anchor,choices:bottoms.slice(0,2)}:null;
}
export function snackItems(items:ItemRecord[]){
 const pool=items.filter(i=>availableItem(i)&&i.media.length);
 const top=pool.find(i=>['Shirts','Sweaters'].includes(i.category)&&/stripe|print|check|plaid|pattern|graphic|floral/i.test(i.name));
 const neutral=pool.find(i=>['Pants','Shorts'].includes(i.category)&&['cream','tan','gray','blue'].includes(colorFamily(i.color)??'')&&!/stripe|print|check|plaid|pattern|graphic|floral/i.test(i.name));
 if(top&&neutral)return {items:[top,neutral],title:'Let one pattern lead.',tip:'Pair a statement item with a quieter neutral to keep the outfit balanced.'};
 const basic=pool.find(i=>['Shirts','Sweaters'].includes(i.category)&&colorFamily(i.color));
 return basic&&neutral?{items:[basic,neutral],title:'Build around a neutral.',tip:'A neutral bottom is a useful foundation — change the top or layer for a different mood.'}:null;
}
export function pairingTip(anchor:ItemRecord,bottom:ItemRecord){
 const a=colorFamily(anchor.color),b=colorFamily(bottom.color);
 if(a&&a===b)return 'A coordinated color direction. Varying texture can keep a tonal outfit interesting.';
 if(b&&['cream','tan','gray','blue'].includes(b))return 'A versatile bottom can give the top room to stand out. Keep the shoes and layers in balance.';
 return 'This gives you a more colorful direction. A quieter shoe or layer can help balance the combination.';
}
export function resultIds(run:ActivityRecord|undefined,job:WaitingJob){
 if(!run||!['succeeded','partial'].includes(run.status))return [];
 const values=job==='discover_shopping'?run.payload?.createdItemIds:job==='generate_tryon'?run.payload?.createdMediaIds:run.payload?.createdOutfitIds;
 return [...new Set((values??[]).filter(id=>typeof id==='string'))];
}
export function waitingIsTerminal(run:ActivityRecord|undefined){return !!run&&['succeeded','partial','failed','cancelled','dismissed'].includes(run.status);}
export function previewItems(items:ItemRecord[],outfit:OutfitRecord|undefined,anchor:ItemRecord|undefined,index:number,weather?:string){
 if(outfit)return outfit.items.flatMap(e=>items.find(i=>i.id===e.itemId)??[]);
 const pool=items.filter(i=>availableItem(i)&&(!weather||weather==='All'||i.weatherMode==='All'||i.weatherMode===weather));
 const get=(categories:string[],filter:(i:ItemRecord)=>boolean=()=>true)=>{const options=pool.filter(i=>categories.includes(i.category)&&filter(i));return options.length?options[index%options.length]:undefined};
 const top=get(['Shirts','Sweaters'],i=>i.layer==='Base'),bottom=get(['Pants','Shorts']),shoe=get(['Shoes']),warm=weather==='Cold'?get(['Sweaters','Outerwear'],i=>i.layer!=='Base'):undefined;
 const selected=[top,bottom,shoe,warm].filter((i):i is ItemRecord=>!!i);
 if(anchor&&!selected.some(i=>i.id===anchor.id)){const existing=selected.findIndex(i=>i.category===anchor.category);if(existing>=0)selected[existing]=anchor;else selected.push(anchor);}
 return selected;
}
