// Feature implementations under test. v1 = behaviour shipped on main before evals.
import { generateGroundedText, generateJson, emptyUsage, addUsage, type GeminiUsage, type Thinking } from '../src/lib/ai/gemini.ts';
import { resolveRedirect, verifyProductLink } from '../src/lib/ai/links.ts';
import {
  DiscoveryPicksSchemaV2, discoveryPromptV2, codeOnly,
  CandidateOutfitsSchemaV2, EasyIntakeSchemaV2, WatchlistJudgmentSchemaV2, decodeOutfitsV2, intakePromptV2, normalizeIntake, outfitPromptV2, watchlistPromptV2,
  CandidateOutfitsSchema, DiscoveryPicksSchema, EasyIntakeSchema, WatchlistJudgmentSchema,
  discoveryPromptsV1, intakePromptV1, outfitPromptV1, watchlistPromptV1,
  type CandidateOutfits, type DiscoveryInput, type IntakeInput, type OutfitContextInput, type WatchlistInput,
} from '../src/lib/ai/prompts.ts';
import { preflightCandidates, type GuardItem, type GuardOutfit } from '../src/lib/validation.ts';

export interface RunCfg { model: string; thinking?: Thinking; model2?: string }
export interface Metered { usage: GeminiUsage; costUsd: number; calls: number }

const meter = (): Metered => ({ usage: emptyUsage(), costUsd: 0, calls: 0 });
const add = (m: Metered, r: { usage: GeminiUsage; costUsd: number }) => {
  m.usage = addUsage(m.usage, r.usage);
  m.costUsd += r.costUsd;
  m.calls += 1;
};

export const intakeVariants = {
  async v1(input: IntakeInput, cfg: RunCfg) {
    const m = meter();
    const p = intakePromptV1(input);
    const r = await generateJson({ model: cfg.model, thinking: cfg.thinking, schema: EasyIntakeSchema, ...p });
    add(m, r);
    return { object: r.object, meter: m };
  },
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
  async v1(input: OutfitContextInput, cfg: RunCfg): Promise<OutfitRun> {
    const m = meter();
    const p = outfitPromptV1(input);
    const slugById = new Map(input.scenarios.map((s) => [s.id, s.slug]));
    const first = await generateJson({ model: cfg.model, thinking: cfg.thinking, schema: CandidateOutfitsSchema, system: p.system, prompt: p.prompt });
    add(m, first);
    const firstGate = preflightCandidates(input.guardItems, input.guardOutfits, toGuard(first.object.outfits, slugById), p.ctx.caps);
    let gate = firstGate;
    let meta = first.object.outfits;
    let repaired = false;
    if (gate.rejected.length > 0 && gate.accepted.length < 3) {
      repaired = true;
      const rep = await generateJson({ model: cfg.model, thinking: cfg.thinking, schema: CandidateOutfitsSchema, system: p.system, prompt: p.repairPrompt(gate.rejected) });
      add(m, rep);
      meta = [...gate.accepted.map((a) => meta[a.index]), ...rep.object.outfits];
      gate = preflightCandidates(input.guardItems, input.guardOutfits, toGuard(meta, slugById), p.ctx.caps);
    }
    return {
      firstPass: first.object.outfits,
      firstGate,
      repaired,
      accepted: gate.accepted.map((a) => ({ scenarioId: a.outfit.scenarioId, name: meta[a.index]?.name ?? '', items: a.outfit.items })),
      finalRejected: gate.rejected,
      meter: m,
    };
  },
  async v2(input: OutfitContextInput, cfg: RunCfg): Promise<OutfitRun> {
    const m = meter();
    const p = outfitPromptV2(input, { perScenario: input.targetScenarioId ? 5 : 3 });
    const slugById = new Map(input.scenarios.map((s) => [s.id, s.slug]));
    const first = await generateJson({ model: cfg.model, thinking: cfg.thinking, schema: CandidateOutfitsSchemaV2, system: p.system, prompt: p.prompt });
    add(m, first);
    const decoded = decodeOutfitsV2(first.object, p);
    const gate = preflightCandidates(input.guardItems, input.guardOutfits, toGuard(decoded as CandidateOutfits['outfits'], slugById), outfitPromptV1(input).ctx.caps);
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
      const empty = preflightCandidates(input.guardItems, input.guardOutfits, [], outfitPromptV1(input).ctx.caps);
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
    }), outfitPromptV1(input).ctx.caps);
    return {
      firstPass: kept, firstGate: gate, repaired: false,
      accepted: gate.accepted.map((a) => ({ scenarioId: a.outfit.scenarioId, name: kept[a.index].name, items: a.outfit.items })),
      finalRejected: gate.rejected, meter: m,
      anchorBlockedReason: p.anchorBlockedReason ?? null, droppedForMissingAnchor: decoded.length - kept.length,
    };
  },
};

