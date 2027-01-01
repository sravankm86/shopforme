import { createHash } from 'node:crypto';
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
  // Dec 30: Compare models is removed; older blind-compare looks still make no eval case here.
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

// ───────────────────────────────────────────────────────────────────────────
// Dec 23: "Be judicious in what gets added to the eval. Make sure you don't save redundant
// scenarios" (Sravan). Each case names the scenarios it tests (facets). A new case is saved only
// when it adds something: a scenario with fewer than SCENARIO_CAP cases, a look that isn't a near
// copy of one already saved, or a change of mind, which retires the older opposite case.
// ───────────────────────────────────────────────────────────────────────────

/** Most cases kept per scenario (one item type and choice, one reason in one occasion, ...). */
export const SCENARIO_CAP = 3;
/** Looks sharing this share of items count as the same look. */
export const SAME_LOOK = 0.75;
/** Notes sharing this share of words count as the same note. */
export const SAME_NOTE = 0.6;

const STOP = new Set(
  'the and for with but not too its it is are was were this that his her him she they them their there here from into onto out off over under just very more less much make made like want wanted should would could please also been being have has had dont does did then than when what which who why how all any some one two can cant will wont lets let get got put keep need needs instead same again don doesn didn isn wasn aren won'.split(' '),
);

function stem(w: string): string {
  const base = w.replace(/(ing|ed)$/, '');
  const one = base.length > 3 && base.endsWith('s') && !base.endsWith('ss') ? base.slice(0, -1) : base;
  return one.length >= 3 ? one : w;
}

/** A note as a small set of content words, so "no front tuck" and "don't tuck the front" match. */
export function noteWords(note: string): string[] {
  const words = (note.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => w.length >= 3 && !STOP.has(w)).map(stem);
  return [...new Set(words)].sort();
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 1;
  const sb = new Set(b);
  const inter = a.filter((x) => sb.has(x)).length;
  return inter / (a.length + b.length - inter || 1);
}

export interface CaseLike {
  sourceKind: string;
  sliceTags: Record<string, unknown>;
  goldLabel: Record<string, unknown>;
  inputSnapshot: Record<string, unknown>;
}

export interface ExistingCase extends CaseLike {
  id: string;
}

function lower(v: unknown): string {
  return text(v).toLowerCase();
}

/** Item ids of a look case (the look as generated, or as edited to). */
export function lookItems(c: CaseLike): string[] {
  const av = (c.inputSnapshot.aiValue ?? {}) as { items?: { itemId?: string }[] };
  const edited = (c.goldLabel.editedTo ?? {}) as { items?: { itemId?: string }[] };
  const list = c.sourceKind === 'look_edited' && Array.isArray(edited.items) ? edited.items : av.items ?? [];
  return [...new Set(list.map((e) => text(e?.itemId)).filter(Boolean))].sort();
}

/** The scenarios a case tests. Notes are matched by word overlap, not by these strings. */
export function caseFacets(c: CaseLike): string[] {
  const s = c.sliceTags;
  const occ = lower(s.occasion) || 'any';
  const wx = lower(s.weather) || 'any';
  const out: string[] = [];
  switch (c.sourceKind) {
    case 'tryon_fix_fail':
      for (const t of (Array.isArray(c.goldLabel.tags) ? c.goldLabel.tags : []) as string[]) out.push(`tag:${lower(t)}`);
      break;
    case 'tryon_wear_pick': {
      const av = (c.inputSnapshot.aiValue ?? {}) as { wearFacets?: unknown };
      const f = Array.isArray(av.wearFacets) ? (av.wearFacets as string[]) : [];
      if (f.length) for (const x of f) out.push(`wear:${lower(x)}`);
      else for (const line of (Array.isArray(c.goldLabel.wear) ? c.goldLabel.wear : []) as string[]) {
        out.push(`wearline:${lower(line.includes(': ') ? line.slice(line.indexOf(': ') + 2) : line)}`);
      }
      break;
    }
    case 'tryon_kept':
      out.push(`kept:${occ}|${wx}|${lower(s.category) || 'any'}`);
      break;
    case 'look_rejected':
      for (const r of (Array.isArray(c.goldLabel.reasons) ? c.goldLabel.reasons : []) as string[]) out.push(`reason:${occ}|${lower(r)}`);
      break;
    case 'intake_correction':
      out.push(`field:${lower(c.goldLabel.fieldName)}=${lower(JSON.stringify(c.goldLabel.correctedValue ?? ''))}`);
      break;
    case 'discover_pick_hidden': {
      const avoid = (c.goldLabel.avoid ?? {}) as { brandName?: unknown };
      out.push(`hidden:${lower(avoid.brandName)}`);
      for (const r of (Array.isArray(c.goldLabel.reasons) ? c.goldLabel.reasons : []) as string[]) out.push(`hidden-reason:${lower(r)}`);
      break;
    }
    default:
      if (c.sourceKind.startsWith('discover_')) out.push(`${c.sourceKind}:${lower((c.inputSnapshot.aiValue as { brandName?: unknown } | undefined)?.brandName)}`);
  }
  return [...new Set(out)];
}

