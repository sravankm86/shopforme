import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { withTenantContext } from '@/db';
import {
  activityLog,
  aiOutputs,
  feedbackEvents,
  items,
  learnedTaste,
  outfitItems,
  outfits,
  policies,
  scenarios,
} from '@/db/schema';
import { generateJson } from './gemini';
import {
  NOTE_FEATURE_SET,
  NOTE_FEATURE_VOCABULARY,
  classifyHideLearnable,
  detectPolicyContradictions,
  extractNoteFeaturesFallback,
  hashNoteText,
  inferStyleTagsFallback,
  rebuildLearnedTaste,
  selectTasteLinesForPrompt,
  type ItemStyleTags,
  type LearnedTasteEvidence,
  type LearnedTasteLine,
  type NoteFeatureCandidate,
  type TasteGradeEvent,
  type TasteItemInput,
  type TasteOverride,
  type TasteStatus,
} from './taste';

const noteFeatureCache = new Map<string, NoteFeatureCandidate[]>();

const NoteFeaturesSchema = z.object({
  features: z
    .array(
      z.object({
        featureKey: z.string(),
        direction: z.enum(['+', '-']),
        reason: z.string().max(160),
      }),
    )
    .max(3),
});

const StyleTagsSchema = z.object({
  pattern: z.enum(['plain', 'print', 'tartan', 'stripe', 'graphic']),
  formality: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  colorFamily: z.string().min(1).max(32),
  shoeType: z.enum(['dress', 'sneaker_slim', 'sneaker_chunky', 'sandal', 'boot']).optional(),
  bottomType: z.enum(['jeans_light', 'jeans_dark', 'chino', 'cord', 'jogger', 'shorts', 'tartan']).optional(),
  // Dec 22: how the garment can be worn, for "How it's worn" in a try-on.
  sleeves: z.enum(['long', 'short', 'none']).optional(),
  closure: z.enum(['buttons', 'zip', 'none']).optional(),
  hem: z.enum(['cuffable', 'none']).optional(),
});

/**
 * Turns a look's note or typed hide reason into 0–3 candidate taste lines
 * from the fixed NOTE_FEATURE_VOCABULARY, cached by note hash.
 */
