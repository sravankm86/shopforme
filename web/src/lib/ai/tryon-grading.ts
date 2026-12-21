// REMOVE WITH TRYON_BLIND_GRADING
// Pure helpers for temporary blind try-on model grading (no DB / Next imports).

export const GRADING_LABELS = ['A', 'B', 'C', 'D'] as const;
export type GradingLabel = (typeof GRADING_LABELS)[number];
export type GradeChoice = 'Match' | 'Close' | 'Off';
export type TryonModelKey = 'nb3' | 'muse' | 'gpt';
export type TryonGradePair = [TryonModelKey, TryonModelKey];
export type GradingLayer = 'Base' | 'Warm';
export type TryonExecutionMode = 'classic' | 'grading';

export const VALID_MODEL_KEYS: readonly TryonModelKey[] = ['nb3', 'muse', 'gpt'];
export const DEFAULT_TRYON_GRADE_PAIR: TryonGradePair = ['gpt', 'muse'];

export const MODEL_DISPLAY_LABELS: Record<TryonModelKey, string> = {
  gpt: 'GPT Image 2.6',
  muse: 'Muse Image 2',
  nb3: 'Nano Banana 3',
};

export interface StoredGradingCandidate {
  label: GradingLabel;
  outputId: string | null;
  mediaAssetId: string | null;
  runId: string | null;
  modelKey: TryonModelKey;
  layer?: GradingLayer; // absent on historical single-layer comparison sets
  compositionDigest?: string;
  grade?: CandidateGradeInput;
  failed?: boolean;
  error?: string | null;
}

export interface StoredGradingSet {
  id: string;
  outfitId: string;
  status: string;
  candidates: StoredGradingCandidate[];
  winnerMediaAssetId?: string | null;
  createdAt: string | Date;
  gradedAt?: string | Date | null;
}

/** Strict blind client shape: NEVER contains modelKey, model name, runId, costUsd, or latencyMs. */
export interface ClientGradingCandidate {
  label: GradingLabel;
  mediaAssetId: string | null;
  imageUrl: string | null;
  layer?: GradingLayer;
  failed: boolean;
}

export interface ClientGradingSet {
  id: string;
  outfitId: string;
  status: string;
  createdAt: string;
  candidates: ClientGradingCandidate[];
}

export interface CandidateGradeInput {
  label: GradingLabel;
  face: GradeChoice;
  clothes: GradeChoice;
  overall: number;
  note?: string;
  chosen: boolean;
}

export interface GradingSummaryModelStats {
  modelKey: TryonModelKey;
  modelName: string;
  setsGraded: number;
  imagesGraded: number;
  faceMatchRate: number;
  clothesMatchRate: number;
  avgOverall: number;
  pickedAsBestRate: number;
  failedGenerations: number;
  avgCostPerImage: number;
  avgSecondsPerImage: number;
}

export interface GradingSummaryNote {
  setId: string;
  outfitId: string;
  label: string;
  modelKey: TryonModelKey;
  modelName: string;
  mediaAssetId: string | null;
  imageUrl: string | null;
  face: string;
  clothes: string;
  overall: number;
  chosen: boolean;
  note: string;
  gradedAt: string;
}

export interface PairGradingSummary {
  pair: string;
  pairKeys: TryonGradePair;
  title: string;
  totalOutfitsGraded: number;
  totalImagesGraded: number;
  models: GradingSummaryModelStats[];
  notes: GradingSummaryNote[];
}

export interface TryonGradingSummary {
  totalOutfitsGraded: number;
  totalImagesGraded: number;
  models: GradingSummaryModelStats[];
  notes: GradingSummaryNote[];
  current: PairGradingSummary;
  earlier: PairGradingSummary[];
}

export function isTryonGradingKillSwitchOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TRYON_BLIND_GRADING === '1';
}

