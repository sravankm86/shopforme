// Dec 27 (his words): "This UX is not clean and is not following our design principles of clean layouts. Make sure this
// pages is fixed and this does not repeat in any other pages". Sizes, brands and budgets are rows that show their values,
// with Edit and Remove; Add and Edit open a full page. These helpers read and write the stored shape the stylist already
// reads (sizes: category, size, fit_preference, notes; brands: name, url, notes, is_favourite, avoid, categories; budgets: scope, category,
// currency, max_price_cents, notes), and keep any field they don't know about.

export type Entry = Record<string, unknown>;
export type BudgetScope = 'Per item' | 'Per category' | 'Annual';
export const BUDGET_SCOPES: BudgetScope[] = ['Per item', 'Per category', 'Annual'];

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

export interface SizeDraft { category: string; size: string; fit: string; notes: string }
export interface BrandDraft { name: string; url: string; notes: string; avoid: boolean; categories: string[] }
export interface BudgetDraft { scope: BudgetScope; category: string; max: string; notes: string }

export const sizeDraft = (e?: Entry): SizeDraft => ({ category: str(e?.category), size: str(e?.size), fit: str(e?.fit_preference), notes: str(e?.notes) });
export const brandDraft = (e?: Entry): BrandDraft => ({ name: str(e?.name ?? e?.brand), url: str(e?.url), notes: str(e?.notes), avoid: e?.avoid === true, categories: Array.isArray(e?.categories) ? (e!.categories as unknown[]).map(str).filter(Boolean) : [] });
export function budgetDraft(e?: Entry): BudgetDraft {
  const scope = BUDGET_SCOPES.find((s) => s === str(e?.scope)) ?? (str(e?.category) ? 'Per category' : 'Per item');
  return { scope, category: str(e?.category), max: budgetMax(e), notes: str(e?.notes) };
}

/** The most to spend, in whole currency units, from max_price_cents or an older max or limit field. */
export function budgetMax(e?: Entry): string {
  if (!e) return '';
  const cents = Number(e.max_price_cents);
  if (Number.isFinite(cents) && cents > 0) return String(Math.round(cents) / 100);
  const old = Number(str(e.max ?? e.limit).replace(/[^0-9.]/g, ''));
  return Number.isFinite(old) && old > 0 ? String(old) : '';
}

export const sizeOk = (d: SizeDraft) => !!d.category && !!d.size.trim();
export const brandOk = (d: BrandDraft) => !!d.name.trim() && (!d.url.trim() || /^https?:\/\/\S+$/i.test(d.url.trim()));
export const budgetOk = (d: BudgetDraft) => { const n = Number(d.max); return !!d.max.trim() && Number.isFinite(n) && n > 0; };

const clean = (e: Entry) => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== '' && v !== undefined));
export function sizeEntry(d: SizeDraft, old: Entry = {}): Entry {
  return clean({ ...old, category: d.category, size: d.size.trim(), fit_preference: d.fit.trim() || undefined, notes: d.notes.trim() || undefined });
}
export function brandEntry(d: BrandDraft, old: Entry = {}): Entry {
  const { brand: _brand, role: _role, ...rest } = old;
  void _brand; void _role;
  // Dec 27: a favourite or a brand to avoid, for any item (no categories) or for the item types chosen.
  return { ...clean({ ...rest, name: d.name.trim(), url: d.url.trim() || undefined, notes: d.notes.trim() || undefined }), is_favourite: !d.avoid, avoid: d.avoid, categories: d.categories };
}
export function budgetEntry(d: BudgetDraft, currency: string, old: Entry = {}): Entry {
  const { max: _max, limit: _limit, ...rest } = old;
  void _max; void _limit;
  return { ...clean({ ...rest, scope: d.scope, currency: str(old.currency) || currency, max_price_cents: Math.round(Number(d.max) * 100), notes: d.notes.trim() || undefined }), category: d.scope === 'Per category' && d.category ? d.category : null };
}

export const money = (amount: string, currency: string) => {
  const n = Number(amount);
  if (!amount || !Number.isFinite(n)) return '';
  const text = n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return currency === 'USD' || !currency ? '$' + text : currency + ' ' + text;
};
export const sizeTitle = (e: Entry) => str(e.category) || str(e.brand) || 'Size';
export const sizeSub = (e: Entry) => [str(e.size), str(e.fit_preference)].filter(Boolean).join(' · ');
export const brandTitle = (e: Entry) => str(e.name ?? e.brand) || 'Brand';
export const brandSub = (e: Entry) => `${e.avoid === true ? 'Avoid' : 'Favourite'} · ${Array.isArray(e.categories) && e.categories.length ? (e.categories as unknown[]).map(str).filter(Boolean).join(', ') : 'Any item'}`;
export function budgetTitle(e: Entry) {
  const d = budgetDraft(e);
  return d.scope === 'Per category' ? d.category || 'Each category' : d.scope === 'Annual' ? 'Each year' : 'Each item';
}
export const scopeLabel = (s: BudgetScope) => (s === 'Per item' ? 'Each item' : s === 'Annual' ? 'Each year' : 'Each category');
export function budgetSub(e: Entry, currency: string) {
  const max = budgetMax(e);
  return max ? money(max, str(e.currency) || currency) + ' at most' : 'No amount yet';
}
