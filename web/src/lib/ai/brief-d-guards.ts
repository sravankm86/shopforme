// Deterministic AI guards & helpers for Brief D:
// - User styling note constraint extraction & candidate filtering (Item 2)
// - Profile audience inference & wrong-gender discovery filter (Item 3)
// - Must-policy conflict detection for watchlist & discovery (Item 4)
// - Build-outfits partial completion message formatting (Item 8)
// - Saved profile size lookup & retailer size-range mapping (Item 12)

export interface CatalogItemLike {
  id: string;
  name?: string;
  shortName?: string;
  brandName?: string;
  category: string;
  layer: string;
  color?: string;
  notes?: string;
  sizeLabel?: string;
  productUrl?: string | null;
}

export interface PolicyLike {
  kind: string;
  statement: string;
}

// ── Item 4: Pullover & must-policy conflict detection ───────────────────────

const OPEN_FRONT_RE =
  /\b(cardigan|full[\s-]?zip|zip[\s-]?up|zip[\s-]?front|button[\s-]?(?:up|down|front)|snap[\s-]?front|open[\s-]?front|shacket|barn\s+jacket|chore\s+jacket|denim\s+jacket|blazer|puffer\s+jacket|bomber|parka|trench|peacoat|rain\s+jacket|windbreaker)\b/i;

const EXPLICIT_PULLOVER_RE =
  /\b(pullover|pull[\s-]?over|half[\s-]?zip|1\/2[\s-]?zip|quarter[\s-]?zip|1\/4[\s-]?zip|crew[\s-]?neck|turtleneck|mock[\s-]?neck|pop[\s-]?over|anorak)\b/i;

const GENERIC_PULLOVER_GARMENT_RE = /\b(sweater|sweatshirt|hoodie|jumper|fleece\s+pullover)\b/i;

export function isPulloverWarmLayer(item: {
  name?: string;
  shortName?: string;
  category: string;
  layer: string;
  notes?: string;
}): boolean {
  const isWarmCandidate =
    item.layer === 'Warm' || item.category === 'Sweaters' || item.category === 'Outerwear';
  if (!isWarmCandidate) return false;
  const text = `${item.name ?? ''} ${item.shortName ?? ''} ${item.notes ?? ''}`.trim();
  if (!text) return false;
  if (EXPLICIT_PULLOVER_RE.test(text)) return true;
  if (OPEN_FRONT_RE.test(text)) return false;
  if (GENERIC_PULLOVER_GARMENT_RE.test(text)) return true;
  return false;
}

const EASY_OFF_POLICY_RE =
  /\b(come off easily|easy to (?:take off|remove|layer)|no pullovers?|avoid pullovers?|zip[\s-]?front|open[\s-]?front|button or zip|layers? must come off)\b/i;

const NO_SYNTHETIC_POLICY_RE =
  /\b(no synthetic|avoid synthetic|natural fibers? only|100% cotton|no polyester)\b/i;

const NO_PAJAMA_OUTSIDE_POLICY_RE = /\b(no pajamas? outside|pajamas? (?:only )?at home)\b/i;

export const POLICY_BLOCK_PREFIX = "Can't style this within your rules:";

export function isPolicyBlockReason(reason: string | null | undefined): boolean {
  return Boolean(reason && reason.trim().startsWith(POLICY_BLOCK_PREFIX));
}

export function findMustPolicyConflict(
  item: {
    name?: string;
    shortName?: string;
    category: string;
    layer: string;
    color?: string;
    notes?: string;
  },
  policies: PolicyLike[],
): string | null {
  const mustPolicies = policies.filter((p) => p.kind.toLowerCase() === 'must');
  if (!mustPolicies.length) return null;

  const text = `${item.name ?? ''} ${item.shortName ?? ''} ${item.color ?? ''} ${item.notes ?? ''}`;

  for (const p of mustPolicies) {
    if (EASY_OFF_POLICY_RE.test(p.statement) && isPulloverWarmLayer(item)) {
      return `${POLICY_BLOCK_PREFIX} it's a pullover.`;
    }
    if (
      NO_SYNTHETIC_POLICY_RE.test(p.statement) &&
      /\b(polyester|nylon|acrylic|synthetic|spandex|elastane)\b/i.test(text)
    ) {
      return `${POLICY_BLOCK_PREFIX} it uses synthetic fabric.`;
    }
    if (
      NO_PAJAMA_OUTSIDE_POLICY_RE.test(p.statement) &&
      /\b(pajama|pyjama|sleepwear|sleeper)\b/i.test(text)
    ) {
      return `${POLICY_BLOCK_PREFIX} pajamas are for home only.`;
    }
  }
  return null;
}

