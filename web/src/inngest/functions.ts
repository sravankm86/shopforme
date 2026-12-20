import { google } from '@ai-sdk/google';
import type { FailureEventArgs } from 'inngest';
import { generateObject, generateText } from 'ai';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { inngest } from './client';
import { getDb, withTenantContext } from '@/db';
import {
  activityLog,
  insights,
  itemOwners,
  itemScenarios,
  items,
  mediaAssets,
  outfitItems,
  outfits,
  policies,
  scenarios,
  users,
} from '@/db/schema';
import { getObjectBuffer, putObjectBuffer } from '@/lib/r2';
import { compositionDigest, signedTryon } from '@/lib/outfit-integrity';
import {
  dedupeItem,
  preflightCandidates,
  type GuardItem,
  type GuardOutfit,
  type Role,
} from '@/lib/validation';

const CATEGORIES = [
  'Shirts', 'Sweaters', 'Pants', 'Shorts', 'Outerwear',
  'One-pieces', 'Sets', 'Shoes', 'Accessories',
] as const;

const LAYERS = ['Base', 'Shoes', 'Dress Jacket', 'Warm'] as const;

/**
 * Provider-agnostic model selector.
 * Defaults to Google Gemini (1 API key for Flash intake, Pro styling, Search, and Nano Banana try-on).
 * Override any tier via env vars without code changes.
 */
export function getModelName(tier: 'intake' | 'style' | 'tryon'): string {
  if (tier === 'intake') return process.env.GEMINI_INTAKE_MODEL || 'gemini-2.5-flash';
  if (tier === 'style') return process.env.GEMINI_STYLE_MODEL || 'gemini-2.5-pro';
  return process.env.GEMINI_TRYON_MODEL || 'gemini-2.5-flash-image-preview';
}

export function getModel(tier: 'intake' | 'style', opts?: { useSearchGrounding?: boolean }) {
  return google(getModelName(tier), opts);
}

const CORE_STYLING_RULES = `You are a private family wardrobe stylist operating on structured Postgres IDs.
Hard rules (violations are rejected automatically):
1. Every outfit must reference ONLY valid item IDs from the provided eligible list.
2. Role mapping: 'base' = Base, Dress Jacket, or Shoes; 'warm' = Warm layer (required for Cold outfits; Insulation is retired).
3. Non-Home outfits MUST include Shoes in role 'base' plus at least one Base garment.
4. Never combine Hot-only and Cold-only pieces in role 'base'.
5. Every item used in a scenario MUST already be tagged for that scenario (or untagged only if allowed).
6. Never duplicate an existing live outfit or recreate any rejected composition.
7. Respect every active must/limit/preference policy and stay strictly within remaining repeat capacity.
8. Keep outfit names concise (3-6 words), practical, and grounded in the actual pieces.`;

async function markRunStatus(
  runId: string,
  status: 'running' | 'succeeded' | 'partial' | 'failed',
  fields: {
    body?: string;
    modelName?: string;
    inputTokens?: number;
    outputTokens?: number;
    payload?: Record<string, unknown>;
    itemId?: string | null;
    outfitId?: string | null;
  } = {},
) {
  const db = getDb();
  await db
    .update(activityLog)
    .set({
      status,
      ...(fields.body !== undefined ? { body: fields.body } : {}),
      ...(fields.modelName !== undefined ? { modelName: fields.modelName } : {}),
      ...(fields.inputTokens !== undefined ? { inputTokens: fields.inputTokens } : {}),
      ...(fields.outputTokens !== undefined ? { outputTokens: fields.outputTokens } : {}),
      ...(fields.payload !== undefined ? { payload: sql`${activityLog.payload} || ${JSON.stringify(fields.payload)}::jsonb` } : {}),
      ...(fields.itemId !== undefined ? { itemId: fields.itemId } : {}),
      ...(fields.outfitId !== undefined ? { outfitId: fields.outfitId } : {}),
      ...(status === 'succeeded' || status === 'partial' || status === 'failed'
        ? { finishedAt: new Date() }
        : {}),
    })
    .where(eq(activityLog.id, runId));
}

/**
 * Atomically claim a queued run before any paid work. A delayed event that
 * reaches the current worker after the user cancelled it must do nothing.
 */
async function claimQueuedRun(runId: string, householdId: string, userId: string, jobName: string, modelName: string) {
  const db = getDb();
  const [claimed] = await db.update(activityLog).set({ status: 'running', modelName })
    .where(and(
      eq(activityLog.id, runId), eq(activityLog.householdId, householdId),
      eq(activityLog.userId, userId), eq(activityLog.jobName, jobName),
      eq(activityLog.kind, 'agent_run'), eq(activityLog.status, 'queued'),
    )).returning({ id: activityLog.id });
  return Boolean(claimed);
}

/** Keep retries visibly running until the executor reports its terminal failure. */
function failRunAfterRetries(jobName: string) {
  return async ({ event, error }: FailureEventArgs) => {
    const input = z.object({
      runId: z.string().uuid(), householdId: z.string().uuid(), userId: z.string().uuid(),
    }).safeParse(event.data.event.data);
    if (!input.success) return;
    const { runId, householdId, userId } = input.data;
    await getDb().update(activityLog).set({
      status: 'failed', body: error.message || 'Background task failed.', finishedAt: new Date(),
    }).where(and(
      eq(activityLog.id, runId), eq(activityLog.householdId, householdId), eq(activityLog.userId, userId),
      eq(activityLog.kind, 'agent_run'), eq(activityLog.jobName, jobName),
      inArray(activityLog.status, ['queued', 'running']),
    ));
  };
}

