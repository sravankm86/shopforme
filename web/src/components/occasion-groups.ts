/** Jan 1 (audit step 3): one row per occasion in the database (schema/migrations/one_row_per_occasion.sql merged the old
 *  weather rows). These helpers keep their shape for the screens, with one variant per occasion. */
export type OccasionVariant = { id:string; name:string; weatherBand:'Hot'|'Cold'|'Both'; isActive:boolean; kind?:string; userId?:string|null; brief?:string; sortOrder?:number };
export type OccasionGroup<T extends OccasionVariant=OccasionVariant> = { id:string; label:string; variants:T[] };
export function occasionLabel(row:OccasionVariant){return row.name}
export function occasionContext(row:OccasionVariant,index=0){return row.brief?.trim().slice(0,100)||'Context '+(index+1)}
export function groupOccasions<T extends OccasionVariant>(rows:T[]):OccasionGroup<T>[] {
 return rows.filter(r=>r.isActive).map(row=>({id:row.id,label:row.name,variants:[row]}));
}
export function occasionGroup<T extends OccasionVariant>(rows:T[],id:string){return groupOccasions(rows).find(g=>g.id===id)}
/** The occasion row itself: weather is picked on items and on each Generate, not on the occasion. */
export function resolveOccasion<T extends OccasionVariant>(rows:T[],id:string,_weather?:string,_preferredId?:string,_preferences?:readonly string[]):T|undefined{
 return rows.find(r=>r.id===id&&r.isActive);
}
export function occasionGroupId<T extends OccasionVariant>(rows:T[],id:string){return occasionGroup(rows,id)?.id??id}
export function groupedWeather<T extends OccasionVariant>(rows:T[],id:string){
 const band=rows.find(r=>r.id===id)?.weatherBand;
 return band==='Hot'||band==='Cold'?band:undefined;
}
/** An explicit occasion weather band must not be contradicted by the weather filter. */
export function occasionMatchesWeather<T extends OccasionVariant>(rows:T[],scenarioId:string,weather:string){
 const band=rows.find(r=>r.id===scenarioId)?.weatherBand;
 return weather==='All'||!band||band==='Both'||band===weather;
}
