/** Group only matching standing Hot/Cold variants, preserving their distinct scenario IDs. */
export type OccasionVariant = { id:string; name:string; weatherBand:'Hot'|'Cold'|'Both'; isActive:boolean; kind?:string; userId?:string|null };
export type OccasionGroup<T extends OccasionVariant=OccasionVariant> = { id:string; label:string; variants:T[] };
export function groupOccasions<T extends OccasionVariant>(rows:T[]):OccasionGroup<T>[] {
 const result:OccasionGroup<T>[]=[];
 for(const row of rows.filter(r=>r.isActive)){
  const match=result.find(g=>g.variants.length===1&&row.kind==='Standing'&&g.variants[0].kind==='Standing'&&row.userId===g.variants[0].userId&&g.label.trim().toLowerCase()===row.name.trim().toLowerCase()&&row.weatherBand!=='Both'&&g.variants[0].weatherBand!=='Both'&&row.weatherBand!==g.variants[0].weatherBand);
  if(match)match.variants.push(row);else result.push({id:row.id,label:row.name,variants:[row]});
 }
 return result;
}
export function occasionGroup<T extends OccasionVariant>(rows:T[],id:string){return groupOccasions(rows).find(g=>g.variants.some(v=>v.id===id))}
export function resolveOccasion<T extends OccasionVariant>(rows:T[],id:string,weather:string):T|undefined{
 const g=occasionGroup(rows,id);
 if(!g)return undefined;
 return g.variants.length===1?g.variants[0]:g.variants.find(v=>v.weatherBand===weather);
}
export function occasionGroupId<T extends OccasionVariant>(rows:T[],id:string){return occasionGroup(rows,id)?.id??id}
export function groupedWeather<T extends OccasionVariant>(rows:T[],id:string){
 const g=occasionGroup(rows,id);const band=g?.variants.length===1?g.variants[0].weatherBand:undefined;
 return band==='Hot'||band==='Cold'?band:undefined;
}
/** An explicit occasion weather band must not be contradicted by the weather filter. */
export function occasionMatchesWeather<T extends OccasionVariant>(rows:T[],scenarioId:string,weather:string){
 const band=rows.find(r=>r.id===scenarioId)?.weatherBand;
 return weather==='All'||!band||band==='Both'||band===weather;
}
