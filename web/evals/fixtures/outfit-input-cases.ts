// Generate outfits with the redesign's explicit inputs: occasion, weather, an optional item that must be in
// every look, a count and a free-text note. All pieces are invented (see wardrobe.ts).
import { SCENARIO_IDS as S, itemByName } from './wardrobe.ts';

export interface OutfitInputCase {
  id: string;
  scenarioId: string;
  weather: 'Hot' | 'Cold';
  anchor?: string; // item short name that must be in every look
  count: number;
  note?: string;
  // What the note asks for, checked in code (item short names or categories).
  mustIncludeInSome?: string[];
  mustIncludeInAll?: string[];
  mustExclude?: string[];
  mustExcludeCategory?: string[];
  // The anchor can't work with this occasion and weather: expect no looks and a reason, never a wrong look.
  expectBlocked?: boolean;
}

export const outfitInputCases: OutfitInputCase[] = [
  { id: 'hot-outing-anchor-linen', scenarioId: S.hot, weather: 'Hot', anchor: 'White Linen Short-Sleeve Shirt', count: 3 },
  { id: 'cold-anchor-jeans-fox-note', scenarioId: S.cold, weather: 'Cold', anchor: 'Dark Wash Jeans', count: 3,
    note: 'Use the Fox Cardigan as the warm layer in at least one look.', mustIncludeInSome: ['Fox Cardigan'] },
  { id: 'event-cold-anchor-vest-loafers', scenarioId: S.event, weather: 'Cold', anchor: 'Navy Velvet Vest', count: 3,
    note: 'Brown loafers in every look.', mustIncludeInAll: ['Brown Loafers'] },
  { id: 'home-hot-no-vests', scenarioId: S.home, weather: 'Hot', count: 3,
    note: 'No sleeveless vests today.', mustExclude: ['White Sleeveless Vest', 'Blue Sleeveless Vest'] },
  { id: 'event-hot-anchor-chino-shorts', scenarioId: S.event, weather: 'Hot', anchor: 'Khaki Chino Shorts', count: 3 },
  { id: 'cold-anchor-sandals-blocked', scenarioId: S.cold, weather: 'Cold', anchor: 'Tan Sandals', count: 3, expectBlocked: true },
  { id: 'hot-outing-dino-note-5', scenarioId: S.hot, weather: 'Hot', count: 5,
    note: 'Include the yellow dino tee in one look.', mustIncludeInSome: ['Yellow Dino Short-Sleeve Tee'] },
  { id: 'cold-no-cardigans-fleece', scenarioId: S.cold, weather: 'Cold', count: 3,
    note: 'No cardigans today; use the zip fleece for warmth.', mustExclude: ['Fox Cardigan', 'Bear Cardigan', 'Cream Cable Cardigan'], mustIncludeInSome: ['Navy Zip Fleece'] },
  { id: 'cold-anchor-cardigan-dark-denim', scenarioId: S.cold, weather: 'Cold', anchor: 'Fox Cardigan', count: 3,
    note: 'Pair it with dark denim. Layers must come off easily indoors.', mustIncludeInAll: ['Dark Wash Jeans'], mustExclude: ['Green Crewneck Sweatshirt', 'Grey Quarter-Zip Sweater'] },
];

export const anchorIdOf = (c: OutfitInputCase) => (c.anchor ? itemByName(c.anchor).id : null);