export function providerForModelKey(key: TryonModelKey): 'gemini' | 'meta' | 'openai' {
  if (key === 'gpt') return 'openai';
  if (key === 'muse') return 'meta';
  return 'gemini';
}

export function getTryonGradePair(env: NodeJS.ProcessEnv = process.env): TryonGradePair {
  const raw = env.TRYON_GRADE_PAIR?.trim();
  if (!raw) return [...DEFAULT_TRYON_GRADE_PAIR];
  const parts = raw
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter((p): p is TryonModelKey => (VALID_MODEL_KEYS as readonly string[]).includes(p));
  if (parts.length === 2 && parts[0] !== parts[1]) {
    return [parts[0], parts[1]];
  }
  return [...DEFAULT_TRYON_GRADE_PAIR];
}

function hasKeyForModel(key: TryonModelKey, env: NodeJS.ProcessEnv): boolean {
  if (key === 'muse') return Boolean(env.META_MODEL_API_KEY?.trim());
  if (key === 'gpt') return Boolean(env.OPENAI_API_KEY?.trim());
  return Boolean(env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() || env.GEMINI_API_KEY?.trim());
}

/**
 * Dec 21: Sravan locked try-on to Muse Image 2 after the blind tests (Muse beat Nano Banana 3
 * and GPT Image 2.6 in every graded pair). New try-on grading sets are off even while
 * TRYON_BLIND_GRADING=1 keeps Admin showing the earlier grades. Set TRYON_GRADING_RESTART=1
 * to run a new try-on test.
 */
export function isTryonGradingRestarted(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TRYON_GRADING_RESTART === '1';
}

export function isTryonGradingAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!isTryonGradingKillSwitchOn(env)) return false;
  if (!isTryonGradingRestarted(env)) return false;
  const [a, b] = getTryonGradePair(env);
  return hasKeyForModel(a, env) && hasKeyForModel(b, env);
}

export function getTryonGradeModels(env: NodeJS.ProcessEnv = process.env): {
  nb3: string;
  muse: string;
  gpt: string;
} {
  return {
    nb3: env.TRYON_GRADE_MODEL_A?.trim() || 'gemini-nano-banana-3',
    muse: env.TRYON_GRADE_MODEL_B?.trim() || 'muse-image-2.0',
    gpt: env.TRYON_GRADE_MODEL_GPT?.trim() || 'gpt-image-2.6-sunburst',
  };
}

export function getTryonGradingDailyCap(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number.parseInt(env.TRYON_GRADING_DAILY_CAP ?? '25', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 25;
}

export function resolveTryonExecutionMode(input: {
  userGradingEnabled: boolean;
  env?: NodeJS.ProcessEnv;
}): TryonExecutionMode {
  return isTryonGradingAvailable(input.env) && input.userGradingEnabled ? 'grading' : 'classic';
}

/** Fisher-Yates shuffle assigning blind labels A..D. */
export function shuffleAndLabelCandidates<T extends Omit<StoredGradingCandidate, 'label'>>(
  items: T[],
  rng: () => number = Math.random,
): StoredGradingCandidate[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, GRADING_LABELS.length).map((item, idx) => ({
    ...item,
    label: GRADING_LABELS[idx],
  }));
}

/** Strips every server-only/identifying field before returning an open grading set to the browser. */
export function toClientOpenGradingSet(set: StoredGradingSet): ClientGradingSet {
  const candidates: ClientGradingCandidate[] = [...set.candidates]
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((c) => ({
      label: c.label,
      mediaAssetId: c.failed ? null : (c.mediaAssetId ?? null),
      imageUrl: !c.failed && c.mediaAssetId ? `/api/media/${c.mediaAssetId}` : null,
      failed: Boolean(c.failed || !c.mediaAssetId),
      ...(c.layer ? {layer:c.layer}:{}),
    }));
  return {
    id: set.id,
    outfitId: set.outfitId,
    status: set.status,
    createdAt: set.createdAt instanceof Date ? set.createdAt.toISOString() : String(set.createdAt),
    candidates,
  };
}