function noteOf(c: CaseLike): string {
  return text(c.goldLabel.note) || text(c.goldLabel.rejectReason);
}

export interface CaseDecision {
  keep: boolean;
  /** Older cases this one contradicts (a look kept then hidden, or the other way round). */
  retireIds: string[];
  why: string;
}

const LOOK_KINDS = new Set(['look_kept', 'look_rejected', 'look_edited']);
const OPPOSITE: Record<string, string> = { look_kept: 'look_rejected', look_rejected: 'look_kept' };

/** Should a new case be saved, given the approved cases already there? */
export function judgeNewCase(c: CaseLike, existing: ExistingCase[], cap = SCENARIO_CAP): CaseDecision {
  const retireIds: string[] = [];
  if (LOOK_KINDS.has(c.sourceKind)) {
    const items = lookItems(c);
    const occ = lower(c.sliceTags.occasion);
    if (items.length) {
      const opposite = OPPOSITE[c.sourceKind];
      for (const e of existing) {
        if (opposite && e.sourceKind === opposite && jaccard(items, lookItems(e)) >= SAME_LOOK) retireIds.push(e.id);
      }
      const twin = existing.find(
        (e) => e.sourceKind === c.sourceKind && lower(e.sliceTags.occasion) === occ && jaccard(items, lookItems(e)) >= SAME_LOOK,
      );
      if (twin && !retireIds.length) return { keep: false, retireIds: [], why: 'same look already saved' };
    }
    if (c.sourceKind !== 'look_rejected') return { keep: true, retireIds, why: retireIds.length ? 'change of mind' : 'new look' };
  }

  const same = existing.filter((e) => e.sourceKind === c.sourceKind);
  const facets = caseFacets(c);
  const counts = new Map<string, number>();
  for (const e of same) for (const f of caseFacets(e)) counts.set(f, (counts.get(f) ?? 0) + 1);
  const newFacet = facets.find((f) => (counts.get(f) ?? 0) < cap);

  const note = noteOf(c);
  let newNote = false;
  if (note) {
    const words = noteWords(note);
    const twins = same.filter((e) => noteOf(e) && jaccard(words, noteWords(noteOf(e))) >= SAME_NOTE).length;
    newNote = twins < cap;
  }

  if (newFacet) return { keep: true, retireIds, why: `new scenario ${newFacet}` };
  if (newNote) return { keep: true, retireIds, why: 'new note' };
  if (!facets.length && !note) {
    // Nothing to compare by (an edit, a kept look): keep unless it was a near copy, handled above.
    return { keep: true, retireIds, why: 'nothing to compare' };
  }
  return { keep: retireIds.length > 0, retireIds, why: retireIds.length ? 'change of mind' : `already ${cap} of this scenario` };
}

/** Deterministic 20% frozen holdout assignment (never used for tuning). */
export function assignHoldoutDeterministic(caseId: string): boolean {
  const digest = createHash('sha256').update(caseId).digest();
  return digest[0] % 5 === 0;
}
