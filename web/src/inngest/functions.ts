import { generateObject } from 'ai';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { withTenantContext } from '@/db';
import { activityLog, insights, items, outfitItems, outfits, policies } from '@/db/schema';
import { sendPushAlert } from '@/lib/push';
import { dedupeItem, preflightCandidates, type GuardOutfit } from '@/lib/validation';
import { inngest } from './client';
import { buildJobSystemPrompt, estimateCostUsd, getModel, getModelId } from './contract';
import { computeTryonSignature, loadTenantGuardState } from './data';

const GARMENT_CATEGORY_Z = z.enum([
  'Shirts', 'Sweaters', 'Pants', 'Shorts', 'Outerwear',
  'One-pieces', 'Sets', 'Shoes', 'Accessories',
]);
const GARMENT_LAYER_Z = z.enum(['Base', 'Shoes', 'Dress Jacket', 'Warm', 'Insulation']);

async function finalizeRun(
  householdId: string,
  userId: string,
  runId: string,
  status: 'succeeded' | 'partial' | 'failed',
  payload: Record<string, unknown>,
  inputTokens: number,
  outputTokens: number,
) {
  await withTenantContext(householdId, userId, async (tx) => {
    await tx
      .update(activityLog)
      .set({
        status,
        payload,
        inputTokens,
        outputTokens,
        finishedAt: new Date(),
      })
      .where(eq(activityLog.id, runId));
  });
}

// =============================================================================
// Jobs 9 & 11 — Easy Intake (Wardrobe / Watchlist) with dedupe & pause/resume
// =============================================================================
const EasyIntakeSchema = z.object({
  brandName: z.string().default(''),
  name: z.string(),
  category: GARMENT_CATEGORY_Z,
  layer: GARMENT_LAYER_Z,
  color: z.string().default(''),
  sizeLabel: z.string().default(''),
  weatherMode: z.enum(['Hot', 'Cold', 'All']).default('All'),
  priceCents: z.number().int().nonnegative().nullable().default(null),
  currency: z.string().length(3).default('USD'),
  productUrl: z.string().nullable().default(null),
  orderRef: z.string().nullable().default(null),
  sku: z.string().nullable().default(null),
  needsClarification: z.string().nullable().default(null),
});

