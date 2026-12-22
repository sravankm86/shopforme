import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const CreateUserSchema = z.object({
  displayName: z.string().min(1).max(80),
  defaultCurrency: z.string().length(3).optional().default('USD'),
  repeatCapOverall: z.number().int().min(1).max(30).optional().default(5),
  homeLocation: z.string().max(120).optional().default(''),
});

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = CreateUserSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid member payload'));
  }
  const data = parsed.data;
  const db = getDb();

  const existing = await db
    .select({ userKey: users.userKey })
    .from(users)
    .where(eq(users.householdId, session.householdId));

  const used = new Set(existing.map((u) => u.userKey));
  const baseKey =
    data.displayName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'member';
  let userKey = baseKey;
  let i = 2;
  while (used.has(userKey)) userKey = `${baseKey}_${i++}`;

  const [created] = await db
    .insert(users)
    .values({
      householdId: session.householdId,
      userKey,
      displayName: data.displayName.trim(),
      defaultCurrency: data.defaultCurrency.toUpperCase(),
      repeatCapOverall: data.repeatCapOverall,
      homeLocation: data.homeLocation.trim(),
      isActive: true,
    })
    .returning();

  return NextResponse.json({ user: created }, { status: 201 });
}