async function loadWardrobeContext(householdId: string, userId: string) {
  const db = getDb();
  const [userRow] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.householdId, householdId), eq(users.isActive, true)))
    .limit(1);
  if (!userRow) throw new Error('User not found in household');

  const [scRows, ownerRows, allItems, outfitRows, policyRows, openInsights] = await Promise.all([
    db
      .select()
      .from(scenarios)
      .where(
        and(
          eq(scenarios.householdId, householdId),
          or(eq(scenarios.userId, userId), isNull(scenarios.userId)),
        ),
      )
      .orderBy(asc(scenarios.sortOrder), asc(scenarios.name)),
    db.select().from(itemOwners).where(eq(itemOwners.userId, userId)),
    db.select().from(items).where(eq(items.householdId, householdId)),
    db
      .select()
      .from(outfits)
      .where(and(eq(outfits.householdId, householdId), eq(outfits.userId, userId))),
    db
      .select()
      .from(policies)
      .where(
        and(
          eq(policies.householdId, householdId),
          eq(policies.userId, userId),
          eq(policies.status, 'active'),
        ),
      ),
    db
      .select()
      .from(insights)
      .where(
        and(
          eq(insights.householdId, householdId),
          eq(insights.userId, userId),
          inArray(insights.status, ['Open', 'Accepted']),
        ),
      ),
  ]);

  const sharedSet = new Set(ownerRows.map((r) => r.itemId));
  const userItems = allItems.filter(
    (it) => it.userId === userId || it.userId === null || sharedSet.has(it.id),
  );
  const itemIds = userItems.map((i) => i.id);
  const outfitIds = outfitRows.map((o) => o.id);

  const [itemScRows, outfitItemRows] = await Promise.all([
    itemIds.length
      ? db.select().from(itemScenarios).where(inArray(itemScenarios.itemId, itemIds))
      : Promise.resolve([]),
    outfitIds.length
      ? db.select().from(outfitItems).where(inArray(outfitItems.outfitId, outfitIds))
      : Promise.resolve([]),
  ]);

  const scByItem = new Map<string, string[]>();
  for (const r of itemScRows) {
    const arr = scByItem.get(r.itemId) ?? [];
    arr.push(r.scenarioId);
    scByItem.set(r.itemId, arr);
  }

  const edgesByOutfit = new Map<string, { itemId: string; role: Role }[]>();
  for (const r of outfitItemRows) {
    const arr = edgesByOutfit.get(r.outfitId) ?? [];
    arr.push({ itemId: r.itemId, role: r.role === 'base' ? 'base' : 'warm' });
    edgesByOutfit.set(r.outfitId, arr);
  }

  const guardItems: GuardItem[] = userItems.map((it) => ({
    id: it.id,
    stage: it.stage,
    status: it.status,
    category: it.category,
    layer: it.layer,
    weatherMode: it.weatherMode,
    isRejected: it.isRejected,
    scenarioIds: scByItem.get(it.id) ?? [],
    brandName: it.brandName,
    name: it.name,
    color: it.color,
    sizeLabel: it.sizeLabel,
    productUrl: it.productUrl,
    orderRef: it.orderRef,
    sku: it.sku,
  }));

  const scById = new Map(scRows.map((s) => [s.id, s]));
  const guardOutfits: GuardOutfit[] = outfitRows.map((o) => ({
    id: o.id,
    scenarioId: o.scenarioId,
    scenarioSlug: scById.get(o.scenarioId)?.slug,
    items: edgesByOutfit.get(o.id) ?? [],
    isLocked: o.isLocked,
    isRejected: o.isRejected,
    isRetired: o.isRetired,
  }));

  return {
    user: userRow,
    scenarios: scRows,
    items: userItems,
    outfits: outfitRows,
    policies: policyRows,
    openInsights,
    guardItems,
    guardOutfits,
    scByItem,
    edgesByOutfit,
  };
}

async function allocateOutfitNumbers(userId: string, count: number): Promise<number> {
  const db = getDb();
  const maxRes = await db.execute(sql`
    SELECT COALESCE(MAX(outfit_number), 0) AS max_num
    FROM outfits
    WHERE user_id = ${userId}::uuid
  `);
  const start = Number((maxRes.rows[0] as { max_num?: number } | undefined)?.max_num ?? 0) + 1;
  return count > 0 ? start : start;
}

// ───────────────────────────────────────────────────────────────────────────
// 1. Easy Add from Link/Text (Jobs 9 & 11)
// ───────────────────────────────────────────────────────────────────────────

const EasyIntakeSchema = z.object({
  brandName: z.string().default(''),
  name: z.string().min(1),
  shortName: z.string().default(''),
  category: z.enum(CATEGORIES),
  layer: z.enum(LAYERS),
  color: z.string().default(''),
  sizeLabel: z.string().default(''),
  weatherMode: z.enum(['Hot', 'Cold', 'All']).default('All'),
  priceCents: z.number().int().nonnegative().nullable().default(null),
  originalPriceCents: z.number().int().nonnegative().nullable().default(null),
  currency: z.string().length(3).default('USD'),
  productUrl: z.string().nullable().default(null),
  suggestedScenarioSlugs: z.array(z.string()).default([]),
  needsClarification: z.string().nullable().default(null),
});