export const easyIntakeJob = inngest.createFunction(
  { id: 'easy-intake-item', retries: 2 },
  { event: 'wardrobe/item.intake' },
  async ({ event, step }) => {
    const { runId, householdId, userId, rawInput, stage } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      rawInput: string;
      stage: 'owned' | 'watchlist';
    };

    const parsed = await step.run('parse-item-with-gemini', async () => {
      const result = await generateObject({
        model: getModel('intake'),
        schema: EasyIntakeSchema,
        system: buildJobSystemPrompt(
          stage === 'watchlist' ? 'Job 11 (Easy Add Watchlist)' : 'Job 9 (Easy Add Wardrobe)',
          'Extract exact garment facts from the input URL/note. Leave unconfirmed colorway, size, SKU, or price empty/null. Set needsClarification only if essential identity is ambiguous.',
        ),
        prompt: `Stage: ${stage}\nInput: ${rawInput}`,
      });
      return {
        object: result.object,
        inputTokens: result.usage.promptTokens,
        outputTokens: result.usage.completionTokens,
      };
    });

    const dedupe = await step.run('deterministic-dedupe-check', async () => {
      const state = await loadTenantGuardState(householdId, userId);
      return dedupeItem(state.guardItems, {
        brandName: parsed.object.brandName,
        name: parsed.object.name,
        color: parsed.object.color,
        sizeLabel: parsed.object.sizeLabel,
        productUrl: parsed.object.productUrl,
        orderRef: parsed.object.orderRef,
        sku: parsed.object.sku,
      });
    });

    let resolution = dedupe.action;

    // Pause at $0 inside Inngest if ambiguous duplicate or model flagged clarification
    if (dedupe.action === 'ask_user' || parsed.object.needsClarification) {
      const questionId = await step.run('open-clarification-question', async () => {
        const promptBody =
          dedupe.action === 'ask_user'
            ? `Possible duplicate for "${parsed.object.brandName} ${parsed.object.name}" (matched ${dedupe.ambiguousMatches.map((m) => m.signals.join('+')).join(', ')}). Reply "add new" or "skip".`
            : parsed.object.needsClarification || 'Please confirm item details.';

        const [q] = await withTenantContext(householdId, userId, async (tx) =>
          tx
            .insert(activityLog)
            .values({
              householdId,
              userId,
              kind: 'question',
              status: 'open',
              title: `Confirm ${parsed.object.name}`,
              body: promptBody,
              jobName: 'easy-intake-item',
              triggerSource: 'agent',
              payload: { runId, dedupe, parsed: parsed.object },
            })
            .returning({ id: activityLog.id }),
        );
        await sendPushAlert({
          householdId,
          userId,
          title: 'Question in Wardrobe Inbox',
          body: promptBody,
          url: '/inbox',
        });
        return q.id;
      });

      const reply = await step.waitForEvent('wait-for-inbox-answer', {
        event: 'wardrobe/question.answered',
        timeout: '7d',
        if: `async.data.activityId == '${questionId}'`,
      });

      if (!reply) {
        await step.run('mark-timed-out', async () => {
          await finalizeRun(
            householdId,
            userId,
            runId,
            'partial',
            { reason: 'question_timed_out', parsed: parsed.object, dedupe },
            parsed.inputTokens,
            parsed.outputTokens,
          );
        });
        return { status: 'partial', reason: 'question_timed_out' };
      }

      const answer = String(reply.data.answerText ?? '').toLowerCase();
      resolution = answer.includes('skip') || answer.includes('same') ? 'reuse_canonical' : 'create_new';
    }

    const written = await step.run('persist-item', async () => {
      if (resolution === 'block_returned_or_removed' || resolution === 'reuse_canonical') {
        return { action: resolution, itemId: dedupe.exactMatches[0]?.id ?? dedupe.ambiguousMatches[0]?.id ?? null };
      }
      const [created] = await withTenantContext(householdId, userId, async (tx) =>
        tx
          .insert(items)
          .values({
            householdId,
            userId,
            stage,
            status: stage === 'owned' ? 'Unconfirmed' : 'Unconfirmed',
            wasWatchlisted: stage === 'watchlist',
            brandName: parsed.object.brandName,
            name: parsed.object.name,
            category: parsed.object.category,
            layer: parsed.object.layer,
            color: parsed.object.color,
            sizeLabel: parsed.object.sizeLabel,
            weatherMode: parsed.object.weatherMode,
            priceCents: parsed.object.priceCents,
            currency: parsed.object.currency,
            productUrl: parsed.object.productUrl,
            orderRef: parsed.object.orderRef,
            sku: parsed.object.sku,
          })
          .returning({ id: items.id }),
      );
      return { action: 'create_new', itemId: created.id };
    });

    await step.run('record-agent-run', async () => {
      const costUsd = estimateCostUsd('intake', parsed.inputTokens, parsed.outputTokens);
      await finalizeRun(
        householdId,
        userId,
        runId,
        'succeeded',
        { parsed: parsed.object, stage, dedupeAction: dedupe.action, written, costUsd, model: getModelId('intake') },
        parsed.inputTokens,
        parsed.outputTokens,
      );
      await sendPushAlert({
        householdId,
        userId,
        title: stage === 'watchlist' ? 'Added to Watchlist' : 'Added to Wardrobe',
        body: `${parsed.object.brandName} ${parsed.object.name}`.trim(),
        url: stage === 'watchlist' ? '/shopping' : '/wardrobe',
      });
    });

    return { written, parsed: parsed.object };
  },
);

// =============================================================================
// Job 2 — Build Outfits with deterministic preflightCandidates gate
// =============================================================================
const OutfitCandidatesSchema = z.object({
  candidates: z.array(
    z.object({
      name: z.string(),
      scenarioId: z.string(),
      items: z.array(
        z.object({
          itemId: z.string(),
          role: z.enum(['base', 'warm', 'insulation']),
        }),
      ),
    }),
  ),
  shortfallNote: z.string().nullable().default(null),
});

