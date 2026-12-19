// Storage-agnostic canonical domain DTOs & repository contract.
// Mirrors schema/postgres.sql so Airtable extensions and future Postgres/web
// clients share one exact type vocabulary and domain boundary.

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
export const ACQUISITION_STATUSES = ['Owned', 'Ordered', 'Returned', 'Cancelled', 'Uncertain'] as const;
export const WATCHLIST_STATUSES = ['Watchlisted', 'Promoting', 'Purchased', 'Archived'] as const;
export const WATCHLIST_DECISIONS = ['Liked', 'Passed'] as const;
export const WATCHLIST_RECOMMENDATIONS = ['Buy', 'No buy'] as const;
export const OUTFIT_PIECE_ROLES = ['base', 'warm', 'insulation', 'pick'] as const;
export const REJECTION_REASONS = ['Fit', 'Fabric', 'Color', 'Style', 'Matching', 'Other'] as const;
export const RULE_KINDS = ['Must', 'Limit'] as const;
export const RULE_STATUSES = ['Active', 'Proposed', 'Superseded', 'Retired'] as const;
export const INSIGHT_STATUSES = ['Open', 'Accepted', 'Rejected', 'Closed'] as const;

export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number];
export type GarmentLayer = (typeof GARMENT_LAYERS)[number];
export type WeatherMode = (typeof WEATHER_MODES)[number];
export type ScenarioWeatherBand = (typeof SCENARIO_WEATHER_BANDS)[number];
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];
export type PieceStatus = (typeof PIECE_STATUSES)[number];
export type AcquisitionStatus = (typeof ACQUISITION_STATUSES)[number];
export type WatchlistStatus = (typeof WATCHLIST_STATUSES)[number];
export type WatchlistDecision = (typeof WATCHLIST_DECISIONS)[number];
export type WatchlistRecommendation = (typeof WATCHLIST_RECOMMENDATIONS)[number];
export type OutfitPieceRole = (typeof OUTFIT_PIECE_ROLES)[number];
export type RejectionReason = (typeof REJECTION_REASONS)[number];
export type RuleKind = (typeof RULE_KINDS)[number];
export type RuleStatus = (typeof RULE_STATUSES)[number];
export type InsightStatus = (typeof INSIGHT_STATUSES)[number];

export interface User {
  id: string;
  householdId: string;
  userKey: string;
  displayName: string;
  isActive: boolean;
}

export interface UserSettings {
  userId: string;
  defaultCurrency: string;
  repeatCapOverall: number;
  repeatExemptCategories: GarmentCategory[];
  tryonMode: 'off' | 'ai';
}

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
  isActive: boolean;
  archivedAt: string | null;
  mapsToId: string | null;
}

export interface MediaAsset {
  id: string;
  entityType: 'user_reference' | 'wardrobe_item' | 'watchlist_item' | 'outfit_tryon';
  entityId: string;
  storageUrl: string;
  thumbnailUrl?: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface WardrobeItem {
  id: string;
  userId: string | null;
  brandName: string;
  itemName: string;
  shortName: string;
  category: GarmentCategory;
  layer: GarmentLayer;
  color: string;
  sizeLabel: string;
  weatherMode: WeatherMode;
  status: PieceStatus;
  acquisitionStatus: AcquisitionStatus;
  purchasedOn: string | null;
  priceCents: number | null;
  currency: string;
  productUrl: string | null;
  scenarioIds: string[];
  isRejected: boolean;
  rejectReason: string;
  rejectionReasons: RejectionReason[];
  notes: string;
  sourceWatchlistId: string | null;
  media: MediaAsset[];
}

export interface WatchlistItem {
  id: string;
  userId: string;
  brandName: string;
  productName: string;
  shortName: string;
  category: GarmentCategory | null;
  layer: GarmentLayer | null;
  color: string;
  sizeLabel: string;
  weatherMode: WeatherMode;
  priceCents: number | null;
  originalPriceCents: number | null;
  currency: string;
  productUrl: string | null;
  status: WatchlistStatus;
  decision: WatchlistDecision | null;
  recommendation: WatchlistRecommendation | null;
  reason: string;
  passReason: string;
  rejectionReasons: RejectionReason[];
  notes: string;
  scenarioIds: string[];
  media: MediaAsset[];
}

export interface OutfitPiece {
  role: OutfitPieceRole;
  wardrobeItemId?: string;
  watchlistItemId?: string;
}

export interface Outfit {
  id: string;
  userId: string;
  scenarioId: string;
  outfitNumber: number;
  name: string;
  pieces: OutfitPiece[];
  watchlistOriginIds: string[];
  isLocked: boolean;
  isRejected: boolean;
  rejectReason: string;
  rejectionReasons: RejectionReason[];
  isRetired: boolean;
  tryonSignature: string | null;
  tryonGeneratedBy: string | null;
  lastUpdatedBy: string;
  media: MediaAsset[];
}

export interface Rule {
  id: string;
  userId: string;
  kind: RuleKind;
  title: string;
  description: string;
  category: GarmentCategory | null;
  scenarioId: string | null;
  weatherBand: ScenarioWeatherBand | null;
  params: Record<string, unknown>;
  sourceQuote: string;
  status: RuleStatus;
  supersedesRuleId: string | null;
}

export interface StylingPreference {
  id: string;
  userId: string;
  scenarioId: string | null;
  categories: GarmentCategory[];
  weatherBand: WeatherMode | null;
  preferenceText: string;
  sourceQuote: string;
  sourceKey: string;
  isActive: boolean;
}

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
  resolverWardrobeItemIds: string[];
}

export interface AgentRun {
  id: string;
  userId: string;
  jobName: string;
  triggerSource: 'app' | 'schedule' | 'webhook' | 'chat';
  status: 'queued' | 'running' | 'succeeded' | 'partial' | 'failed';
  inputTokens: number;
  outputTokens: number;
  startedAt: string;
  finishedAt: string | null;
}

/**
 * Backend-agnostic data boundary.
 * Current Airtable extensions read/write via @airtable/blocks hooks;
 * the upcoming hosted Postgres/REST web app implements this interface directly.
 */
export interface WardrobeRepository {
  listScenarios(userId: string): Promise<Scenario[]>;
  listWardrobe(userId: string): Promise<WardrobeItem[]>;
  listWatchlist(userId: string): Promise<WatchlistItem[]>;
  listOutfits(userId: string): Promise<Outfit[]>;
  listInsights(userId: string): Promise<Insight[]>;
  updateOutfitJudgment(
    outfitId: string,
    patch: {isLocked?: boolean; isRejected?: boolean; rejectReason?: string; rejectionReasons?: RejectionReason[]}
  ): Promise<void>;
  updateWatchlistDecision(
    watchlistItemId: string,
    patch: {decision: WatchlistDecision | null; status?: WatchlistStatus; passReason?: string; rejectionReasons?: RejectionReason[]}
  ): Promise<void>;
  updateInsightStatus(insightId: string, status: InsightStatus, resolverIds?: string[]): Promise<void>;
}
