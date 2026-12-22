import type { GarmentCategory, ItemRecord, OutfitRecord, ScenarioRecord } from './types';

/** Grid tiles ask for a small preview (400 or 800 px wide); viewers ask for the original. */
export function mediaUrl(assetId: string, width?: 400 | 800): string {
  return `/api/media/${assetId}${width ? `?w=${width}` : ''}`;
}

export function sortedMedia<T extends { isPrimary: boolean; sortOrder?: number; createdAt?: string }>(
  media: T[],
): T[] {
  return [...media].sort(
    (a, b) =>
      Number(b.isPrimary) - Number(a.isPrimary) ||
      (b.createdAt ?? '').localeCompare(a.createdAt ?? '') ||
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0),
  );
}

/** Generated slot 1 is the full warm-layer look; slot 0 is the base look.
 * Keep the same order in every outfit gallery and cover. */
export function sortedOutfitMedia(outfit: Pick<OutfitRecord,'media'|'verifiedTryonId'>) {
  const media = sortedMedia(outfit.media);
  const rank = (m: typeof media[number]) => m.isGenerated && m.sortOrder === 1 ? 0 :
    m.isGenerated && m.sortOrder === 0 ? 2 : m.id === outfit.verifiedTryonId ? 1 : 3;
  return media.sort((a,b) => rank(a) - rank(b));
}

export function outfitCoverMediaId(outfit: Pick<OutfitRecord,'media'|'verifiedTryonId'>): string|null {
  return sortedOutfitMedia(outfit)[0]?.id ?? null;
}

export function sortedTryonCandidates<T extends {layer?: 'Base'|'Warm'}>(candidates: T[]): T[] {
  return [...candidates].sort((a,b) => Number(b.layer === 'Warm') - Number(a.layer === 'Warm'));
}

export function primaryMediaId(
  media: { id: string; isPrimary: boolean; sortOrder?: number; createdAt?: string }[],
): string | null {
  if (!media.length) return null;
  return sortedMedia(media)[0].id;
}

export function formatMoney(cents: number | null | undefined, currency = 'USD'): string {
  if (cents === null || cents === undefined) return '';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.trim() || 'USD',
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(0)}`;
  }
}

export function categoryGlyph(category: GarmentCategory): string {
  switch (category) {
    case 'Shirts':
      return '👕';
    case 'Sweaters':
      return '🧶';
    case 'Pants':
      return '👖';
    case 'Shorts':
      return '🩳';
    case 'Outerwear':
      return '🧥';
    case 'One-pieces':
      return '👗';
    case 'Sets':
      return '👔';
    case 'Shoes':
      return '👟';
    case 'Accessories':
      return '👜';
  }
}

export function scenarioGlyph(scenario?: ScenarioRecord | null): string {
  if (!scenario) return '✨';
  if (scenario.icon?.trim()) return scenario.icon.trim();
  const s = `${scenario.slug} ${scenario.name}`.toLowerCase();
  if (s.includes('work') || s.includes('office')) return '💼';
  if (s.includes('home') || s.includes('lounge')) return '🏠';
  if (s.includes('gym') || s.includes('sport') || s.includes('active')) return '🏃';
  if (s.includes('date') || s.includes('dinner') || s.includes('evening')) return '🥂';
  if (s.includes('trip') || s.includes('travel') || s.includes('vacation')) return '✈️';
  if (s.includes('event') || s.includes('party') || s.includes('wedding')) return '🎉';
  return '☀️';
}

export function shortPieceLabel(item?: ItemRecord | null): string {
  if (!item) return 'Piece';
  return item.shortName.trim() || item.name.trim();
}

export function outfitMatchesWeather(
  outfit: OutfitRecord,
  itemById: Map<string, ItemRecord>,
  weather: 'All' | 'Hot' | 'Cold',
): boolean {
  if (weather === 'All') return true;
  const baseItems = outfit.items
    .filter((e) => e.role === 'base')
    .map((e) => itemById.get(e.itemId))
    .filter((i): i is ItemRecord => Boolean(i));
  if (!baseItems.length) return true;
  if (weather === 'Hot') {
    const hasWarmLayer = outfit.items.some((e) => e.role === 'warm');
    if (hasWarmLayer) return false;
    return baseItems.every((i) => i.weatherMode === 'Hot' || i.weatherMode === 'All');
  }
  return baseItems.every((i) => i.weatherMode === 'Cold' || i.weatherMode === 'All');
}

export function isDiscoveryItem(item: ItemRecord): boolean {
  return item.stage === 'watchlist' && /discovery\s*\(job\s*[38]\)/i.test(item.reason || '');
}

export function estimateGeminiCostUsd(inputTokens: number, outputTokens: number, modelName?: string | null): string {
  // REMOVE WITH OUTFIT_COMPARE_MODELS
  if ((modelName || '').toLowerCase() === 'compare') return 'compare';
  const isPro = (modelName || '').toLowerCase().includes('pro');
  const inRate = isPro ? 1.25 / 1_000_000 : 0.15 / 1_000_000;
  const outRate = isPro ? 10.0 / 1_000_000 : 0.6 / 1_000_000;
  const cost = inputTokens * inRate + outputTokens * outRate;
  if (cost < 0.0001) return '<$0.001';
  return `$${cost.toFixed(4)}`;
}

export const UPLOAD_PHOTO_ERROR = "Couldn't upload the photo. Try again.";

const RESIZE_THRESHOLD_BYTES = 2.5 * 1024 * 1024;
const MAX_UPLOAD_DIMENSION = 1600;

async function preparePhotoForUpload(file: File): Promise<File> {
  if (
    file.size <= RESIZE_THRESHOLD_BYTES ||
    typeof document === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  ) {
    return file;
  }
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_UPLOAD_DIMENSION / Math.max(bmp.width, bmp.height));
    const width = Math.max(1, Math.round(bmp.width * scale));
    const height = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bmp.close();
      return file;
    }
    ctx.drawImage(bmp, 0, 0, width, height);
    bmp.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85),
    );
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg') || 'photo.jpg', {
      type: 'image/jpeg',
    });
  } catch {
    return file;
  }
}

export async function uploadMediaFile(
  file: File,
  entityType: 'user_reference' | 'item' | 'outfit_tryon',
  entityId: string,
  userId?: string,
  isPrimary = false,
): Promise<string> {
  const ready = await preparePhotoForUpload(file);
  const form = new FormData();
  form.append('file', ready);
  form.append('entityType', entityType);
  form.append('entityId', entityId);
  if (userId) form.append('userId', userId);
  form.append('isPrimary', String(Boolean(isPrimary)));

  let res: Response;
  try {
    res = await fetch('/api/media/upload', {
      method: 'POST',
      body: form,
    });
  } catch {
    throw new Error(UPLOAD_PHOTO_ERROR);
  }

  const data = (await res.json().catch(() => ({}))) as {
    media?: { id: string };
    error?: string;
  };
  if (!res.ok || !data.media?.id) {
    const msg = data.error && !/failed to fetch/i.test(data.error) ? data.error : UPLOAD_PHOTO_ERROR;
    throw new Error(msg);
  }
  return data.media.id;
}