export const buildOutfitsJob = inngest.createFunction(
  { id: 'build-outfits-job', retries: 1 },
  { event: 'wardrobe/outfits.build' },
  async ({ event, step }) => {
    const { runId, householdId, userId, scenarioId, targetCount } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      scenarioId?: string;
      targetCount?: number;
    };

    const state = await step.run('load-guard-state', () => loadTenantGuardState(householdId, userId));
    const eligibleItems = state.guardItems.filter(
      (i) => !i.isRejected && i.stage !== 'archived' && (i.stage !== 'ordered' || i.status === 'Unconfirmed' || i.status === 'Kept'),
    );
    const activeScenarios = scenarioId
      ? state.scenarios.filter((s) => s.id === scenarioId)
      : state.scenarios;

    const generated = await step.run('generate-candidates-with-gemini', async () => {
      const result = await generateObject({
        model: getModel('style'),
        schema: OutfitCandidatesSchema,
        system: buildJobSystemPrompt(
          'Job 2 (Build Outfits)',
          'Compose compliant outfits using ONLY the provided item IDs and scenario IDs. Respect Locked outfits (never alter), repeat caps, weather modes (never mix Hot and Cold base items), and active policies. Target count never waives a hard rule.',
        ),
        prompt: JSON.stringify({
          requestedCount: targetCount ?? 3,
          scenarios: activeScenarios,
          policies: state.policies,
          caps: state.caps,
          items: eligibleItems.slice(0, 120).map((i) => ({
            id: i.id,
            stage: i.stage,
            name: `${i.brandName ?? ''} ${i.name ?? ''}`.trim(),
            category: i.category,
            layer: i.layer,
            weatherMode: i.weatherMode,
            scenarioIds: i.scenarioIds,
          })),
        }),
      });
      return {
        object: result.object,
        inputTokens: result.usage.promptTokens,
        outputTokens: result.usage.completionTokens,
      };
    });

    const scenarioSlugById = new Map(state.scenarios.map((s) => [s.id, s.slug]));
    const checked = await step.run('deterministic-preflight', async () => {
      const guardCandidates: GuardOutfit[] = generated.object.candidates.map((c) => ({
        scenarioId: c.scenarioId,
        scenarioSlug: scenarioSlugById.get(c.scenarioId),
        items: c.items,
      }));
      return preflightCandidates(state.guardItems, state.guardOutfits, guardCandidates, state.caps);
    });

    const savedCount = await step.run('persist-compliant-outfits', async () => {
      let nextNum = state.nextOutfitNumber;
      let inserted = 0;

      await withTenantContext(householdId, userId, async (tx) => {
        for (const acc of checked.accepted) {
          const meta = generated.object.candidates[acc.index];
          const [row] = await tx
            .insert(outfits)
            .values({
              householdId,
              userId,
              scenarioId: acc.outfit.scenarioId,
              outfitNumber: nextNum++,
              name: meta?.name ?? '',
              isLocked: false,
              lastUpdatedBy: 'build-outfits-job',
            })
            .returning({ id: outfits.id });

          if (acc.outfit.items.length > 0) {
            await tx.insert(outfitItems).values(
              acc.outfit.items.map((edge) => ({
                outfitId: row.id,
                itemId: edge.itemId,
                role: edge.role,
              })),
            );
          }
          inserted++;
        }

        if (generated.object.shortfallNote && checked.accepted.length < (targetCount ?? 3)) {
          await tx.insert(insights).values({
            householdId,
            userId,
            scenarioId: scenarioId ?? null,
            problem: generated.object.shortfallNote,
            evidence: `Accepted ${checked.accepted.length}, rejected ${checked.rejected.length} by preflight.`,
            status: 'Open',
          });
        }
      });

      return inserted;
    });

    await step.run('record-agent-run', async () => {
      const costUsd = estimateCostUsd('style', generated.inputTokens, generated.outputTokens);
      await finalizeRun(
        householdId,
        userId,
        runId,
        checked.rejected.length > 0 ? 'partial' : 'succeeded',
        {
          savedCount,
          rejectedByPreflight: checked.rejected,
          costUsd,
          model: getModelId('style'),
        },
        generated.inputTokens,
        generated.outputTokens,
      );
      await sendPushAlert({
        householdId,
        userId,
        title: `${savedCount} new outfit${savedCount === 1 ? '' : 's'} ready`,
        body: checked.rejected.length
          ? `${checked.rejected.length} candidate(s) blocked by rule gates.`
          : 'All looks passed deterministic rule checks.',
        url: '/outfits',
      });
    });

    return { savedCount, rejectedCount: checked.rejected.length };
  },
);

