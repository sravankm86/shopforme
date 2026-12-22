import { plainIssue } from '@/lib/api-errors';
import { clampOutfitName } from '@/lib/outfit-name';
import { validateOutfitLinks, validateScenarioIds } from '@/lib/scope-validation';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, outfitItems, outfits, scenarios, users } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const CreateOutfitSchema = z.object({
  userId: z.string().uuid(),
  scenarioId: z.string().uuid(),
  name: z.string().max(2000).transform(clampOutfitName).optional().default(''),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        role: z.enum(['base', 'warm']),
      }),
    )
    .min(1),
  note: z.string().max(500).optional().default(''),
});

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = CreateOutfitSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid outfit payload'));
  }
  const data = parsed.data;
  const db = getDb();

  // Verify user and scenario belong to household
  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, data.userId), eq(users.householdId, session.householdId)))
    .limit(1);
  if (!owner) return badRequest('Target member not found in household');

  const [sc] = await db
    .select({ id: scenarios.id })
    .from(scenarios)
    .where(and(eq(scenarios.id, data.scenarioId), eq(scenarios.householdId, session.householdId)))
    .limit(1);
  if (!sc) return badRequest('Scenario not found in household');

  const linkError=await validateOutfitLinks(session.householdId,data.userId,data.scenarioId,data.items);
  if(linkError)return badRequest(linkError);
  // Allocate next outfit_number for this user
  const maxRes = await db.execute(sql`
    SELECT COALESCE(MAX(outfit_number), 0) AS max_num
    FROM outfits
    WHERE user_id = ${data.userId}::uuid
  `);
  const nextNumber = Number((maxRes.rows[0] as { max_num?: number } | undefined)?.max_num ?? 0) + 1;

  const [created] = await db
    .insert(outfits)
    .values({
      householdId: session.householdId,
      userId: data.userId,
      scenarioId: data.scenarioId,
      outfitNumber: nextNumber,
      name: data.name.trim(),
      notes: data.note.trim(),
      lastUpdatedBy: 'Manual',
    })
    .returning();

  // Deduplicate item+role pairs before insert
  const uniqueEdges = new Map<string, { itemId: string; role: 'base' | 'warm' }>();
  for (const e of data.items) {
    uniqueEdges.set(`${e.role}:${e.itemId}`, e);
  }
  await db.insert(outfitItems).values(
    [...uniqueEdges.values()].map((e) => ({
      outfitId: created.id,
      itemId: e.itemId,
      role: e.role,
    })),
  );

  await db.insert(activityLog).values({
    householdId: session.householdId,
    userId: data.userId,
    kind: 'decision',
    status: 'logged',
    title: `Created outfit #${nextNumber}`,
    body: data.name.trim() || 'Manual outfit created in PWA',
    outfitId: created.id,
    triggerSource: 'pwa',
    payload: { action: 'create_outfit', items: [...uniqueEdges.values()] },
  });

  return NextResponse.json({ outfit: created }, { status: 201 });
}