export const watchlistVariants = {
  async v1(input: WatchlistInput, ctx: { guardItems: GuardItem[]; guardOutfits: GuardOutfit[]; caps: { overall: number; perScenario: Record<string, number>; exemptCategories: string[] }; slugById: Map<string, string> }, cfg: RunCfg) {
    const m = meter();
    const p = watchlistPromptV1(input);
    const r = await generateJson({ model: cfg.model, thinking: cfg.thinking, schema: WatchlistJudgmentSchema, ...p });
    add(m, r);
    const gate = preflightCandidates(
      ctx.guardItems, ctx.guardOutfits,
      r.object.tentativeOutfits.map((o) => ({ scenarioId: o.scenarioId, scenarioSlug: ctx.slugById.get(o.scenarioId), items: o.items })),
      ctx.caps, new Set([input.target.id]),
    );
    return { object: r.object, gate, meter: m };
  },
  async v2(input: WatchlistInput, ctx: { guardItems: GuardItem[]; guardOutfits: GuardOutfit[]; caps: { overall: number; perScenario: Record<string, number>; exemptCategories: string[] }; slugById: Map<string, string> }, cfg: RunCfg) {
    const m = meter();
    const p = watchlistPromptV2(input);
    const r = await generateJson({ model: cfg.model, thinking: cfg.thinking, temperature: 0, schema: WatchlistJudgmentSchemaV2, system: p.system, prompt: p.prompt });
    add(m, r);
    const looks = r.object.looks.slice(0, 2).map((l) => {
      const ids: { itemId: string; role: 'base' | 'warm' }[] = [l.top, l.bottom, l.setOrOnePiece, l.shoes].filter((c): c is string => !!c).map((c) => ({ itemId: p.alias.get(codeOnly(c)) ?? `unknown:${c}`, role: 'base' }));
      if (l.warmLayer) ids.push({ itemId: p.alias.get(codeOnly(l.warmLayer)) ?? `unknown:${l.warmLayer}`, role: 'warm' });
      return { scenarioId: p.scAlias.get(codeOnly(l.scenario)) ?? `unknown:${l.scenario}`, name: l.name, items: ids };
    });
    const gate = preflightCandidates(ctx.guardItems, ctx.guardOutfits,
      looks.map((o) => ({ scenarioId: o.scenarioId, scenarioSlug: ctx.slugById.get(o.scenarioId), items: o.items })),
      ctx.caps, new Set([input.target.id]));
    return { rawLooks: r.object.looks, object: { tentativeOutfits: looks }, gate, meter: m };
  },
};

export const discoveryVariants = {
  async v1(input: DiscoveryInput, cfg: RunCfg) {
    const m = meter();
    const p = discoveryPromptsV1(input);
    const s = await generateGroundedText({ model: cfg.model, prompt: p.searchPrompt, thinking: cfg.thinking });
    add(m, s);
    const st = await generateJson({ model: cfg.model2 ?? 'gemini-2.5-flash', schema: DiscoveryPicksSchema, system: p.structureSystem, prompt: s.text });
    add(m, st);
    return { picks: st.object.picks, sources: s.sources, searchText: s.text, meter: m };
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
