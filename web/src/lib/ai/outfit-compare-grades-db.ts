// REMOVE WITH OUTFIT_COMPARE_MODELS
// Saves the owner's grade on a blind-compare look as an approved eval case + one eval result.
import { and, eq } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { aiOutputs, aiRuns, evalCases, evalResults } from '@/db/schema';
import {
  COMPARE_GRADE_SOURCE_KIND,
  buildCompareGradeRecords,
  compareLookMarker,
  type CompareLookState,
} from './outfit-compare-grades';

export async function upsertCompareLookGrade(input: {
  householdId: string;
  userId: string;
  output: typeof aiOutputs.$inferSelect;
  sourceEventId?: string | null;
  state: Omit<CompareLookState, 'edited'> & { editedNow: boolean };
}): Promise<'saved' | 'retired' | 'skipped'> {
  const marker = compareLookMarker(input.output.aiValue);
  if (!marker) return 'skipped';
  try {
    return await withTenantContext(input.householdId, input.userId, async (tx) => {
      const [run] = input.output.runId
        ? await tx.select().from(aiRuns).where(eq(aiRuns.id, input.output.runId)).limit(1)
        : [];
      const [existing] = await tx
        .select()
        .from(evalCases)
        .where(
          and(
            eq(evalCases.householdId, input.householdId),
            eq(evalCases.sourceOutputId, input.output.id),
            eq(evalCases.sourceKind, COMPARE_GRADE_SOURCE_KIND),
          ),
        )
        .limit(1);
      const prevGold = (existing?.goldLabel ?? {}) as { edited?: boolean; editedTo?: unknown };
      const state: CompareLookState = {
        ...input.state,
        edited: input.state.editedNow || prevGold.edited === true,
        editedTo: input.state.editedNow ? input.state.editedTo : prevGold.editedTo,
      };
      const model = run?.model ?? 'unknown';
      const rec = buildCompareGradeRecords({
        state,
        marker,
        model,
        baseSliceTags: {
          occasion: input.output.occasion,
          weather: input.output.weather,
          category: input.output.category,
          layer: input.output.layer,
          price_band: input.output.priceBand,
          pattern_type: input.output.patternType,
        },
      });
      if (!existing && rec.status === 'retired') return 'skipped';

      const runSnapshot =
        run?.inputSnapshot && typeof run.inputSnapshot === 'object'
          ? (run.inputSnapshot as Record<string, unknown>)
          : {};
      const inputSnapshot = { ...runSnapshot, aiValue: input.output.aiValue };
      const now = new Date();
      let caseId: string;
      if (existing) {
        caseId = existing.id;
        await tx
          .update(evalCases)
          .set({
            status: rec.status,
            goldLabel: rec.goldLabel,
            sliceTags: rec.sliceTags,
            notes: rec.notes,
            ...(input.sourceEventId ? { sourceEventId: input.sourceEventId } : {}),
            updatedAt: now,
          })
          .where(eq(evalCases.id, existing.id));
      } else {
        const [created] = await tx
          .insert(evalCases)
          .values({
            householdId: input.householdId,
            userId: input.userId,
            job: 'build_outfits',
            sourceOutputId: input.output.id,
            sourceEventId: input.sourceEventId ?? null,
            sourceKind: COMPARE_GRADE_SOURCE_KIND,
            status: rec.status,
            priority: 35,
            sliceTags: rec.sliceTags,
            inputSnapshot,
            goldLabel: rec.goldLabel,
            notes: rec.notes,
            approvedAt: now,
          })
          .returning({ id: evalCases.id });
        caseId = created.id;
      }

      // One result per graded look: the latest grade replaces the earlier one.
      await tx.delete(evalResults).where(eq(evalResults.caseId, caseId));
      if (rec.status === 'approved') {
        await tx.insert(evalResults).values({
          householdId: input.householdId,
          userId: input.userId,
          caseId,
          runGroupId: marker.compareGroupId,
          job: 'build_outfits',
          promptVersion: run?.promptVersion ?? 'unknown',
          model,
          passed: rec.result.passed,
          score: rec.result.score,
          dimensionScores: rec.result.dimensionScores,
          outputSnapshot: { aiValue: input.output.aiValue, outfitId: input.output.outfitId },
          inputTokens: run?.inputTokens ?? 0,
          outputTokens: run?.outputTokens ?? 0,
          thinkingTokens: run?.thinkingTokens ?? 0,
          costUsd: run?.costUsd ?? '0',
          latencyMs: run?.latencyMs ?? 0,
        });
      }
      return rec.status === 'approved' ? 'saved' : 'retired';
    });
  } catch (err) {
    console.error('compare grade save failed', err);
    return 'skipped';
  }
}