export function isGradePassed(g: Pick<CandidateGradeInput, 'face' | 'clothes' | 'overall'>): boolean {
  return g.face === 'Match' && g.clothes === 'Match' && g.overall >= 4;
}

const VALID_CHOICES = new Set<string>(['Match', 'Close', 'Off']);

/** The same variant plan is used for each model in the active pair. */
export function gradingSlots<T extends {layerLabel:GradingLayer}>(
  specs:T[],
  pair:TryonGradePair=getTryonGradePair(),
){
  const [a,b]=pair;
  return specs.flatMap(spec=>[
    {spec,modelKey:a,provider:providerForModelKey(a)},
    {spec,modelKey:b,provider:providerForModelKey(b)},
  ]);
}
export function gradeGroup(c:{layer?:GradingLayer}){return c.layer??'Legacy'}
export function validateGradesSubmission(
  grades: unknown,
  candidates: StoredGradingCandidate[],
): { ok:true; grades:CandidateGradeInput[]; winner:StoredGradingCandidate; winners:StoredGradingCandidate[] } | {ok:false;error:string} {
  if(!Array.isArray(grades))return {ok:false,error:'Grades must be an array.'};
  const gradable=candidates.filter(c=>!c.failed&&c.mediaAssetId);
  if(!gradable.length)return {ok:false,error:'No generated images are available to grade.'};
  const byLabel=new Map<string,CandidateGradeInput>();
  for(const raw of grades){
    if(!raw||typeof raw!=='object')return {ok:false,error:'Invalid grade entry.'};
    const r=raw as Record<string,unknown>,label=String(r.label??'');
    const candidate=candidates.find(c=>c.label===label);
    if(!candidate||byLabel.has(label))return {ok:false,error:'Invalid or duplicate candidate label.'};
    if(candidate.failed||!candidate.mediaAssetId){
      if(r.chosen)return {ok:false,error:'A failed image cannot be selected.'};
      continue;
    }
    const face=String(r.face??''),clothes=String(r.clothes??''),overall=Number(r.overall);
    if(!VALID_CHOICES.has(face))return {ok:false,error:`Choose Face grade for ${label}.`};
    if(!VALID_CHOICES.has(clothes))return {ok:false,error:`Choose Clothes grade for ${label}.`};
    if(!Number.isInteger(overall)||overall<1||overall>5)return {ok:false,error:`Choose Overall 1–5 for ${label}.`};
    byLabel.set(label,{label:candidate.label,face:face as GradeChoice,clothes:clothes as GradeChoice,overall,note:typeof r.note==='string'?r.note.trim().slice(0,1000):'',chosen:r.chosen===true});
  }
  const validated:CandidateGradeInput[]=[];
  for(const c of gradable){
    const entry=byLabel.get(c.label);
    if(!entry)return {ok:false,error:`Finish grading image ${c.label} before saving.`};
    validated.push(entry);
  }
  const winners:StoredGradingCandidate[]=[];
  for(const group of new Set(gradable.map(gradeGroup))){
    const chosen=gradable.filter(c=>gradeGroup(c)===group&&byLabel.get(c.label)?.chosen);
    if(chosen.length!==1)return {ok:false,error:group==='Legacy'?'Pick one image with Use.':`Pick one ${group.toLowerCase()}-layer image with Use.`};
    winners.push(chosen[0]);
  }
  winners.sort((a,b)=>Number(b.layer==='Warm')-Number(a.layer==='Warm'));
  return {ok:true,grades:validated,winner:winners[0],winners};
}
/** Never publish an incomplete or historical comparison as the current outfit set. */
export function publishableGradingWinners(winners:StoredGradingCandidate[],hasWarmLayer:boolean,digest:string){
  const layers:GradingLayer[]=hasWarmLayer?['Warm','Base']:['Base'];
  if(winners.length!==layers.length)return [];
  const ordered=layers.map(layer=>winners.find(c=>c.layer===layer&&c.compositionDigest===digest&&c.mediaAssetId&&!c.failed));
  return ordered.every(Boolean)?ordered as StoredGradingCandidate[]:[];
}

