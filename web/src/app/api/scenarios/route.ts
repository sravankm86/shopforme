import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { scenarios, users } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const CreateScenarioSchema = z.object({
  userId: z.string().uuid(),
  name: z.string().min(1).max(100),
  icon: z.string().max(16).optional().default(''),
  brief: z.string().max(1000).optional().default(''),
  kind: z.enum(['Standing', 'Trip', 'One-off']).default('Standing'),
  weatherBand: z.enum(['Hot', 'Cold', 'Both']).default('Both'),
  targetOutfits: z.number().int().min(1).max(200).default(15),
  repeatCap: z.number().int().min(1).max(50).default(3),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  location: z.string().max(120).nullable().optional(),
});

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'scenario'
  );
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = CreateScenarioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid scenario payload'));
  }
  const data = parsed.data;
  const db = getDb();

  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, data.userId), eq(users.householdId, session.householdId)))
    .limit(1);
  if (!owner) return badRequest('Target member not found in household');

  const existing = await db
    .select({ slug: scenarios.slug, sortOrder: scenarios.sortOrder })
    .from(scenarios)
    .where(and(eq(scenarios.householdId, session.householdId), eq(scenarios.userId, data.userId)));

  const usedSlugs = new Set(existing.map((r) => r.slug));
  const baseSlug = slugify(data.name);
  let slug = baseSlug;
  let suffix = 2;
  while (usedSlugs.has(slug)) {
    slug = `${baseSlug}-${suffix++}`;
  }
  const maxOrder = existing.reduce((acc, r) => Math.max(acc, r.sortOrder), 0);

  const [created] = await db
    .insert(scenarios)
    .values({
      householdId: session.householdId,
      userId: data.userId,
      name: data.name.trim(),
      slug,
      icon: data.icon.trim(),
      brief: data.brief.trim(),
      kind: data.kind,
      weatherBand: data.weatherBand,
      targetOutfits: data.targetOutfits,
      repeatCap: data.repeatCap,
      sortOrder: maxOrder + 10,
      startDate: data.startDate ?? null,
      endDate: data.endDate ?? null,
      location: data.location?.trim() || null,
      isActive: true,
    })
    .returning();

  return NextResponse.json({ scenario: created }, { status: 201 });
}
