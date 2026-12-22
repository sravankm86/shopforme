import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const GARMENT_CATEGORIES = [
  'Shirts', 'Sweaters', 'Pants', 'Shorts', 'Outerwear',
  'One-pieces', 'Sets', 'Shoes', 'Accessories',
] as const;

const PatchUserSchema = z.object({
  displayName: z.string().min(1).max(80).optional(),
  isActive: z.boolean().optional(),
  defaultCurrency: z.string().length(3).optional(),
  repeatCapOverall: z.number().int().min(1).max(30).optional(),
  repeatExemptCats: z.array(z.enum(GARMENT_CATEGORIES)).optional(),
  tryonMode: z.enum(['off', 'ai', 'on_demand']).optional(),
  // REMOVE WITH TRYON_BLIND_GRADING
  // REMOVE WITH TRYON_BLIND_GRADING / OUTFIT_COMPARE_MODELS
  aiCompareEnabled: z.boolean().optional(),
  tryonGradingEnabled: z.boolean().optional(),
  homeLocation: z.string().max(120).optional(),
  sizes: z.array(z.record(z.unknown())).optional(),
  brands: z.array(z.record(z.unknown())).optional(),
  budgetRules: z.array(z.record(z.unknown())).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const { id } = await context.params;
  const parsed = PatchUserSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid settings update'));
  }
  const patch = parsed.data;
  const db = getDb();
  if (patch.isActive===false && !session.members.some(m=>m.isActive&&m.id!==id)) return badRequest('Keep at least one active family profile.');

  const nextUpdate: Partial<typeof users.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.displayName !== undefined) nextUpdate.displayName = patch.displayName.trim();
  if (patch.isActive !== undefined) nextUpdate.isActive = patch.isActive;
  if (patch.defaultCurrency !== undefined) nextUpdate.defaultCurrency = patch.defaultCurrency.toUpperCase();
  if (patch.repeatCapOverall !== undefined) nextUpdate.repeatCapOverall = patch.repeatCapOverall;
  if (patch.repeatExemptCats !== undefined) nextUpdate.repeatExemptCats = patch.repeatExemptCats;
  if (patch.tryonMode !== undefined) nextUpdate.tryonMode = patch.tryonMode === 'on_demand' ? 'ai' : patch.tryonMode;
  // REMOVE WITH TRYON_BLIND_GRADING
  // REMOVE WITH TRYON_BLIND_GRADING / OUTFIT_COMPARE_MODELS
  if (patch.aiCompareEnabled !== undefined) nextUpdate.aiCompareEnabled = patch.aiCompareEnabled;
  else if (patch.tryonGradingEnabled !== undefined) nextUpdate.aiCompareEnabled = patch.tryonGradingEnabled;
  if (patch.homeLocation !== undefined) nextUpdate.homeLocation = patch.homeLocation.trim();
  if (patch.sizes !== undefined) nextUpdate.sizes = patch.sizes;
  if (patch.brands !== undefined) nextUpdate.brands = patch.brands;
  if (patch.budgetRules !== undefined) nextUpdate.budgetRules = patch.budgetRules;

  try {
  const [updated] = await db
    .update(users)
    .set(nextUpdate)
    .where(and(eq(users.id, id), eq(users.householdId, session.householdId)))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: 'Member not found' }, { status: 404 });
  }

  return NextResponse.json({ user: updated });
  }catch(error){console.error('Profile settings write failed',error);return NextResponse.json({error:'Could not save profile settings. Check the selected values or try again.'},{status:500});}
}