export function buildGradePersistenceRecords(input: {
  setId: string;
  candidate: StoredGradingCandidate;
  grade: CandidateGradeInput;
  promptVersion: string;
  modelName: string;
  inputSnapshot: Record<string, unknown>;
  tokens: { inputTokens: number; outputTokens: number; thinkingTokens: number };
  costUsd: number;
  latencyMs: number;
  hasWarmLayer: boolean;
}) {
  const note = (input.grade.note ?? '').trim();
  const passed = isGradePassed(input.grade);
  return {
    feedbackEvent: {
      event: 'graded' as const,
      reasons: note ? [note] : [],
      newValue: {
        face: input.grade.face,
        clothes: input.grade.clothes,
        overall: input.grade.overall,
        note,
        label: input.candidate.label,
        gradingSetId: input.setId,
        chosen: input.grade.chosen,
      },
      surface: 'pwa',
    },
    evalCase: {
      job: 'generate_tryon',
      sourceKind: 'blind_grade',
      status: 'approved',
      isHoldout: false,
      priority: 100,
      sliceTags: {
        modelKey: input.candidate.modelKey,
        gradingSetId: input.setId,
        hasNote: Boolean(note),
        hasWarmLayer: input.hasWarmLayer,
        layer:input.candidate.layer??null,
      },
      inputSnapshot: input.inputSnapshot,
      goldLabel: {
        face: input.grade.face,
        clothes: input.grade.clothes,
        overall: input.grade.overall,
        note,
        chosen: input.grade.chosen,
      },
      notes: note,
    },
    evalResult: {
      job: 'generate_tryon',
      promptVersion: input.promptVersion,
      model: input.modelName,
      passed,
      score: (input.grade.overall / 5).toFixed(4),
      dimensionScores: { face: input.grade.face, clothes: input.grade.clothes },
      outputSnapshot: {
        mediaAssetId: input.candidate.mediaAssetId,
        label: input.candidate.label,
        chosen: input.grade.chosen,
      },
      inputTokens: input.tokens.inputTokens,
      outputTokens: input.tokens.outputTokens,
      thinkingTokens: input.tokens.thinkingTokens,
      costUsd: input.costUsd.toFixed(6),
      latencyMs: Math.max(0, Math.round(input.latencyMs)),
      runGroupId: input.setId,
    },
  };
}

export interface SummaryRunMetric {
  id: string;
  costUsd: number;
  latencyMs: number;
  status: string;
}

export interface SummaryFeedbackRow {
  outputId: string;
  newValue: {
    face?: string;
    clothes?: string;
    overall?: number;
    note?: string;
    label?: string;
    gradingSetId?: string;
    chosen?: boolean;
  };
  createdAt: string | Date;
}

function emptyBucket() {
  return {
    setIds: new Set<string>(),
    imagesGraded: 0,
    faceMatches: 0,
    clothesMatches: 0,
    overallSum: 0,
    chosenCount: 0,
    failedCount: 0,
    costSum: 0,
    costCount: 0,
    latencyMsSum: 0,
    latencyCount: 0,
  };
}

function canonicalPairKey(a: TryonModelKey, b: TryonModelKey): string {
  return [a, b].sort().join(',');
}

function detectSetPair(set: StoredGradingSet): TryonGradePair | null {
  const keys = [...new Set(set.candidates.map((c) => c.modelKey).filter((k): k is TryonModelKey => (VALID_MODEL_KEYS as readonly string[]).includes(k)))];
  if (keys.length !== 2) return null;
  // Prefer consistent display order matching MODEL_DISPLAY_LABELS (gpt/nb3 vs muse)
  if (keys.includes('muse')) {
    const other = keys.find((k) => k !== 'muse')!;
    return [other, 'muse'];
  }
  return [keys[0], keys[1]];
}

