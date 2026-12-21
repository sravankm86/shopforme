// Find items with the redesign's explicit inputs. Category, max price and brands are hard filters;
// occasion, weather and the note are preferences. Needs Google Search grounding (paid tier).
export interface DiscoveryCase {
  id: string;
  category?: string;
  scenarioName?: string;
  weatherMode?: 'Hot' | 'Cold' | 'All';
  maxPriceCents?: number | null;
  brands?: string[]; // empty or missing = the saved brand list
  note?: string;
}

export const discoveryCases: DiscoveryCase[] = [
  { id: 'none-given-thin-categories' },
  { id: 'shoes-under-60', category: 'Shoes', maxPriceCents: 6000 },
  { id: 'cold-outerwear-zara-gap', category: 'Outerwear', weatherMode: 'Cold', brands: ['Zara', 'Gap'], maxPriceCents: 9000 },
  { id: 'event-shirt-note', category: 'Shirts', scenarioName: 'Event', note: 'A collared shirt in a solid colour, not white.' },
  { id: 'hot-shorts-one-brand', category: 'Shorts', weatherMode: 'Hot', brands: ['Primary'], maxPriceCents: 3000 },
  { id: 'boy-cold-sweaters-under-50', category: 'Sweaters', scenarioName: 'Cold outdoors', weatherMode: 'Cold', brands: ['Janie and Jack'], maxPriceCents: 5000, note: 'Open front or cardigan only, no pullovers.' },
];
