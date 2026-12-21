import {NextRequest,NextResponse} from 'next/server';
import {and,eq,inArray,or} from 'drizzle-orm';
import {z} from 'zod';
import {withTenantContext} from '@/db';
import {items,itemOwners,policies,users} from '@/db/schema';
import {badRequest,requireAppSession,unauthorized} from '@/lib/session';
import {colorFamily,colorLabel} from '@/lib/waiting-style';

const Input=z.object({userId:z.string().uuid(),chosenId:z.string().uuid(),otherId:z.string().uuid()});
export async function POST(req:NextRequest){
 const session=await requireAppSession();if(!session)return unauthorized();
 const parsed=Input.safeParse(await req.json().catch(()=>null));if(!parsed.success)return badRequest('Invalid style choice');
 const {userId,chosenId,otherId}=parsed.data;
 if(chosenId===otherId||!session.members.some(m=>m.id===userId&&m.isActive))return badRequest('Choose an active profile and two different items.');
 const saved=await withTenantContext(session.householdId,userId,async tx=>{
  // Serialize repeated taps and never replace manually authored rules.
  const [active]=await tx.select({id:users.id}).from(users).where(and(eq(users.id,userId),eq(users.householdId,session.householdId),eq(users.isActive,true))).for('update');
  if(!active)return null;
  const shared=await tx.select({id:itemOwners.itemId}).from(itemOwners).where(and(eq(itemOwners.userId,userId),inArray(itemOwners.itemId,[chosenId,otherId])));
  const rows=await tx.select().from(items).where(and(eq(items.householdId,session.householdId),inArray(items.id,[chosenId,otherId]),or(eq(items.userId,userId),inArray(items.id,shared.map(i=>i.id))),eq(items.stage,'owned'),eq(items.status,'Kept'),eq(items.isRejected,false)));
  const a=rows.find(i=>i.id===chosenId),b=rows.find(i=>i.id===otherId);
  if(!a||!b||a.category!==b.category||a.decision==='Passed'||b.decision==='Passed')return null;
  const first=colorFamily(a.color),second=colorFamily(b.color);
  if(!first||!second||first===second)return null;
  const sourceKey='waiting:taste:'+a.category;
  const [prior]=await tx.select({id:policies.id}).from(policies).where(and(eq(policies.householdId,session.householdId),eq(policies.userId,userId),eq(policies.sourceKey,sourceKey),eq(policies.status,'active'))).limit(1);
  if(prior)return {recorded:false};
  await tx.insert(policies).values({householdId:session.householdId,userId,kind:'preference',status:'active',title:'Waiting taste: '+a.category,statement:'For '+a.category.toLowerCase()+', the user chose '+colorLabel[first]+' over '+colorLabel[second]+' in a style comparison. Consider this a soft color signal, not a rule; fit, occasion and the full outfit take priority.',categories:[a.category],sourceKey,sourceQuote:'Which feels more like you? Selected '+colorLabel[first]+' over '+colorLabel[second]+'.',params:{chosenId,otherId,source:'waiting_taste'}});
  return {recorded:true};
 });
 return saved?NextResponse.json({ok:true,...saved}):badRequest('These items are no longer available for this choice.');
}
