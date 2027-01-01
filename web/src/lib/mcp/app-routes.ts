// Dec 27 (his words): "You should be able to operate the APIs of this app, all the APIs, and then this app becomes a system
// of record". Then: "let's not allow delete at all. Let's only allow hide and let's only allow edit." So an assistant can
// call these app routes, as its one profile, with no DELETE. Routes that would run the stylist's own AI are left out: the
// assistant does that thinking itself.

export interface AppRoute { method: 'GET' | 'POST' | 'PATCH'; path: string; what: string; body?: string }

export const APP_ROUTES: AppRoute[] = [
  { method: 'GET', path: '/api/wardrobe', what: 'Everything in the app for this profile: items, outfits, occasions, inspirations, recent runs. Query ui=2.' },
  { method: 'POST', path: '/api/items', what: 'Add an item with its details.', body: 'name, category, layer, stage (owned|watchlist), brandName, color, sizeLabel, weatherMode (Hot|Cold|All), priceCents, currency, productUrl, notes, scenarioIds' },
  { method: 'PATCH', path: '/api/items/:id', what: 'Edit an item, hide it (isRejected true) or show it again (false), retire it (status Worn out, Outgrown, Passed on, Out of style, Returned), move it to the wardrobe (stage owned).', body: 'any of the add fields, plus status, isRejected, rejectReason, decision (Liked|Passed)' },
  { method: 'POST', path: '/api/outfits', what: 'Save an outfit for one occasion.', body: 'scenarioId, items [{itemId, role base|warm}], name, note' },
  { method: 'PATCH', path: '/api/outfits/:id', what: 'Edit an outfit, keep it (isLocked true), hide it (isRejected true) or show it again. No try-on starts.', body: 'isLocked, isRejected, rejectReason, notes, name, scenarioId, items' },
  { method: 'POST', path: '/api/scenarios', what: 'Add an occasion.', body: 'name, brief, weatherBand (Hot|Cold|Both), kind, targetOutfits, repeatCap' },
  { method: 'PATCH', path: '/api/scenarios/:id', what: 'Edit an occasion, or hide it (isActive false).', body: 'name, brief, weatherBand, targetOutfits, repeatCap, isActive' },
  { method: 'PATCH', path: '/api/inspirations/:id', what: 'Change which occasions an inspiration is for.', body: 'scenarioIds' },
  { method: 'PATCH', path: '/api/users/:id', what: 'Edit this profile: home, currency, repeat limits, sizes, brands, budgets, try-on setting.', body: 'homeLocation, defaultCurrency, repeatCapOverall, repeatExemptCats, sizes, brands, budgetRules, tryonMode' },
  { method: 'POST', path: '/api/users/:id/brands-from-wardrobe', what: 'Mark brands from what this profile owns.' },
  { method: 'GET', path: '/api/taste', what: "What the stylist has learned (What I've learned)." },
  { method: 'POST', path: '/api/taste', what: 'Rebuild what the stylist has learned from keeps and hides (no AI).' },
  { method: 'PATCH', path: '/api/taste/:id', what: 'Confirm, reject or turn a learning into a rule.', body: 'action (confirm|reject|make_rule), statement' },
  { method: 'POST', path: '/api/policies', what: 'Add a rule in their words (Settings > Rules).', body: 'userId, statement' },
  { method: 'PATCH', path: '/api/policies/:id', what: 'Edit a rule, keep a suggested one, or remove (status retired) and restore it.', body: 'statement, keep (true), status (active|retired)' },
];

/** Profile fields an assistant may not change: who can sign in for it, and app switches. */
export const LOCKED_USER_FIELDS = ['museEmail', 'isActive', 'aiCompareEnabled', 'tryonGradingEnabled', 'displayName'];

const toRe = (p: string) => new RegExp('^' + p.replace(/:id/g, '([0-9a-f-]{36})') + '$', 'i');

/** The route an assistant asked for, with its id, or why it can't be used. */
export function matchRoute(method: string, rawPath: string): { route: AppRoute; id: string | null } | { error: string } {
  const m = method.toUpperCase();
  const path = rawPath.split('?')[0].replace(/\/+$/, '');
  if (m === 'DELETE') return { error: 'Nothing can be deleted from an assistant. Hide it instead (isRejected true, or isActive false for an occasion).' };
  for (const r of APP_ROUTES) {
    if (r.method !== m) continue;
    const hit = toRe(r.path).exec(path);
    if (hit) return { route: r, id: hit[1] ?? null };
  }
  return { error: `That isn't open to assistants. Open routes: ${APP_ROUTES.map((r) => `${r.method} ${r.path}`).join('; ')}.` };
}
