import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { scenarios } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const PatchScenarioSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  icon: z.string().max(16).optional(),
  brief: z.string().max(1000).optional(),
  kind: z.enum(['Standing', 'Trip', 'One-off']).optional(),
  weatherBand: z.enum(['Hot', 'Cold', 'Both']).optional(),
  targetOutfits: z.number().int().min(1).max(200).optional(),
  repeatCap: z.number().int().min(1).max(50).optional(),
  sortOrder: z.number().int().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  location: z.string().max(120).nullable().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const { id } = await context.params;
  const parsed = PatchScenarioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid scenario update'));
  }
  const patch = parsed.data;
  const db = getDb();

  const nextUpdate: Partial<typeof scenarios.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.name !== undefined) nextUpdate.name = patch.name.trim();
  if (patch.icon !== undefined) nextUpdate.icon = patch.icon.trim();
  if (patch.brief !== undefined) nextUpdate.brief = patch.brief.trim();
  if (patch.kind !== undefined) nextUpdate.kind = patch.kind;
  if (patch.weatherBand !== undefined) nextUpdate.weatherBand = patch.weatherBand;
  if (patch.targetOutfits !== undefined) nextUpdate.targetOutfits = patch.targetOutfits;
  if (patch.repeatCap !== undefined) nextUpdate.repeatCap = patch.repeatCap;
  if (patch.sortOrder !== undefined) nextUpdate.sortOrder = patch.sortOrder;
  if (patch.startDate !== undefined) nextUpdate.startDate = patch.startDate;
  if (patch.endDate !== undefined) nextUpdate.endDate = patch.endDate;
  if (patch.location !== undefined) nextUpdate.location = patch.location?.trim() || null;
  if (patch.isActive !== undefined) {
    nextUpdate.isActive = patch.isActive;
    nextUpdate.archivedAt = patch.isActive ? null : new Date();
  }

  const [updated] = await db
    .update(scenarios)
    .set(nextUpdate)
    .where(and(eq(scenarios.id, id), eq(scenarios.householdId, session.householdId)))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: 'Scenario not found' }, { status: 404 });
  }

  return NextResponse.json({ scenario: updated });
}
