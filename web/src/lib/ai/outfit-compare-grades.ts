// REMOVE WITH OUTFIT_COMPARE_MODELS
// Turns the owner's Keep / Hide / Edit / Note on a blind-compare look into an approved eval case
// plus one graded eval result, so every grade he gives is kept for future evals.

import type { OutfitModelSlot } from './outfit-compare';

export const COMPARE_GRADE_SOURCE_KIND = 'compare_grade';

export type CompareLookOutcome = 'kept' | 'hidden' | 'none';

export interface CompareLookMarker {
  compareGroupId: string;
  modelSlot: OutfitModelSlot;
}

/** Reads the compare marker the Generate job writes on each look's ai_outputs.ai_value. */
export function compareLookMarker(aiValue: unknown): CompareLookMarker | null {
  if (!aiValue || typeof aiValue !== 'object') return null;
  const av = aiValue as { compareGroupId?: unknown; modelSlot?: unknown };
  if (typeof av.compareGroupId !== 'string' || !av.compareGroupId) return null;
  if (av.modelSlot !== 'A' && av.modelSlot !== 'B') return null;
  return { compareGroupId: av.compareGroupId, modelSlot: av.modelSlot };
}

export interface CompareLookState {
  isLocked: boolean;
  isRejected: boolean;
  notes: string;
  rejectionReasons: string[];
  rejectReason: string;
  /** Sticky: true once he has edited the look's items, occasion or name. */
  edited: boolean;
  editedTo?: unknown;
}

export function compareLookOutcome(state: Pick<CompareLookState, 'isLocked' | 'isRejected'>): CompareLookOutcome {
  if (state.isRejected) return 'hidden';
  if (state.isLocked) return 'kept';
  return 'none';
}

/** A look with no decision, no edit and no note carries no grade (case is retired if it existed). */
export function compareLookHasGrade(state: CompareLookState): boolean {
  return compareLookOutcome(state) !== 'none' || state.edited || state.notes.trim().length > 0;
}

export interface CompareGradeRecords {
  status: 'approved' | 'retired';
  goldLabel: Record<string, unknown>;
  sliceTags: Record<string, unknown>;
  notes: string;
  result: {
    passed: boolean;
    score: string;
    dimensionScores: Record<string, unknown>;
  };
}

/**
 * Score: kept 1, no decision 0.5, hidden 0; an edit lowers a kept look to 0.75
 * (he wanted it, but not as the model made it). Passed = kept and not edited.
 */
export function buildCompareGradeRecords(input: {
  state: CompareLookState;
  marker: CompareLookMarker;
  model: string;
  baseSliceTags?: Record<string, unknown>;
}): CompareGradeRecords {
  const { state, marker, model } = input;
  const outcome = compareLookOutcome(state);
  const note = state.notes.trim();
  const base = outcome === 'kept' ? 1 : outcome === 'hidden' ? 0 : 0.5;
  const score = outcome === 'kept' && state.edited ? 0.75 : base;
  return {
    status: compareLookHasGrade(state) ? 'approved' : 'retired',
    goldLabel: {
      outcome,
      kept: outcome === 'kept',
      hidden: outcome === 'hidden',
      edited: state.edited,
      ...(state.edited && state.editedTo !== undefined ? { editedTo: state.editedTo } : {}),
      note,
      rejectionReasons: state.rejectionReasons,
      rejectReason: state.rejectReason,
    },
    sliceTags: {
      ...(input.baseSliceTags ?? {}),
      job: 'build_outfits',
      model,
      modelSlot: marker.modelSlot,
      compareGroupId: marker.compareGroupId,
      hasNote: note.length > 0,
    },
    notes: `Blind compare look graded by owner: ${outcome}${state.edited ? ', edited' : ''}${note ? ', with note' : ''}.`,
    result: {
      passed: outcome === 'kept' && !state.edited,
      score: score.toFixed(4),
      dimensionScores: { kept: outcome === 'kept' ? 1 : 0, hidden: outcome === 'hidden' ? 1 : 0, edited: state.edited ? 1 : 0 },
    },
  };
}
