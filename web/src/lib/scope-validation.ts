import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { getDb } from '@/db';
import { manualOutfitPieceIssue } from './manual-outfit-validation';
import { itemOwners, itemScenarios, items, scenarios } from '@/db/schema';

export async function validateScenarioIds(householdId:string,userId:string|null,ids:string[]) {
  const unique=[...new Set(ids)];
  if(!unique.length)return true;
  const rows=await getDb().select({id:scenarios.id}).from(scenarios).where(and(
    eq(scenarios.householdId,householdId),inArray(scenarios.id,unique),
    userId?or(eq(scenarios.userId,userId),isNull(scenarios.userId)):isNull(scenarios.userId),
  ));
  return rows.length===unique.length;
}

export async function validateOutfitLinks(householdId:string,userId:string,scenarioId:string,edges:{itemId:string;role:'base'|'warm'}[]) {
  if(!await validateScenarioIds(householdId,userId,[scenarioId]))return 'Choose an occasion for this profile.';
  const ids=[...new Set(edges.map(e=>e.itemId))];
  if(ids.length!==edges.length)return 'A piece can only appear once in an outfit.';
  const db=getDb();
  const [rows,shared,tags,sc]=await Promise.all([
    db.select().from(items).where(and(eq(items.householdId,householdId),inArray(items.id,ids))),
    db.select({itemId:itemOwners.itemId}).from(itemOwners).where(and(eq(itemOwners.userId,userId),inArray(itemOwners.itemId,ids))),
    db.select().from(itemScenarios).where(inArray(itemScenarios.itemId,ids)),
    db.select({id:scenarios.id,name:scenarios.name,weatherBand:scenarios.weatherBand,isActive:scenarios.isActive}).from(scenarios).where(and(eq(scenarios.householdId,householdId),eq(scenarios.id,scenarioId))).limit(1),
  ]);
  const sharedIds=new Set(shared.map(s=>s.itemId));
  if(rows.length!==ids.length||rows.some(i=>i.userId!==null&&i.userId!==userId&&!sharedIds.has(i.id)))return 'One or more pieces are not available to this profile.';
  if(!sc[0]?.isActive)return 'Choose an active occasion.';
  for(const edge of edges){
    const piece=rows.find(i=>i.id===edge.itemId)!;
    const issue=manualOutfitPieceIssue({...piece,scenarioIds:tags.filter(t=>t.itemId===edge.itemId).map(t=>t.scenarioId)},sc[0],edge.role);
    if(issue)return `${piece.shortName||piece.name}: ${issue}`;
  }
  return null;
}
