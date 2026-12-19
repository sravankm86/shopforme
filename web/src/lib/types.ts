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

export const REJECTION_REASONS: RejectionReason[] = [
  'Fit',
  'Fabric',
  'Color',
  'Style',
  'Matching',
  'Other',
];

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

export const PIECE_STATUSES: PieceStatus[] = [
  'Unconfirmed',
  'Kept',
  'Return started',
  'Returned',
  'Worn out',
  'Outgrown',
  'Passed on',
  'Out of style',
];

export interface ProfileSummary {
  id: string;
  userKey: string;
  displayName: string;
  defaultCurrency: string;
  repeatCapOverall: number;
  tryonMode: string;
  homeLocation: string;
  sizes: { category?: string; brand?: string; size?: string; fitPreference?: string }[];
  brands: { name?: string; url?: string; isFavourite?: boolean; fitNotes?: string }[];
  budgetRules: { scope?: string; category?: string; maxPriceCents?: number; currency?: string }[];
}

export interface ShellData {
  email: string;
  householdId: string;
  activeUser: ProfileSummary;
  profiles: ProfileSummary[];
  openQuestionsCount: number;
}

export interface ScenarioDTO {
  id: string;
  name: string;
  slug: string;
  icon: string;
  kind: string;
  weatherBand: string;
  targetOutfits: number;
  repeatCap: number;
}

export interface ItemCardDTO {
  id: string;
  stage: ItemStage;
  status: PieceStatus;
  brandName: string;
  name: string;
  shortName: string;
  category: string;
  layer: string;
  color: string;
  sizeLabel: string;
  weatherMode: string;
  priceCents: number | null;
  originalPriceCents: number | null;
  currency: string;
  productUrl: string | null;
  decision: 'Liked' | 'Passed' | null;
  recommendation: 'Buy' | 'No buy' | null;
  reason: string;
  isRejected: boolean;
  notes: string;
  imageUrl: string | null;
}

export interface OutfitPieceDTO {
  itemId: string;
  role: 'base' | 'warm' | 'insulation';
  name: string;
  shortName: string;
  brandName: string;
  category: string;
  layer: string;
  imageUrl: string | null;
}

export interface OutfitCardDTO {
  id: string;
  scenarioId: string;
  scenarioName: string;
  scenarioIcon: string;
  outfitNumber: number;
  name: string;
  isLocked: boolean;
  isRejected: boolean;
  rejectReason: string;
  rejectionReasons: string[];
  tryonUrl: string | null;
  pieces: OutfitPieceDTO[];
}

export interface InsightDTO {
  id: string;
  scenarioName: string | null;
  category: string | null;
  layer: string | null;
  weatherBand: string | null;
  problem: string;
  solution: string;
  evidence: string;
  status: InsightStatus;
  createdAt: string;
}

export interface ActivityDTO {
  id: string;
  kind: 'decision' | 'question' | 'agent_run';
  status: string;
  title: string;
  body: string;
  answerText: string | null;
  jobName: string | null;
  modelName: string | null;
  inputTokens: number;
  outputTokens: number;
  createdAt: string;
}

export function formatMoney(cents: number | null, currency = 'USD'): string {
  if (cents === null || cents === undefined) return '';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(2)}`;
  }
}