function computePairSummary(input: {
  pairKeys: TryonGradePair;
  sets: StoredGradingSet[];
  runsById: Map<string, SummaryRunMetric>;
  feedbackByOutputId: Map<string, SummaryFeedbackRow>;
  modelNames: Record<TryonModelKey, string>;
}): PairGradingSummary {
  const [keyA, keyB] = input.pairKeys;
  const notes: GradingSummaryNote[] = [];
  let totalImagesGraded = 0;
  let totalContests = 0;

  const stats: Record<TryonModelKey, ReturnType<typeof emptyBucket>> = {
    nb3: emptyBucket(),
    muse: emptyBucket(),
    gpt: emptyBucket(),
  };

  for (const set of input.sets) {
    totalContests += new Set(set.candidates.filter((c) => !c.failed && c.mediaAssetId).map(gradeGroup)).size;
    for (const c of set.candidates) {
      const bucket = stats[c.modelKey];
      if (!bucket || (c.modelKey !== keyA && c.modelKey !== keyB)) continue;
      bucket.setIds.add(set.id);

      const run = c.runId ? input.runsById.get(c.runId) : undefined;
      if (c.failed || !c.mediaAssetId) {
        bucket.failedCount += 1;
        continue;
      }
      if (run) {
        bucket.costSum += run.costUsd;
        bucket.costCount += 1;
        bucket.latencyMsSum += run.latencyMs;
        bucket.latencyCount += 1;
      }

      const fb = c.outputId ? input.feedbackByOutputId.get(c.outputId) : undefined;
      if (!fb && !c.grade) continue;

      const nv = c.grade ?? fb?.newValue ?? {};
      const overall = Number(nv.overall);
      if (!Number.isFinite(overall)) continue;

      bucket.imagesGraded += 1;
      totalImagesGraded += 1;
      if (nv.face === 'Match') bucket.faceMatches += 1;
      if (nv.clothes === 'Match') bucket.clothesMatches += 1;
      bucket.overallSum += overall;
      if (nv.chosen) bucket.chosenCount += 1;

      const noteText = typeof nv.note === 'string' ? nv.note.trim() : '';
      if (noteText) {
        const gradedAt =
          set.gradedAt instanceof Date
            ? set.gradedAt.toISOString()
            : set.gradedAt
              ? String(set.gradedAt)
              : fb?.createdAt instanceof Date
                ? fb.createdAt.toISOString()
                : String(fb?.createdAt ?? set.createdAt);
        notes.push({
          setId: set.id,
          outfitId: set.outfitId,
          label: c.label,
          modelKey: c.modelKey,
          modelName: input.modelNames[c.modelKey],
          mediaAssetId: c.mediaAssetId,
          imageUrl: `/api/media/${c.mediaAssetId}`,
          face: String(nv.face ?? ''),
          clothes: String(nv.clothes ?? ''),
          overall,
          chosen: Boolean(nv.chosen),
          note: noteText,
          gradedAt,
        });
      }
    }
  }

  notes.sort((a, b) => b.gradedAt.localeCompare(a.gradedAt));

  const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);
  const models: GradingSummaryModelStats[] = [keyA, keyB].map((key) => {
    const b = stats[key];
    return {
      modelKey: key,
      modelName: input.modelNames[key],
      setsGraded: b.setIds.size,
      imagesGraded: b.imagesGraded,
      faceMatchRate: pct(b.faceMatches, b.imagesGraded),
      clothesMatchRate: pct(b.clothesMatches, b.imagesGraded),
      avgOverall: b.imagesGraded > 0 ? Math.round((b.overallSum / b.imagesGraded) * 10) / 10 : 0,
      pickedAsBestRate: pct(b.chosenCount, totalContests),
      failedGenerations: b.failedCount,
      avgCostPerImage: b.costCount > 0 ? Math.round((b.costSum / b.costCount) * 10000) / 10000 : 0,
      avgSecondsPerImage: b.latencyCount > 0 ? Math.round((b.latencyMsSum / b.latencyCount / 1000) * 10) / 10 : 0,
    };
  });

  return {
    pair: `${keyA},${keyB}`,
    pairKeys: [keyA, keyB],
    title: `${MODEL_DISPLAY_LABELS[keyA]} vs ${MODEL_DISPLAY_LABELS[keyB]}`,
    totalOutfitsGraded: input.sets.length,
    totalImagesGraded,
    models,
    notes,
  };
}

