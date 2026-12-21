// REMOVE WITH TRYON_BLIND_GRADING
// Pure helpers for temporary blind try-on model grading (no DB / Next imports).

export const GRADING_LABELS = ['A', 'B', 'C', 'D'] as const;
export type GradingLabel = (typeof GRADING_LABELS)[number];
export type GradeChoice = 'Match' | 'Close' | 'Off';
export type TryonModelKey = 'nb3' | 'muse';
export type TryonExecutionMode = 'classic' | 'grading';

export interface StoredGradingCandidate {
  label: GradingLabel;
  outputId: string | null;
  mediaAssetId: string | null;
  runId: string | null;
  modelKey: TryonModelKey;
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

export interface TryonGradingSummary {
  totalOutfitsGraded: number;
  totalImagesGraded: number;
  models: GradingSummaryModelStats[];
  notes: GradingSummaryNote[];
}

export function isTryonGradingKillSwitchOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TRYON_BLIND_GRADING === '1';
}

export function isTryonGradingAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  return isTryonGradingKillSwitchOn(env) && Boolean(env.META_MODEL_API_KEY?.trim());
}

export function getTryonGradeModels(env: NodeJS.ProcessEnv = process.env): {
  nb3: string;
  muse: string;
} {
  return {
    nb3: env.TRYON_GRADE_MODEL_A?.trim() || 'gemini-nano-banana-3',
    muse: env.TRYON_GRADE_MODEL_B?.trim() || 'muse-image-2.0',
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

/**
 * Validates a grade submission:
 * - Every non-failed candidate must have face, clothes, and overall (1..5).
 * - Exactly one non-failed candidate must have chosen: true (heart).
 */
export function validateGradesSubmission(
  grades: unknown,
  candidates: StoredGradingCandidate[],
): { ok: true; grades: CandidateGradeInput[]; winner: StoredGradingCandidate } | { ok: false; error: string } {
  if (!Array.isArray(grades)) {
    return { ok: false, error: 'Grades must be an array.' };
  }
  const gradable = candidates.filter((c) => !c.failed && c.mediaAssetId);
  if (!gradable.length) {
    return { ok: false, error: 'No generated images are available to grade.' };
  }

  const byLabel = new Map<string, CandidateGradeInput>();
  for (const raw of grades) {
    if (!raw || typeof raw !== 'object') return { ok: false, error: 'Invalid grade entry.' };
    const r = raw as Record<string, unknown>;
    const label = String(r.label ?? '');
    if (!GRADING_LABELS.includes(label as GradingLabel)) {
      return { ok: false, error: `Invalid candidate label "${label}".` };
    }
    const face = String(r.face ?? '');
    const clothes = String(r.clothes ?? '');
    const overall = Number(r.overall);
    if (!VALID_CHOICES.has(face)) return { ok: false, error: `Choose Face grade for ${label}.` };
    if (!VALID_CHOICES.has(clothes)) return { ok: false, error: `Choose Clothes grade for ${label}.` };
    if (!Number.isInteger(overall) || overall < 1 || overall > 5) {
      return { ok: false, error: `Choose Overall 1–5 for ${label}.` };
    }
    const note = typeof r.note === 'string' ? r.note.trim().slice(0, 1000) : '';
    byLabel.set(label, {
      label: label as GradingLabel,
      face: face as GradeChoice,
      clothes: clothes as GradeChoice,
      overall,
      note,
      chosen: Boolean(r.chosen),
    });
  }

  const validated: CandidateGradeInput[] = [];
  for (const c of gradable) {
    const entry = byLabel.get(c.label);
    if (!entry) return { ok: false, error: `Finish grading image ${c.label} before saving.` };
    validated.push(entry);
  }

  const chosenEntries = validated.filter((g) => g.chosen);
  if (chosenEntries.length !== 1) {
    return { ok: false, error: 'Pick exactly one image with the heart to use.' };
  }
  const winner = gradable.find((c) => c.label === chosenEntries[0].label);
  if (!winner || !winner.mediaAssetId) {
    return { ok: false, error: 'Chosen image is not available.' };
  }

  return { ok: true, grades: validated, winner };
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

export function computeTryonGradingSummary(input: {
  sets: StoredGradingSet[];
  runsById: Map<string, SummaryRunMetric>;
  feedbackByOutputId: Map<string, SummaryFeedbackRow>;
  models?: { nb3: string; muse: string };
}): TryonGradingSummary {
  const modelNames = input.models ?? getTryonGradeModels();
  const gradedSets = input.sets.filter((s) => s.status === 'graded');
  const keys: TryonModelKey[] = ['nb3', 'muse'];

  const notes: GradingSummaryNote[] = [];
  let totalImagesGraded = 0;

  const stats: Record<
    TryonModelKey,
    {
      setIds: Set<string>;
      imagesGraded: number;
      faceMatches: number;
      clothesMatches: number;
      overallSum: number;
      chosenCount: number;
      failedCount: number;
      costSum: number;
      costCount: number;
      latencyMsSum: number;
      latencyCount: number;
    }
  > = {
    nb3: { setIds: new Set(), imagesGraded: 0, faceMatches: 0, clothesMatches: 0, overallSum: 0, chosenCount: 0, failedCount: 0, costSum: 0, costCount: 0, latencyMsSum: 0, latencyCount: 0 },
    muse: { setIds: new Set(), imagesGraded: 0, faceMatches: 0, clothesMatches: 0, overallSum: 0, chosenCount: 0, failedCount: 0, costSum: 0, costCount: 0, latencyMsSum: 0, latencyCount: 0 },
  };

  for (const set of gradedSets) {
    for (const c of set.candidates) {
      const bucket = stats[c.modelKey];
      if (!bucket) continue;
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
      if (!fb) continue;

      const nv = fb.newValue ?? {};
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
              : fb.createdAt instanceof Date
                ? fb.createdAt.toISOString()
                : String(fb.createdAt);
        notes.push({
          setId: set.id,
          outfitId: set.outfitId,
          label: c.label,
          modelKey: c.modelKey,
          modelName: modelNames[c.modelKey],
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
  const models: GradingSummaryModelStats[] = keys.map((key) => {
    const b = stats[key];
    return {
      modelKey: key,
      modelName: modelNames[key],
      setsGraded: b.setIds.size,
      imagesGraded: b.imagesGraded,
      faceMatchRate: pct(b.faceMatches, b.imagesGraded),
      clothesMatchRate: pct(b.clothesMatches, b.imagesGraded),
      avgOverall: b.imagesGraded > 0 ? Math.round((b.overallSum / b.imagesGraded) * 10) / 10 : 0,
      pickedAsBestRate: pct(b.chosenCount, gradedSets.length),
      failedGenerations: b.failedCount,
      avgCostPerImage: b.costCount > 0 ? Math.round((b.costSum / b.costCount) * 10000) / 10000 : 0,
      avgSecondsPerImage: b.latencyCount > 0 ? Math.round((b.latencyMsSum / b.latencyCount / 1000) * 10) / 10 : 0,
    };
  });

  return {
    totalOutfitsGraded: gradedSets.length,
    totalImagesGraded,
    models,
    notes,
  };
}
