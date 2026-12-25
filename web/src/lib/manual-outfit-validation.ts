/**
 * Manual outfit rules (single source of truth for picker, editor warnings, and API save).
 * - Hard errors (manualOutfitPieceIssue): block saving (unavailable, rejected, not confirmed owned, inactive occasion, wrong layer).
 * - Soft warnings (manualOutfitPieceWarnings): shown clearly to the user, but DO NOT block saving:
 *   - Occasion mismatch when piece has non-empty occasion preferences that omit the outfit's occasion (empty = OK with any occasion).
 *   - Weather mismatch when outfit weather is Hot/Cold and piece weatherMode does not include it (All fits Hot and Cold).
 */
export interface ManualPiece {
  stage: string;
  status: string;
  isRejected: boolean;
  layer: string;
  weatherMode: string;
  scenarioIds: string[];
  /** Shop decision on a to-buy item: Passed means hidden. */
  decision?: string | null;
}

export interface ManualOccasion {
  id: string;
  name: string;
  weatherBand: string;
  isActive: boolean;
}

export function manualOutfitPieceIssue(
  piece: ManualPiece | undefined,
  occasion: ManualOccasion | undefined,
  role: 'base' | 'warm',
): string | null {
  if (!piece) return 'Piece is unavailable in this profile.';
  if (piece.isRejected) return 'Piece is rejected or out of style.';
  // Dec 24 (his words): "An outfit can contain to buy items or owned items." A to-buy item counts unless it was hidden.
  if (piece.stage === 'watchlist') {
    if (piece.decision === 'Passed') return 'This to-buy item is hidden.';
  } else if (piece.stage !== 'owned' || piece.status !== 'Kept') return 'Piece is not confirmed as owned.';
  if (!occasion?.isActive) return 'Choose an active occasion.';
  if ((piece.layer === 'Warm') !== (role === 'warm')) {
    return role === 'warm' ? 'Choose a warm-layer piece.' : 'Move this warm-layer piece to Warm.';
  }
  return null;
}

export function manualOutfitPieceWarnings(
  piece: ManualPiece | undefined,
  occasion: ManualOccasion | undefined,
  outfitWeatherMode?: string,
): string[] {
  if (!piece || !occasion) return [];
  const warnings: string[] = [];

  // Empty occasion preference = OK with any occasion.
  if (piece.scenarioIds.length > 0 && !piece.scenarioIds.includes(occasion.id)) {
    warnings.push(`Occasion mismatch: not tagged for ${occasion.name}.`);
  }

  const targetWeather =
    outfitWeatherMode !== undefined
      ? outfitWeatherMode === 'Both'
        ? 'All'
        : outfitWeatherMode
      : occasion.weatherBand !== 'Both'
        ? occasion.weatherBand
        : 'All';

  if (targetWeather !== 'All' && piece.weatherMode !== 'All' && piece.weatherMode !== targetWeather) {
    warnings.push(`Weather mismatch: ${piece.weatherMode} piece in a ${targetWeather} outfit.`);
  }

  return warnings;
}
