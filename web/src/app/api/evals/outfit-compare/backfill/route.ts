// REMOVE WITH OUTFIT_COMPARE_MODELS
// One-time (safe to re-run): turns grades given on blind-compare looks before Dec 21's
// grade-to-eval hook into approved eval cases, from each look's current Keep / Hide / note.
import { NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { aiOutputs, feedbackEvents, outfits } from '@/db/schema';
import { compareLookMarker } from '@/lib/ai/outfit-compare-grades';
import { upsertCompareLookGrade } from '@/lib/ai/outfit-compare-grades-db';
import { requireAppSession, unauthorized } from '@/lib/session';

export async function POST() {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const userId = session.members[0]?.id ?? '';

  const { looks, outfitRows, editedOutputIds } = await withTenantContext(session.householdId, userId, async (tx) => {
    const looks = (
      await tx
        .select()
        .from(aiOutputs)
        .where(and(eq(aiOutputs.householdId, session.householdId), eq(aiOutputs.job, 'build_outfits'), eq(aiOutputs.kind, 'look')))
    ).filter((o) => compareLookMarker(o.aiValue) && o.outfitId);
    const outfitIds = [...new Set(looks.map((o) => o.outfitId!))];
    const outputIds = looks.map((o) => o.id);
    const outfitRows = outfitIds.length ? await tx.select().from(outfits).where(inArray(outfits.id, outfitIds)) : [];
    const edits = outputIds.length
      ? await tx
          .select({ outputId: feedbackEvents.outputId })
          .from(feedbackEvents)
          .where(and(inArray(feedbackEvents.outputId, outputIds), eq(feedbackEvents.event, 'edited')))
      : [];
    return { looks, outfitRows, editedOutputIds: new Set(edits.map((e) => e.outputId)) };
  });

  const outfitById = new Map(outfitRows.map((o) => [o.id, o]));
  const counts = { saved: 0, retired: 0, skipped: 0 };
  for (const look of looks) {
    const o = outfitById.get(look.outfitId!);
    if (!o) {
      counts.skipped++;
      continue;
    }
    const r = await upsertCompareLookGrade({
      householdId: session.householdId,
      userId: o.userId,
      output: look,
      state: {
        isLocked: o.isLocked,
        isRejected: o.isRejected,
        notes: o.notes ?? '',
        rejectionReasons: o.rejectionReasons ?? [],
        rejectReason: o.rejectReason ?? '',
        editedNow: editedOutputIds.has(look.id),
      },
    });
    counts[r]++;
  }
  return NextResponse.json({ ok: true, compareLooks: looks.length, ...counts });
}
