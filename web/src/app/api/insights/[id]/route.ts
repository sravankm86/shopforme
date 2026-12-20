import { validateScenarioIds } from '@/lib/scope-validation';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, insightResolvers, insights } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const PatchInsightSchema = z.object({
  scenarioId: z.string().uuid().nullable().optional(),
  category: z
    .enum([
      'Shirts', 'Sweaters', 'Pants', 'Shorts', 'Outerwear',
      'One-pieces', 'Sets', 'Shoes', 'Accessories',
    ])
    .nullable()
    .optional(),
  layer: z.enum(['Base', 'Shoes', 'Dress Jacket', 'Warm']).nullable().optional(),
  weatherBand: z.enum(['Hot', 'Cold', 'Both']).nullable().optional(),
  problem: z.string().min(1).max(1000).optional(),
  solution: z.string().max(1000).optional(),
  evidence: z.string().max(1500).optional(),
  status: z.enum(['Open', 'Accepted', 'Rejected', 'Closed']).optional(),
  resolverItemIds: z.array(z.string().uuid()).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const { id } = await context.params;
  const parsed = PatchInsightSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? 'Invalid insight update');
  }
  const patch = parsed.data;
  const db = getDb();

  const [existing] = await db
    .select()
    .from(insights)
    .where(and(eq(insights.id, id), eq(insights.householdId, session.householdId)))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: 'Insight not found' }, { status: 404 });
  }

  if(patch.scenarioId&&!await validateScenarioIds(session.householdId,existing.userId,[patch.scenarioId]))return badRequest('Choose an occasion for this profile.');
  const nextUpdate: Partial<typeof insights.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.scenarioId !== undefined) nextUpdate.scenarioId = patch.scenarioId;
  if (patch.category !== undefined) nextUpdate.category = patch.category;
  if (patch.layer !== undefined) nextUpdate.layer = patch.layer;
  if (patch.weatherBand !== undefined) nextUpdate.weatherBand = patch.weatherBand;
  if (patch.problem !== undefined) nextUpdate.problem = patch.problem.trim();
  if (patch.solution !== undefined) nextUpdate.solution = patch.solution.trim();
  if (patch.evidence !== undefined) nextUpdate.evidence = patch.evidence.trim();
  if (patch.status !== undefined) nextUpdate.status = patch.status;

  const [updated] = await db
    .update(insights)
    .set(nextUpdate)
    .where(and(eq(insights.id, id), eq(insights.householdId, session.householdId)))
    .returning();

  if (patch.resolverItemIds !== undefined) {
    await db.delete(insightResolvers).where(eq(insightResolvers.insightId, id));
    const uniqueIds = [...new Set(patch.resolverItemIds)];
    if (uniqueIds.length) {
      await db.insert(insightResolvers).values(
        uniqueIds.map((itemId) => ({ insightId: id, itemId })),
      );
    }
  }

  if (patch.status) {
    await db.insert(activityLog).values({
      householdId: session.householdId,
      userId: existing.userId,
      kind: 'decision',
      status: 'logged',
      title: `Insight ${patch.status}`,
      body: updated.problem,
      insightId: id,
      triggerSource: 'pwa',
      payload: { status: patch.status },
    });
  }

  return NextResponse.json({ insight: updated });
}