export function computeTryonGradingSummary(input: {
  sets: StoredGradingSet[];
  runsById: Map<string, SummaryRunMetric>;
  feedbackByOutputId: Map<string, SummaryFeedbackRow>;
  models?: { nb3: string; muse: string; gpt?: string };
  pair?: TryonGradePair;
}): TryonGradingSummary {
  const defaults = getTryonGradeModels();
  const modelNames: Record<TryonModelKey, string> = {
    nb3: input.models?.nb3 ?? defaults.nb3,
    muse: input.models?.muse ?? defaults.muse,
    gpt: input.models?.gpt ?? defaults.gpt,
  };
  const currentPair = input.pair ?? getTryonGradePair();
  const currentCanonical = canonicalPairKey(currentPair[0], currentPair[1]);

  const gradedSets = input.sets.filter((s) => s.status === 'graded');
  const groups = new Map<string, { pairKeys: TryonGradePair; sets: StoredGradingSet[] }>();

  for (const set of gradedSets) {
    const detected = detectSetPair(set);
    if (!detected) continue;
    const key = canonicalPairKey(detected[0], detected[1]);
    const existing = groups.get(key);
    if (existing) {
      existing.sets.push(set);
    } else {
      groups.set(key, {
        pairKeys: key === currentCanonical ? currentPair : detected,
        sets: [set],
      });
    }
  }

  const currentSets = groups.get(currentCanonical)?.sets ?? [];
  const current = computePairSummary({
    pairKeys: currentPair,
    sets: currentSets,
    runsById: input.runsById,
    feedbackByOutputId: input.feedbackByOutputId,
    modelNames,
  });

  const earlier: PairGradingSummary[] = [];
  for (const [key, group] of groups.entries()) {
    if (key === currentCanonical || !group.sets.length) continue;
    earlier.push(
      computePairSummary({
        pairKeys: group.pairKeys,
        sets: group.sets,
        runsById: input.runsById,
        feedbackByOutputId: input.feedbackByOutputId,
        modelNames,
      }),
    );
  }

  return {
    totalOutfitsGraded: current.totalOutfitsGraded,
    totalImagesGraded: current.totalImagesGraded,
    models: current.models,
    notes: current.notes,
    current,
    earlier,
  };
}

/**
 * Owner-facing reason for a failed test image: the provider's own message, trimmed, with anything
 * that looks like a key or token removed. Never shown on the blind grading screen.
 */
export function summarizeProviderError(error: string | null | undefined): string {
  if (!error) return 'No reason was recorded.';
  let text = error;
  // Pull the message out of a JSON error body when there is one.
  const jsonStart = text.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart)) as { error?: { message?: string; code?: string; type?: string } };
      const e = parsed.error;
      if (e?.message) {
        text = `${text.slice(0, jsonStart).trim()} ${e.message}${e.code ? ` (${e.code})` : e.type ? ` (${e.type})` : ''}`.trim();
      }
    } catch {
      // keep the raw text
    }
  }
  text = text.replace(/\b(sk|rk|pk)-[A-Za-z0-9_-]{8,}/g, '[key]').replace(/Bearer\s+\S+/gi, 'Bearer [key]');
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}