// =============================================================================
// Jobs 3 & 4 — Shopping Discovery & Watchlist Evaluation
// =============================================================================
const WatchlistEvalSchema = z.object({
  evaluations: z.array(
    z.object({
      itemId: z.string(),
      recommendation: z.enum(['Buy', 'No buy']),
      reason: z.string(),
    }),
  ),
});

export const evaluateShoppingJob = inngest.createFunction(
  { id: 'evaluate-shopping-job', retries: 1 },
  { event: 'wardrobe/shopping.evaluate' },
  async ({ event, step }) => {
    const { runId, householdId, userId, itemIds } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      itemIds?: string[];
    };

    const state = await step.run('load-guard-state', () => loadTenantGuardState(householdId, userId));
    const watchlist = state.guardItems.filter(
      (i) => i.stage === 'watchlist' && (!itemIds?.length || itemIds.includes(i.id)),
    );

    if (watchlist.length === 0) {
      await finalizeRun(householdId, userId, runId, 'succeeded', { evaluated: 0 }, 0, 0);
      return { evaluated: 0 };
    }

    const result = await step.run('evaluate-watchlist-with-gemini', async () => {
      const out = await generateObject({
        model: getModel('search'),
        schema: WatchlistEvalSchema,
        system: buildJobSystemPrompt(
          'Jobs 3 & 4 (Shopping Discovery & Watchlist Judge)',
          'Evaluate each watchlist item honestly against the wearer’s owned wardrobe, open insights (gaps), budget rules, and active policies. Never purchase anything. Give concise, evidence-based Buy / No buy recommendations.',
        ),
        prompt: JSON.stringify({
          watchlist,
          ownedSummary: state.guardItems
            .filter((i) => i.stage === 'owned' && !i.isRejected)
            .map((i) => `${i.category}/${i.layer}: ${i.brandName ?? ''} ${i.name ?? ''} (${i.color ?? ''})`),
          openInsights: state.openInsights,
          budgetRules: state.user.budgetRules,
          policies: state.policies,
        }),
      });
      return {
        object: out.object,
        inputTokens: out.usage.promptTokens,
        outputTokens: out.usage.completionTokens,
      };
    });

    await step.run('persist-evaluations', async () => {
      const today = new Date().toISOString().slice(0, 10);
      await withTenantContext(householdId, userId, async (tx) => {
        for (const ev of result.object.evaluations) {
          await tx
            .update(items)
            .set({
              recommendation: ev.recommendation,
              reason: ev.reason,
              lastCheckedOn: today,
              updatedAt: new Date(),
            })
            .where(and(eq(items.id, ev.itemId), eq(items.householdId, householdId)));
        }
      });

      const costUsd = estimateCostUsd('search', result.inputTokens, result.outputTokens);
      await finalizeRun(
        householdId,
        userId,
        runId,
        'succeeded',
        { evaluated: result.object.evaluations.length, costUsd, model: getModelId('search') },
        result.inputTokens,
        result.outputTokens,
      );
    });

    return { evaluated: result.object.evaluations.length };
  },
);

// =============================================================================
// Job 5 — Record Feedback into Policy or Decision Log
// =============================================================================
const FeedbackSchema = z.object({
  entryType: z.enum(['policy', 'decision']),
  policyKind: z.enum(['must', 'limit', 'preference']).default('preference'),
  title: z.string(),
  statement: z.string(),
  categories: z.array(GARMENT_CATEGORY_Z).default([]),
});

