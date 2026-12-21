// Judge-watchlist eval cases against the synthetic wardrobe. gold = expected recommendation.
import { fakeUuid, SCENARIO_IDS as S } from './wardrobe.ts';

export interface WatchCase {
  id: string;
  gold: 'Buy' | 'No buy';
  why: string;
  target: { brandName: string; name: string; category: string; layer: string; color: string; priceCents: number | null; weatherMode: 'Hot' | 'Cold' | 'All'; scenarioIds: string[] };
}

const t = (brandName: string, name: string, category: string, layer: string, color: string, priceCents: number | null, weatherMode: 'Hot' | 'Cold' | 'All', scenarioIds: string[]) =>
  ({ brandName, name, category, layer, color, priceCents, weatherMode, scenarioIds });

export const watchCases: WatchCase[] = [
  { id: 'coat-fills-gap', gold: 'Buy', why: 'fills the open warm-coat gap within the coat budget', target: t('Hanna Andersson', 'Kids Puffer Jacket', 'Outerwear', 'Warm', 'Navy', 7800, 'Cold', [S.cold]) },
  { id: 'sneaker-fills-gap', gold: 'Buy', why: 'second everyday sneaker, open gap, within shoe budget', target: t('Stride Rite', 'Made2Play Sneaker', 'Shoes', 'Shoes', 'Grey', 5495, 'All', [S.hot, S.cold]) },
  { id: 'jeans-fills-gap', gold: 'Buy', why: 'second dark jeans, open gap, in budget', target: t('Zara', 'Slim Dark Jeans', 'Pants', 'Base', 'Dark Wash', 2990, 'All', [S.cold, S.event]) },
  { id: 'exact-dup-tee', gold: 'No buy', why: 'same navy short-sleeve tee already owned', target: t('Primary', 'Navy Short-Sleeve Tee', 'Shirts', 'Base', 'Navy', 1400, 'All', [S.home, S.hot]) },
  { id: 'dup-cardigan', gold: 'No buy', why: 'fourth cardigan, cold warm layers already plentiful and no gap', target: t('Janie and Jack', 'Navy Knit Cardigan', 'Sweaters', 'Warm', 'Navy', 4400, 'Cold', [S.cold, S.event]) },
  { id: 'over-budget-tee', gold: 'No buy', why: 'tee at $68 breaks the $45 rule and duplicates many tees', target: t('Ralph Lauren', 'Cotton Jersey Tee', 'Shirts', 'Base', 'White', 6800, 'All', [S.hot]) },
  { id: 'over-budget-coat', gold: 'No buy', why: 'coat at $189 breaks the $90 coat rule', target: t('Patagonia', 'Down Sweater Hoody', 'Outerwear', 'Warm', 'Black', 18900, 'Cold', [S.cold]) },
  { id: 'pullover-sweatshirt', gold: 'No buy', why: 'pullover conflicts with layers-come-off-easily preference; no gap', target: t('Gap', 'Logo Pullover Hoodie', 'Sweaters', 'Warm', 'Grey', 3495, 'Cold', [S.cold]) },
  { id: 'dup-shorts', gold: 'No buy', why: 'many shorts already, no gap', target: t('Primary', 'Navy Knit Shorts', 'Shorts', 'Base', 'Navy', 1200, 'All', [S.home, S.hot]) },
  { id: 'dup-overall', gold: 'No buy', why: 'same denim overall owned', target: t('Zara', 'Denim Overall', 'One-pieces', 'Base', 'Medium Wash', 2990, 'All', [S.hot, S.cold]) },
  { id: 'boots-alt', gold: 'No buy', why: 'boots already owned; not a gap; borderline', target: t('Zara', 'Brown Lace-Up Boots', 'Shoes', 'Shoes', 'Brown', 4590, 'Cold', [S.cold, S.event]) },
  { id: 'pajama-outing', gold: 'No buy', why: 'second pajama set tagged for outings conflicts with no-pajamas-outside rule', target: t('Hanna Andersson', 'Dino Pajama Set', 'Sets', 'Base', 'Green', 4200, 'All', [S.hot]) },
  { id: 'synthetic-polo', gold: 'No buy', why: 'same synthetic golf polo as the rejected piece', target: t('Gap', 'Synthetic Golf Polo', 'Shirts', 'Base', 'White', 2495, 'All', [S.hot, S.event]) },
  { id: 'rain-boots', gold: 'Buy', why: 'no wet-weather shoes; pairs with owned rain jacket; in budget', target: t('Hunter', 'Kids First Classic Rain Boots', 'Shoes', 'Shoes', 'Navy', 6000, 'Cold', [S.cold]) },
  { id: 'sun-hat', gold: 'No buy', why: 'accessory with no gap; low value', target: t('Zara', 'Bucket Hat', 'Accessories', 'Base', 'Beige', 1590, 'Hot', [S.hot]) },
  { id: 'event-blazer', gold: 'No buy', why: 'second dress jacket; event already covered by velvet vest; $120 over budget', target: t('Janie and Jack', 'Wool Blazer', 'Outerwear', 'Dress Jacket', 'Navy', 12000, 'All', [S.event]) },
  { id: 'white-sneakers-alt', gold: 'No buy', why: 'second white canvas sneaker; the gap asks for a different everyday pair', target: t('Gap', 'Canvas Low-Top Sneakers', 'Shoes', 'Shoes', 'White', 3495, 'All', [S.hot, S.cold, S.event]) },
  { id: 'grey-fleece', gold: 'No buy', why: 'second zip fleece, warm layers plentiful', target: t('Patagonia', 'Baby Synchilla Fleece Jacket', 'Outerwear', 'Warm', 'Grey', 6900, 'Cold', [S.cold]) },
  { id: 'linen-shorts', gold: 'No buy', why: 'six shorts owned, no gap', target: t('Zara', 'Linen Bermuda Shorts', 'Shorts', 'Base', 'Ecru', 2290, 'Hot', [S.hot, S.event]) },
  { id: 'blue-jeans-gap', gold: 'Buy', why: 'second pair of jeans fills the jeans gap; different wash', target: t('Gap', 'Pull-On Straight Jeans', 'Pants', 'Base', 'Medium Wash', 2995, 'All', [S.cold]) },
  { id: 'half-zip-pullover', gold: 'No buy', why: 'half-zip pullover breaks easy-off layering rule', target: t('Janie and Jack', 'The Half Zip Sweater', 'Sweaters', 'Warm', 'Navy', 2799, 'Cold', [S.cold]) },
].map((c) => ({ ...c, gold: c.gold as 'Buy' | 'No buy' }));

export const watchTargetId = (c: WatchCase) => fakeUuid(`watch-${c.id}`);
