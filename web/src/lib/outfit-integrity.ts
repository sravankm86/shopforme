import { createHash } from 'node:crypto';

type Edge = {itemId: string; role: string};
export function compositionDigest(edges: Edge[], note: string) {
  const canonical = edges.map(e => [e.role, e.itemId].join(':')).sort();
  return createHash('sha256').update(JSON.stringify([canonical, note])).digest('hex');
}
export function signedTryon(edges: Edge[], note: string, assetId: string) {
  return 'v3:' + compositionDigest(edges, note) + ':' + assetId;
}
/** V4 explicitly names the complete published set, primary (full outfit) first. */
export function signedTryonSet(edges: Edge[], note: string, ids: string[]) {
  if (ids.length !== (edges.some(e=>e.role==='warm') ? 2 : 1) || new Set(ids).size!==ids.length) throw new Error('Incomplete try-on set');
  return 'v4:' + compositionDigest(edges,note) + ':' + ids.join(',');
}
function readSignature(signature: string|null) {
  const m = /^(v3|v4):([a-f0-9]{64}):([a-f0-9-]{36}(?:,[a-f0-9-]{36})?)$/i.exec(signature??'');
  if(!m || (m[1]==='v3'&&m[3].includes(',')))return null;
  return {version:m[1],digest:m[2],ids:m[3].split(',')};
}
export function tryonVerification(signature: string | null, edges: Edge[], note: string) {
  const match=readSignature(signature);
  if (!match) return {verifiedTryonId:null,staleTryonId:null};
  return match.digest === compositionDigest(edges,note)
    ? {verifiedTryonId:match.ids[0],staleTryonId:null}
    : {verifiedTryonId:null,staleTryonId:match.ids[0]};
}
type TryonMedia={id:string;isPrimary:boolean;sortOrder:number;createdAt:string|Date};
/** Historical assets remain accessible for feedback, but never pile up in the viewer.
 * Existing v3 rows have one signed primary and may have repeated layer slots. */
export function currentTryonMedia<T extends TryonMedia>(media:T[],signature:string|null,hasWarmLayer:boolean):T[]{
  const signed=readSignature(signature);
  if(signed?.version==='v4'){
    return signed.ids.flatMap((id,i)=>{const found=media.find(m=>m.id===id);return found?[{...found,isPrimary:i===0}]:[]});
  }
  const sorted=media.filter(m=>m.sortOrder!==99).sort((a,b)=>Number(b.id===signed?.ids[0])-Number(a.id===signed?.ids[0])||Number(b.isPrimary)-Number(a.isPrimary)||new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime()||b.id.localeCompare(a.id));
  const primary=sorted[0];
  if(!primary)return [];
  const eligible=sorted.filter(m=>m.id!==primary.id&&m.sortOrder!==primary.sortOrder&&(!signed||primary.id!==signed.ids[0]||new Date(m.createdAt)<=new Date(primary.createdAt)));
  // Legacy uploads sometimes used sort orders other than 0/1. Preserve one distinct companion.
  const companion=hasWarmLayer?eligible.find(m=>m.sortOrder===(primary.sortOrder===0?1:0))??eligible[0]:undefined;
  return [primary,...(companion?[companion]:[])].map((m,i)=>({...m,isPrimary:i===0}));
}

/** Dec 22: redo only the try-on photos asked for. The other current photo is kept; if a kept
 * photo is missing (first try-on, old set) or no layer was asked for, every photo is made. */
export function planTryonRedo<S extends {layerLabel:'Base'|'Warm';sortOrder:number},M extends {sortOrder:number}>(specs:S[],current:M[],requested:readonly ('Base'|'Warm')[]|null|undefined){
  const wanted=new Set(requested??[]);
  const kept=specs.length>1&&wanted.size>0&&wanted.size<specs.length?specs.filter(sp=>!wanted.has(sp.layerLabel)).map(sp=>current.find(m=>m.sortOrder===sp.sortOrder)):[];
  const partial=kept.length>0&&kept.every(Boolean);
  return {partial,renderSpecs:partial?specs.filter(sp=>wanted.has(sp.layerLabel)):specs,keptAssets:partial?kept.filter((m):m is M=>!!m):[] as M[]};
}
