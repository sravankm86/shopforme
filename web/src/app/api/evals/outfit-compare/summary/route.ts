// REMOVE WITH OUTFIT_COMPARE_MODELS
import { NextResponse } from 'next/server';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { aiOutputs, aiRuns, feedbackEvents, outfits } from '@/db/schema';
import {
  computeOutfitCompareSummary,
  getOutfitCompareModels,
  isOutfitCompareKillSwitchOn,
  type OutfitCompareLookRow,
  type OutfitCompareRunRow,
  type OutfitModelSlot,
} from '@/lib/ai/outfit-compare';
import { requireAppSession, unauthorized } from '@/lib/session';

export async function GET() {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  if (!isOutfitCompareKillSwitchOn()) {
    return NextResponse.json({
      ok: true,
      enabled: false,
      models: [],
      baseline: { modelName: 'gemini-3.1-flash-lite', looksSeen: 0, keptRate: 0, hiddenRate: 0 },
      notes: [],
    });
  }

  const userId = session.members[0]?.id ?? '';
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const data = await withTenantContext(session.householdId, userId, async (tx) => {
    const allRuns = await tx
      .select()
      .from(aiRuns)
      .where(and(eq(aiRuns.householdId, session.householdId), eq(aiRuns.job, 'build_outfits')))
      .orderBy(desc(aiRuns.createdAt));

    const compareRuns = allRuns.filter((r) => {
      const snap = (r.inputSnapshot ?? {}) as { outfitMode?: string; modelSlot?: string };
      return snap.outfitMode === 'compare' && (snap.modelSlot === 'A' || snap.modelSlot === 'B');
    });
    const compareRunIds = compareRuns.map((r) => r.id);

    const classicRecentRunIds = allRuns
      .filter((r) => {
        const snap = (r.inputSnapshot ?? {}) as { outfitMode?: string };
        return snap.outfitMode !== 'compare' && new Date(r.createdAt) >= thirtyDaysAgo;
      })
      .map((r) => r.id);

    const relevantRunIds = [...new Set([...compareRunIds, ...classicRecentRunIds])];
    const outputs = relevantRunIds.length
      ? await tx
          .select()
          .from(aiOutputs)
          .where(
            and(
              eq(aiOutputs.householdId, session.householdId),
              eq(aiOutputs.kind, 'look'),
              inArray(aiOutputs.runId, relevantRunIds),
            ),
          )
      : [];

    const outputIds = outputs.map((o) => o.id);
    const outfitIds = [...new Set(outputs.map((o) => o.outfitId).filter((x): x is string => Boolean(x)))];

    const [fbs, outfitRows] = await Promise.all([
      outputIds.length
        ? tx.select().from(feedbackEvents).where(inArray(feedbackEvents.outputId, outputIds))
        : Promise.resolve([]),
      outfitIds.length
        ? tx
            .select({ id: outfits.id, name: outfits.name, notes: outfits.notes, isLocked: outfits.isLocked, isRejected: outfits.isRejected })
            .from(outfits)
            .where(inArray(outfits.id, outfitIds))
        : Promise.resolve([]),
    ]);

    return { compareRuns, outputs, fbs, outfitRows };
  });

  const fbByOutput = new Map<string, Set<string>>();
  for (const fb of data.fbs) {
    const set = fbByOutput.get(fb.outputId) ?? new Set<string>();
    set.add(fb.event);
    fbByOutput.set(fb.outputId, set);
  }
  const outfitById = new Map(data.outfitRows.map((o) => [o.id, o]));
  const runById = new Map(data.compareRuns.map((r) => [r.id, r]));

  const runRows: OutfitCompareRunRow[] = data.compareRuns.map((r) => {
    const snap = (r.inputSnapshot ?? {}) as { modelSlot?: OutfitModelSlot; rejectedCount?: number };
    return {
      id: r.id,
      model: r.model,
      modelSlot: snap.modelSlot === 'B' ? 'B' : 'A',
      status: r.status,
      costUsd: Number(r.costUsd) || 0,
      latencyMs: r.latencyMs ?? 0,
      rejectedCount: Number(snap.rejectedCount) || 0,
    };
  });

  const compareLookRows: OutfitCompareLookRow[] = [];
  const baselineLooks: { wasSeen: boolean; wasKept: boolean; wasHidden: boolean }[] = [];

  for (const out of data.outputs) {
    const evs = fbByOutput.get(out.id) ?? new Set<string>();

    // Current Keep / Hide on the outfit is the grade (the heart wasn't logged as an event before
    // Dec 21, and the latest decision wins). Fall back to events if the outfit is gone.
    const current = out.outfitId ? outfitById.get(out.outfitId) : undefined;
    const wasKept = current ? current.isLocked : evs.has('saved') || evs.has('liked');
    const wasHidden = current ? current.isRejected : evs.has('rejected');
    const wasEdited = evs.has('edited');
    // A look he kept, hid, edited or noted was seen, even when he opened it from somewhere the
    // grid's seen tracker doesn't cover (e.g. straight from Generate results).
    const hasNote = Boolean(current?.notes?.trim());
    const wasSeen = evs.has('seen') || wasKept || wasHidden || wasEdited || hasNote;
    const compareRun = out.runId ? runById.get(out.runId) : undefined;

    if (compareRun) {
      const snap = (compareRun.inputSnapshot ?? {}) as { modelSlot?: OutfitModelSlot };
      const slot: OutfitModelSlot = snap.modelSlot === 'B' ? 'B' : 'A';
      const outfit = out.outfitId ? outfitById.get(out.outfitId) : undefined;
      const flags = Array.isArray(out.checkFlags) ? out.checkFlags : [];
      compareLookRows.push({
        outputId: out.id,
        outfitId: out.outfitId,
        outfitName: outfit?.name ?? 'Look',
        modelSlot: slot,
        model: compareRun.model,
        isTie: flags.includes('compare_duplicate'),
        wasSeen,
        wasKept,
        wasHidden,
        wasEdited,
        note: outfit?.notes ?? '',
        createdAt: out.createdAt instanceof Date ? out.createdAt.toISOString() : String(out.createdAt),
      });
    } else {
      baselineLooks.push({ wasSeen, wasKept, wasHidden });
    }
  }

  const summary = computeOutfitCompareSummary({
    runs: runRows,
    looks: compareLookRows,
    baselineLooks,
    baselineModelName: process.env.GEMINI_STYLE_MODEL || 'gemini-3.1-flash-lite',
    models: getOutfitCompareModels(),
  });

  return NextResponse.json({ ok: true, enabled: true, ...summary });
}
