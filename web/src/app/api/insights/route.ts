import { validateScenarioIds } from '@/lib/scope-validation';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { insightResolvers, insights, users } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const CreateInsightSchema = z.object({
  userId: z.string().uuid(),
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
  problem: z.string().min(1).max(1000),
  solution: z.string().max(1000).optional().default(''),
  evidence: z.string().max(1500).optional().default(''),
  status: z.enum(['Open', 'Accepted', 'Rejected', 'Closed']).optional().default('Open'),
  resolverItemIds: z.array(z.string().uuid()).optional().default([]),
});

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = CreateInsightSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? 'Invalid insight payload');
  }
  const data = parsed.data;
  const db = getDb();

  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, data.userId), eq(users.householdId, session.householdId)))
    .limit(1);
  if (!owner) return badRequest('Target member not found in household');

  if(data.scenarioId&&!await validateScenarioIds(session.householdId,data.userId,[data.scenarioId]))return badRequest('Choose an occasion for this profile.');
  const [created] = await db
    .insert(insights)
    .values({
      householdId: session.householdId,
      userId: data.userId,
      scenarioId: data.scenarioId ?? null,
      category: data.category ?? null,
      layer: data.layer ?? null,
      weatherBand: data.weatherBand ?? null,
      problem: data.problem.trim(),
      solution: data.solution.trim(),
      evidence: data.evidence.trim(),
      status: data.status,
    })
    .returning();

  if (data.resolverItemIds.length) {
    await db.insert(insightResolvers).values(
      [...new Set(data.resolverItemIds)].map((itemId) => ({ insightId: created.id, itemId })),
    );
  }

  return NextResponse.json({ insight: created }, { status: 201 });
}
