import { createHash } from 'crypto';
import type { LinkVerdict } from './links.ts';

export type AiTrigger = 'auto' | 'user' | 'retry' | 'fix';
export type AiRunStatus = 'ok' | 'failed' | 'no_output';
export type AiOutputKind = 'intake_field' | 'look' | 'judgment' | 'pick' | 'tryon_image';
export type AiOutputSource = 'build_outfits' | 'watchlist_judge' | 'discover' | 'intake' | 'tryon' | 'human';
export type FeedbackEventType =
  | 'seen'
  | 'edited'
  | 'rejected'
  | 'redo'
  | 'saved'
  | 'liked'
  | 'passed'
  | 'bought'
  | 'cleared'
  | 'link_checked'
  | 'fix_requested'
  // Dec 30: blind grading is removed; older 'graded' events stay readable.
  | 'graded';

export const TRYON_FIX_TAGS = [
  'color wrong',
  'print or pattern wrong',
  'cut or fit wrong',
  'person changed',
  'item missing',
  'item added',
  'other',
] as const;

export type TryonFixTag = (typeof TRYON_FIX_TAGS)[number];

/** 1:1 mapping from human fix tags to eval scorer dimensions. */
export const TRYON_FIX_TAG_TO_DIMENSION: Record<TryonFixTag, string> = {
  'color wrong': 'color',
  'print or pattern wrong': 'pattern_or_print',
  'cut or fit wrong': 'cut_and_fit',
  'person changed': 'same_person',
  'item missing': 'missing_or_added_items',
  'item added': 'missing_or_added_items',
  other: 'other',
};

export type LinkCheckResult = 'valid' | 'dead' | 'wrong_product' | 'price_mismatch' | 'blocked';

export const PROMPT_VERSIONS = {
  easy_intake: 'intake-v2',
  build_outfits: 'outfits-v4',
  judge_watchlist: 'watchlist-v4',
  discover_shopping: 'discovery-v4',
  generate_tryon: 'tryon-v2.1',
} as const;

export function priceBand(priceCents: number | null | undefined): string {
  if (priceCents === null || priceCents === undefined || !Number.isFinite(priceCents)) return 'unknown';
  const dollars = priceCents / 100;
  if (dollars < 25) return '<$25';
  if (dollars < 50) return '$25-$50';
  if (dollars < 100) return '$50-$100';
  if (dollars < 200) return '$100-$200';
  return '$200+';
}

export interface WatchlistJudgeInput {
  priceCents: number | null | undefined;
  currency: string | null | undefined;
  category: string;
  layer: string;
  color: string;
  scenarioIds: string[];
}

/**
 * Deterministic hash of the judged fields only (price, category, layer, color, scenarios).
 * Editing notes/name/shortName intentionally does NOT change this hash.
 */
export function watchlistInputHash(input: WatchlistJudgeInput): string {
  const canonical = JSON.stringify({
    priceCents: input.priceCents ?? null,
    currency: (input.currency ?? 'USD').trim().toUpperCase(),
    category: input.category,
    layer: input.layer,
    color: input.color.trim().toLowerCase(),
    scenarioIds: [...new Set(input.scenarioIds)].sort(),
  });
  return createHash('sha256').update(canonical).digest('hex').slice(0, 24);
}

/**
 * Extract structured product price (cents) from productFactsFromHtml() text without a model call.
 */
export function extractStructuredPriceCents(factsText: string | undefined): number | null {
  if (!factsText) return null;
  const match = factsText.match(/price:\s*\$?\s*([0-9]+(?:\.[0-9]{1,2})?)/i);
  if (!match) return null;
  const parsed = Number.parseFloat(match[1]);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100);
}

/**
 * Maps verifyProductLink output + expected price to the 5 metric buckets:
 * valid | dead | wrong_product | price_mismatch | blocked
 */
export function classifyLinkCheck(
  verdict: LinkVerdict,
  expectedPriceCents: number | null,
  factsText: string | undefined,
): { result: LinkCheckResult; observedPriceCents: number | null; usedStructuredData: boolean } {
  if (verdict === 'dead' || verdict === 'missing' || verdict === 'invalid') {
    return { result: 'dead', observedPriceCents: null, usedStructuredData: false };
  }
  if (verdict === 'unverifiable' || verdict === 'redirect_link') {
    return { result: 'blocked', observedPriceCents: null, usedStructuredData: false };
  }
  if (verdict === 'off_brand' || verdict === 'not_product') {
    return { result: 'wrong_product', observedPriceCents: null, usedStructuredData: false };
  }
  const observed = extractStructuredPriceCents(factsText);
  if (expectedPriceCents !== null && expectedPriceCents > 0 && observed !== null) {
    const delta = Math.abs(observed - expectedPriceCents);
    const tolerance = Math.max(200, Math.round(expectedPriceCents * 0.1));
    if (delta > tolerance) {
      return { result: 'price_mismatch', observedPriceCents: observed, usedStructuredData: true };
    }
  }
  return { result: 'valid', observedPriceCents: observed, usedStructuredData: observed !== null };
}
