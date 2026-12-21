import {groupOccasions} from './occasion-groups.ts';
import type {ScenarioRecord,ItemRecord,OutfitRecord} from './types.ts';

export type GenerationWeather='Hot'|'Cold';
export function anchorWeather(anchor?:ItemRecord):GenerationWeather[]{
 if(anchor?.layer==='Warm')return ['Cold'];
 return anchor?.weatherMode==='Hot'||anchor?.weatherMode==='Cold'?[anchor.weatherMode]:['Hot','Cold'];
}
export type GenerationTarget={scenarioId:string;weather:GenerationWeather;count:number};
/** Distribute a single requested total, rotating weather across occasions before repeating. */
export function generationPlan(scenarios:ScenarioRecord[],occasionIds:string[],weather:GenerationWeather[],count:number,anchor?:ItemRecord):GenerationTarget[]{
 const groups=groupOccasions(scenarios).filter(g=>occasionIds.includes(g.id));
 const targets:GenerationTarget[]=[];
 for(let round=0;round<weather.length;round++)for(let i=0;i<groups.length;i++){
  const w=weather[(round+i)%weather.length];
  if(!anchorWeather(anchor).includes(w))continue;
  const candidates=groups[i].variants.filter(v=>(v.weatherBand==='Both'||v.weatherBand===w)&&(!anchor?.scenarioIds.length||anchor.scenarioIds.includes(v.id)));
  // Prefer the anchor's saved occasion, then the exact weather band, then stable configured order.
  candidates.sort((a,b)=>Number(!!anchor?.scenarioIds.includes(b.id))-Number(!!anchor?.scenarioIds.includes(a.id))||Number(b.weatherBand===w)-Number(a.weatherBand===w)||a.sortOrder-b.sortOrder||a.id.localeCompare(b.id));
  if(candidates[0])targets.push({scenarioId:candidates[0].id,weather:w,count:0});
 }
 if(!targets.length)return [];
 for(let n=0;n<count;n++)targets[n%targets.length].count++;
 return targets.filter(t=>t.count>0);
}
export function tryonSlots(outfit:OutfitRecord,grading:boolean){
 const layers=outfit.items.some(e=>e.role==='warm')?['Base','Warm'] as const:['Base'] as const;
 return layers.flatMap(layer=>Array.from({length:grading?2:1},(_,index)=>({layer,index})));
}

/** A UI batch holds one waiting screen until every underlying scoped run settles. */
export function combinedRun(ids:string[],runs:import('./types.ts').ActivityRecord[]):import('./types.ts').ActivityRecord|undefined{
 const children=ids.flatMap(id=>runs.find(r=>r.id===id)??[]);
 if(!children.length)return undefined;
 if(ids.length===1)return children[0];
 const done=children.length===ids.length&&children.every(r=>['succeeded','partial','failed','cancelled','dismissed'].includes(r.status));
 const success=children.filter(r=>['succeeded','partial'].includes(r.status));
 const status=!done?'running':success.length===0?'failed':success.length===ids.length&&success.every(r=>r.status==='succeeded')?'succeeded':'partial';
 return {...children[0],status,body:children.filter(r=>r.status==='failed'||r.status==='partial').map(r=>r.body).join(' '),payload:{createdOutfitIds:success.flatMap(r=>r.payload?.createdOutfitIds??[])}};
}