export const easyIntakeJob = inngest.createFunction(
  { id: 'easy-intake-item', idempotency: 'event.data.runId', retries: 2, onFailure: failRunAfterRetries('easy_intake') },
  { event: 'wardrobe/item.intake' },
  async ({ event, step }) => {
    const { runId, householdId, userId, rawInput, stage } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      rawInput: string;
      stage: 'owned' | 'watchlist';
    };

    try {
      const claimed = await step.run('mark-running', () => claimQueuedRun(runId, householdId, userId, 'easy_intake', getModelName('intake')));
      if (!claimed) return { skipped: 'Task no longer queued' };

      const pageHint = await step.run('fetch-url-metadata', async () => {
        const match = rawInput.match(/https?:\/\/\S+/i);
        if (!match) return { url: null as string | null, snippet: '' };
        const url = match[0].replace(/[),.;]+$/, '');
        try {
          const res = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ShopForMeBot/1.0)' },
            signal: AbortSignal.timeout(6000),
          });
          if (!res.ok) return { url, snippet: '' };
          const html = (await res.text()).slice(0, 24000);
          const title = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ?? '';
          const ogDesc =
            html.match(/property=["']og:description["'][^>]*content=["']([^"']+)["']/i)?.[1] ?? '';
          const ogTitle =
            html.match(/property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] ?? '';
          return { url, snippet: [ogTitle, title, ogDesc].filter(Boolean).join(' | ').slice(0, 1200) };
        } catch {
          return { url, snippet: '' };
        }
      });

      const parsed = await step.run('parse-item-with-gemini', async () => {
        const ctx = await loadWardrobeContext(householdId, userId);
        const activeScenarios = ctx.scenarios
          .filter((s) => s.isActive)
          .map((s) => `${s.slug} (${s.name})`)
          .join(', ');
        const result = await generateObject({
          model: getModel('intake'),
          schema: EasyIntakeSchema,
          system:
            'Extract exact garment facts from the provided product note or URL snippet. ' +
            'Never invent unconfirmed size, price, or colorway; leave unknown strings empty. ' +
            'Use shortName of 2-4 concise words (e.g. "Navy Linen Shirt"). ' +
            'If an essential field (like size for owned items or unclear item type) is missing, explain briefly in needsClarification.',
          prompt: [
            `Stage: ${stage}`,
            `Active scenario slugs: ${activeScenarios}`,
            `Raw user input: ${rawInput}`,
            pageHint.snippet ? `Fetched page metadata: ${pageHint.snippet}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
        return {
          object: result.object,
          inputTokens: result.usage.promptTokens || 0,
          outputTokens: result.usage.completionTokens || 0,
        };
      });

      const outcome = await step.run('dedupe-and-save-item', async () => {
        const ctx = await loadWardrobeContext(householdId, userId);
        const obj = parsed.object;
        const productUrl = obj.productUrl || pageHint.url;
        const dedupe = dedupeItem(ctx.guardItems, {
          brandName: obj.brandName,
          name: obj.name,
          color: obj.color,
          sizeLabel: obj.sizeLabel,
          productUrl,
        });

        const db = getDb();
        if (dedupe.action === 'reuse_canonical' || dedupe.action === 'block_returned_or_removed') {
          const msg =
            dedupe.action === 'block_returned_or_removed'
              ? `Skipped "${obj.name}" because it matches a previously returned/removed piece.`
              : `Skipped "${obj.name}" because it is already in the wardrobe.`;
          await markRunStatus(runId, 'partial', {
            body: msg,
            inputTokens: parsed.inputTokens,
            outputTokens: parsed.outputTokens,
            payload: { parsed: obj, dedupe },
          });
          return { action: dedupe.action, itemId: null };
        }

        const matchedScenarios = ctx.scenarios.filter(
          (s) => s.isActive && obj.suggestedScenarioSlugs.includes(s.slug),
        );

        const created = await withTenantContext(householdId, userId, async (tx) => {
          const [row] = await tx
            .insert(items)
            .values({
              householdId,
              userId,
              stage,
              status: 'Kept',
              wasWatchlisted: stage === 'watchlist',
              brandName: obj.brandName.trim(),
              name: obj.name.trim(),
              shortName: obj.shortName.trim() || obj.name.trim().slice(0, 40),
              category: obj.category,
              layer: obj.layer,
              color: obj.color.trim(),
              sizeLabel: obj.sizeLabel.trim(),
              weatherMode: obj.weatherMode,
              priceCents: obj.priceCents,
              originalPriceCents: obj.originalPriceCents,
              currency: obj.currency.toUpperCase(),
              productUrl,
              notes: `Added via Easy Add`,
            })
            .returning();

          if (matchedScenarios.length) {
            await tx.insert(itemScenarios).values(
              matchedScenarios.map((s) => ({ itemId: row.id, scenarioId: s.id })),
            );
          }

          if (obj.needsClarification || dedupe.action === 'ask_user') {
            await tx.insert(activityLog).values({
              householdId,
              userId,
              kind: 'question',
              status: 'open',
              title: `Confirm details for ${row.name}`,
              body:
                obj.needsClarification ||
                'This item looks similar to an existing wardrobe piece. Should we keep both or merge?',
              itemId: row.id,
              jobName: 'easy_intake',
              triggerSource: 'agent',
              payload: { dedupe },
            });
          }
          return row;
        });

        await markRunStatus(runId, 'succeeded', {
          body: `Added "${created.name}" to ${stage}.`,
          itemId: created.id,
          inputTokens: parsed.inputTokens,
          outputTokens: parsed.outputTokens,
          payload: { parsed: obj, itemId: created.id },
        });
        return { action: 'created', itemId: created.id };
      });

      return outcome;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 2. Build Outfits (Job 1) with deterministic preflightCandidates gate
// ───────────────────────────────────────────────────────────────────────────

const CandidateOutfitsSchema = z.object({
  outfits: z.array(
    z.object({
      scenarioId: z.string(),
      name: z.string().min(2).max(90),
      items: z
        .array(
          z.object({
            itemId: z.string(),
            role: z.enum(['base', 'warm']),
          }),
        )
        .min(1),
      rationale: z.string().max(240).optional(),
    }),
  ),
});

export const buildOutfitsJob = inngest.createFunction(
  { id: 'build-outfits', idempotency: 'event.data.runId', retries: 1, onFailure: failRunAfterRetries('build_outfits') },
  { event: 'wardrobe/outfits.build' },
  async ({ event, step }) => {
    const { runId, householdId, userId, scenarioId } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      scenarioId?: string | null;
    };

    try {
      const claimed = await step.run('mark-running', () => claimQueuedRun(runId, householdId, userId, 'build_outfits', getModelName('style')));
      if (!claimed) return { skipped: 'Task no longer queued' };

      const result = await step.run('generate-and-validate-outfits', async () => {
        const ctx = await loadWardrobeContext(householdId, userId);
        const targetScenarios = ctx.scenarios.filter(
          (s) => s.isActive && (!scenarioId || s.id === scenarioId),
        );
        if (!targetScenarios.length) {
          throw new Error('No active scenarios available to build outfits.');
        }

        const ownedEligible = ctx.guardItems.filter(
          (i) => i.stage === 'owned' && !i.isRejected && (i.status === '' || i.status === 'Kept'),
        );
        if (!ownedEligible.length) throw new Error('No confirmed wardrobe pieces are available. Add and confirm pieces before generating outfits.');
        const itemLookup = new Map(ctx.items.map((i) => [i.id, i]));
        const scById = new Map(ctx.scenarios.map((s) => [s.id, s]));

        // Compute existing live usage to show remaining capacity clearly to Gemini
        const liveUsage = new Map<string, number>();
        const liveCountByScenario = new Map<string, number>();
        for (const o of ctx.guardOutfits) {
          if (o.isRejected || o.isRetired) continue;
          const isTentative = o.items.some((e) => itemLookup.get(e.itemId)?.stage === 'watchlist');
          if (isTentative) continue;
          liveCountByScenario.set(o.scenarioId, (liveCountByScenario.get(o.scenarioId) ?? 0) + 1);
          for (const id of new Set(o.items.map((e) => e.itemId))) {
            liveUsage.set(id, (liveUsage.get(id) ?? 0) + 1);
          }
        }

        const caps = {
          overall: ctx.user.repeatCapOverall,
          perScenario: Object.fromEntries(ctx.scenarios.map((s) => [s.id, s.repeatCap])),
          exemptCategories: ctx.user.repeatExemptCats,
        };
        const exemptSet = new Set(caps.exemptCategories.map((c) => c.toLowerCase()));

        const scenarioSummary = targetScenarios.map((s) => ({
          id: s.id,
          name: s.name,
          slug: s.slug,
          weatherBand: s.weatherBand,
          brief: s.brief,
          currentLive: liveCountByScenario.get(s.id) ?? 0,
          targetOutfits: s.targetOutfits,
          repeatCap: s.repeatCap,
        }));

        const itemCatalog = ownedEligible
          .filter((i) => {
            if (exemptSet.has(i.category.toLowerCase())) return true;
            return (liveUsage.get(i.id) ?? 0) < caps.overall;
          })
          .map((i) => ({
            id: i.id,
            name: itemLookup.get(i.id)?.shortName || i.name,
            brand: i.brandName,
            category: i.category,
            layer: i.layer,
            color: i.color,
            weather: i.weatherMode,
            scenarios: i.scenarioIds,
            remainingCap: exemptSet.has(i.category.toLowerCase())
              ? 'exempt'
              : Math.max(0, caps.overall - (liveUsage.get(i.id) ?? 0)),
          }));

        const policyText = ctx.policies
          .slice(0, 40)
          .map((p) => `[${p.kind}] ${p.statement}`)
          .join('\n');

        let totalIn = 0;
        let totalOut = 0;

        const firstPass = await generateObject({
          model: getModel('style'),
          schema: CandidateOutfitsSchema,
          system: CORE_STYLING_RULES,
          prompt: [
            `Propose up to 5 high-taste new outfits that fill gaps toward scenario targets.`,
            `Scenarios:\n${JSON.stringify(scenarioSummary)}`,
            `Active policies:\n${policyText || 'None'}`,
            `Eligible owned items with remaining repeat capacity:\n${JSON.stringify(itemCatalog)}`,
          ].join('\n\n'),
        });
        totalIn += firstPass.usage.promptTokens || 0;
        totalOut += firstPass.usage.completionTokens || 0;

        const toGuard = (list: z.infer<typeof CandidateOutfitsSchema>['outfits']): GuardOutfit[] =>
          list.map((c) => ({
            scenarioId: c.scenarioId,
            scenarioSlug: scById.get(c.scenarioId)?.slug,
            items: c.items,
          }));

        let gate = preflightCandidates(
          ctx.guardItems,
          ctx.guardOutfits,
          toGuard(firstPass.object.outfits),
          caps,
        );
        let candidateMeta = firstPass.object.outfits;

        // One bounded repair pass if deterministic preflight rejected any candidates
        if (gate.rejected.length > 0 && gate.accepted.length < 3) {
          const repair = await generateObject({
            model: getModel('style'),
            schema: CandidateOutfitsSchema,
            system: CORE_STYLING_RULES,
            prompt: [
              `Some proposed outfits failed deterministic validation. Return up to 4 strictly valid replacement outfits.`,
              `Rejection diagnostics:\n${JSON.stringify(gate.rejected)}`,
              `Scenarios:\n${JSON.stringify(scenarioSummary)}`,
              `Eligible owned items:\n${JSON.stringify(itemCatalog)}`,
            ].join('\n\n'),
          });
          totalIn += repair.usage.promptTokens || 0;
          totalOut += repair.usage.completionTokens || 0;
          const combined = [...gate.accepted.map((a) => candidateMeta[a.index]), ...repair.object.outfits];
          candidateMeta = combined;
          gate = preflightCandidates(ctx.guardItems, ctx.guardOutfits, toGuard(combined), caps);
        }

        const insertedIds: string[] = [];
        if (gate.accepted.length > 0) {
          const startNumber = await allocateOutfitNumbers(userId, gate.accepted.length);
          const db = getDb();
          let offset = 0;
          for (const acc of gate.accepted) {
            const meta = candidateMeta[acc.index];
            const outfitNum = startNumber + offset++;
            const [created] = await db
              .insert(outfits)
              .values({
                householdId,
                userId,
                scenarioId: acc.outfit.scenarioId,
                outfitNumber: outfitNum,
                name: meta?.name?.trim() || `AI Look #${outfitNum}`,
                lastUpdatedBy: 'AI',
              })
              .returning();

            const uniqueEdges = new Map<string, { itemId: string; role: Role }>();
            for (const e of acc.outfit.items) uniqueEdges.set(`${e.role}:${e.itemId}`, e);
            await db.insert(outfitItems).values(
              [...uniqueEdges.values()].map((e) => ({
                outfitId: created.id,
                itemId: e.itemId,
                role: e.role,
              })),
            );
            insertedIds.push(created.id);
          }
        }

        await markRunStatus(runId, insertedIds.length > 0 ? 'succeeded' : 'partial', {
          body:
            insertedIds.length > 0
              ? `Created ${insertedIds.length} validated outfit(s). (${gate.rejected.length} candidate(s) filtered by guardrails.)`
              : `No new compliant outfits fit current repeat caps and scenario tags.`,
          inputTokens: totalIn,
          outputTokens: totalOut,
          payload: { createdOutfitIds: insertedIds, rejectedCount: gate.rejected.length },
        });

        return { createdCount: insertedIds.length, rejectedCount: gate.rejected.length };
      });

      return result;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 3. Judge Watchlist Item (Job 2)