export const recordFeedbackJob = inngest.createFunction(
  { id: 'record-feedback-job', retries: 1 },
  { event: 'wardrobe/feedback.record' },
  async ({ event, step }) => {
    const { runId, householdId, userId, feedbackText, outfitId, itemId } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      feedbackText: string;
      outfitId?: string;
      itemId?: string;
    };

    const classified = await step.run('classify-feedback', async () => {
      const out = await generateObject({
        model: getModel('intake'),
        schema: FeedbackSchema,
        system: buildJobSystemPrompt(
          'Job 5 (Record Feedback)',
          'Classify the user feedback into either a lasting scoped policy (must/limit/preference) or a one-off decision note. Never infer a hard Must rule from a single casual taste comment. Never edit Locked outfits.',
        ),
        prompt: feedbackText,
      });
      return {
        object: out.object,
        inputTokens: out.usage.promptTokens,
        outputTokens: out.usage.completionTokens,
      };
    });

    await step.run('persist-feedback', async () => {
      await withTenantContext(householdId, userId, async (tx) => {
        if (classified.object.entryType === 'policy') {
          await tx.insert(policies).values({
            householdId,
            userId,
            kind: classified.object.policyKind,
            status: 'active',
            title: classified.object.title,
            statement: classified.object.statement,
            categories: classified.object.categories,
            sourceQuote: feedbackText,
            sourceKey: `job5:${runId}`,
          });
        } else {
          await tx.insert(activityLog).values({
            householdId,
            userId,
            kind: 'decision',
            status: 'logged',
            title: classified.object.title,
            body: classified.object.statement,
            outfitId: outfitId ?? null,
            itemId: itemId ?? null,
            triggerSource: 'agent',
          });
        }
      });

      const costUsd = estimateCostUsd('intake', classified.inputTokens, classified.outputTokens);
      await finalizeRun(
        householdId,
        userId,
        runId,
        'succeeded',
        { classified: classified.object, costUsd, model: getModelId('intake') },
        classified.inputTokens,
        classified.outputTokens,
      );
    });

    return classified.object;
  },
);

// =============================================================================
// Job 7 — Derived Try-On Metadata & Signature Guard
// =============================================================================
export const generateTryonJob = inngest.createFunction(
  { id: 'generate-tryon-job', retries: 1 },
  { event: 'wardrobe/tryon.generate' },
  async ({ event, step }) => {
    const { runId, householdId, userId, outfitIds } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      outfitIds: string[];
    };

    const outcome = await step.run('check-and-stamp-signatures', async () => {
      const state = await loadTenantGuardState(householdId, userId);
      if (state.user.tryonMode !== 'ai') {
        return { skipped: outfitIds.length, stamped: 0, reason: 'tryon_mode_off' };
      }

      const targets = await withTenantContext(householdId, userId, async (tx) =>
        tx
          .select({ id: outfits.id, tryonSignature: outfits.tryonSignature })
          .from(outfits)
          .where(and(eq(outfits.householdId, householdId), inArray(outfits.id, outfitIds))),
      );

      let skipped = 0;
      let stamped = 0;
      for (const t of targets) {
        const g = state.guardOutfits.find((o) => o.id === t.id);
        const sig = computeTryonSignature((g?.items ?? []).map((e) => e.itemId));
        if (t.tryonSignature === sig) {
          skipped++;
          continue;
        }
        // Only derived try-on metadata is updated (allowed exception on Locked looks).
        await withTenantContext(householdId, userId, async (tx) => {
          await tx
            .update(outfits)
            .set({ tryonSignature: sig, tryonGeneratedBy: getModelId('tryon'), updatedAt: new Date() })
            .where(eq(outfits.id, t.id));
        });
        stamped++;
      }

      return { skipped, stamped, reason: 'signature_ready' };
    });

    await step.run('record-agent-run', async () => {
      await finalizeRun(
        householdId,
        userId,
        runId,
        'succeeded',
        { ...outcome, model: getModelId('tryon'), note: 'Image synthesis attaches to R2 when bucket + image model are enabled.' },
        0,
        0,
      );
    });

    return outcome;
  },
);

export const functions = [
  easyIntakeJob,
  buildOutfitsJob,
  evaluateShoppingJob,
  recordFeedbackJob,
  generateTryonJob,
];
