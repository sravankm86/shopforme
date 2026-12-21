// Versioned prompt registry so canary rollouts (job_rollout_configs) actually execute
// different prompt code for candidate vs active prompt_version.
import {
  CandidateOutfitsSchema,
  CandidateOutfitsSchemaV2,
  DiscoveryPicksSchema,
  DiscoveryPicksSchemaV2,
  EasyIntakeSchema,
  EasyIntakeSchemaV2,
  WatchlistJudgmentSchema,
  WatchlistJudgmentSchemaV2,
  decodeOutfitsV2,
  discoveryPromptV2,
  discoveryPromptsV1,
  intakePromptV1,
  intakePromptV2,
  normalizeIntake,
  outfitPromptV1,
  outfitPromptV2,
  watchlistPromptV1,
  watchlistPromptV2,
  type DiscoveryInput,
  type IntakeInput,
  type OutfitContextInput,
  type WatchlistInput,
} from './prompts.ts';

export function buildIntakePromptByVersion(version: string, input: IntakeInput) {
  if (version === 'intake-v1') {
    const p = intakePromptV1(input);
    return {
      version: 'intake-v1',
      schema: EasyIntakeSchema,
      system: p.system,
      prompt: p.prompt,
      normalize: (o: unknown) => o as ReturnType<typeof normalizeIntake>,
    };
  }
  const p = intakePromptV2(input);
  return {
    version,
    schema: EasyIntakeSchemaV2,
    system: p.system,
    prompt: p.prompt,
    normalize: normalizeIntake,
  };
}

export function buildOutfitPromptByVersion(
  version: string,
  input: OutfitContextInput,
  opts: { perScenario?: number } = {},
) {
  if (version === 'outfits-v1') {
    const p = outfitPromptV1(input);
    return {
      version: 'outfits-v1',
      schema: CandidateOutfitsSchema,
      system: p.system,
      prompt: p.prompt,
      requested: p.ctx.targetScenarios.length,
      decode: (raw: { outfits: { scenarioId: string; name: string; items: { itemId: string; role: 'base' | 'warm' }[] }[] }) =>
        raw.outfits,
    };
  }
  const p = outfitPromptV2(input, opts);
  return {
    version,
    schema: CandidateOutfitsSchemaV2,
    system: p.system,
    prompt: p.prompt,
    requested: p.requested,
    decode: (raw: Parameters<typeof decodeOutfitsV2>[0]) => decodeOutfitsV2(raw, p),
  };
}

export function buildWatchlistPromptByVersion(version: string, input: WatchlistInput) {
  if (version === 'watchlist-v1') {
    const p = watchlistPromptV1(input);
    return {
      version: 'watchlist-v1',
      schema: WatchlistJudgmentSchema,
      system: p.system,
      prompt: p.prompt,
      alwaysReturnTwoLooks: false,
      alias: new Map<string, string>(),
      scAlias: new Map<string, string>(),
    };
  }
  const p = watchlistPromptV2(input);
  // watchlist-v2 kept looks only on Buy; watchlist-v3 always returns 2 looks for Buy & No buy.
  const alwaysReturnTwoLooks = version !== 'watchlist-v2';
  const system = alwaysReturnTwoLooks
    ? p.system
    : p.system.replace(
        'Looks: always return exactly 2 best looks, Buy or No buy.',
        'Looks: only when Buy (return [] when No buy).',
      );
  return {
    version,
    schema: WatchlistJudgmentSchemaV2,
    system,
    prompt: p.prompt,
    alwaysReturnTwoLooks,
    alias: p.alias,
    scAlias: p.scAlias,
  };
}

export function buildDiscoveryPromptByVersion(
  version: string,
  input: DiscoveryInput & { audience?: string; sizes?: string },
) {
  if (version === 'discovery-v1') {
    const p = discoveryPromptsV1(input);
    return {
      version: 'discovery-v1',
      schema: DiscoveryPicksSchema,
      prompt: p.searchPrompt,
      structureSystem: p.structureSystem,
    };
  }
  return {
    version,
    schema: DiscoveryPicksSchemaV2,
    prompt: discoveryPromptV2(input),
    structureSystem:
      'Convert these shopping research notes into JSON picks. Copy product URLs exactly as written; use null when none is given.',
  };
}
