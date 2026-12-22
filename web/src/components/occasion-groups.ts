/** Display weather-independent occasions without changing stored scenario identities or rules. */
export type OccasionVariant = { id:string; name:string; weatherBand:'Hot'|'Cold'|'Both'; isActive:boolean; kind?:string; userId?:string|null; brief?:string; sortOrder?:number };
export type OccasionGroup<T extends OccasionVariant=OccasionVariant> = { id:string; label:string; variants:T[] };
const legacyLabels:Record<string,string>={'at home':'Home','cold, outdoors':'Outings','hot, outing':'Outings','warm, everyday outing':'Outings','hot, events':'Events','cold, house parties':'Events'};
const legacyContexts:Record<string,string>={'cold, outdoors':'Layered outings','warm, everyday outing':'Everyday outings'};
export function occasionLabel(row:OccasionVariant){return row.kind==='Standing'?(legacyLabels[row.name.trim().toLowerCase()]??row.name):row.name}
export function occasionContext(row:OccasionVariant,index=0){return legacyContexts[row.name.trim().toLowerCase()]??(row.brief?.trim().slice(0,100)||'Context '+(index+1))}
export function groupOccasions<T extends OccasionVariant>(rows:T[]):OccasionGroup<T>[] {
 const result:OccasionGroup<T>[]=[];
 for(const row of rows.filter(r=>r.isActive)){
  const label=occasionLabel(row);
  const match=result.find(g=>row.kind==='Standing'&&g.variants[0].kind==='Standing'&&row.userId===g.variants[0].userId&&g.label.trim().toLowerCase()===label.trim().toLowerCase());
  if(match)match.variants.push(row);else result.push({id:row.id,label,variants:[row]});
 }
 return result;
}
export function occasionGroup<T extends OccasionVariant>(rows:T[],id:string){return groupOccasions(rows).find(g=>g.variants.some(v=>v.id===id))}
export function occasionCandidates<T extends OccasionVariant>(rows:T[],id:string,weather:string):T[]{
 const g=occasionGroup(rows,id);
 if(!g)return [];
 if(g.variants.length===1)return g.variants;
 return g.variants.filter(v=>v.weatherBand==='Both'||v.weatherBand===weather);
}
/** Keep the saved variant when compatible; otherwise prefer the selected weather and
 * the items' saved preferences, then configured order. No extra context selection. */
export function resolveOccasion<T extends OccasionVariant>(rows:T[],id:string,weather:string,preferredId?:string,preferences:readonly string[]= []):T|undefined{
 const candidates=occasionCandidates(rows,id,weather);
 const preferred=candidates.find(v=>v.id===preferredId);
 if(preferred)return preferred;
 const score=(v:T)=>preferences.filter(p=>p===v.id).length;
 return [...candidates].sort((a,b)=>Number(b.weatherBand===weather)-Number(a.weatherBand===weather)||score(b)-score(a)||(a.sortOrder??0)-(b.sortOrder??0)||a.id.localeCompare(b.id))[0];
}
export function occasionGroupId<T extends OccasionVariant>(rows:T[],id:string){return occasionGroup(rows,id)?.id??id}
export function groupedWeather<T extends OccasionVariant>(rows:T[],id:string){
 const g=occasionGroup(rows,id);const bands=new Set(g?.variants.map(v=>v.weatherBand));const band=bands.size===1?g?.variants[0].weatherBand:undefined;
 return band==='Hot'||band==='Cold'?band:undefined;
}
/** An explicit occasion weather band must not be contradicted by the weather filter. */
export function occasionMatchesWeather<T extends OccasionVariant>(rows:T[],scenarioId:string,weather:string){
 const band=rows.find(r=>r.id===scenarioId)?.weatherBand;
 return weather==='All'||!band||band==='Both'||band===weather;
}