export async function extractNoteFeatures(
  note: string,
  lookItems: { name: string; category: string; layer: string; color?: string }[] = [],
  opts: { allowLlm?: boolean } = {},
): Promise<NoteFeatureCandidate[]> {
  const cleaned = (note ?? '').trim();
  if (!cleaned) return [];
  const cacheKey = hashNoteText(cleaned);
  const cached = noteFeatureCache.get(cacheKey);
  if (cached) return cached;

  let result: NoteFeatureCandidate[] = [];
  const allowLlm = opts.allowLlm !== false && Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
  if (allowLlm) {
    try {
      const model = process.env.GEMINI_STYLE_MODEL || 'gemini-3.1-flash-lite';
      const itemDesc = lookItems.map((i) => `${i.name} (${i.category}/${i.layer}${i.color ? `, ${i.color}` : ''})`).join('; ');
      const res = await generateJson({
        model,
        schema: NoteFeaturesSchema,
        system:
          'Map a user styling note or reject reason to 0-3 feature keys from the allowed vocabulary ONLY. Use "-" when the user dislikes/avoids it and "+" when they prefer it. Return an empty array if nothing clearly fits.',
        prompt: [
          `Allowed featureKey values:\n${NOTE_FEATURE_VOCABULARY.join('\n')}`,
          itemDesc ? `Look items: ${itemDesc}` : '',
          `Note: ${cleaned}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
      });
      result = (res.object.features ?? [])
        .filter((f) => NOTE_FEATURE_SET.has(f.featureKey))
        .slice(0, 3);
    } catch {
      result = extractNoteFeaturesFallback(cleaned);
    }
  } else {
    result = extractNoteFeaturesFallback(cleaned);
  }
  if (!result.length) {
    result = extractNoteFeaturesFallback(cleaned);
  }
  noteFeatureCache.set(cacheKey, result);
  return result;
}

/** Tags an item's style_tags using Gemini 3.1 Flash-Lite, falling back deterministically on error. */
export async function tagItemStyleWithAi(item: TasteItemInput): Promise<ItemStyleTags> {
  const fallback = inferStyleTagsFallback(item);
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return fallback;
  try {
    const model = process.env.GEMINI_INTAKE_MODEL || 'gemini-3.1-flash-lite';
    const res = await generateJson({
      model,
      schema: StyleTagsSchema,
      system:
        'Classify a single garment into concise style tags. formality: 1=casual/athletic/tee/shorts/sandal, 2=smart-casual/everyday, 3=dressy/blazer/oxford/wingtip/trouser. Only include shoeType for Shoes and bottomType for Pants/Shorts. ' +
        'Also say how it can be worn: sleeves (long, short or none for tops, sweaters and outer layers; none otherwise), closure (buttons or zip if the front opens, otherwise none) and hem (cuffable for full-length trousers that can be rolled at the ankle, otherwise none).',
      prompt: `Name: ${item.name}\nCategory: ${item.category}\nLayer: ${item.layer}\nColor: ${item.color ?? ''}\nNotes: ${item.notes ?? ''}`,
    });
    return {
      ...res.object,
      ...(item.category === 'Shoes' ? {} : { shoeType: undefined }),
      ...(item.category === 'Pants' || item.category === 'Shorts' ? {} : { bottomType: undefined }),
    };
  } catch {
    return fallback;
  }
}

export interface RecentExampleLook {
  outfitId: string;
  label: string;
  reason?: string;
}

export async function loadTasteLinesForUser(
  householdId: string,
  userId: string,
): Promise<LearnedTasteLine[]> {
  const rows = await withTenantContext(householdId, userId, (tx) =>
    tx
      .select()
      .from(learnedTaste)
      .where(and(eq(learnedTaste.householdId, householdId), eq(learnedTaste.userId, userId))),
  );
  return rows.map((r) => ({
    featureKey: r.featureKey,
    statement: r.statement,
    direction: r.direction === '+' ? '+' : '-',
    alpha: r.alpha,
    beta: r.beta,
    nEff: r.nEff,
    confidence: r.confidence,
    lowConfidence: r.lowConfidence,
    status: (r.status === 'fading' || r.status === 'expired' ? r.status : 'active') as TasteStatus,
    evidence: (r.evidence ?? {
      keptCount: 0,
      hiddenCount: 0,
      finickyHiddenCount: 0,
      editedCount: 0,
      distinctFinickyDays60d: 0,
      last5OutputIds: [],
      lastSeenAt: null,
      topChips: {},
    }) as LearnedTasteEvidence,
    override: (r.override === 'confirmed' || r.override === 'rejected' ? r.override : 'none') as TasteOverride,
    overrideAt: r.overrideAt ? r.overrideAt.toISOString() : null,
  }));
}

export async function loadRecentExamplesForGenerate(input: {
  householdId: string;
  userId: string;
  scenarioIds: string[];
  limitPerKind?: number;
}): Promise<{ kept: RecentExampleLook[]; hidden: RecentExampleLook[] }> {
  const limit = input.limitPerKind ?? 3;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const data = await withTenantContext(input.householdId, input.userId, async (tx) => {
    const recentOutfits = await tx
      .select()
      .from(outfits)
      .where(
        and(
          eq(outfits.householdId, input.householdId),
          eq(outfits.userId, input.userId),
          eq(outfits.isRetired, false),
          gte(outfits.updatedAt, since),
          ...(input.scenarioIds.length ? [inArray(outfits.scenarioId, input.scenarioIds)] : []),
        ),
      )
      .orderBy(desc(outfits.updatedAt))
      .limit(80);
    if (!recentOutfits.length) return { recentOutfits: [], edges: [], itemRows: [] };

    const outfitIds = recentOutfits.map((o) => o.id);
    const edges = await tx.select().from(outfitItems).where(inArray(outfitItems.outfitId, outfitIds));
    const itemIds = [...new Set(edges.map((e) => e.itemId))];
    const itemRows = itemIds.length
      ? await tx.select({ id: items.id, name: items.name, shortName: items.shortName }).from(items).where(inArray(items.id, itemIds))
      : [];
    return { recentOutfits, edges, itemRows };
  });

  const nameById = new Map(data.itemRows.map((i) => [i.id, i.shortName || i.name]));
  const itemsByOutfit = new Map<string, string[]>();
  for (const e of data.edges) {
    const list = itemsByOutfit.get(e.outfitId) ?? [];
    list.push(nameById.get(e.itemId) ?? e.itemId);
    itemsByOutfit.set(e.outfitId, list);
  }

  const kept: RecentExampleLook[] = [];
  const hidden: RecentExampleLook[] = [];

  for (const o of data.recentOutfits) {
    const label = (itemsByOutfit.get(o.id) ?? []).join(' + ');
    if (!label) continue;
    if (o.isLocked && !o.isRejected && kept.length < limit) {
      kept.push({ outfitId: o.id, label });
    } else if (o.isRejected && hidden.length < limit) {
      // Never include finicky hides as "hid lately" examples.
      const learnable = classifyHideLearnable({
        reasons: o.rejectionReasons,
        rejectReason: o.rejectReason,
        note: o.notes,
      });
      if (learnable === 'full') {
        const reasonText = [
          ...(o.rejectionReasons ?? []).filter((r) => r && r !== 'Other'),
          o.rejectReason?.trim() || '',
          o.notes?.trim() || '',
        ]
          .filter(Boolean)
          .join('; ');
        hidden.push({ outfitId: o.id, label, reason: reasonText || 'reason provided' });
      }
    }
    if (kept.length >= limit && hidden.length >= limit) break;
  }

  return { kept, hidden };
}

export async function loadTasteContextForGenerate(input: {
  householdId: string;
  userId: string;
  scenarioIds: string[];
}): Promise<{
  allLines: LearnedTasteLine[];
  promptLines: string[];
  recentKept: string[];
  recentHidden: string[];
}> {
  const [allLines, examples] = await Promise.all([
    loadTasteLinesForUser(input.householdId, input.userId),
    loadRecentExamplesForGenerate({
      householdId: input.householdId,
      userId: input.userId,
      scenarioIds: input.scenarioIds,
    }),
  ]);
  const topLines = selectTasteLinesForPrompt(allLines, 8);
  return {
    allLines,
    promptLines: topLines.map((l) => `${l.direction === '+' ? 'Prefer' : 'Avoid'}: ${l.statement}${l.lowConfidence ? ' [low confidence]' : ''}`),
    recentKept: examples.kept.map((e) => e.label),
    recentHidden: examples.hidden.map((e) => `${e.label}${e.reason ? ` (${e.reason})` : ''}`),
  };
}

/** Pure SQL + code rebuild of learned_taste for one user (no LLM). */
export async function rebuildUserTasteInDb(
  householdId: string,
  userId: string,
): Promise<{ linesCount: number; activeCount: number; contradictionsQueued: number }> {
  const since = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000);

  const data = await withTenantContext(householdId, userId, async (tx) => {
    const [itemRows, scRows, outfitRows, edgeRows, outputRows, fbRows, existingRows, policyRows] =
      await Promise.all([
        tx.select().from(items).where(eq(items.householdId, householdId)),
        tx.select().from(scenarios).where(eq(scenarios.householdId, householdId)),
        tx
          .select()
          .from(outfits)
          .where(and(eq(outfits.householdId, householdId), eq(outfits.userId, userId), eq(outfits.isRetired, false))),
        tx.select().from(outfitItems),
        tx
          .select()
          .from(aiOutputs)
          .where(
            and(
              eq(aiOutputs.householdId, householdId),
              eq(aiOutputs.userId, userId),
              eq(aiOutputs.kind, 'look'),
              gte(aiOutputs.createdAt, since),
            ),
          ),
        tx
          .select()
          .from(feedbackEvents)
          .where(
            and(
              eq(feedbackEvents.householdId, householdId),
              eq(feedbackEvents.userId, userId),
              gte(feedbackEvents.createdAt, since),
            ),
          ),
        tx
          .select()
          .from(learnedTaste)
          .where(and(eq(learnedTaste.householdId, householdId), eq(learnedTaste.userId, userId))),
        tx
          .select()
          .from(policies)
          .where(and(eq(policies.householdId, householdId), eq(policies.userId, userId), eq(policies.status, 'active'))),
      ]);
    return { itemRows, scRows, outfitRows, edgeRows, outputRows, fbRows, existingRows, policyRows };
  });

  const itemMap = new Map<string, TasteItemInput>(
    data.itemRows.map((i) => [
      i.id,
      {
        id: i.id,
        name: i.name,
        shortName: i.shortName,
        category: i.category,
        layer: i.layer,
        color: i.color,
        notes: i.notes,
        styleTags: (i.styleTags as Partial<ItemStyleTags> | null) ?? null,
      },
    ]),
  );
  const scById = new Map(data.scRows.map((s) => [s.id, s]));
  const outfitById = new Map(data.outfitRows.map((o) => [o.id, o]));
  const edgesByOutfit = new Map<string, { itemId: string; role: string }[]>();
  for (const e of data.edgeRows) {
    if (!outfitById.has(e.outfitId)) continue;
    const list = edgesByOutfit.get(e.outfitId) ?? [];
    list.push({ itemId: e.itemId, role: e.role });
    edgesByOutfit.set(e.outfitId, list);
  }
  const outputById = new Map(data.outputRows.map((o) => [o.id, o]));

  const events: TasteGradeEvent[] = [];
  const seenOutfitIds = new Set<string>();

  for (const fb of data.fbRows) {
    const out = outputById.get(fb.outputId);
    if (!out || !out.outfitId) continue;
    const outfit = outfitById.get(out.outfitId);
    const lookItems = edgesByOutfit.get(out.outfitId) ?? [];
    if (!lookItems.length) continue;
    seenOutfitIds.add(out.outfitId);

    const sc = outfit ? scById.get(outfit.scenarioId) : undefined;
    if (fb.event === 'saved' || fb.event === 'liked' || fb.event === 'cleared' || fb.event === 'edited') {
      const nv = (fb.newValue ?? {}) as { removedItemIds?: string[]; addedItemIds?: string[] };
      events.push({
        outputId: out.id,
        outfitId: out.outfitId,
        event: fb.event,
        createdAt: fb.createdAt,
        scenarioSlug: sc?.slug ?? null,
        weather: out.weather ?? null,
        items: lookItems,
        removedItemIds: nv.removedItemIds,
        addedItemIds: nv.addedItemIds,
      });
    } else if (fb.event === 'rejected') {
      const nv = (fb.newValue ?? {}) as { rejectReason?: string; note?: string };
      const reasons = fb.reasons?.length ? fb.reasons : outfit?.rejectionReasons ?? [];
      const rejectReason = nv.rejectReason ?? outfit?.rejectReason ?? '';
      const note = nv.note ?? outfit?.notes ?? '';
      const learnable =
        fb.learnable === 'full' || fb.learnable === 'finicky'
          ? fb.learnable
          : classifyHideLearnable({ reasons, rejectReason, note });
      events.push({
        outputId: out.id,
        outfitId: out.outfitId,
        event: 'rejected',
        createdAt: fb.createdAt,
        scenarioSlug: sc?.slug ?? null,
        weather: out.weather ?? null,
        reasons,
        rejectReason,
        note,
        learnable,
        items: lookItems,
      });
      const combinedNote = [rejectReason, note].filter(Boolean).join('; ').trim();
      if (combinedNote) {
        const resolvedItems = lookItems
          .map((e) => itemMap.get(e.itemId))
          .filter((x): x is TasteItemInput => Boolean(x));
        const extractedNotes = await extractNoteFeatures(combinedNote, resolvedItems);
        for (const nf of extractedNotes) {
          events.push({
            outputId: `note:${out.id}:${nf.featureKey}`,
            outfitId: out.outfitId,
            event: 'note',
            createdAt: fb.createdAt,
            scenarioSlug: sc?.slug ?? null,
            weather: out.weather ?? null,
            items: lookItems,
            extraFeatures: [nf.featureKey],
            weightOverride: nf.direction === '+' ? 2 : -2,
          });
        }
      }
    }
  }

  // Also include manual / imported kept or hidden outfits that have no feedback event.
  for (const o of data.outfitRows) {
    if (seenOutfitIds.has(o.id)) continue;
    const lookItems = edgesByOutfit.get(o.id) ?? [];
    if (!lookItems.length) continue;
    const sc = scById.get(o.scenarioId);
    if (o.isLocked && !o.isRejected) {
      events.push({
        outputId: `manual:${o.id}`,
        outfitId: o.id,
        event: 'saved',
        createdAt: o.updatedAt,
        scenarioSlug: sc?.slug ?? null,
        items: lookItems,
      });
    } else if (o.isRejected) {
      const learnable = classifyHideLearnable({
        reasons: o.rejectionReasons,
        rejectReason: o.rejectReason,
        note: o.notes,
      });
      events.push({
        outputId: `manual:${o.id}`,
        outfitId: o.id,
        event: 'rejected',
        createdAt: o.updatedAt,
        scenarioSlug: sc?.slug ?? null,
        reasons: o.rejectionReasons,
        rejectReason: o.rejectReason,
        note: o.notes,
        learnable,
        items: lookItems,
      });
    }
  }

  const existingOverrides = new Map<string, { override: TasteOverride; overrideAt: string | null }>();
  const existingStatuses = new Map<string, TasteStatus>();
  for (const r of data.existingRows) {
    existingOverrides.set(r.featureKey, {
      override: (r.override === 'confirmed' || r.override === 'rejected' ? r.override : 'none') as TasteOverride,
      overrideAt: r.overrideAt ? r.overrideAt.toISOString() : null,
    });
    existingStatuses.set(
      r.featureKey,
      (r.status === 'fading' || r.status === 'expired' ? r.status : 'active') as TasteStatus,
    );
  }

  const lines = rebuildLearnedTaste(events, {
    itemMap,
    existingOverrides,
    existingStatuses,
  });

  const contradictions = detectPolicyContradictions(
    lines,
    data.policyRows.map((p) => ({
      id: p.id,
      statement: p.statement,
      kind: p.kind,
      scope: p.scope,
    })),
  );

  let contradictionsQueued = 0;
  await withTenantContext(householdId, userId, async (tx) => {
    for (const l of lines) {
      await tx
        .insert(learnedTaste)
        .values({
          householdId,
          userId,
          featureKey: l.featureKey,
          statement: l.statement,
          direction: l.direction,
          alpha: l.alpha,
          beta: l.beta,
          nEff: l.nEff,
          confidence: l.confidence,
          lowConfidence: l.lowConfidence,
          status: l.status,
          evidence: l.evidence,
          override: l.override,
          overrideAt: l.overrideAt ? new Date(l.overrideAt) : null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [learnedTaste.householdId, learnedTaste.userId, learnedTaste.featureKey],
          set: {
            statement: l.statement,
            direction: l.direction,
            alpha: l.alpha,
            beta: l.beta,
            nEff: l.nEff,
            confidence: l.confidence,
            lowConfidence: l.lowConfidence,
            status: l.status,
            evidence: l.evidence,
            override: l.override,
            overrideAt: l.overrideAt ? new Date(l.overrideAt) : null,
            updatedAt: new Date(),
          },
        });
    }

    if (contradictions.length > 0) {
      const c = contradictions[0];
      const existingQ = await tx
        .select({ id: activityLog.id })
        .from(activityLog)
        .where(
          and(
            eq(activityLog.householdId, householdId),
            eq(activityLog.userId, userId),
            eq(activityLog.kind, 'question'),
            eq(activityLog.status, 'open'),
          ),
        );
      const alreadyAsked = existingQ.length > 0;
      if (!alreadyAsked) {
        await tx.insert(activityLog).values({
          householdId,
          userId,
          kind: 'question',
          status: 'open',
          title: 'Stated rule vs recent taste',
          body: `You said "${c.policyStatement}", but lately your grades show: ${c.tasteStatement}. Keep the rule, change it, or remove it?`,
          payload: { source: 'taste_contradiction', featureKey: c.featureKey, policyId: c.policyId },
        });
        contradictionsQueued = 1;
      }
    }
  });

  return {
    linesCount: lines.length,
    activeCount: lines.filter((l) => l.status === 'active').length,
    contradictionsQueued,
  };
}

/** Ensures an item has deterministic style tags when created/updated. */
export function buildDefaultStyleTagsForItem(item: TasteItemInput): ItemStyleTags {
  return inferStyleTagsFallback(item);
}
