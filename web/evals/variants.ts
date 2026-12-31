// Feature implementations under test, using the production prompt builders. Dec 31: the first versions (v1) and the
// buy judge are gone with their jobs; past results stay in results/.
import { generateJson, emptyUsage, addUsage, type GeminiUsage, type Thinking } from '../src/lib/ai/gemini.ts';
import { resolveRedirect, verifyProductLink } from '../src/lib/ai/links.ts';
import {
  DiscoveryPicksSchemaV2, discoveryPromptV2,
  CandidateOutfitsSchemaV2, EasyIntakeSchemaV2, decodeOutfitsV2, intakePromptV2, normalizeIntake, outfitPromptV2, outfitContext,
  type CandidateOutfits, type DiscoveryInput, type IntakeInput, type OutfitContextInput,
} from '../src/lib/ai/prompts.ts';
import { preflightCandidates, type GuardOutfit } from '../src/lib/validation.ts';

export interface RunCfg { model: string; thinking?: Thinking; model2?: string }
export interface Metered { usage: GeminiUsage; costUsd: number; calls: number }

const meter = (): Metered => ({ usage: emptyUsage(), costUsd: 0, calls: 0 });
const add = (m: Metered, r: { usage: GeminiUsage; costUsd: number }) => {
  m.usage = addUsage(m.usage, r.usage);
  m.costUsd += r.costUsd;
  m.calls += 1;
};

export const intakeVariants = {
  async v2(input: IntakeInput, cfg: RunCfg) {
    const m = meter();
    const p = intakePromptV2(input);
    const r = await generateJson({ model: cfg.model, thinking: cfg.thinking, temperature: 0, schema: EasyIntakeSchemaV2, ...p });
    add(m, r);
    return { object: normalizeIntake(r.object), meter: m };
  },
};

export interface OutfitInputs { weather?: 'Hot' | 'Cold' | null; anchorItemId?: string | null; count?: number; note?: string | null }

export interface OutfitRun {
  firstPass: CandidateOutfits['outfits'];
  firstGate: ReturnType<typeof preflightCandidates>;
  repaired: boolean;
  accepted: { scenarioId: string; name: string; items: { itemId: string; role: 'base' | 'warm' }[] }[];
  finalRejected: { index: number; reasons: string[] }[];
  meter: Metered;
}

function toGuard(list: CandidateOutfits['outfits'], slugById: Map<string, string>): GuardOutfit[] {
  return list.map((c) => ({ scenarioId: c.scenarioId, scenarioSlug: slugById.get(c.scenarioId), items: c.items }));
}

export const outfitVariants = {
  async v2(input: OutfitContextInput, cfg: RunCfg): Promise<OutfitRun> {
    const m = meter();
    const p = outfitPromptV2(input, { perScenario: input.targetScenarioId ? 5 : 3 });
    const slugById = new Map(input.scenarios.map((s) => [s.id, s.slug]));
    const first = await generateJson({ model: cfg.model, thinking: cfg.thinking, schema: CandidateOutfitsSchemaV2, system: p.system, prompt: p.prompt });
    add(m, first);
    const decoded = decodeOutfitsV2(first.object, p);
    const gate = preflightCandidates(input.guardItems, input.guardOutfits, toGuard(decoded as CandidateOutfits['outfits'], slugById), outfitContext(input).caps);
    return {
      firstPass: decoded as CandidateOutfits['outfits'], firstGate: gate, repaired: false,
      accepted: gate.accepted.map((a) => ({ scenarioId: a.outfit.scenarioId, name: decoded[a.index].name, items: a.outfit.items })),
      finalRejected: gate.rejected, meter: m,
    };
  },
  /** v3 = production (outfits-v3): explicit occasion, weather, optional anchor item, count and note. */
  async v3(input: OutfitContextInput, cfg: RunCfg, opts: OutfitInputs = {}): Promise<OutfitRun & { anchorBlockedReason: string | null; droppedForMissingAnchor: number }> {
    const m = meter();
    const p = outfitPromptV2(input, { perScenario: input.targetScenarioId ? 5 : 3, count: opts.count, weather: opts.weather ?? null, anchorItemId: opts.anchorItemId ?? null, note: opts.note ?? null });
    const slugById = new Map(input.scenarios.map((s) => [s.id, s.slug]));
    const bandById = new Map(input.scenarios.map((s) => [s.id, s.weatherBand]));
    if (!p.requested) {
      const empty = preflightCandidates(input.guardItems, input.guardOutfits, [], outfitContext(input).caps);
      return { firstPass: [], firstGate: empty, repaired: false, accepted: [], finalRejected: [], meter: m, anchorBlockedReason: p.anchorBlockedReason ?? null, droppedForMissingAnchor: 0 };
    }
    const first = await generateJson({ model: cfg.model, thinking: cfg.thinking, schema: CandidateOutfitsSchemaV2, system: p.system, prompt: p.prompt });
    add(m, first);
    const decoded = decodeOutfitsV2(first.object, p) as CandidateOutfits['outfits'];
    // Same as production: drop looks without the anchor, then gate with the requested weather band.
    const kept = opts.anchorItemId ? decoded.filter((c) => c.items.some((e) => e.itemId === opts.anchorItemId)) : decoded;
    const gate = preflightCandidates(input.guardItems, input.guardOutfits, kept.map((c) => {
      const band = opts.weather ?? bandById.get(c.scenarioId);
      return { scenarioId: c.scenarioId, scenarioSlug: slugById.get(c.scenarioId), weatherMode: band === 'Hot' || band === 'Cold' ? band : 'All', items: c.items } as GuardOutfit;
    }), outfitContext(input).caps);
    return {
      firstPass: kept, firstGate: gate, repaired: false,
      accepted: gate.accepted.map((a) => ({ scenarioId: a.outfit.scenarioId, name: kept[a.index].name, items: a.outfit.items })),
      finalRejected: gate.rejected, meter: m,
      anchorBlockedReason: p.anchorBlockedReason ?? null, droppedForMissingAnchor: decoded.length - kept.length,
    };
  },
};

export const discoveryVariantsV2 = {
  /** One grounded call returning JSON (Gemini 3+), then deterministic link resolution and checks; picks with bad links are dropped. */
  async v2(input: DiscoveryInput, cfg: RunCfg) {
    const m = meter();
    const r = await generateJson({ model: cfg.model, thinking: cfg.thinking, search: true, schema: DiscoveryPicksSchemaV2, prompt: discoveryPromptV2({ ...input, audience: 'a toddler boy', sizes: '4T clothes, toddler 11 shoes' }) });
    add(m, r);
    const picks = [];
    for (const p of r.object.picks.slice(0, 3)) {
      const resolved = p.productUrl ? await resolveRedirect(p.productUrl) : null;
      const check = await verifyProductLink(resolved, p.brandName, p.name);
      if (!['ok', 'unverifiable'].includes(check.verdict)) continue;
      picks.push({
        brandName: p.brandName, name: p.name, shortName: '', category: p.category, layer: p.layer, color: p.color,
        weatherMode: p.weatherMode, priceCents: p.price === null ? null : Math.round(p.price * 100), currency: p.currency || 'USD',
        productUrl: check.url, whyItFits: p.whyItFits, scenarioSlugs: [] as string[],
      });
    }
    return { picks, sources: [] as { uri: string; title: string }[], searchText: JSON.stringify(r.object).slice(0, 3000), meter: m, rawPicks: r.object.picks.length };
  },
};
