import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, withTenantContext } from '@/db';
import { activityLog, users } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { getTenantContext } from '@/lib/tenant';

const IntakePayloadSchema = z.object({
  url: z.string().url().optional().or(z.literal('')),
  text: z.string().max(4000).optional().default(''),
  stage: z.enum(['owned', 'watchlist']).default('watchlist'),
  imageKey: z.string().max(512).optional(),
  profileKey: z.string().max(64).optional(),
  source: z.enum(['pwa', 'shortcut', 'share_target']).default('pwa'),
});

function hasValidShortcutToken(request: Request): boolean {
  const configured = process.env.SHORTCUT_INTAKE_TOKEN?.trim();
  if (!configured) return false;
  const authHeader = request.headers.get('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = Buffer.from(match[1].trim());
  const expected = Buffer.from(configured);
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

/**
 * Shared quick-intake endpoint for:
 * 1. In-app "+ Add" bottom sheet (Auth.js session)
 * 2. Apple Shortcut Share Sheet (Authorization: Bearer $SHORTCUT_INTAKE_TOKEN)
 * 3. Android Web Share Target (/intake -> POST /api/intake)
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = IntakePayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid intake payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { url, text, stage, imageKey, profileKey, source } = parsed.data;
  const rawInput = [url, text].filter(Boolean).join('\n').trim();
  if (!rawInput && !imageKey) {
    return NextResponse.json(
      { error: 'Provide a product URL, note, or photo.' },
      { status: 400 },
    );
  }

  const isShortcut = hasValidShortcutToken(request);
  let householdId: string;
  let userId: string;

  if (isShortcut) {
    const db = getDb();
    const activeUsers = await db
      .select({ id: users.id, householdId: users.householdId, userKey: users.userKey })
      .from(users)
      .where(eq(users.isActive, true))
      .orderBy(asc(users.displayName));
    if (activeUsers.length === 0) {
      return NextResponse.json({ error: 'No active profile configured.' }, { status: 404 });
    }
    const chosen =
      (profileKey
        ? activeUsers.find((u) => u.userKey.toLowerCase() === profileKey.toLowerCase())
        : undefined) ?? activeUsers[0];
    householdId = chosen.householdId;
    userId = chosen.id;
  } else {
    const ctx = await getTenantContext();
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    householdId = ctx.householdId;
    userId = ctx.userId;
  }

  const runRow = await withTenantContext(householdId, userId, async (tx) => {
    const [inserted] = await tx
      .insert(activityLog)
      .values({
        householdId,
        userId,
        kind: 'agent_run',
        status: 'queued',
        title: `Intake (${stage === 'watchlist' ? 'Watchlist' : 'Wardrobe'})`,
        body: rawInput || 'Photo upload',
        jobName: 'easy-intake-item',
        triggerSource: isShortcut ? 'shortcut' : source,
        modelName: process.env.GEMINI_INTAKE_MODEL || 'gemini-3.1-flash-lite',
        payload: { url: url || null, text, stage, imageKey: imageKey || null },
      })
      .returning({ id: activityLog.id });
    return inserted;
  });

  let dispatched = false;
  try {
    await inngest.send({
      name: 'wardrobe/item.intake',
      data: {
        runId: runRow.id,
        householdId,
        userId,
        rawInput: rawInput || `Photo key: ${imageKey}`,
        stage,
        imageKey: imageKey || null,
      },
    });
    dispatched = true;
  } catch {
    // Allow local/pre-Inngest testing without failing the queued record
  }

  return NextResponse.json({
    ok: true,
    runId: runRow.id,
    stage,
    dispatched,
  });
}
