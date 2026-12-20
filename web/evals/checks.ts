// Deterministic taste checks for outfits, built from the user's own outfit feedback.
import type { FixtureItem } from './fixtures/wardrobe.ts';

export interface LookCheck { hard: string[]; soft: string[] }

export function checkLook(
  look: { itemId: string; role: string }[],
  scenarioSlug: string,
  weatherBand: string,
  byId: Map<string, FixtureItem>,
): LookCheck {
  const hard: string[] = [];
  const soft: string[] = [];
  const its = look.map((e) => byId.get(e.itemId)).filter((x): x is FixtureItem => !!x);
  const count = (k: string) => its.filter((i) => i.kind === k).length;
  const tops = count('top'), bottoms = count('bottom'), sets = count('set'), ones = count('onepiece');
  const warms = its.filter((i) => i.kind === 'warm');

  // Structure: one complete base outfit, nothing doubled
  if (sets > 1 || ones > 1 || tops > 1 || bottoms > 1) hard.push('doubled_piece');
  if (sets === 1 && (tops > 0 || bottoms > 0 || ones > 0)) hard.push('set_split_or_padded');
  if (ones === 1 && bottoms > 0) hard.push('bottom_under_onepiece');
  if (sets === 0 && ones === 0 && (tops === 0 || bottoms === 0)) hard.push('incomplete_base');
  if (ones === 1 && tops === 0 && sets === 0) soft.push('onepiece_without_top');
  if (warms.length > 1) soft.push('two_warm_layers');

  if (scenarioSlug === 'home') {
    if (warms.length) hard.push('home_warm_layer');
    if (its.some((i) => i.sleeve === 'long')) hard.push('home_long_sleeve');
    if (its.some((i) => i.bottomType === 'pants')) hard.push('home_pants');
    if (its.some((i) => i.kind === 'shoes')) soft.push('home_shoes');
  } else {
    if (its.some((i) => i.pajama)) hard.push('pajama_outside');
  }
  if (weatherBand === 'Hot') {
    if (its.some((i) => i.weatherMode === 'Cold')) hard.push('cold_piece_in_hot');
    if (warms.length) hard.push('warm_layer_in_hot');
  }
  if (weatherBand === 'Cold') {
    if (!warms.length) hard.push('cold_without_warm_layer');
    if (its.some((i) => i.weatherMode === 'Hot')) hard.push('hot_piece_in_cold');
    if (its.some((i) => i.bottomType === 'shorts')) hard.push('shorts_in_cold');
    if (warms.some((w) => w.pullover)) soft.push('pullover_layer');
  }
  if (scenarioSlug === 'event' && its.some((i) => i.shortName === 'Tan Sandals')) soft.push('sandals_at_event');
  return { hard, soft };
}
