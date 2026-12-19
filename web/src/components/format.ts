import type { GarmentCategory, ItemRecord, OutfitRecord, ScenarioRecord } from './types';

export function mediaUrl(assetId: string): string {
  return `/api/media/${assetId}`;
}

export function primaryMediaId(media: { id: string; isPrimary: boolean }[]): string | null {
  if (!media.length) return null;
  return (media.find((m) => m.isPrimary) ?? media[0]).id;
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
    const hasWarmLayer = outfit.items.some((e) => e.role === 'warm' || e.role === 'insulation');
    if (hasWarmLayer) return false;
    return baseItems.every((i) => i.weatherMode === 'Hot' || i.weatherMode === 'All');
  }
  return baseItems.every((i) => i.weatherMode === 'Cold' || i.weatherMode === 'All');
}

export function isDiscoveryItem(item: ItemRecord): boolean {
  return item.stage === 'watchlist' && /discovery\s*\(job\s*[38]\)/i.test(item.reason || '');
}

export function estimateGeminiCostUsd(inputTokens: number, outputTokens: number, modelName?: string | null): string {
  const isPro = (modelName || '').toLowerCase().includes('pro');
  const inRate = isPro ? 1.25 / 1_000_000 : 0.15 / 1_000_000;
  const outRate = isPro ? 10.0 / 1_000_000 : 0.6 / 1_000_000;
  const cost = inputTokens * inRate + outputTokens * outRate;
  if (cost < 0.0001) return '<$0.001';
  return `$${cost.toFixed(4)}`;
}

export async function uploadMediaFile(
  file: File,
  entityType: 'user_reference' | 'item' | 'outfit_tryon',
  entityId: string,
  userId?: string,
  isPrimary = false,
): Promise<string> {
  const presign = await fetch('/api/media/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      entityType,
      entityId,
      userId,
      contentType: file.type || 'image/jpeg',
      isPrimary,
    }),
  });
  const data = (await presign.json()) as {
    asset?: { id: string };
    uploadUrl?: string;
    error?: string;
  };
  if (!presign.ok || !data.uploadUrl || !data.asset) {
    throw new Error(data.error || 'Could not start photo upload');
  }

  const putRes = await fetch(data.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'image/jpeg' },
    body: file,
  });
  if (!putRes.ok) {
    throw new Error(`Upload to R2 failed (${putRes.status})`);
  }
  return data.asset.id;
}