// ── Item 2: Checkable user note constraints for Generate Outfits ────────────

const SYNONYM_GROUPS: string[][] = [
  ['denim', 'jeans', 'jean'],
  ['sneakers', 'sneaker', 'trainers', 'kicks'],
  ['loafers', 'loafer'],
  ['boots', 'boot'],
  ['sandals', 'sandal'],
  ['cardigan', 'cardigans'],
  ['fleece', 'fleeces'],
  ['vest', 'vests'],
  ['chinos', 'chino', 'twill', 'khakis', 'khaki'],
  ['pants', 'pant', 'trousers', 'trouser'],
  ['shorts', 'short'],
  ['shirt', 'shirts', 'tee', 'tees', 't-shirt', 'polo'],
  ['jacket', 'jackets', 'coat', 'coats'],
  ['hoodie', 'hoodies', 'sweatshirt', 'sweatshirts'],
  ['sweater', 'sweaters', 'knit', 'knits'],
];

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'it', 'with', 'in', 'on', 'for', 'to', 'of', 'and', 'or', 'some', 'any',
  'every', 'all', 'look', 'looks', 'outfit', 'outfits', 'today', 'please', 'make', 'keep',
  'indoors', 'outdoors', 'layer', 'layers', 'easily', 'must', 'come', 'off', 'as', 'warm',
  'pair', 'use', 'include', 'wear', 'style', 'styled', 'wearing', 'using', 'at', 'least',
  'one', 'warmth', 'only', 'just', 'that', 'this', 'my', 'his', 'her', 'their', 'be', 'is',
]);

function expandToken(token: string): string[] {
  const t = token.toLowerCase();
  for (const grp of SYNONYM_GROUPS) {
    if (grp.includes(t)) return grp;
  }
  // Basic singular/plural normalization
  if (t.endsWith('s') && t.length > 3) return [t, t.slice(0, -1)];
  return [t, `${t}s`];
}

function itemSearchText(item: CatalogItemLike): string {
  return `${item.name ?? ''} ${item.shortName ?? ''} ${item.brandName ?? ''} ${item.color ?? ''} ${item.category} ${item.layer} ${item.notes ?? ''}`.toLowerCase();
}

