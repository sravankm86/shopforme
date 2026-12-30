// Dec 30: Find similar (the only Find since #108). Each case is a watched item; the search is told
// what it is (lib/similar-find.ts) and must return other options of the same kind. Made-up items,
// no one's real wardrobe. Needs Google Search grounding (paid tier).
export interface SimilarCase {
  id: string;
  audience: string;
  sizes: string;
  item: { brandName: string; name: string; color: string; category: string; weatherMode: 'Hot' | 'Cold' | 'All' };
}

export const similarCases: SimilarCase[] = [
  { id: 'men-linen-shirt', audience: 'a man', sizes: 'M shirts', item: { brandName: 'J.Crew', name: 'Baird McNutt Irish linen shirt', color: 'Light blue', category: 'Shirts', weatherMode: 'Hot' } },
  { id: 'women-mid-calf-boots', audience: 'a woman', sizes: 'US 8 shoes', item: { brandName: 'Sam Edelman', name: 'Leather mid-calf riding boots', color: 'Black', category: 'Shoes', weatherMode: 'Cold' } },
  { id: 'toddler-cardigan', audience: 'a toddler boy', sizes: '4T clothes', item: { brandName: 'Janie and Jack', name: 'Cable knit button cardigan', color: 'Navy', category: 'Sweaters', weatherMode: 'Cold' } },
];
