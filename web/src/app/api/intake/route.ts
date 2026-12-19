import { NextRequest, NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, households, users } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const IntakeSchema = z.object({
  url: z.string().max(2000).optional(),
  text: z.string().max(4000).optional(),
  stage: z.enum(['owned', 'watchlist']).optional().default('watchlist'),
  userId: z.string().uuid().optional(),
  userKey: z.string().max(60).optional(),
});

/**
 * Supports both authenticated PWA sessions and iOS Apple Shortcut Share Sheet
 * (`Authorization: Bearer <SHORTCUT_INTAKE_TOKEN>`).
 */
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization') ?? '';
  const shortcutToken = process.env.SHORTCUT_INTAKE_TOKEN?.trim();
  const isShortcutAuth =
    Boolean(shortcutToken) && authHeader === `Bearer ${shortcutToken}`;

  const session = isShortcutAuth ? null : await requireAppSession();
  if (!isShortcutAuth && !session) return unauthorized();

  const parsed = IntakeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? 'Invalid intake payload');
  }
  const rawInput = [parsed.data.url?.trim(), parsed.data.text?.trim()].filter(Boolean).join('\n');
  if (!rawInput) return badRequest('Provide a product url or text description.');

  const db = getDb();
  let householdId = session?.householdId ?? '';
  let members = session?.members ?? [];
  if (!householdId) {
    const [hh] = await db.select().from(households).limit(1);
    if (!hh) return NextResponse.json({ error: 'Household not found' }, { status: 404 });
    householdId = hh.id;
    members = await db
      .select()
      .from(users)
      .where(eq(users.householdId, hh.id))
      .orderBy(asc(users.displayName));
  }

  const activeMembers = members.filter((m) => m.isActive);
  const targetUser =
    members.find((m) => m.id === parsed.data.userId) ??
    members.find((m) => parsed.data.userKey && m.userKey.toLowerCase() === parsed.data.userKey.toLowerCase()) ??
    activeMembers[0] ??
    members[0];

  if (!targetUser) return badRequest('No target family member found.');

  const [run] = await db
    .insert(activityLog)
    .values({
      householdId,
      userId: targetUser.id,
      kind: 'agent_run',
      status: 'queued',
      title: `Easy add (${parsed.data.stage})`,
      body: rawInput.slice(0, 200),
      jobName: 'easy_intake',
      triggerSource: isShortcutAuth ? 'apple_shortcut' : 'pwa',
      payload: { stage: parsed.data.stage, rawInput },
    })
    .returning();

  await inngest.send({
    name: 'wardrobe/item.intake',
    data: {
      runId: run.id,
      householdId,
      userId: targetUser.id,
      rawInput,
      stage: parsed.data.stage,
    },
  });

  return NextResponse.json(
    { ok: true, runId: run.id, user: targetUser.displayName, stage: parsed.data.stage },
    { status: 202 },
  );
}
