import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { asc, eq, and, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, households, mediaAssets, users } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';
import { resolveIntakeTarget } from '@/lib/intake-target';

const IntakeSchema = z.object({
  url: z.string().max(2000).optional(),
  text: z.string().max(4000).optional(),
  photoMediaId: z.string().uuid().optional(),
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
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid intake payload'));
  }
  const rawInput = [parsed.data.url?.trim(), parsed.data.text?.trim()].filter(Boolean).join('\n');
  const photoMediaId = parsed.data.photoMediaId ?? null;
  if (!rawInput && !photoMediaId) {
    return badRequest('Provide a product url, text description, or photo.');
  }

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

  const targetUser = resolveIntakeTarget(members, parsed.data.userId, parsed.data.userKey);
  if (!targetUser) return badRequest('Choose an active family member for this item.');

  if (photoMediaId) {
    const [media] = await db
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, photoMediaId), eq(mediaAssets.householdId, householdId)))
      .limit(1);
    if (!media) return badRequest('Uploaded photo not found for this household.');
  }

  // Shortcuts and PWA requests share the same outstanding-request check.
  const pending = await db.select().from(activityLog).where(and(
    eq(activityLog.householdId, householdId), eq(activityLog.userId, targetUser.id),
    eq(activityLog.kind, 'agent_run'), eq(activityLog.jobName, 'easy_intake'),
    inArray(activityLog.status, ['queued','running']),
  ));
  const duplicate = pending.find(r => {
    const payload = r.payload as { stage?: string; rawInput?: string; photoMediaId?: string | null };
    return (
      payload.stage === parsed.data.stage &&
      (payload.rawInput ?? '') === rawInput &&
      (payload.photoMediaId ?? null) === photoMediaId
    );
  });
  if (duplicate) return NextResponse.json({
    ok: true, runId: duplicate.id, user: targetUser.displayName,
    stage: parsed.data.stage, alreadyQueued: true,
  }, { status: 202 });

  const [run] = await db
    .insert(activityLog)
    .values({
      householdId,
      userId: targetUser.id,
      kind: 'agent_run',
      status: 'queued',
      title: `Easy add (${parsed.data.stage})`,
      body: (rawInput || 'Photo upload').slice(0, 200),
      jobName: 'easy_intake',
      triggerSource: isShortcutAuth ? 'apple_shortcut' : 'pwa',
      payload: { stage: parsed.data.stage, rawInput, photoMediaId },
    })
    .returning();

  try {
    await inngest.send({
      id: run.id,
      name: 'wardrobe/item.intake',
      data: {
        runId: run.id,
        householdId,
        userId: targetUser.id,
        rawInput,
        photoMediaId,
        stage: parsed.data.stage,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not dispatch intake task';
    await db.update(activityLog).set({ status: 'failed', body: message, finishedAt: new Date() })
      .where(and(eq(activityLog.id, run.id), eq(activityLog.status, 'queued')));
    return NextResponse.json({ error: message, runId: run.id }, { status: 502 });
  }

  return NextResponse.json(
    { ok: true, runId: run.id, user: targetUser.displayName, stage: parsed.data.stage },
    { status: 202 },
  );
}
