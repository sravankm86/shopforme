// Dec 23: Sravan's "Do 1 for sure" (capture). Every piece of his feedback that carries a label
// becomes an approved eval case the moment he gives it, instead of a weekly proposal that waits
// for approval. A hide with no reason and no note stays out (his Dec 22 rule: "I should be able
// to hide an outfit or a watchlist item without any reason. We will not learn anything from it"),
// and so does a try-on redo with no note and no tag.
//
// This file is pure (no db), so the mapping is tested once and shared by the live capture in
// telemetry.ts, the try-on worker, the outfits route and the harvest / backfill job.

import { buildSliceTags } from './slices.ts';

export interface FeedbackForCapture {
  eventId: string | null;
  outputId: string;
  event: string;
  reasons: string[];
  newValue: unknown;
  learnable: string | null;
  job: string;
  kind: string;
  aiValue: unknown;
  fieldName: string | null;
  occasion: string | null;
  weather: string | null;
  category: string | null;
  layer: string | null;
  priceBand: string | null;
  patternType: string | null;
  recommendation: string | null;
  runInputSnapshot: unknown;
  runModel?: string | null;
}

export interface CapturedCase {
  priority: number;
  sourceKind: string;
  job: string;
  outputId: string;
  eventId: string | null;
  sliceTags: Record<string, unknown>;
  inputSnapshot: Record<string, unknown>;
  goldLabel: Record<string, unknown>;
  notes: string;
}

/** Kinds that the live capture makes; the harvest and backfill only fill gaps in these. */
export const CAPTURE_KINDS = [
  'tryon_fix_fail',
  'tryon_wear_pick',
  'tryon_kept',
  'intake_correction',
  'look_rejected',
  'look_edited',
  'look_kept',
  'discover_pick_hidden',
  'discover_dead',
  'discover_price_mismatch',
  'discover_wrong_product',
] as const;

/** Feedback events the capture reads. */
export const CAPTURE_EVENTS = ['edited', 'rejected', 'passed', 'saved', 'link_checked', 'fix_requested'] as const;

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function slicesOf(ev: FeedbackForCapture): Record<string, unknown> {
  return buildSliceTags({
    job: ev.job,
    occasion: ev.occasion,
    weather: ev.weather,
    category: ev.category,
    layer: ev.layer,
    priceBand: ev.priceBand,
    patternType: ev.patternType,
    recommendation: ev.recommendation,
  }) as unknown as Record<string, unknown>;
}

/** True when a hide carries a reason tag, a reason line or a note: only those teach anything. */
export function hideHasReason(ev: Pick<FeedbackForCapture, 'reasons' | 'newValue' | 'learnable'>): boolean {
  if (ev.learnable === 'finicky') return false;
  if (ev.learnable === 'full') return true;
  const nv = (ev.newValue ?? {}) as { rejectReason?: unknown; note?: unknown };
  return ev.reasons.some((r) => text(r)) || Boolean(text(nv.rejectReason)) || Boolean(text(nv.note));
}

