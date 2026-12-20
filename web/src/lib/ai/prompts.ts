// Pure prompt builders shared by the Inngest jobs and the eval harness.
// "v1" reproduces the prompts that shipped before the eval work (main @ b534eac).
import { z } from 'zod';
import type { GuardItem, GuardOutfit } from '../validation.ts';

export const CATEGORIES = [
  'Shirts', 'Sweaters', 'Pants', 'Shorts', 'Outerwear',
  'One-pieces', 'Sets', 'Shoes', 'Accessories',
] as const;
export const LAYERS = ['Base', 'Shoes', 'Dress Jacket', 'Warm'] as const;

export const CORE_STYLING_RULES_V1 = `You are a private family wardrobe stylist operating on structured Postgres IDs.
Hard rules (violations are rejected automatically):
1. Every outfit must reference ONLY valid item IDs from the provided eligible list.
2. Role mapping: 'base' = Base, Dress Jacket, or Shoes; 'warm' = Warm layer (required for Cold outfits; Insulation is retired).
3. Non-Home outfits MUST include Shoes in role 'base' plus at least one Base garment.
4. Never combine Hot-only and Cold-only pieces in role 'base'.
5. Every item used in a scenario MUST already be tagged for that scenario (or untagged only if allowed).
6. Never duplicate an existing live outfit or recreate any rejected composition.
7. Respect every active must/limit/preference policy and stay strictly within remaining repeat capacity.
8. Keep outfit names concise (3-6 words), practical, and grounded in the actual pieces.`;

