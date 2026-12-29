import { plainIssue } from '@/lib/api-errors';
import { withoutStamp } from '@/lib/shortcut-key';
import { ORDER_MAX, ORDER_TABS } from '@/components/list-order';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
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
  // Dec 27: the Google email that may connect Muse to this profile (read only). Empty removes the link.
  museEmail: z.union([z.string().trim().email('Enter an email address, like name@gmail.com.').max(200), z.literal('')]).optional(),
  sizes: z.array(z.record(z.unknown())).optional(),
  brands: z.array(z.record(z.unknown())).optional(),
  budgetRules: z.array(z.record(z.unknown())).optional(),
  // Dec 26: Settings > Profile and limits > How the stylist picks (kept in profile.stylist).
  stylist: z.object({ preferUnused: z.boolean().optional(), suggestToBuy: z.boolean().optional() }).strict().optional(),
  // Dec 29 (his ask): the saved order of Shop, Wardrobe and Outfits (kept in profile.order).
  order: z.object(Object.fromEntries(ORDER_TABS.map((t) => [t, z.array(z.string().uuid()).max(ORDER_MAX).optional()]))).strict().optional(),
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
  if (patch.museEmail !== undefined) {
    const email = patch.museEmail.trim().toLowerCase();
    const taken = email ? session.members.find((m) => m.id !== id && (m.externalAuthId ?? '').toLowerCase() === email) : undefined;
    if (taken) return badRequest(`That email is already linked to ${taken.displayName}.`);
    nextUpdate.externalAuthId = email || null;
  }
  if (patch.sizes !== undefined) nextUpdate.sizes = patch.sizes;
  if (patch.brands !== undefined) nextUpdate.brands = patch.brands;
  if (patch.budgetRules !== undefined) nextUpdate.budgetRules = patch.budgetRules;
  let profileExpr = sql`coalesce(${users.profile}, '{}'::jsonb)`, profileChanged = false;
  if (patch.stylist && Object.keys(patch.stylist).length) {
    // Merge into profile.stylist so the rest of the profile (and the other switch) stays as it is.
    profileExpr = sql`jsonb_set(${profileExpr}, '{stylist}', coalesce(${users.profile}->'stylist', '{}'::jsonb) || ${JSON.stringify(patch.stylist)}::jsonb)`;
    profileChanged = true;
  }
  const order = Object.fromEntries(Object.entries(patch.order ?? {}).filter(([, v]) => Array.isArray(v)));
  if (Object.keys(order).length) {
    // Each list replaces only its own saved order.
    profileExpr = sql`jsonb_set(${profileExpr}, '{order}', coalesce(${users.profile}->'order', '{}'::jsonb) || ${JSON.stringify(order)}::jsonb)`;
    profileChanged = true;
  }
  if (profileChanged) (nextUpdate as Record<string, unknown>).profile = profileExpr;

  try {
  const [updated] = await db
    .update(users)
    .set(nextUpdate)
    .where(and(eq(users.id, id), eq(users.householdId, session.householdId)))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: 'Member not found' }, { status: 404 });
  }

  return NextResponse.json({ user: { ...updated, profile: withoutStamp(updated.profile) } });
  }catch(error){console.error('Profile settings write failed',error);return NextResponse.json({error:'Could not save profile settings. Check the selected values or try again.'},{status:500});}
}
