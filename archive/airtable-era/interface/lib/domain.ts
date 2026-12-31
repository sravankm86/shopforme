// Storage-agnostic canonical domain DTOs & repository contract (7-entity core).
// Mirrors schema/postgres.sql so future Postgres/web clients and managed agents
// share one exact vocabulary while existing Airtable extensions stay untouched.

export const GARMENT_CATEGORIES = [
  'Shirts',
  'Sweaters',
  'Pants',
  'Shorts',
  'Outerwear',
  'One-pieces',
  'Sets',
  'Shoes',
  'Accessories',
] as const;

export const GARMENT_LAYERS = ['Base', 'Shoes', 'Dress Jacket', 'Warm', 'Insulation'] as const;
export const WEATHER_MODES = ['Hot', 'Cold', 'All'] as const;
export const SCENARIO_WEATHER_BANDS = ['Hot', 'Cold', 'Both'] as const;
export const SCENARIO_KINDS = ['Standing', 'Trip', 'One-off'] as const;
export const ITEM_STAGES = ['watchlist', 'ordered', 'owned', 'archived'] as const;
export const PIECE_STATUSES = [
  'Unconfirmed',
  'Kept',
  'Return started',
  'Returned',
  'Worn out',
  'Outgrown',
  'Passed on',
  'Out of style',
] as const;
export const WATCHLIST_DECISIONS = ['Liked', 'Passed'] as const;
export const WATCHLIST_RECOMMENDATIONS = ['Buy', 'No buy'] as const;
export const OUTFIT_ROLES = ['base', 'warm', 'insulation'] as const;
export const REJECTION_REASONS = ['Fit', 'Fabric', 'Color', 'Style', 'Matching', 'Other'] as const;
export const POLICY_KINDS = ['must', 'limit', 'preference'] as const;
export const POLICY_STATUSES = ['active', 'proposed', 'superseded', 'retired'] as const;
export const INSIGHT_STATUSES = ['Open', 'Accepted', 'Rejected', 'Closed'] as const;
export const ACTIVITY_KINDS = ['decision', 'question', 'agent_run'] as const;
export const ACTIVITY_STATUSES = [
  'logged',
  'open',
  'answered',
  'dismissed',
  'queued',
  'running',
  'succeeded',
  'partial',
  'failed',
] as const;
export const MEDIA_ENTITY_TYPES = ['user_reference', 'item', 'outfit_tryon'] as const;

export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number];
export type GarmentLayer = (typeof GARMENT_LAYERS)[number];
export type WeatherMode = (typeof WEATHER_MODES)[number];
export type ScenarioWeatherBand = (typeof SCENARIO_WEATHER_BANDS)[number];
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];
export type ItemStage = (typeof ITEM_STAGES)[number];
export type PieceStatus = (typeof PIECE_STATUSES)[number];
export type WatchlistDecision = (typeof WATCHLIST_DECISIONS)[number];
export type WatchlistRecommendation = (typeof WATCHLIST_RECOMMENDATIONS)[number];
export type OutfitRole = (typeof OUTFIT_ROLES)[number];
export type RejectionReason = (typeof REJECTION_REASONS)[number];
export type PolicyKind = (typeof POLICY_KINDS)[number];
export type PolicyStatus = (typeof POLICY_STATUSES)[number];
export type InsightStatus = (typeof INSIGHT_STATUSES)[number];
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];
export type MediaEntityType = (typeof MEDIA_ENTITY_TYPES)[number];

export interface SizeEntry {
  category: GarmentCategory;
  brand?: string;
  size: string;
  fitPreference?: string;
  notes?: string;
}

export interface BrandEntry {
  name: string;
  url?: string;
  isFavourite: boolean;
  fitNotes?: string;
  notes?: string;
}

export interface BudgetRuleEntry {
  scope: 'Annual' | 'Per item' | 'Per category' | string;
  category?: GarmentCategory;
  maxPriceCents: number;
  currency: string;
  notes?: string;
}

// 1. User (absorbs Users, Config, Sizes, Brands, Budget Rules)
export interface User {
  id: string;
  householdId: string;
  userKey: string;
  displayName: string;
  isActive: boolean;
  defaultCurrency: string;
  repeatCapOverall: number;
  repeatExemptCats: GarmentCategory[];
  tryonMode: 'off' | 'ai';
  homeLocation: string;
  sizes: SizeEntry[];
  brands: BrandEntry[];
  budgetRules: BudgetRuleEntry[];
  profile: Record<string, unknown>;
}

