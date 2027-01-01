// Audit step 2 (Jan 1, his "Just build it directly into the app"): one place that says which of a profile's rules the
// stylist reads, in what words, and which ones look covered elsewhere or out of date. The Rules page shows the
// suggestions; nothing changes for the stylist until he removes a rule. Removing marks it retired, never deletes it.

export interface RuleLike {
  kind: string;
  status?: string | null;
  scope?: string | null;
  title?: string | null;
  statement: string;
  sourceKey?: string | null;
  params?: unknown;
}

/** Rules imported from old hide notes: their statement is the raw note ("Do not like this…"), the title names the outfit. */
export function fromHideNote(r: Pick<RuleLike, 'sourceKey'>): boolean {
  return /^\s*\[/.test(r.sourceKey ?? '');
}

/** The words the stylist and the Rules page use for a rule. */
export function ruleText(r: RuleLike): string {
  return (fromHideNote(r) && r.title?.trim() ? r.title : r.statement).trim();
}

const scopeOf = (r: RuleLike) => (r.scope || 'styling').toLowerCase();

/** The active rules a job reads: Generate reads styling rules, Find reads styling and shopping rules. */
export function rulesFor<T extends RuleLike>(job: 'generate' | 'find', rules: T[]): T[] {
  const scopes = job === 'generate' ? ['styling'] : ['styling', 'shopping'];
  return rules.filter((r) => (r.status ?? 'active') === 'active' && scopes.includes(scopeOf(r)));
}

/** He tapped Keep (or edited the rule): it is his, and no longer suggested for removal. */
export function ruleKept(r: RuleLike): boolean {
  const p = (r.params ?? {}) as { kept?: unknown };
  return p.kept === true;
}

/**
 * Why a rule looks covered elsewhere or out of date, or null when it reads as a real rule. Generic patterns only:
 * the reasons name the setting that decides it now.
 */
export function ruleSuggestion(r: RuleLike): string | null {
  if (ruleKept(r)) return null;
  const t = `${r.title ?? ''} ${r.statement}`;
  const scope = scopeOf(r);
  if (/\bbudget/i.test(t)) return 'Budgets in Sizes, brands and budgets decide this now.';
  if (/\b(shop|buy) only from\b|\bonly (shop|buy) from\b/i.test(t)) return 'Your Brands list decides this now.';
  if (r.kind === 'limit') {
    if (/\b(repeat|at most \d+ (distinct )?live looks? per)/i.test(t)) return 'The repeat limits on each occasion decide this now.';
    if (/\b(keep|at most) (at most )?\d+ .*looks?\b/i.test(t)) return 'The app no longer caps how many outfits an occasion has.';
    return 'A setting decides this now.';
  }
  if (scope === 'app' || /\bfilters?\b|\bOutfits v2\b/i.test(t)) return "It's about a screen or filter the app no longer has.";
  if (scope === 'tryon' || /\bAI try-?ons?\b|\btry-?on images?\b/i.test(t)) return "Try-on doesn't read rules. How it's worn, on each outfit, sets this.";
  if (/\bworn out\b/i.test(t)) return 'Removed items are never used already.';
  if (/\buntagged\b|\bblank means\b/i.test(t)) return 'Occasion tags on items decide this now, and an untagged item fits any occasion.';
  if (/\bweather modes?\b|\bhot and cold (weather )?modes\b/i.test(t)) return 'Weather is set on each item and on each Generate now.';
  if (/\bvalid without (a |any )?warm\b/i.test(t)) return "The stylist's outfit formula decides the layers now.";
  if (/\bgaps?\b/i.test(t)) return "The app doesn't track gaps any more.";
  if (/\be-?mails?\b/i.test(t)) return "It's about reading email, which the app doesn't do.";
  if (fromHideNote(r)) return "It came from a hide note. What I've learned already learns from every hide.";
  return null;
}

export interface RuleView {
  id: string;
  kind: string;
  status: string;
  text: string;
  suggestion: string | null;
}

/** What the Rules page shows: active rules (with any suggestion) and removed ones. Proposed and superseded stay out. */
export function ruleViews<T extends RuleLike & { id: string }>(rules: T[]): RuleView[] {
  return rules
    .filter((r) => r.status === 'active' || r.status === 'retired')
    .map((r) => ({ id: r.id, kind: r.kind, status: r.status as string, text: ruleText(r), suggestion: r.status === 'active' ? ruleSuggestion(r) : null }));
}
