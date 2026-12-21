// REMOVE WITH TRYON_BLIND_GRADING
import { NextResponse } from 'next/server';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { aiRuns, feedbackEvents, tryonGradingSets } from '@/db/schema';
import {
  computeTryonGradingSummary,
  getTryonGradeModels,
  getTryonGradePair,
  isTryonGradingKillSwitchOn,
  summarizeProviderError,
  type StoredGradingCandidate,
  type SummaryFeedbackRow,
  type SummaryRunMetric,
} from '@/lib/ai/tryon-grading';
import { requireAppSession, unauthorized } from '@/lib/session';

export async function GET() {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  if (!isTryonGradingKillSwitchOn()) {
    return NextResponse.json({
      ok: true,
      enabled: false,
      totalOutfitsGraded: 0,
      totalImagesGraded: 0,
      models: [],
      notes: [],
      current: null,
      earlier: [],
      recentFailures: [],
    });
  }

  const userId = session.members[0]?.id ?? '';
  const data = await withTenantContext(session.householdId, userId, async (tx) => {
    const sets = await tx
      .select()
      .from(tryonGradingSets)
      .where(and(eq(tryonGradingSets.householdId, session.householdId), eq(tryonGradingSets.status, 'graded')))
      .orderBy(desc(tryonGradingSets.gradedAt));

    const runIds = [
      ...new Set(
        sets.flatMap((s) =>
          ((s.candidates as StoredGradingCandidate[]) ?? [])
            .map((c) => c.runId)
            .filter((x): x is string => Boolean(x)),
        ),
      ),
    ];
    const outputIds = [
      ...new Set(
        sets.flatMap((s) =>
          ((s.candidates as StoredGradingCandidate[]) ?? [])
            .map((c) => c.outputId)
            .filter((x): x is string => Boolean(x)),
        ),
      ),
    ];

    const [runs, feedbacks] = await Promise.all([
      runIds.length ? tx.select().from(aiRuns).where(inArray(aiRuns.id, runIds)) : Promise.resolve([]),
      outputIds.length
        ? tx
            .select()
            .from(feedbackEvents)
            .where(and(inArray(feedbackEvents.outputId, outputIds), eq(feedbackEvents.event, 'graded')))
            .orderBy(desc(feedbackEvents.createdAt))
        : Promise.resolve([]),
    ]);

    // Recent failed test images, with the provider's error, so the owner can see why one is missing.
    const failedRuns = await tx
      .select({ createdAt: aiRuns.createdAt, model: aiRuns.model, error: aiRuns.error, inputSnapshot: aiRuns.inputSnapshot })
      .from(aiRuns)
      .where(and(eq(aiRuns.householdId, session.householdId), eq(aiRuns.job, 'generate_tryon'), eq(aiRuns.status, 'failed')))
      .orderBy(desc(aiRuns.createdAt))
      .limit(50);

    return { sets, runs, feedbacks, failedRuns };
  });

  const recentFailures = data.failedRuns
    .filter((r) => Boolean((r.inputSnapshot as { gradingSetId?: string } | null)?.gradingSetId))
    .slice(0, 10)
    .map((r) => ({
      at: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      modelName: r.model,
      reason: summarizeProviderError(r.error),
    }));

  const runsById = new Map<string, SummaryRunMetric>();
  for (const r of data.runs) {
    runsById.set(r.id, {
      id: r.id,
      costUsd: Number(r.costUsd) || 0,
      latencyMs: r.latencyMs ?? 0,
      status: r.status,
    });
  }
  const feedbackByOutputId = new Map<string, SummaryFeedbackRow>();
  for (const fb of data.feedbacks) {
    if (!feedbackByOutputId.has(fb.outputId)) {
      feedbackByOutputId.set(fb.outputId, {
        outputId: fb.outputId,
        newValue: (fb.newValue as SummaryFeedbackRow['newValue']) ?? {},
        createdAt: fb.createdAt,
      });
    }
  }

  const summary = computeTryonGradingSummary({
    sets: data.sets.map((s) => ({
      id: s.id,
      outfitId: s.outfitId,
      status: s.status,
      candidates: (s.candidates as StoredGradingCandidate[]) ?? [],
      winnerMediaAssetId: s.winnerMediaAssetId,
      createdAt: s.createdAt,
      gradedAt: s.gradedAt,
    })),
    runsById,
    feedbackByOutputId,
    models: getTryonGradeModels(),
    pair: getTryonGradePair(),
  });

  return NextResponse.json({ ok: true, enabled: true, ...summary, recentFailures });
}
