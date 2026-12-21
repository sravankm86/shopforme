/** Match the picker, save preflight, and API validation using one rule. */
export interface ManualPiece {
  stage: string;
  status: string;
  isRejected: boolean;
  layer: string;
  weatherMode: string;
  scenarioIds: string[];
}
export interface ManualOccasion {
  id: string;
  name: string;
  weatherBand: string;
  isActive: boolean;
}
export function manualOutfitPieceIssue(piece: ManualPiece | undefined, occasion: ManualOccasion | undefined, role: 'base'|'warm'): string | null {
  if (!piece) return 'Piece is unavailable in this profile.';
  if (piece.isRejected) return 'Piece is rejected or out of style.';
  if (piece.stage !== 'owned' || piece.status !== 'Kept') return 'Piece is not confirmed as owned.';
  if (!occasion?.isActive) return 'Choose an active occasion.';
  if (!piece.scenarioIds.includes(occasion.id)) {
    return piece.scenarioIds.length ? `Not tagged for ${occasion.name}. Update its occasions in Wardrobe or choose another occasion.` : `No occasion tags. Tag this piece for ${occasion.name} in Wardrobe.`;
  }
  if (occasion.weatherBand !== 'Both' && piece.weatherMode !== 'All' && piece.weatherMode !== occasion.weatherBand) {
    return `Weather mismatch: ${piece.weatherMode} piece in a ${occasion.weatherBand} occasion.`;
  }
  if ((piece.layer === 'Warm') !== (role === 'warm')) return role === 'warm' ? 'Choose a warm-layer piece.' : 'Move this warm-layer piece to Warm.';
  return null;
}