// ───────────────────────────────────────────────────────────────────────────

const WatchlistJudgmentSchema = z.object({
  recommendation: z.enum(['Buy', 'No buy']),
  valueSummary: z.string().min(10).max(600),
  tentativeOutfits: z
    .array(
      z.object({
        scenarioId: z.string(),
        name: z.string().min(2).max(90),
        items: z
          .array(
            z.object({
              itemId: z.string(),
              role: z.enum(['base', 'warm']),
            }),
          )
          .min(2),
      }),
    )
    .max(2)
    .default([]),
});

export const judgeWatchlistJob = inngest.createFunction(
  { id: 'judge-watchlist-item', idempotency: 'event.data.runId', retries: 1, onFailure: failRunAfterRetries('judge_watchlist') },
  { event: 'wardrobe/watchlist.judge' },
  async ({ event, step }) => {
    const { runId, householdId, userId, itemId } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      itemId: string;
    };

    try {
      const claimed = await step.run('mark-running', () => claimQueuedRun(runId, householdId, userId, 'judge_watchlist', getModelName('style')));
      if (!claimed) return { skipped: 'Task no longer queued' };

      const outcome = await step.run('evaluate-watchlist-item', async () => {
        const ctx = await loadWardrobeContext(householdId, userId);
        const target = ctx.items.find((i) => i.id === itemId);
        if (!target) throw new Error('Watchlist item not found');

        const scById = new Map(ctx.scenarios.map((s) => [s.id, s]));
        const ownedItems = ctx.items
          .filter((i) => i.stage === 'owned' && !i.isRejected && i.status === 'Kept')
          .map((i) => ({
            id: i.id,
            name: i.shortName || i.name,
            category: i.category,
            layer: i.layer,
            color: i.color,
            weather: i.weatherMode,
            scenarios: ctx.scByItem.get(i.id) ?? [],
          }));

        const targetGuard = ctx.guardItems.find((i) => i.id === itemId);
        const res = await generateObject({
          model: getModel('style'),
          schema: WatchlistJudgmentSchema,
          system:
            `${CORE_STYLING_RULES}\nEvaluate whether this watchlist item adds real outfit value without duplicating owned pieces. ` +
            `Format valueSummary starting with "Value: " in 2 concise sentences. ` +
            `Include up to 2 tentative outfits featuring the watchlist item (${target.id}) paired with owned items.`,
          prompt: [
            `Watchlist item: ${JSON.stringify({
              id: target.id,
              brand: target.brandName,
              name: target.name,
              category: target.category,
              layer: target.layer,
              color: target.color,
              priceCents: target.priceCents,
              currency: target.currency,
              weather: target.weatherMode,
              scenarios: targetGuard?.scenarioIds ?? [],
            })}`,
            `Open shopping gaps: ${JSON.stringify(ctx.openInsights.map((g) => g.problem))}`,
            `Active policies: ${ctx.policies.slice(0, 30).map((p) => `[${p.kind}] ${p.statement}`).join('\n')}`,
            `Active scenarios: ${JSON.stringify(ctx.scenarios.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.name, slug: s.slug })))}`,
            `Owned items: ${JSON.stringify(ownedItems.slice(0, 120))}`,
          ].join('\n\n'),
        });

        const caps = {
          overall: ctx.user.repeatCapOverall,
          perScenario: Object.fromEntries(ctx.scenarios.map((s) => [s.id, s.repeatCap])),
          exemptCategories: ctx.user.repeatExemptCats,
        };
        const gate = preflightCandidates(
          ctx.guardItems,
          ctx.guardOutfits,
          res.object.tentativeOutfits.map((o) => ({
            scenarioId: o.scenarioId,
            scenarioSlug: scById.get(o.scenarioId)?.slug,
            items: o.items,
          })),
          caps,
          new Set([target.id]),
        );

        const db = getDb();
        const reasonPrefix = res.object.valueSummary.startsWith('Value:')
          ? res.object.valueSummary
          : `Value: ${res.object.valueSummary}`;
        await db
          .update(items)
          .set({
            recommendation: res.object.recommendation,
            reason: reasonPrefix,
            lastCheckedOn: new Date().toISOString().slice(0, 10),
            updatedAt: new Date(),
          })
          .where(eq(items.id, target.id));

        const createdIds: string[] = [];
        if (gate.accepted.length) {
          const startNum = await allocateOutfitNumbers(userId, gate.accepted.length);
          let offset = 0;
          for (const acc of gate.accepted) {
            const meta = res.object.tentativeOutfits[acc.index];
            const outfitNum = startNum + offset++;
            const [created] = await db
              .insert(outfits)
              .values({
                householdId,
                userId,
                scenarioId: acc.outfit.scenarioId,
                outfitNumber: outfitNum,
                name: meta?.name?.trim() || `Watchlist Look #${outfitNum}`,
                lastUpdatedBy: 'AI',
              })
              .returning();

            const uniqueEdges = new Map<string, { itemId: string; role: Role }>();
            for (const e of acc.outfit.items) uniqueEdges.set(`${e.role}:${e.itemId}`, e);
            await db.insert(outfitItems).values(
              [...uniqueEdges.values()].map((e) => ({
                outfitId: created.id,
                itemId: e.itemId,
                role: e.role,
              })),
            );
            createdIds.push(created.id);
          }
        }

        await markRunStatus(runId, 'succeeded', {
          body: `${res.object.recommendation} — ${reasonPrefix} (${createdIds.length} tentative look(s) added.)`,
          itemId: target.id,
          inputTokens: res.usage.promptTokens || 0,
          outputTokens: res.usage.completionTokens || 0,
          payload: { recommendation: res.object.recommendation, createdOutfitIds: createdIds },
        });
        return { recommendation: res.object.recommendation, createdCount: createdIds.length };
      });

      return outcome;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 4. Discover Shopping Picks with Google Search Grounding (Job 3)
// ───────────────────────────────────────────────────────────────────────────

const DiscoveryPicksSchema = z.object({
  picks: z
    .array(
      z.object({
        brandName: z.string().min(1),
        name: z.string().min(2),
        shortName: z.string().default(''),
        category: z.enum(CATEGORIES),
        layer: z.enum(LAYERS),
        color: z.string().default(''),
        weatherMode: z.enum(['Hot', 'Cold', 'All']).default('All'),
        priceCents: z.number().int().nonnegative().nullable().default(null),
        currency: z.string().length(3).default('USD'),
        productUrl: z.string().url().nullable().default(null),
        whyItFits: z.string().min(10).max(500),
        scenarioSlugs: z.array(z.string()).default([]),
      }),
    )
    .max(4),
});

export const discoverShoppingJob = inngest.createFunction(
  { id: 'discover-shopping-picks', idempotency: 'event.data.runId', retries: 1, onFailure: failRunAfterRetries('discover_shopping') },
  { event: 'wardrobe/shopping.discover' },
  async ({ event, step }) => {
    const { runId, householdId, userId } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
    };

    try {
      const claimed = await step.run('mark-running', () => claimQueuedRun(runId, householdId, userId, 'discover_shopping', getModelName('style')));
      if (!claimed) return { skipped: 'Task no longer queued' };

      const result = await step.run('search-and-save-picks', async () => {
        const ctx = await loadWardrobeContext(householdId, userId);
        const gaps = ctx.openInsights.slice(0, 6).map((g) => ({
          problem: g.problem,
          solution: g.solution,
          category: g.category,
          layer: g.layer,
          weatherBand: g.weatherBand,
        }));
        const favBrands = Array.isArray(ctx.user.brands) ? ctx.user.brands : [];
        const budget = Array.isArray(ctx.user.budgetRules) ? ctx.user.budgetRules : [];

        // Step A: Grounded search via Gemini + Google Search
        const searchRes = await generateText({
          model: getModel('style', { useSearchGrounding: true }),
          prompt: [
            'Search for 3 real, currently available garment products that directly solve these wardrobe gaps.',
            `Wardrobe gaps: ${JSON.stringify(gaps.length ? gaps : [{ problem: 'Versatile everyday staples' }])}`,
            `Preferred brands: ${JSON.stringify(favBrands)}`,
            `Budget rules: ${JSON.stringify(budget)}`,
            `Active scenario slugs: ${ctx.scenarios.filter((s) => s.isActive).map((s) => s.slug).join(', ')}`,
            'For each pick provide: Brand, Exact Product Name, Color, Price, Direct Product URL, Category, Layer, and 1-2 sentences explaining why it solves the gap.',
          ].join('\n\n'),
        });

        // Step B: Structure search results cleanly via Flash
        const structured = await generateObject({
          model: getModel('intake'),
          schema: DiscoveryPicksSchema,
          system:
            'Convert the grounded shopping research notes into structured JSON picks. Keep only products with real brand and product names; never fabricate URLs.',
          prompt: searchRes.text,
        });

        const totalIn =
          (searchRes.usage.promptTokens || 0) + (structured.usage.promptTokens || 0);
        const totalOut =
          (searchRes.usage.completionTokens || 0) + (structured.usage.completionTokens || 0);

        const db = getDb();
        const createdIds: string[] = [];
        for (const pick of structured.object.picks) {
          const dedupe = dedupeItem(ctx.guardItems, {
            brandName: pick.brandName,
            name: pick.name,
            color: pick.color,
            productUrl: pick.productUrl,
          });
          if (dedupe.action !== 'create_new') continue;

          const [created] = await db
            .insert(items)
            .values({
              householdId,
              userId,
              stage: 'watchlist',
              status: 'Kept',
              wasWatchlisted: true,
              brandName: pick.brandName.trim(),
              name: pick.name.trim(),
              shortName: pick.shortName.trim() || pick.name.trim().slice(0, 40),
              category: pick.category,
              layer: pick.layer,
              color: pick.color.trim(),
              weatherMode: pick.weatherMode,
              priceCents: pick.priceCents,
              currency: pick.currency.toUpperCase(),
              productUrl: pick.productUrl,
              reason: `Discovery (Job 3): ${pick.whyItFits}`,
              lastCheckedOn: new Date().toISOString().slice(0, 10),
            })
            .returning();

          const scMatches = ctx.scenarios.filter(
            (s) => s.isActive && pick.scenarioSlugs.includes(s.slug),
          );
          if (scMatches.length) {
            await db.insert(itemScenarios).values(
              scMatches.map((s) => ({ itemId: created.id, scenarioId: s.id })),
            );
          }
          createdIds.push(created.id);
        }

        await markRunStatus(runId, createdIds.length > 0 ? 'succeeded' : 'partial', {
          body:
            createdIds.length > 0
              ? `Added ${createdIds.length} grounded shopping pick(s) to Discovery.`
              : 'No new deduplicated shopping picks found for current gaps.',
          inputTokens: totalIn,
          outputTokens: totalOut,
          payload: { createdItemIds: createdIds },
        });
        return { createdCount: createdIds.length };
      });

      return result;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 5. Generate AI Virtual Try-On via Gemini Nano Banana + Private R2 (Job 5)
// ───────────────────────────────────────────────────────────────────────────

export const generateTryonJob = inngest.createFunction(
  { id: 'generate-outfit-tryon', idempotency: 'event.data.runId', retries: 1, onFailure: failRunAfterRetries('generate_tryon') },
  { event: 'wardrobe/tryon.generate' },
  async ({ event, step }) => {
    const { runId, householdId, userId, outfitId, expectedDigest } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      outfitId: string;
      expectedDigest?: string;
    };

    try {
      const tryonModel = getModelName('tryon');
      const claimed = await step.run('mark-running', () => claimQueuedRun(runId, householdId, userId, 'generate_tryon', tryonModel));
      if (!claimed) return { skipped: 'Task no longer queued' };

      const outcome = await step.run('render-tryon-image', async () => {
        const db = getDb();
        const [outfit] = await db
          .select()
          .from(outfits)
          .where(and(eq(outfits.id, outfitId), eq(outfits.householdId, householdId), eq(outfits.userId, userId)))
          .limit(1);
        if (!outfit || outfit.isRetired || outfit.isRejected) throw new Error('Active outfit not found');

        const [refPhotos, edges] = await Promise.all([
          db
            .select()
            .from(mediaAssets)
            .where(
              and(
                eq(mediaAssets.householdId, householdId),
                eq(mediaAssets.entityType, 'user_reference'),
                eq(mediaAssets.entityId, userId),
              ),
            )
            .orderBy(asc(mediaAssets.sortOrder)),
          db.select().from(outfitItems).where(eq(outfitItems.outfitId, outfitId)),
        ]);

        if(expectedDigest && expectedDigest!==compositionDigest(edges,outfit.rejectReason)){
          await markRunStatus(runId,'succeeded',{body:'Superseded by a newer outfit edit; no AI image generated.'});
          return {skipped:'Superseded by newer composition'};
        }
        if (refPhotos.length < 3) {
          throw new Error(
            `At least 3 reference photos are required in Settings before generating a try-on (currently ${refPhotos.length}).`,
          );
        }

        const pieceIds = [...new Set(edges.map((e) => e.itemId))];
        const [pieceRows, pieceMedia] = await Promise.all([
          pieceIds.length ? db.select().from(items).where(inArray(items.id, pieceIds)) : Promise.resolve([]),
          pieceIds.length
            ? db
                .select()
                .from(mediaAssets)
                .where(
                  and(
                    eq(mediaAssets.householdId, householdId),
                    eq(mediaAssets.entityType, 'item'),
                    inArray(mediaAssets.entityId, pieceIds),
                  ),
                )
                .orderBy(desc(mediaAssets.isPrimary), asc(mediaAssets.sortOrder))
            : Promise.resolve([]),
        ]);

        // Load up to 3 reference photos + primary photo per garment from private R2
        const primaryByItem = new Map<string, typeof mediaAssets.$inferSelect>();
        for (const m of pieceMedia) {
          if (!primaryByItem.has(m.entityId)) primaryByItem.set(m.entityId, m);
        }

        const inlineParts: { inline_data: { mime_type: string; data: string } }[] = [];
        for (const ref of refPhotos.slice(0, 3)) {
          if (ref.storageUrl.startsWith('http')) continue;
          const obj = await getObjectBuffer(ref.storageUrl);
          inlineParts.push({
            inline_data: { mime_type: obj.mimeType, data: obj.buffer.toString('base64') },
          });
        }
        for (const p of pieceRows) {
          const media = primaryByItem.get(p.id);
          if (!media || media.storageUrl.startsWith('http')) continue;
          const obj = await getObjectBuffer(media.storageUrl);
          inlineParts.push({
            inline_data: { mime_type: obj.mimeType, data: obj.buffer.toString('base64') },
          });
        }

        const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
        if (!apiKey) throw new Error('GOOGLE_GENERATIVE_AI_API_KEY is not configured');

        const pieceDesc = edges
          .map(e => { const p = pieceRows.find(p => p.id === e.itemId); if (!p) throw new Error("Linked garment not found"); return `- ${p.category} (${e.role}): ${[p.brandName,p.color,p.name].filter(Boolean).join(" ")}`; })
          .join('\n');

        const apiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(tryonModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text:
                        'Generate a natural, realistic full-body editorial photograph of the exact person shown in the first 3 reference photos wearing all of the following garments accurately in natural daylight against a clean warm neutral studio wall:\n' +
                        pieceDesc + (outfit.rejectReason ? "\nStyling direction (do not change the listed pieces): " + outfit.rejectReason : ""),
                    },
                    ...inlineParts,
                  ],
                },
              ],
              generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
            }),
          },
        );

        if (!apiRes.ok) {
          const errText = await apiRes.text();
          throw new Error(`Gemini try-on API (${apiRes.status}): ${errText.slice(0, 240)}`);
        }

        const json = (await apiRes.json()) as {
          candidates?: {
            content?: {
              parts?: { inlineData?: { mimeType?: string; data?: string } }[];
            };
          }[];
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
        };

        const imgPart = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (!imgPart?.inlineData?.data) {
          throw new Error('Gemini did not return an image for this try-on request.');
        }

        const mimeType = imgPart.inlineData.mimeType || 'image/png';
        const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png';
        const objectKey = `households/${householdId}/outfit_tryon/${outfitId}/${Date.now()}.${ext}`;
        await putObjectBuffer(objectKey, Buffer.from(imgPart.inlineData.data, 'base64'), mimeType);

        // Insert media asset and update ONLY try-on signature/generator (preserving Locked composition!)
        const [asset] = await db
          .insert(mediaAssets)
          .values({
            householdId,
            userId,
            entityType: 'outfit_tryon',
            entityId: outfitId,
            storageUrl: objectKey,
            mimeType,
            isPrimary: true,
            isGenerated: true,
            sortOrder: 0,
          })
          .returning();

        // Sign the exact snapshot used for this image; if the composition changes in flight,
        // the read API labels this image stale rather than claiming it matches.
        const signature = signedTryon(edges, outfit.rejectReason, asset.id);
        const [latest]=await db.select().from(outfits).where(eq(outfits.id,outfitId)).limit(1);
        const latestEdges=await db.select().from(outfitItems).where(eq(outfitItems.outfitId,outfitId));
        if(latest && !latest.isRetired && !latest.isRejected && compositionDigest(latestEdges,latest.rejectReason)===compositionDigest(edges,outfit.rejectReason)) await db
          .update(outfits)
          .set({
            tryonSignature: signature,
            tryonGeneratedBy: tryonModel,
            updatedAt: new Date(),
          })
          .where(and(eq(outfits.id, outfitId),sql`date_trunc('milliseconds', ${outfits.updatedAt}) = ${latest.updatedAt.toISOString()}::timestamptz`));

        await markRunStatus(runId, 'succeeded', {
          body: `Generated AI try-on for outfit #${outfit.outfitNumber}.`,
          outfitId,
          inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
          payload: { mediaAssetId: asset.id, objectKey },
        });
        return { mediaAssetId: asset.id };
      });

      return outcome;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

/** No model, shopping request, or data mutation outside the diagnostic activity row. */
export const checkWorkerConnection = inngest.createFunction(
  { id: 'check-worker-connection', retries: 0, idempotency: 'event.data.runId', onFailure: failRunAfterRetries('check_connection') },
  { event: 'wardrobe/connection.check' },
  async ({ event, step }) => {
    const { runId, householdId, userId } = event.data as {
      runId: string; householdId: string; userId: string;
    };
    return step.run('record-worker-connection', async () => {
      const db = getDb();
      const [updated] = await db.update(activityLog).set({
        status: 'succeeded', body: 'Background worker connected successfully. No AI model was called.',
        finishedAt: new Date(),
      }).where(and(
        eq(activityLog.id, runId), eq(activityLog.householdId, householdId),
        eq(activityLog.userId, userId), eq(activityLog.jobName, 'check_connection'),
        eq(activityLog.kind, 'agent_run'), eq(activityLog.status, 'queued'),
      )).returning({ id: activityLog.id });
      return { completed: Boolean(updated) };
    });
  },
);

export const functions = [
  easyIntakeJob,
  buildOutfitsJob,
  judgeWatchlistJob,
  discoverShoppingJob,
  generateTryonJob,
  checkWorkerConnection,
];