// ── Easy Add ───────────────────────────────────────────────────────────────
export const EasyIntakeSchema = z.object({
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
export type EasyIntake = z.infer<typeof EasyIntakeSchema>;

export interface IntakeInput {
  stage: 'owned' | 'watchlist';
  rawInput: string;
  pageSnippet: string;
  scenarios: { slug: string; name: string }[];
}

export function intakePromptV1(input: IntakeInput) {
  return {
    system:
      'Extract exact garment facts from the provided product note or URL snippet. ' +
      'Never invent unconfirmed size, price, or colorway; leave unknown strings empty. ' +
      'Use shortName of 2-4 concise words (e.g. "Navy Linen Shirt"). ' +
      'If an essential field (like size for owned items or unclear item type) is missing, explain briefly in needsClarification.',
    prompt: [
      `Stage: ${input.stage}`,
      `Active scenario slugs: ${input.scenarios.map((s) => `${s.slug} (${s.name})`).join(', ')}`,
      `Raw user input: ${input.rawInput}`,
      input.pageSnippet ? `Fetched page metadata: ${input.pageSnippet}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

// ── Build outfits ──────────────────────────────────────────────────────────
export const CandidateOutfitsSchema = z.object({
  outfits: z.array(
    z.object({
      scenarioId: z.string(),
      name: z.string().min(2).max(90),
      items: z.array(z.object({ itemId: z.string(), role: z.enum(['base', 'warm']) })).min(1),
      rationale: z.string().max(240).optional(),
    }),
  ),
});
export type CandidateOutfits = z.infer<typeof CandidateOutfitsSchema>;

export interface StyleScenario {
  id: string;
  name: string;
  slug: string;
  weatherBand: string;
  brief: string;
  targetOutfits: number;
  repeatCap: number;
  isActive: boolean;
}

export interface OutfitContextInput {
  guardItems: GuardItem[];
  shortNameById: Map<string, string>;
  guardOutfits: GuardOutfit[];
  scenarios: StyleScenario[];
  targetScenarioId?: string | null;
  repeatCapOverall: number;
  repeatExemptCats: string[];
  policies: { kind: string; statement: string }[];
}

export function outfitContext(input: OutfitContextInput) {
  const targetScenarios = input.scenarios.filter(
    (s) => s.isActive && (!input.targetScenarioId || s.id === input.targetScenarioId),
  );
  const ownedEligible = input.guardItems.filter(
    (i) => i.stage === 'owned' && !i.isRejected && (i.status === '' || i.status === 'Kept'),
  );
  const stageById = new Map(input.guardItems.map((i) => [i.id, i.stage]));
  const liveUsage = new Map<string, number>();
  const liveCountByScenario = new Map<string, number>();
  for (const o of input.guardOutfits) {
    if (o.isRejected || o.isRetired) continue;
    if (o.items.some((e) => stageById.get(e.itemId) === 'watchlist')) continue;
    liveCountByScenario.set(o.scenarioId, (liveCountByScenario.get(o.scenarioId) ?? 0) + 1);
    for (const id of new Set(o.items.map((e) => e.itemId))) liveUsage.set(id, (liveUsage.get(id) ?? 0) + 1);
  }
  const caps = {
    overall: input.repeatCapOverall,
    perScenario: Object.fromEntries(input.scenarios.map((s) => [s.id, s.repeatCap])),
    exemptCategories: input.repeatExemptCats,
  };
  const exemptSet = new Set(caps.exemptCategories.map((c) => c.toLowerCase()));
  return { targetScenarios, ownedEligible, liveUsage, liveCountByScenario, caps, exemptSet };
}

export function outfitPromptV1(input: OutfitContextInput) {
  const c = outfitContext(input);
  const scenarioSummary = c.targetScenarios.map((s) => ({
    id: s.id,
    name: s.name,
    slug: s.slug,
    weatherBand: s.weatherBand,
    brief: s.brief,
    currentLive: c.liveCountByScenario.get(s.id) ?? 0,
    targetOutfits: s.targetOutfits,
    repeatCap: s.repeatCap,
  }));
  const itemCatalog = c.ownedEligible
    .filter((i) => c.exemptSet.has(i.category.toLowerCase()) || (c.liveUsage.get(i.id) ?? 0) < c.caps.overall)
    .map((i) => ({
      id: i.id,
      name: input.shortNameById.get(i.id) || i.name,
      brand: i.brandName,
      category: i.category,
      layer: i.layer,
      color: i.color,
      weather: i.weatherMode,
      scenarios: i.scenarioIds,
      remainingCap: c.exemptSet.has(i.category.toLowerCase())
        ? 'exempt'
        : Math.max(0, c.caps.overall - (c.liveUsage.get(i.id) ?? 0)),
    }));
  const policyText = input.policies.slice(0, 40).map((p) => `[${p.kind}] ${p.statement}`).join('\n');
  return {
    ctx: c,
    scenarioSummary,
    itemCatalog,
    system: CORE_STYLING_RULES_V1,
    prompt: [
      `Propose up to 5 high-taste new outfits that fill gaps toward scenario targets.`,
      `Scenarios:\n${JSON.stringify(scenarioSummary)}`,
      `Active policies:\n${policyText || 'None'}`,
      `Eligible owned items with remaining repeat capacity:\n${JSON.stringify(itemCatalog)}`,
    ].join('\n\n'),
    repairPrompt: (rejected: unknown) =>
      [
        `Some proposed outfits failed deterministic validation. Return up to 4 strictly valid replacement outfits.`,
        `Rejection diagnostics:\n${JSON.stringify(rejected)}`,
        `Scenarios:\n${JSON.stringify(scenarioSummary)}`,
        `Eligible owned items:\n${JSON.stringify(itemCatalog)}`,
      ].join('\n\n'),
  };
}

// ── Judge watchlist ────────────────────────────────────────────────────────
export const WatchlistJudgmentSchema = z.object({
  recommendation: z.enum(['Buy', 'No buy']),
  valueSummary: z.string().min(10).max(600),
  tentativeOutfits: z
    .array(
      z.object({
        scenarioId: z.string(),
        name: z.string().min(2).max(90),
        items: z.array(z.object({ itemId: z.string(), role: z.enum(['base', 'warm']) })).min(2),
      }),
    )
    .max(2)
    .default([]),
});
export type WatchlistJudgment = z.infer<typeof WatchlistJudgmentSchema>;

export interface WatchlistInput {
  target: {
    id: string; brandName: string; name: string; category: string; layer: string; color: string;
    priceCents: number | null; currency: string; weatherMode: string; scenarioIds: string[];
  };
  owned: { id: string; name: string; category: string; layer: string; color: string; weather: string; scenarios: string[] }[];
  openGaps: string[];
  policies: { kind: string; statement: string }[];
  scenarios: { id: string; name: string; slug: string }[];
}

export function watchlistPromptV1(input: WatchlistInput) {
  const t = input.target;
  return {
    system:
      `${CORE_STYLING_RULES_V1}\nEvaluate whether this watchlist item adds real outfit value without duplicating owned pieces. ` +
      `Format valueSummary starting with "Value: " in 2 concise sentences. ` +
      `Include up to 2 tentative outfits featuring the watchlist item (${t.id}) paired with owned items.`,
    prompt: [
      `Watchlist item: ${JSON.stringify({
        id: t.id, brand: t.brandName, name: t.name, category: t.category, layer: t.layer, color: t.color,
        priceCents: t.priceCents, currency: t.currency, weather: t.weatherMode, scenarios: t.scenarioIds,
      })}`,
      `Open shopping gaps: ${JSON.stringify(input.openGaps)}`,
      `Active policies: ${input.policies.slice(0, 30).map((p) => `[${p.kind}] ${p.statement}`).join('\n')}`,
      `Active scenarios: ${JSON.stringify(input.scenarios)}`,
      `Owned items: ${JSON.stringify(input.owned.slice(0, 120))}`,
    ].join('\n\n'),
  };
}

// ── Discover shopping ──────────────────────────────────────────────────────
export const DiscoveryPicksSchema = z.object({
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
export type DiscoveryPicks = z.infer<typeof DiscoveryPicksSchema>;

export interface DiscoveryInput {
  gaps: { problem: string; solution?: string; category?: string | null; layer?: string | null; weatherBand?: string | null }[];
  brands: unknown[];
  budgetRules: unknown[];
  scenarioSlugs: string[];
}

export function discoveryPromptsV1(input: DiscoveryInput) {
  return {
    searchPrompt: [
      'Search for 3 real, currently available garment products that directly solve these wardrobe gaps.',
      `Wardrobe gaps: ${JSON.stringify(input.gaps.length ? input.gaps : [{ problem: 'Versatile everyday staples' }])}`,
      `Preferred brands: ${JSON.stringify(input.brands)}`,
      `Budget rules: ${JSON.stringify(input.budgetRules)}`,
      `Active scenario slugs: ${input.scenarioSlugs.join(', ')}`,
      'For each pick provide: Brand, Exact Product Name, Color, Price, Direct Product URL, Category, Layer, and 1-2 sentences explaining why it solves the gap.',
    ].join('\n\n'),
    structureSystem:
      'Convert the grounded shopping research notes into structured JSON picks. Keep only products with real brand and product names; never fabricate URLs.',
  };
}