function matchCatalogItemsForPhrase(phrase: string, catalog: CatalogItemLike[]): Set<string> {
  const tokens = phrase
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  if (!tokens.length) return new Set();

  const matches = new Set<string>();
  for (const item of catalog) {
    const hay = itemSearchText(item);
    const allHit = tokens.every((tok) =>
      expandToken(tok).some((variant) => new RegExp(`\\b${variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(hay)),
    );
    if (allHit) matches.add(item.id);
  }
  return matches;
}

export interface NoteConstraints {
  mustIncludeAll: { label: string; itemIds: Set<string> }[];
  mustIncludeSome: { label: string; itemIds: Set<string> }[];
  excludedIds: Set<string>;
}

export function extractCheckableNoteConstraints(
  note: string | null | undefined,
  catalog: CatalogItemLike[],
): NoteConstraints {
  const result: NoteConstraints = {
    mustIncludeAll: [],
    mustIncludeSome: [],
    excludedIds: new Set(),
  };
  const trimmed = (note ?? '').trim();
  if (!trimmed || !catalog.length) return result;

  // Split into clauses on sentence boundaries, semicolons, and commas before directives
  const clauses = trimmed
    .split(/[.!?;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const clause of clauses) {
    // 1. Easy-off layering constraint in note -> exclude pullover warm layers
    if (EASY_OFF_POLICY_RE.test(clause)) {
      for (const item of catalog) {
        if (isPulloverWarmLayer(item)) result.excludedIds.add(item.id);
      }
    }

    // 2. Negative directives: "no X", "without X", "avoid X", "skip X"
    for (const negMatch of clause.matchAll(/\b(?:no|without|avoid|skip)\s+([a-z0-9\s-]{2,40})/gi)) {
      const phrase = negMatch[1].replace(/\b(today|please|in\s+.*|for\s+.*|at\s+.*)$/i, '').trim();
      const matched = matchCatalogItemsForPhrase(phrase, catalog);
      for (const id of matched) result.excludedIds.add(id);
    }

    // 3. Positive directives: "pair [it] with X", "use X", "include X", "X in every look"
    const isSome = /\b(?:at least one|in one look|one look|a look)\b/i.test(clause);
    const positivePhrases: string[] = [];

    for (const m of clause.matchAll(/\b(?:pair(?:\s+it)?\s+with|wear\s+with|style\s+with|use(?:\s+the)?|include(?:\s+the)?|with(?:\s+the)?)\s+([a-z0-9\s-]{3,45})/gi)) {
      const raw = m[1]
        .replace(/\b(?:as\s+the\s+.*|for\s+.*|in\s+(?:at\s+least\s+)?(?:one|every|all)\s+looks?.*|today|please)$/i, '')
        .trim();
      if (raw) positivePhrases.push(raw);
    }

    const everyMatch = clause.match(/^([a-z0-9\s-]{3,45}?)\s+in\s+(?:every|all)\s+looks?\b/i);
    if (everyMatch?.[1]) positivePhrases.push(everyMatch[1].trim());

    for (const phrase of positivePhrases) {
      // Skip negative phrases accidentally captured
      if (/^(?:no|not|without|avoid)\b/i.test(phrase)) continue;
      const matched = matchCatalogItemsForPhrase(phrase, catalog);
      if (matched.size > 0) {
        const entry = { label: phrase, itemIds: matched };
        if (isSome) result.mustIncludeSome.push(entry);
        else result.mustIncludeAll.push(entry);
      }
    }
  }

  return result;
}

export function candidateMatchesNoteConstraints(
  candidate: { items: { itemId: string; role: 'base' | 'warm' }[] },
  constraints: NoteConstraints,
): { ok: boolean; missedLabels: string[] } {
  const itemIds = new Set(candidate.items.map((e) => e.itemId));
  const missedLabels: string[] = [];

  for (const ex of constraints.excludedIds) {
    if (itemIds.has(ex)) {
      missedLabels.push('excluded item');
      break;
    }
  }
  for (const req of constraints.mustIncludeAll) {
    const hit = [...req.itemIds].some((id) => itemIds.has(id));
    if (!hit) missedLabels.push(req.label);
  }
  return { ok: missedLabels.length === 0, missedLabels };
}

// ── Item 3: Audience inference & wrong-gender discovery filter ──────────────

export type AudienceGender = 'boy' | 'girl' | 'men' | 'women' | null;

export interface ProfileAudience {
  label: string | undefined;
  gender: AudienceGender;
}

export function formatSavedSizes(sizes: unknown): string | undefined {
  if (!Array.isArray(sizes) || !sizes.length) return undefined;
  const parts: string[] = [];
  for (const entry of sizes) {
    if (typeof entry === 'string' && entry.trim()) {
      parts.push(entry.trim());
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const cat = String(obj.category ?? obj.label ?? obj.type ?? obj.name ?? '').trim();
      const val = String(obj.size ?? obj.value ?? obj.sizeLabel ?? '').trim();
      if (cat && val) parts.push(`${cat}: ${val}`);
      else if (val) parts.push(val);
    }
  }
  return parts.length ? parts.join(', ').slice(0, 300) : undefined;
}

export function inferProfileAudience(
  user: { profile?: unknown; sizes?: unknown },
  items: Pick<CatalogItemLike, 'name' | 'shortName' | 'sizeLabel' | 'productUrl'>[] = [],
): ProfileAudience {
  const prof = (user.profile && typeof user.profile === 'object'
    ? (user.profile as Record<string, unknown>)
    : {}) as Record<string, unknown>;

  const explicitAudience = String(prof.audience ?? '').trim();
  const rawGender = String(prof.gender ?? prof.sex ?? '').trim().toLowerCase();
  const rawAge = prof.age ?? prof.ageYears ?? prof.age_years ?? '';
  const rawAgeGroup = String(prof.ageGroup ?? prof.age_group ?? prof.relationship ?? '').trim().toLowerCase();
  const rawNotes = `${String(prof.notes ?? '')} ${String(prof.description ?? '')} ${explicitAudience}`.toLowerCase();

  // Detect kid/toddler/baby from profile or sizes
  let ageYears: number | null = null;
  if (typeof rawAge === 'number' && Number.isFinite(rawAge)) ageYears = rawAge;
  else if (typeof rawAge === 'string' && /^\d+(\.\d+)?$/.test(rawAge.trim())) {
    ageYears = Number.parseFloat(rawAge.trim());
  }

  const sizeText = [
    formatSavedSizes(user.sizes) ?? '',
    ...items.slice(0, 40).map((i) => i.sizeLabel ?? ''),
  ]
    .join(' ')
    .toLowerCase();

  const isToddlerBySize = /\b([2-5]t|18-?24m|2-3y|3-4y|4-5y)\b/i.test(sizeText);
  const isBabyBySize = /\b(nb|0-3m|3-6m|6-12m|12-18m|12m|18m|24m)\b/i.test(sizeText);
  const isChild =
    (ageYears !== null && ageYears < 13) ||
    /\b(boy|girl|toddler|kid|child|baby|son|daughter|infant)\b/i.test(`${rawAgeGroup} ${rawNotes} ${rawGender}`) ||
    isToddlerBySize ||
    isBabyBySize;

  let gender: AudienceGender = null;
  const genderHints = `${rawGender} ${rawAgeGroup} ${rawNotes}`;
  if (/\b(boy|boys|son)\b/i.test(genderHints)) {
    gender = 'boy';
  } else if (/\b(girl|girls|daughter)\b/i.test(genderHints)) {
    gender = 'girl';
  } else if (/\b(female|woman|women|wife|mom|mother)\b/i.test(genderHints)) {
    gender = isChild ? 'girl' : 'women';
  } else if (/\b(male|man|men|husband|dad|father)\b/i.test(genderHints)) {
    gender = isChild ? 'boy' : 'men';
  }

  // Fallback gender inference from wardrobe item URLs & names when profile metadata is sparse
  if (!gender && items.length > 0) {
    let boyScore = 0;
    let girlScore = 0;
    let menScore = 0;
    let womenScore = 0;
    for (const it of items.slice(0, 80)) {
      const hay = `${it.name ?? ''} ${it.shortName ?? ''} ${it.productUrl ?? ''}`.toLowerCase();
      if (/(?:^|[^a-z])boys?(?:[^a-z]|$)/.test(hay)) boyScore++;
      if (/(?:^|[^a-z])girls?(?:[^a-z]|$)/.test(hay)) girlScore++;
      if (/(?:^|[^a-z])women'?s?(?:[^a-z]|$)/.test(hay)) womenScore++;
      else if (/(?:^|[^a-z])men'?s?(?:[^a-z]|$)/.test(hay)) menScore++;
    }
    if (boyScore >= 2 && boyScore > girlScore * 2) gender = 'boy';
    else if (girlScore >= 2 && girlScore > boyScore * 2) gender = 'girl';
    else if (womenScore >= 2 && womenScore > menScore * 2) gender = isChild ? 'girl' : 'women';
    else if (menScore >= 2 && menScore > womenScore * 2) gender = isChild ? 'boy' : 'men';
  }

  if (explicitAudience) {
    return { label: explicitAudience, gender };
  }

  let label: string | undefined;
  if (gender === 'boy') {
    if (ageYears !== null) label = `a ${Math.round(ageYears)}-year-old boy`;
    else if (isToddlerBySize) label = 'a toddler boy';
    else if (isBabyBySize) label = 'a baby boy';
    else label = 'a boy';
  } else if (gender === 'girl') {
    if (ageYears !== null) label = `a ${Math.round(ageYears)}-year-old girl`;
    else if (isToddlerBySize) label = 'a toddler girl';
    else if (isBabyBySize) label = 'a baby girl';
    else label = 'a girl';
  } else if (gender === 'women') {
    label = 'a woman';
  } else if (gender === 'men') {
    label = 'a man';
  } else if (isToddlerBySize) {
    label = 'a toddler';
  } else if (isBabyBySize) {
    label = 'a baby';
  }

  return { label, gender };
}

export function isWrongAudiencePick(
  pick: { name: string; productUrl?: string | null; whyItFits?: string },
  gender: AudienceGender,
): boolean {
  if (!gender) return false;
  const urlPath = (() => {
    if (!pick.productUrl) return '';
    try {
      return new URL(pick.productUrl).pathname.toLowerCase();
    } catch {
      return pick.productUrl.toLowerCase();
    }
  })();
  const name = pick.name.toLowerCase();
  const combined = `${name} ${urlPath}`;

  if (gender === 'boy' || gender === 'men') {
    // Explicit girls/women department in URL or product name
    if (/(?:^|[^a-z])(?:girls?|womens?|women)(?:[^a-z]|$)/.test(combined)) {
      if (!/(?:^|[^a-z])(?:boys?|unisex|gender[\s-]?neutral)(?:[^a-z]|$)/.test(combined)) {
        return true;
      }
    }
    // Unmistakably girls'/womens' garment cues when not marked boys/unisex
    if (
      /\b(ruffle|ruffled|flutter[\s-]?sleeve|skirt|skort|tutu|ballerina|mary[\s-]?jane|peplum|sundress|dress)\b/i.test(
        name,
      ) &&
      !/\b(dress[\s-]?(?:shirt|pant|pants|shoe|shoes|jacket|vest|sock|socks|belt|boot|boots)|boys?|men'?s?)\b/i.test(
        name,
      )
    ) {
      return true;
    }
  }

  if (gender === 'girl' || gender === 'women') {
    // Check boys/men while carefully NOT matching "women"
    const withoutWomen = combined.replace(/women'?s?/g, '');
    if (/(?:^|[^a-z])(?:boys?|mens?)(?:[^a-z]|$)/.test(withoutWomen)) {
      if (!/(?:^|[^a-z])(?:girls?|women'?s?|unisex|gender[\s-]?neutral)(?:[^a-z]|$)/.test(combined)) {
        return true;
      }
    }
  }

  return false;
}

// ── Item 12: Saved profile size prefill & retailer size-range mapping ───────

interface ParsedSizeEntry {
  categoryKey: string;
  size: string;
}

function parseSavedSizeEntries(sizes: unknown): ParsedSizeEntry[] {
  if (!Array.isArray(sizes)) return [];
  const out: ParsedSizeEntry[] = [];
  for (const entry of sizes) {
    if (typeof entry === 'string') {
      const m = entry.match(/^([^:]+):\s*(.+)$/);
      if (m) out.push({ categoryKey: m[1].trim().toLowerCase(), size: m[2].trim() });
      else if (entry.trim()) out.push({ categoryKey: 'clothing', size: entry.trim() });
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const cat = String(obj.category ?? obj.label ?? obj.type ?? obj.name ?? '').trim().toLowerCase();
      const val = String(obj.size ?? obj.value ?? obj.sizeLabel ?? '').trim();
      if (val) out.push({ categoryKey: cat || 'clothing', size: val });
    }
  }
  return out;
}

function matchStoreSizeLabel(savedSize: string, availableSizes?: string[]): string {
  if (!availableSizes || !availableSizes.length) return savedSize;
  const cleanSaved = savedSize.trim().toLowerCase();

  // 1. Exact case-insensitive match
  const exact = availableSizes.find((s) => s.trim().toLowerCase() === cleanSaved);
  if (exact) return exact.trim();

  // 2. Toddler/kid numeric size like "3T" -> match store range like "3-4", "3-4Y", "3T-4T", "3"
  const numMatch = cleanSaved.match(/^(\d{1,2})\s*(t|y)?$/i);
  if (numMatch) {
    const n = Number.parseInt(numMatch[1], 10);
    // Prefer range starting with n (e.g. "3-4" for 3T — Janie and Jack convention)
    const startRange = availableSizes.find((s) => {
      const m = s.trim().match(/^(\d{1,2})\s*[-–]\s*(\d{1,2})\s*[ty]?$/i);
      return m && Number.parseInt(m[1], 10) === n;
    });
    if (startRange) return startRange.trim();

    // Next try range containing n (e.g. "2-3" if "3-4" isn't listed)
    const containing = availableSizes.find((s) => {
      const m = s.trim().match(/^(\d{1,2})\s*[-–]\s*(\d{1,2})\s*[ty]?$/i);
      if (!m) return false;
      const lo = Number.parseInt(m[1], 10);
      const hi = Number.parseInt(m[2], 10);
      return n >= lo && n <= hi;
    });
    if (containing) return containing.trim();

    // Next try bare number match (e.g. "3" for "3T")
    const bare = availableSizes.find((s) => s.trim().toLowerCase() === String(n));
    if (bare) return bare.trim();
  }

  return savedSize;
}

export function resolveSavedSizeForCategory(
  sizes: unknown,
  category: string,
  availableSizes?: string[],
): string | null {
  const entries = parseSavedSizeEntries(sizes);
  if (!entries.length) return null;

  const catLower = category.toLowerCase();
  const findByPattern = (re: RegExp) => entries.find((e) => re.test(e.categoryKey))?.size ?? null;

  let saved: string | null = null;
  if (catLower === 'shoes') {
    saved = findByPattern(/\b(shoes?|footwear|sneakers?|boots?)\b/i);
  } else if (catLower === 'accessories') {
    saved = findByPattern(/\b(accessories?|hats?|belts?)\b/i);
  } else {
    // Check exact category first, then tops/bottoms, then general clothing
    saved =
      findByPattern(new RegExp(`\\b${catLower.replace(/s$/, '')}s?\\b`, 'i')) ??
      (catLower === 'shirts' || catLower === 'sweaters' || catLower === 'outerwear'
        ? findByPattern(/\b(tops?|upper)\b/i)
        : null) ??
      (catLower === 'pants' || catLower === 'shorts' ? findByPattern(/\b(bottoms?|lower)\b/i) : null) ??
      findByPattern(/\b(clothing|clothes|apparel|all|general|default|main)\b/i);
  }

  if (!saved) return null;
  return matchStoreSizeLabel(saved, availableSizes);
}

export function isSizeOnlyClarification(text: string | null | undefined): boolean {
  if (!text) return false;
  const s = text.trim().toLowerCase();
  if (!s) return false;
  if (!/\bsize\b/.test(s)) return false;
  // Don't suppress if it's also asking about garment type/category/color/brand/what it is
  if (/\b(type|category|color|colour|brand|what kind|unclear|garment|item)\b/.test(s)) return false;
  return true;
}

// ── Item 8: Build-outfits partial completion toast copy ─────────────────────

const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

export function formatBuildOutfitsDoneMessage(opts: {
  createdCount: number;
  requestedCount: number;
  rejectedReasons: string[];
  anchorItemId?: string | null;
  anchorBlockedReason?: string | null;
}): string {
  const { createdCount, requestedCount, rejectedReasons, anchorItemId, anchorBlockedReason } = opts;
  if (anchorBlockedReason && createdCount === 0) return anchorBlockedReason;

  const hitRepeatCap = rejectedReasons.some((r) => /^(?:overall_cap|scenario_cap):/.test(r));
  const hitDuplicate = rejectedReasons.some((r) => r === 'duplicate_composition' || r === 'rejected_exact');

  if (createdCount === 0) {
    if (hitRepeatCap) {
      return anchorItemId
        ? 'No new outfits made. Your repeat limits stopped more looks with that item.'
        : 'No new outfits made. Your repeat limits were reached.';
    }
    return anchorItemId
      ? 'No new outfits fit your wardrobe rules with that item.'
      : 'No new outfits fit your wardrobe rules and occasion tags.';
  }

  if (requestedCount > 0 && createdCount < requestedCount) {
    const missing = requestedCount - createdCount;
    const missingLabel =
      missing === 1 && ORDINAL[requestedCount]
        ? `the ${ORDINAL[requestedCount]}`
        : missing === 1
          ? 'the last one'
          : 'the rest';
    const cause = hitRepeatCap
      ? 'Your repeat limits'
      : hitDuplicate
        ? 'Existing outfits'
        : 'Your wardrobe rules';
    return `Made ${createdCount} of ${requestedCount}. ${cause} stopped ${missingLabel}.`;
  }

  return `Made ${createdCount} outfit${createdCount === 1 ? '' : 's'}.`;
}
