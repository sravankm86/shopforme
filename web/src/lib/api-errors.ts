// Dec 22: validation errors reach the person, so say which field and how to fix it,
// never the validator's own text ("String must contain at most 120 character(s)").
import type { ZodIssue } from 'zod';

const FIELD: Record<string, string> = {
  name: 'Name', notes: 'Note', note: 'Note', fixNote: 'Note', rejectReason: 'Reason', brandName: 'Brand',
  homeLocation: 'Home location', location: 'Location', brief: 'Description', color: 'Color', size: 'Size',
  productUrl: 'Product link', url: 'Link', sku: 'SKU', orderRef: 'Order number', items: 'Items',
  scenarioId: 'Occasion', scenarioIds: 'Occasions', category: 'Category', layer: 'Layer', priceCents: 'Price',
  displayName: 'Name', repeatCapOverall: 'Repeat cap', targetOutfits: 'Number of outfits', repeatCap: 'Repeat limit',
};

export function plainIssue(issue: ZodIssue | undefined, fallback: string): string {
  if (!issue) return fallback;
  const key = [...issue.path].reverse().find((p) => typeof p === 'string') as string | undefined;
  const field = (key && FIELD[key]) || (key ? key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim() : 'This field');
  const i = issue as ZodIssue & { maximum?: number | bigint; minimum?: number | bigint; type?: string };
  if (issue.code === 'too_big') {
    if (i.type === 'string') return `${field} is too long. Keep it to ${i.maximum} characters or fewer.`;
    if (i.type === 'array') return `${field}: choose ${i.maximum} or fewer.`;
    return `${field} is too high. Use ${i.maximum} or less.`;
  }
  if (issue.code === 'too_small') {
    if (i.type === 'string') return Number(i.minimum) <= 1 ? `${field} can't be empty.` : `${field} needs at least ${i.minimum} characters.`;
    if (i.type === 'array') return Number(i.minimum) <= 1 ? `${field}: choose at least one.` : `${field}: choose at least ${i.minimum}.`;
    return `${field} is too low. Use ${i.minimum} or more.`;
  }
  if (issue.code === 'invalid_string' && (issue as { validation?: string }).validation === 'url') return `${field} needs to be a web link starting with https://`;
  if (issue.code === 'invalid_enum_value') return `${field}: pick one of the options.`;
  return `${field} isn't valid. Check it and try again.`;
}