// 2. Scenario (absorbs Dressing Scenarios + Occasion Terms)
export interface Scenario {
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
  archivedAt: string | null;
  mapsToId: string | null;
}

// Decoupled media asset
export interface MediaAsset {
  id: string;
  entityType: MediaEntityType;
  entityId: string;
  storageUrl: string;
  thumbnailUrl?: string;
  sortOrder: number;
  isPrimary: boolean;
  isGenerated: boolean;
}

// 3. Item (unified My Wardrobe + Shopping Shortlist via ItemStage)
export interface Item {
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
  currency: string;
  purchasedOn: string | null;
  productUrl: string | null;
  orderRef: string | null;
  sku: string | null;
  decision: WatchlistDecision | null;
  recommendation: WatchlistRecommendation | null;
  reason: string;
  decidedOn: string | null;
  lastCheckedOn: string | null;
  isRejected: boolean;
  rejectReason: string;
  rejectionReasons: RejectionReason[];
  notes: string;
  collageCrop: string | null;
  collageCutoutUrl: string | null;
  scenarioIds: string[];
  media: MediaAsset[];
}

export interface OutfitItem {
  itemId: string;
  role: OutfitRole;
}

// 4. Outfit (tentative / live / broken derived purely from linked items' stage & status)
export interface Outfit {
  id: string;
  userId: string;
  scenarioId: string;
  outfitNumber: number;
  name: string;
  items: OutfitItem[];
  isLocked: boolean;
  isRejected: boolean;
  rejectReason: string;
  rejectionReasons: RejectionReason[];
  isRetired: boolean;
  isTentative?: boolean;
  isLive?: boolean;
  isBroken?: boolean;
  tryonSignature: string | null;
  tryonGeneratedBy: string | null;
  lastUpdatedBy: string;
  media: MediaAsset[];
}

// 5. Policy (unified Rules + Styling Preferences partitioned strictly by kind)
export interface Policy {
  id: string;
  userId: string;
  kind: PolicyKind;
  status: PolicyStatus;
  title: string;
  statement: string;
  scenarioId: string | null;
  categories: GarmentCategory[];
  weatherBand: WeatherMode | null;
  params: Record<string, unknown>;
  sourceQuote: string;
  sourceKey: string;
  supersedesPolicyId: string | null;
}

// 6. Insight (lean replacement for Gaps)
export interface Insight {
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

// 7. Activity (unified Decisions audit log, Questions UI inbox, and managed AgentRun)
export interface ActivityEntry {
  id: string;
  userId: string;
  kind: ActivityKind;
  status: ActivityStatus;
  title: string;
  body: string;
  answerText: string | null;
  jobName: string | null;
  triggerSource: string | null;
  modelName: string | null;
  itemId: string | null;
  outfitId: string | null;
  policyId: string | null;
  insightId: string | null;
  payload: Record<string, unknown>;
  inputTokens: number;
  outputTokens: number;
  createdAt: string;
  finishedAt: string | null;
}

/**
 * Storage-agnostic data boundary for the upcoming hosted Postgres/web app
 * and managed agents. Existing Airtable extensions continue running via @airtable/blocks.
 */
export interface WardrobeRepository {
  getUser(userId: string): Promise<User>;
  listScenarios(userId: string): Promise<Scenario[]>;
  listItems(userId: string, filter?: {stage?: ItemStage[]}): Promise<Item[]>;
  listOutfits(userId: string): Promise<Outfit[]>;
  listPolicies(userId: string, filter?: {kinds?: PolicyKind[]}): Promise<Policy[]>;
  listInsights(userId: string): Promise<Insight[]>;
  listOpenQuestions(userId: string): Promise<ActivityEntry[]>;
  /** Promote a watchlisted item to ordered/owned in one atomic update (auto-graduates outfits). */
  transitionItemStage(itemId: string, stage: ItemStage, patch?: Partial<Pick<Item, 'status' | 'purchasedOn' | 'priceCents' | 'orderRef'>>): Promise<void>;
  updateOutfitJudgment(
    outfitId: string,
    patch: {isLocked?: boolean; isRejected?: boolean; rejectReason?: string; rejectionReasons?: RejectionReason[]}
  ): Promise<void>;
  updateItemFeedback(
    itemId: string,
    patch: {decision?: WatchlistDecision | null; stage?: ItemStage; status?: PieceStatus; isRejected?: boolean; rejectReason?: string; rejectionReasons?: RejectionReason[]}
  ): Promise<void>;
  updateInsightStatus(insightId: string, status: InsightStatus, resolverItemIds?: string[]): Promise<void>;
}
