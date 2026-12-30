export type GarmentCategory =
  | 'Shirts'
  | 'Sweaters'
  | 'Pants'
  | 'Shorts'
  | 'Outerwear'
  | 'One-pieces'
  | 'Sets'
  | 'Shoes'
  | 'Accessories';

export type GarmentLayer = 'Base' | 'Shoes' | 'Dress Jacket' | 'Warm';
export type WeatherMode = 'Hot' | 'Cold' | 'All';
export type ScenarioWeatherBand = 'Hot' | 'Cold' | 'Both';
export type ScenarioKind = 'Standing' | 'Trip' | 'One-off';
export type ItemStage = 'watchlist' | 'ordered' | 'owned' | 'archived';
export type PieceStatus =
  | 'Unconfirmed'
  | 'Kept'
  | 'Return started'
  | 'Returned'
  | 'Worn out'
  | 'Outgrown'
  | 'Passed on'
  | 'Out of style';
export type RejectionReason = 'Fit' | 'Fabric' | 'Color' | 'Style' | 'Matching' | 'Other';
export type InsightStatus = 'Open' | 'Accepted' | 'Rejected' | 'Closed';

export const GARMENT_CATEGORIES: GarmentCategory[] = [
  'Shirts',
  'Sweaters',
  'Pants',
  'Shorts',
  'Outerwear',
  'One-pieces',
  'Sets',
  'Shoes',
  'Accessories',
];

export const GARMENT_LAYERS: GarmentLayer[] = [
  'Base',
  'Shoes',
  'Dress Jacket',
  'Warm',
];

export const REJECTION_REASONS: RejectionReason[] = [
  'Fit',
  'Fabric',
  'Color',
  'Style',
  'Matching',
  'Other',
];

export interface MediaThumb {
  id: string;
  isPrimary: boolean;
  isGenerated: boolean;
  sortOrder?: number;
  createdAt?: string;
}

export interface MemberRecord {
  id: string;
  userKey: string;
  displayName: string;
  isActive: boolean;
  defaultCurrency: string;
  repeatCapOverall: number;
  repeatExemptCats: GarmentCategory[];
  tryonMode: string;
  // REMOVE WITH TRYON_BLIND_GRADING / OUTFIT_COMPARE_MODELS
  aiCompareEnabled?: boolean;
  tryonGradingEnabled?: boolean;
  homeLocation: string;
  /** Dec 27: the Google email that may connect Muse to this profile (users.external_auth_id). */
  externalAuthId?: string | null;
  sizes: Record<string, unknown>[];
  brands: Record<string, unknown>[];
  budgetRules: Record<string, unknown>[];
  referenceMedia: MediaThumb[];
  /** Dec 26: Settings > Profile and limits > How the stylist picks. */
  stylist?: { preferUnused: boolean; suggestToBuy: boolean };
  /** Dec 28: Settings > Share from iPhone. Whether this profile's Shortcut key is on, and since when. */
  shortcut?: { on: boolean; since?: string };
  /** Dec 29: the saved order of Shop, Wardrobe and Outfits, as ids. */
  order?: Partial<Record<'shop' | 'wardrobe' | 'outfits', string[]>>;
}

/** Dec 26: Settings > Inspirations. One photo of an outfit he loves, the note read from it, and its occasions. */
export interface InspirationRecord {
  id: string;
  scenarioIds: string[];
  note: string;
  mediaId: string | null;
  createdAt: string;
}

export interface ScenarioRecord {
  id: string;
  userId: string | null;
  name: string;
  slug: string;
  icon: string;
  brief: string;
  kind: ScenarioKind;
  weatherBand: ScenarioWeatherBand;
  targetOutfits: number;
  repeatCap: number;
  sortOrder: number;
  startDate: string | null;
  endDate: string | null;
  location: string | null;
  isActive: boolean;
}

export interface ItemRecord {
  /** Dec 27: "/api/media/<id>" of the item's clean single-item photo, which collages use. */
  collageCutoutUrl?: string | null;
  id: string;
  userId: string | null;
  stage: ItemStage;
  status: PieceStatus;
  wasWatchlisted: boolean;
  brandName: string;
  name: string;
  shortName: string;
  category: GarmentCategory;
  layer: GarmentLayer;
  color: string;
  sizeLabel: string;
  weatherMode: WeatherMode;
  priceCents: number | null;
  originalPriceCents: number | null;
  /** Dec 30: the price when it was kept (null until kept, or before the column exists). */
  keptPriceCents?: number | null;
  currency: string;
  purchasedOn: string | null;
  productUrl: string | null;
  orderRef: string | null;
  sku: string | null;
  decision: 'Liked' | 'Passed' | null;
  recommendation: 'Buy' | 'No buy' | null;
  reason: string;
  isRejected: boolean;
  rejectReason: string;
  rejectionReasons: RejectionReason[];
  notes: string;
  scenarioIds: string[];
  media: MediaThumb[];
  liveUsageCount: number;
  wearTraits?: { sleeves?: 'long'|'short'|'none'; closure?: 'buttons'|'zip'|'none'; hem?: 'cuffable'|'none' } | null;
}

