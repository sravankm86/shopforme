import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { latestOutputForSubject, recordFeedbackEvent } from '@/lib/ai/telemetry';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const FeedbackSchema = z.object({
  outputId: z.string().uuid().optional(),
  kind: z.enum(['intake_field', 'look', 'judgment', 'pick', 'tryon_image']).optional(),
  itemId: z.string().uuid().optional(),
  outfitId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  event: z.enum([
    'seen', 'edited', 'rejected', 'redo', 'saved',
    'liked', 'passed', 'bought', 'cleared', 'link_checked',
  ]),
  reasons: z.array(z.string()).optional().default([]),
  newValue: z.record(z.unknown()).nullable().optional(),
  surface: z.string().max(64).optional().default('pwa'),
});

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = FeedbackSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid feedback payload'));
  }
  const data = parsed.data;
  const activeUserId = data.userId ?? session.members[0]?.id;
  if (!activeUserId) return badRequest('No active user');

  let outputId = data.outputId ?? null;
  if (!outputId && data.kind && (data.itemId || data.outfitId)) {
    const found = await latestOutputForSubject({
      householdId: session.householdId,
      kind: data.kind,
      itemId: data.itemId,
      outfitId: data.outfitId,
    });
    outputId = found?.id ?? null;
  }

  if (!outputId) {
    return NextResponse.json({ ok: false, skipped: 'no_output_found' });
  }

  const ok = await recordFeedbackEvent({
    outputId,
    householdId: session.householdId,
    userId: activeUserId,
    event: data.event,
    reasons: data.reasons,
    newValue: data.newValue ?? null,
    surface: data.surface,
  });

  return NextResponse.json({ ok, outputId });
}
