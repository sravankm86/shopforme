import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { withTenantContext } from '@/db';
import { aiOutputs, feedbackEvents } from '@/db/schema';
import { latestPerSubject } from '@/lib/load-savers';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

// Jan 1 (his pick "the first 4 + no idle"): every tile he saw used to send its own call, again on every open.
// The app now sends each tile once per phone, a screen's worth in one call.
const SeenSchema = z.object({
  userId: z.string().uuid(),
  events: z.array(z.object({ kind: z.enum(['look', 'tryon_image', 'pick']), id: z.string().uuid() })).min(1).max(100),
});

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const parsed = SeenSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest('Invalid seen payload');
  const { userId, events } = parsed.data;
  if (!session.members.some((m) => m.isActive && m.id === userId)) return badRequest('Choose an active profile.');
  const kinds = [...new Set(events.map((e) => e.kind))];
  const outfitIds = [...new Set(events.filter((e) => e.kind !== 'pick').map((e) => e.id))];
  const itemIds = [...new Set(events.filter((e) => e.kind === 'pick').map((e) => e.id))];
  const saved = await withTenantContext(session.householdId, userId, async (tx) => {
    const subject = [
      ...(outfitIds.length ? [inArray(aiOutputs.outfitId, outfitIds)] : []),
      ...(itemIds.length ? [inArray(aiOutputs.itemId, itemIds)] : []),
    ];
    const rows = await tx
      .select({ id: aiOutputs.id, kind: aiOutputs.kind, itemId: aiOutputs.itemId, outfitId: aiOutputs.outfitId, createdAt: aiOutputs.createdAt })
      .from(aiOutputs)
      .where(and(eq(aiOutputs.householdId, session.householdId), inArray(aiOutputs.kind, kinds), or(...subject)));
    const latest = latestPerSubject(rows);
    const values = events
      .map((e) => latest.get(e.kind + ':' + e.id))
      .filter((r): r is NonNullable<typeof r> => !!r)
      .map((r) => ({
        outputId: r.id, householdId: session.householdId, userId, event: 'seen', reasons: [] as string[],
        newValue: null, surface: r.kind === 'pick' ? 'discovery' : 'outfits_grid',
      }));
    const unique = [...new Map(values.map((v) => [v.outputId, v])).values()];
    if (unique.length) await tx.insert(feedbackEvents).values(unique).onConflictDoNothing();
    return unique.length;
  }).catch(() => -1);
  if (saved < 0) return NextResponse.json({ error: 'Could not save' }, { status: 500 });
  return NextResponse.json({ ok: true, saved });
}