/** The eval case one piece of feedback makes, or null when it teaches nothing. */
export function evalCaseFromFeedback(ev: FeedbackForCapture): CapturedCase | null {
  const sliceTags = slicesOf(ev);
  const av = ev.aiValue && typeof ev.aiValue === 'object' ? (ev.aiValue as Record<string, unknown>) : {};
  // REMOVE WITH OUTFIT_COMPARE_MODELS: blind-compare looks are saved as approved cases at grade time.
  const compareSlot = typeof av.modelSlot === 'string' ? av.modelSlot : undefined;
  if (ev.job === 'build_outfits' && compareSlot) return null;
  const base =
    ev.runInputSnapshot && typeof ev.runInputSnapshot === 'object'
      ? { ...(ev.runInputSnapshot as Record<string, unknown>) }
      : {};
  const common = { job: ev.job, outputId: ev.outputId, eventId: ev.eventId, sliceTags };

  if (ev.kind === 'tryon_image' && ev.event === 'fix_requested') {
    const note = text((ev.newValue as { note?: unknown } | null)?.note);
    const tags = ev.reasons.filter((r) => text(r));
    if (!note && !tags.length) return null;
    return {
      ...common,
      priority: 25,
      sourceKind: 'tryon_fix_fail',
      inputSnapshot: { ...base, aiValue: ev.aiValue, fixTags: tags, fixNote: note },
      goldLabel: { grade: 'fail', tags, note },
      notes: note ? `Try-on redo: ${note.slice(0, 160)}` : `Try-on redo: ${tags.join(', ')}`,
    };
  }
  if (ev.kind === 'intake_field' && ev.event === 'edited') {
    const nv = (ev.newValue ?? {}) as { after?: unknown };
    return {
      ...common,
      priority: 30,
      sourceKind: 'intake_correction',
      inputSnapshot: { ...base, fieldName: ev.fieldName, aiValue: ev.aiValue },
      goldLabel: { fieldName: ev.fieldName, correctedValue: nv.after ?? ev.newValue },
      notes: `Easy Add correction on ${ev.fieldName ?? 'field'}.`,
    };
  }
  if (ev.kind === 'look' && ev.event === 'rejected') {
    if (!hideHasReason(ev)) return null;
    const nv = (ev.newValue ?? {}) as { rejectReason?: unknown; note?: unknown };
    return {
      ...common,
      priority: 40,
      sourceKind: 'look_rejected',
      inputSnapshot: { ...base, aiValue: ev.aiValue },
      goldLabel: { outcome: 'rejected', reasons: ev.reasons, rejectReason: text(nv.rejectReason), note: text(nv.note) },
      notes: 'Look hidden with a reason.',
    };
  }
  if (ev.kind === 'look' && ev.event === 'edited') {
    return {
      ...common,
      priority: 40,
      sourceKind: 'look_edited',
      inputSnapshot: { ...base, aiValue: ev.aiValue },
      goldLabel: { outcome: 'edited', reasons: ev.reasons, editedTo: ev.newValue },
      notes: 'Look edited by the user.',
    };
  }
  if (ev.kind === 'look' && ev.event === 'saved') {
    return {
      ...common,
      priority: 60,
      sourceKind: 'look_kept',
      inputSnapshot: { ...base, aiValue: ev.aiValue },
      goldLabel: { outcome: 'kept' },
      notes: 'Look kept (good example).',
    };
  }
  if (ev.kind === 'pick' && ev.event === 'passed') {
    if (!hideHasReason(ev)) return null;
    return {
      ...common,
      priority: 45,
      sourceKind: 'discover_pick_hidden',
      inputSnapshot: { ...base, aiValue: ev.aiValue },
      goldLabel: { avoid: { brandName: text(av.brandName), name: text(av.name) }, reasons: ev.reasons },
      notes: 'Find items pick hidden with a reason.',
    };
  }
  if (ev.kind === 'pick' && ev.event === 'link_checked') {
    const result = text((ev.newValue as { result?: unknown } | null)?.result);
    if (result !== 'dead' && result !== 'price_mismatch' && result !== 'wrong_product') return null;
    return {
      ...common,
      priority: 50,
      sourceKind: `discover_${result}`,
      inputSnapshot: { ...base, aiValue: ev.aiValue },
      goldLabel: { linkResult: result, details: ev.newValue },
      notes: `Find items pick failed link check (${result}).`,
    };
  }
  return null;
}

export interface TryonOutputForCapture {
  outputId: string;
  outfitId: string;
  aiValue: unknown;
  runInputSnapshot?: unknown;
  sliceTags?: Record<string, unknown>;
}

/** "How it's worn" lines the person picked for this render: the render must follow every one. */
export function wearPickCase(out: TryonOutputForCapture, wearLines: string[]): CapturedCase | null {
  const wear = wearLines.map(text).filter(Boolean);
  if (!wear.length) return null;
  const base = out.runInputSnapshot && typeof out.runInputSnapshot === 'object' ? (out.runInputSnapshot as Record<string, unknown>) : {};
  return {
    priority: 35,
    sourceKind: 'tryon_wear_pick',
    job: 'generate_tryon',
    outputId: out.outputId,
    eventId: null,
    sliceTags: out.sliceTags ?? { job: 'generate_tryon' },
    inputSnapshot: { ...base, outfitId: out.outfitId, aiValue: out.aiValue, wear },
    goldLabel: { wear },
    notes: `How it's worn: ${wear.join(' ').slice(0, 160)}`,
  };
}

/** The try-on showing on an outfit the person kept: a good example to compare future renders with. */
export function tryonKeptCase(out: TryonOutputForCapture): CapturedCase {
  const base = out.runInputSnapshot && typeof out.runInputSnapshot === 'object' ? (out.runInputSnapshot as Record<string, unknown>) : {};
  return {
    priority: 60,
    sourceKind: 'tryon_kept',
    job: 'generate_tryon',
    outputId: out.outputId,
    eventId: null,
    sliceTags: out.sliceTags ?? { job: 'generate_tryon' },
    inputSnapshot: { ...base, outfitId: out.outfitId, aiValue: out.aiValue },
    goldLabel: { grade: 'pass', outcome: 'kept' },
    notes: 'Try-on on a kept outfit (good example).',
  };
}
