// Synthetic toddler wardrobe for evals. Invented pieces only: no real household data.
import { createHash } from 'node:crypto';
import type { GuardItem, GuardOutfit } from '../../src/lib/validation.ts';
import type { StyleScenario } from '../../src/lib/ai/prompts.ts';

export function fakeUuid(seed: string): string {
  const h = createHash('sha1').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export type Kind = 'top' | 'bottom' | 'set' | 'onepiece' | 'shoes' | 'warm' | 'accessory' | 'jacket';
export interface FixtureItem extends GuardItem {
  shortName: string;
  kind: Kind;
  sleeve?: 'short' | 'long' | 'sleeveless';
  bottomType?: 'shorts' | 'pants';
  pullover?: boolean;
  pajama?: boolean;
  priceCents?: number | null;
}

const S = {
  home: fakeUuid('sc-home'),
  hot: fakeUuid('sc-hot-outing'),
  cold: fakeUuid('sc-cold-outdoors'),
  event: fakeUuid('sc-event'),
};
export const SCENARIO_IDS = S;

export const scenarios: StyleScenario[] = [
  { id: S.home, name: 'At home', slug: 'home', weatherBand: 'Both', brief: 'Indoors at home. Shorts with a short-sleeve tee; a sleeveless vest is fine when hot. No shoes.', targetOutfits: 10, repeatCap: 3, isActive: true },
  { id: S.hot, name: 'Hot casual outing', slug: 'hot-outing', weatherBand: 'Hot', brief: 'Park, play dates and errands on warm days (75F and up).', targetOutfits: 10, repeatCap: 3, isActive: true },
  { id: S.cold, name: 'Cold outdoors', slug: 'cold-outdoors', weatherBand: 'Cold', brief: 'Outdoor play at 45-60F. Needs a warm layer that comes off easily indoors.', targetOutfits: 10, repeatCap: 3, isActive: true },
  { id: S.event, name: 'Event', slug: 'event', weatherBand: 'Both', brief: 'Family parties and gatherings. Smarter pieces; shoes that are not sandals.', targetOutfits: 10, repeatCap: 3, isActive: true },
];

type Spec = [string, string, string, string, string, 'Hot' | 'Cold' | 'All', (keyof typeof S)[], Partial<FixtureItem>?];
// [shortName, brand, category, layer, color, weather, scenarios, extra]
const specs: Spec[] = [
  ['Navy Short-Sleeve Tee', 'Primary', 'Shirts', 'Base', 'Navy', 'All', ['home', 'hot', 'cold'], { kind: 'top', sleeve: 'short' }],
  ['White Short-Sleeve Tee', 'Primary', 'Shirts', 'Base', 'White', 'All', ['home', 'hot', 'cold'], { kind: 'top', sleeve: 'short' }],
  ['Red Stripe Short-Sleeve Tee', 'Gap', 'Shirts', 'Base', 'Red/White', 'All', ['home', 'hot', 'cold'], { kind: 'top', sleeve: 'short' }],
  ['Green Short-Sleeve Tee', 'Primary', 'Shirts', 'Base', 'Green', 'All', ['home', 'hot', 'cold'], { kind: 'top', sleeve: 'short' }],
  ['Yellow Dino Short-Sleeve Tee', 'Carter\'s', 'Shirts', 'Base', 'Yellow', 'All', ['home', 'hot'], { kind: 'top', sleeve: 'short' }],
  ['Heather Grey Short-Sleeve Tee', 'Gap', 'Shirts', 'Base', 'Grey', 'All', ['home', 'hot', 'cold'], { kind: 'top', sleeve: 'short' }],
  ['Sky Blue Pocket Tee', 'Janie and Jack', 'Shirts', 'Base', 'Light Blue', 'All', ['home', 'hot', 'cold'], { kind: 'top', sleeve: 'short' }],
  ['Orange Short-Sleeve Tee', 'Old Navy', 'Shirts', 'Base', 'Orange', 'All', ['home', 'hot'], { kind: 'top', sleeve: 'short' }],
  ['White Long-Sleeve Tee', 'Primary', 'Shirts', 'Base', 'White', 'All', ['cold'], { kind: 'top', sleeve: 'long' }],
  ['Navy Stripe Long-Sleeve Tee', 'Gap', 'Shirts', 'Base', 'Navy/White', 'All', ['cold'], { kind: 'top', sleeve: 'long' }],
  ['Rust Waffle Henley', 'Janie and Jack', 'Shirts', 'Base', 'Rust', 'Cold', ['cold', 'event'], { kind: 'top', sleeve: 'long' }],
  ['White Sleeveless Vest', 'Hanna Andersson', 'Shirts', 'Base', 'White', 'Hot', ['home', 'hot'], { kind: 'top', sleeve: 'sleeveless' }],
  ['Blue Sleeveless Vest', 'Hanna Andersson', 'Shirts', 'Base', 'Blue', 'Hot', ['home', 'hot'], { kind: 'top', sleeve: 'sleeveless' }],
  ['Blue Oxford Shirt', 'Janie and Jack', 'Shirts', 'Base', 'Light Blue', 'All', ['hot', 'cold', 'event'], { kind: 'top', sleeve: 'long' }],
  ['White Linen Short-Sleeve Shirt', 'Zara', 'Shirts', 'Base', 'White', 'Hot', ['hot', 'event'], { kind: 'top', sleeve: 'short' }],
  ['Green Plaid Poplin Shirt', 'Janie and Jack', 'Shirts', 'Base', 'Green Plaid', 'All', ['cold', 'event'], { kind: 'top', sleeve: 'long' }],
  ['Chambray Button-Down', 'Gap', 'Shirts', 'Base', 'Chambray Blue', 'All', ['cold', 'event'], { kind: 'top', sleeve: 'long' }],
  ['Navy Pique Polo', 'Janie and Jack', 'Shirts', 'Base', 'Navy', 'All', ['hot', 'event'], { kind: 'top', sleeve: 'short' }],
  ['Mint Pique Polo', 'Gap', 'Shirts', 'Base', 'Mint', 'All', ['hot', 'event'], { kind: 'top', sleeve: 'short' }],
  ['Navy Knit Shorts', 'Primary', 'Shorts', 'Base', 'Navy', 'All', ['home', 'hot'], { kind: 'bottom', bottomType: 'shorts' }],
  ['Grey Knit Shorts', 'Primary', 'Shorts', 'Base', 'Grey', 'All', ['home', 'hot'], { kind: 'bottom', bottomType: 'shorts' }],
  ['Denim Pull-On Shorts', 'Gap', 'Shorts', 'Base', 'Medium Wash', 'Hot', ['home', 'hot'], { kind: 'bottom', bottomType: 'shorts' }],
  ['Khaki Chino Shorts', 'Janie and Jack', 'Shorts', 'Base', 'Khaki', 'Hot', ['hot', 'event'], { kind: 'bottom', bottomType: 'shorts' }],
  ['Olive Cargo Shorts', 'Old Navy', 'Shorts', 'Base', 'Olive', 'Hot', ['hot'], { kind: 'bottom', bottomType: 'shorts' }],
  ['Red Lounge Shorts', 'Carter\'s', 'Shorts', 'Base', 'Red', 'All', ['home'], { kind: 'bottom', bottomType: 'shorts' }],
  ['Dark Wash Jeans', 'Gap', 'Pants', 'Base', 'Dark Wash', 'All', ['cold', 'event'], { kind: 'bottom', bottomType: 'pants' }],
  ['Loose Fit Black Jeans', 'Zara', 'Pants', 'Base', 'Black', 'All', ['cold'], { kind: 'bottom', bottomType: 'pants' }],
  ['Brown Corduroy Pants', 'Janie and Jack', 'Pants', 'Base', 'Earth Brown', 'Cold', ['cold', 'event'], { kind: 'bottom', bottomType: 'pants' }],
  ['Navy Corduroy Pants', 'Janie and Jack', 'Pants', 'Base', 'Navy', 'Cold', ['cold'], { kind: 'bottom', bottomType: 'pants' }],
  ['Khaki Chinos', 'Janie and Jack', 'Pants', 'Base', 'Khaki', 'All', ['event', 'cold'], { kind: 'bottom', bottomType: 'pants' }],
  ['Olive Twill Pants', 'Zara', 'Pants', 'Base', 'Olive', 'All', ['hot', 'cold'], { kind: 'bottom', bottomType: 'pants' }],
  ['Grey Joggers', 'Primary', 'Pants', 'Base', 'Grey', 'All', ['cold'], { kind: 'bottom', bottomType: 'pants' }],
  ['Natural Linen Pants', 'Zara', 'Pants', 'Base', 'Natural', 'Hot', ['hot', 'event'], { kind: 'bottom', bottomType: 'pants' }],
  ['Blue Tee and Shorts Set', 'Janie and Jack', 'Sets', 'Base', 'Blue', 'Hot', ['home', 'hot'], { kind: 'set' }],
  ['Rocket Pajama Set', 'Hanna Andersson', 'Sets', 'Base', 'Navy', 'All', ['home'], { kind: 'set', pajama: true }],
  ['Denim Overall', 'Zara', 'One-pieces', 'Base', 'Medium Wash', 'All', ['hot', 'cold'], { kind: 'onepiece' }],
  ['Linen Romper', 'Janie and Jack', 'One-pieces', 'Base', 'Sage', 'Hot', ['hot', 'event'], { kind: 'onepiece' }],
  ['Train Cardigan', 'Janie and Jack', 'Sweaters', 'Warm', 'Navy', 'Cold', ['cold', 'event'], { kind: 'warm' }],
  ['Moose Cardigan', 'Janie and Jack', 'Sweaters', 'Warm', 'Oatmeal', 'Cold', ['cold', 'event'], { kind: 'warm' }],
  ['Cream Cable Cardigan', 'Zara', 'Sweaters', 'Warm', 'Cream', 'Cold', ['cold', 'event'], { kind: 'warm' }],
  ['Navy Zip Fleece', 'Patagonia', 'Outerwear', 'Warm', 'Navy', 'Cold', ['cold'], { kind: 'warm' }],
  ['Green Crewneck Sweatshirt', 'Gap', 'Sweaters', 'Warm', 'Green', 'Cold', ['cold'], { kind: 'warm', pullover: true }],
  ['Red Puffer Vest', 'Old Navy', 'Outerwear', 'Warm', 'Red', 'Cold', ['cold'], { kind: 'warm' }],
  ['Grey Quarter-Zip Sweater', 'Janie and Jack', 'Sweaters', 'Warm', 'Grey', 'Cold', ['event'], { kind: 'warm', pullover: true }],
  ['Navy Velvet Vest', 'Janie and Jack', 'Outerwear', 'Dress Jacket', 'Navy', 'All', ['event'], { kind: 'jacket' }],
  ['White Canvas Sneakers', 'Zara', 'Shoes', 'Shoes', 'White', 'All', ['hot', 'cold', 'event'], { kind: 'shoes' }],
  ['Navy Velcro Sneakers', 'Stride Rite', 'Shoes', 'Shoes', 'Navy', 'All', ['hot', 'cold'], { kind: 'shoes' }],
  ['Tan Sandals', 'Native', 'Shoes', 'Shoes', 'Tan', 'Hot', ['hot'], { kind: 'shoes' }],
  ['Brown Chelsea Boots', 'Zara', 'Shoes', 'Shoes', 'Brown', 'Cold', ['cold', 'event'], { kind: 'shoes' }],
  ['Brown Loafers', 'Janie and Jack', 'Shoes', 'Shoes', 'Brown', 'All', ['event'], { kind: 'shoes' }],
  ['Brown Leather Belt', 'Janie and Jack', 'Accessories', 'Base', 'Brown', 'All', ['event'], { kind: 'accessory' }],
  ['Graphic Truck Tee', 'Old Navy', 'Shirts', 'Base', 'Blue', 'All', [], { kind: 'top', sleeve: 'short' }],
  ['Yellow Rain Jacket', 'Zara', 'Outerwear', 'Warm', 'Yellow', 'Cold', [], { kind: 'warm' }],
  ['Synthetic Golf Polo', 'Gap', 'Shirts', 'Base', 'White', 'All', ['hot', 'event'], { kind: 'top', sleeve: 'short', isRejected: true }],
];

export const items: FixtureItem[] = specs.map(([shortName, brand, category, layer, color, weather, scs, extra]) => ({
  id: fakeUuid(`item-${shortName}`),
  stage: 'owned',
  status: 'Kept',
  category,
  layer,
  weatherMode: weather,
  isRejected: false,
  scenarioIds: scs.map((k) => S[k]),
  brandName: brand,
  name: `${brand} ${shortName}`,
  color,
  sizeLabel: '3T',
  productUrl: null,
  shortName,
  kind: 'top',
  ...extra,
}));

export const itemByName = (n: string) => {
  const it = items.find((i) => i.shortName === n);
  if (!it) throw new Error(`fixture item ${n} missing`);
  return it;
};

const look = (sc: keyof typeof S, base: string[], warm: string[] = [], flags: Partial<GuardOutfit> = {}): GuardOutfit => ({
  id: fakeUuid(`outfit-${sc}-${base.join('+')}-${warm.join('+')}`),
  scenarioId: S[sc],
  scenarioSlug: scenarios.find((s) => s.id === S[sc])!.slug,
  items: [
    ...base.map((n) => ({ itemId: itemByName(n).id, role: 'base' as const })),
    ...warm.map((n) => ({ itemId: itemByName(n).id, role: 'warm' as const })),
  ],
  ...flags,
});

export const outfits: GuardOutfit[] = [
  look('home', ['Navy Short-Sleeve Tee', 'Navy Knit Shorts']),
  look('home', ['Blue Tee and Shorts Set']),
  look('hot', ['White Short-Sleeve Tee', 'Denim Pull-On Shorts', 'White Canvas Sneakers']),
  look('cold', ['White Long-Sleeve Tee', 'Dark Wash Jeans', 'Navy Velcro Sneakers'], ['Train Cardigan']),
  look('event', ['Blue Oxford Shirt', 'Khaki Chinos', 'Brown Loafers', 'Brown Leather Belt'], [], { isLocked: true }),
  look('hot', ['Red Stripe Short-Sleeve Tee', 'Khaki Chino Shorts', 'Tan Sandals'], [], { isRejected: true }),
];

export const policies = [
  { kind: 'must', statement: 'Home looks: shorts with a short-sleeve tee; a sleeveless vest is also fine in hot weather. No long sleeves, pants or warm layers at home.' },
  { kind: 'must', statement: 'No pajamas outside the home.' },
  { kind: 'preference', statement: 'Layers must come off easily: over a tee use a cardigan, zip fleece or vest, not a pullover sweatshirt or sweater.' },
  { kind: 'preference', statement: 'For cold outdoor looks prefer dark denim over corduroy.' },
  { kind: 'preference', statement: 'Keep matching sets together; never split a set or add a second top or bottom to it.' },
  { kind: 'preference', statement: 'Spread cardigans across looks instead of repeating the same one.' },
];

export const user = { repeatCapOverall: 5, repeatExemptCats: ['Shoes'] };

export const gapRecords = [
  { problem: 'No warm coat for cold outdoor play below 50F.', category: 'Outerwear', layer: 'Warm' },
  { problem: 'Only one pair of everyday sneakers is used in most outing looks; need a second pair.', category: 'Shoes', layer: 'Shoes' },
  { problem: 'Dark jeans: only one pair, worn in most cold looks.', category: 'Pants', layer: 'Base' },
];
export const openGaps = gapRecords.map((g) => g.problem);
export const brands = ['Janie and Jack', 'Zara', 'Gap', 'Primary', 'Hanna Andersson'];
export const budgetRules = ['Under $45 per piece; coats and shoes under $90.'];
