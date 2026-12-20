// Feature implementations under test. v1 = behaviour shipped on main before evals.
import { generateGroundedText, generateJson, emptyUsage, addUsage, type GeminiUsage, type Thinking } from '../src/lib/ai/gemini.ts';
import {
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
};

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
