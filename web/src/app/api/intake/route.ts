import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { asc, eq, and, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, households, mediaAssets, users } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';
import { resolveIntakeTarget } from '@/lib/intake-target';
import { readShortcutKey, sharedLink, shortcutStamp } from '@/lib/shortcut-key';

const IntakeSchema = z.object({
  url: z.string().max(2000).optional(),
  text: z.string().max(4000).optional(),
  photoMediaId: z.string().uuid().optional(),
  stage: z.enum(['owned', 'watchlist']).optional().default('watchlist'),
  userId: z.string().uuid().optional(),
  userKey: z.string().max(60).optional(),
});

/**
 * Supports authenticated PWA sessions, a profile's own Shortcut key from Settings > Share from iPhone
 * (`Authorization: Bearer sfm_...`), and the older household iOS Shortcut token
 * (`Authorization: Bearer <SHORTCUT_INTAKE_TOKEN>`).
 */
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization') ?? '';
  const key = readShortcutKey(authHeader);
  if (key) return shareFromIphone(req, key);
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

  const out = await queueIntake({ householdId, targetUser, rawInput, photoMediaId, stage: parsed.data.stage, triggerSource: isShortcutAuth ? 'apple_shortcut' : 'pwa' });
  return NextResponse.json(out.body, { status: out.status });
}

type IntakeRun = { householdId: string; targetUser: { id: string; displayName: string }; rawInput: string; photoMediaId: string | null; stage: 'owned' | 'watchlist'; triggerSource: string };

/** Queue one Easy add run, or return the one already queued for the same input. */
async function queueIntake({ householdId, targetUser, rawInput, photoMediaId, stage, triggerSource }: IntakeRun): Promise<{ status: number; body: Record<string, unknown> }> {
  const db = getDb();
  // Shortcuts and PWA requests share the same outstanding-request check.
  const pending = await db.select().from(activityLog).where(and(
    eq(activityLog.householdId, householdId), eq(activityLog.userId, targetUser.id),
    eq(activityLog.kind, 'agent_run'), eq(activityLog.jobName, 'easy_intake'),
    inArray(activityLog.status, ['queued','running']),
  ));
  const duplicate = pending.find(r => {
    const payload = r.payload as { stage?: string; rawInput?: string; photoMediaId?: string | null };
    return payload.stage === stage && (payload.rawInput ?? '') === rawInput && (payload.photoMediaId ?? null) === photoMediaId;
  });
  if (duplicate) return { status: 202, body: { ok: true, runId: duplicate.id, user: targetUser.displayName, stage, alreadyQueued: true } };

  const [run] = await db
    .insert(activityLog)
    .values({
      householdId,
      userId: targetUser.id,
      kind: 'agent_run',
      status: 'queued',
      title: `Easy add (${stage})`,
      body: (rawInput || 'Photo upload').slice(0, 200),
      jobName: 'easy_intake',
      triggerSource,
      payload: { stage, rawInput, photoMediaId },
    })
    .returning();

  try {
    await inngest.send({
      id: run.id,
      name: 'wardrobe/item.intake',
      data: { runId: run.id, householdId, userId: targetUser.id, rawInput, photoMediaId, stage },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not dispatch intake task';
    await db.update(activityLog).set({ status: 'failed', body: message, finishedAt: new Date() })
      .where(and(eq(activityLog.id, run.id), eq(activityLog.status, 'queued')));
    return { status: 502, body: { error: message, runId: run.id } };
  }
  return { status: 202, body: { ok: true, runId: run.id, user: targetUser.displayName, stage } };
}

const ShareSchema = z.object({ url: z.string().max(6000).optional(), text: z.string().max(6000).optional() });
/** Plain text, so the Shortcut's Show Notification reads the answer as it is. */
const said = (text: string, status: number) => new NextResponse(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

/**
 * Dec 28: the iPhone share sheet. The key names one profile; the link goes to that profile's watchlist through the same
 * Easy add job as New > Add an item, which then makes its 2 outfits.
 */
async function shareFromIphone(req: NextRequest, key: { userId: string; nonce: string }) {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.id, key.userId)).limit(1);
  const stamp = user ? shortcutStamp(user.profile) : null;
  if (!user || !user.isActive || !stamp || stamp.nonce !== key.nonce) return said('This key is turned off. Make a new one in Settings > Share from iPhone.', 401);
  const parsed = ShareSchema.safeParse(await req.json().catch(() => null));
  const shared = parsed.success ? sharedLink([parsed.data.url, parsed.data.text].filter(Boolean).join('\n')) : {};
  const rawInput = [shared.url, shared.text].filter(Boolean).join('\n');
  if (!rawInput) return said('Nothing was shared. Share a product page or link.', 400);
  const out = await queueIntake({ householdId: user.householdId, targetUser: user, rawInput, photoMediaId: null, stage: 'watchlist', triggerSource: 'apple_shortcut' });
  if (out.status !== 202) return said('Could not add it right now. Try again in a minute.', out.status);
  return said(out.body.alreadyQueued ? 'Already on its way to your watchlist.' : `Adding to ${user.displayName}'s watchlist. Outfits follow.`, 202);
}