export interface OutfitEdge {
  itemId: string;
  role: 'base' | 'warm';
}

export interface OutfitRecord {
  notes?: string;
  id: string;
  userId: string;
  scenarioId: string;
  outfitNumber: number;
  name: string;
  isLocked: boolean;
  isRejected: boolean;
  rejectReason: string;
  rejectionReasons: RejectionReason[];
  isRetired: boolean;
  isTentative: boolean;
  isBroken: boolean;
  isLive: boolean;
  tryonSignature: string | null;
  verifiedTryonId?: string | null;
  staleTryonId?: string | null;
  tryonTaskStatus?: string | null;
  tryonGeneratedBy: string | null;
  lastUpdatedBy: string;
  items: OutfitEdge[];
  media: MediaThumb[];
}

export interface PolicyRecord {
  id: string;
  kind: 'must' | 'limit' | 'preference';
  status: string;
  title: string;
  statement: string;
}

export interface InsightRecord {
  id: string;
  userId: string;
  scenarioId: string | null;
  category: GarmentCategory | null;
  layer: GarmentLayer | null;
  weatherBand: ScenarioWeatherBand | null;
  problem: string;
  solution: string;
  evidence: string;
  status: InsightStatus;
  resolverItemIds: string[];
}

export interface IntakeResult { itemId?: string; aiFilledFields?: string[]; needsClarification?: unknown }

// REMOVE WITH TRYON_BLIND_GRADING
export interface ClientGradingCandidate {
  label: 'A' | 'B' | 'C' | 'D';
  layer?: 'Base' | 'Warm';
  imageUrl: string | null;
  failed: boolean;
}

// REMOVE WITH TRYON_BLIND_GRADING
export interface ClientGradingSet {
  id: string;
  outfitId: string;
  status: 'open';
  createdAt: string;
  candidates: ClientGradingCandidate[];
}

export interface ActivityRecord {
  aiFilledFields?: string[];
  needsClarification?: string | null;
  result?: IntakeResult;
  payload?: {
    result?: IntakeResult;
    scenarioId?: string|null;
    count?: number;
    anchorItemId?: string;
    weather?: 'Hot'|'Cold';
    batchId?: string;
    autoTryon?: boolean;
    outfitMode?: string;
    parentRunId?: string;
    createdCount?: number;
    requestedCount?: number;
    createdOutfitIds?: string[];
    createdItemIds?: string[];
    createdMediaIds?: string[];
    // REMOVE WITH TRYON_BLIND_GRADING
    gradingSetId?: string;
    tryonMode?: 'classic' | 'grading';
    layers?: ('Base' | 'Warm')[];
    wear?: import('../lib/wear').WearChoice;
    keepItemIds?: string[];
    skipKinds?: string[];
    wearKinds?: Record<string, unknown>;
    note?: string;
    emptyWhy?: import('../lib/empty-generate').EmptyWhy;
    closest?: import('../lib/empty-generate').ClosestOutfit;
    inspired?: boolean;
    /** Dec 30: why a Generate fell short, board items that sat out, and the short-sheet fixes it ran with. */
    shortWhy?: import('../lib/empty-generate').ShortWhy;
    sitOut?: string[];
    withoutIds?: string[];
    allowOnceId?: string;
    /** Dec 27: each new outfit's score against the bar (1 to 5) and what would close the gap. */
    barScores?: Record<string, { s: number; g: string }>;
    barRetired?: string[];
  };
  id: string;
  kind: 'decision' | 'question' | 'agent_run';
  status: string;
  title: string;
  body: string;
  answerText: string | null;
  jobName: string | null;
  triggerSource: string | null;
  retryOf?: string | null;
  modelName: string | null;
  itemId: string | null;
  outfitId: string | null;
  inputTokens: number;
  outputTokens: number;
  createdAt: string;
  finishedAt: string | null;
}

export interface WardrobePayload {
  household: { id: string; name: string };
  authEmail: string;
  members: MemberRecord[];
  activeUserId: string;
  scenarios: ScenarioRecord[];
  items: ItemRecord[];
  outfits: OutfitRecord[];
  policies: PolicyRecord[];
  insights: InsightRecord[];
  questions: ActivityRecord[];
  agentRuns: ActivityRecord[];
  seenPickIds?: string[];
  inspirations?: InspirationRecord[];
  // REMOVE WITH TRYON_BLIND_GRADING / OUTFIT_COMPARE_MODELS
  aiCompareAvailable?: boolean;
  tryonGradingAvailable?: boolean;
  openGradingSets?: ClientGradingSet[];
}
