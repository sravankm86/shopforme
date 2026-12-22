/**
 * Read-only proposal script for classifying existing active policies into:
 *   'styling' | 'shopping' | 'tryon' | 'app'
 * Also flags Gap-related policies for Sravan to review/retire (never modifies DB).
 *
 * Run: npx tsx evals/propose-policy-scopes.ts
 */
import { eq } from 'drizzle-orm';
import { getDb } from '../src/db';
import { policies } from '../src/db/schema';

export type PolicyScope = 'styling' | 'shopping' | 'tryon' | 'app';

export function classifyPolicyScope(statement: string): { scope: PolicyScope; flagGap: boolean; reason: string } {
  const s = statement.toLowerCase();
  const flagGap = /\bgaps?\b/.test(s);

  if (/\b(try[- ]?on|on-person|rolled up|sleeve.*try[- ]?on|no try[- ]?on)\b/.test(s)) {
    return { scope: 'tryon', flagGap, reason: 'try-on rendering rule' };
  }
  if (/\b(budget|shop only|listed brands|re-add returned|returned pieces|shortlist|watchlist|buy\b|price|order scan)\b/.test(s)) {
    return { scope: 'shopping', flagGap, reason: 'shopping/budget/returns rule' };
  }
  if (/\b(filter order|outfits v2|weather mode|lock filter|never shown again|rejected looks|reaching email|zara purchases|ui\b|screen|tab)\b/.test(s)) {
    return { scope: 'app', flagGap, reason: 'app/UI/email workflow rule' };
  }
  return { scope: 'styling', flagGap, reason: 'default styling rule' };
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is required (read-only).');
    process.exit(1);
  }
  const db = getDb();
  const rows = await db
    .select({ id: policies.id, kind: policies.kind, scope: policies.scope, statement: policies.statement })
    .from(policies)
    .where(eq(policies.status, 'active'));

  const summary: Record<PolicyScope, number> = { styling: 0, shopping: 0, tryon: 0, app: 0 };
  const gapFlags: { id: string; statement: string }[] = [];
  const proposals = rows.map((r) => {
    const c = classifyPolicyScope(r.statement);
    summary[c.scope] += 1;
    if (c.flagGap) gapFlags.push({ id: r.id, statement: r.statement });
    return { id: r.id, kind: r.kind, currentScope: r.scope, proposedScope: c.scope, flagGap: c.flagGap, reason: c.reason, statement: r.statement };
  });

  console.log('=== Proposed policy scopes (READ-ONLY — nothing written) ===');
  console.log('Counts:', summary);
  console.log('\nNon-styling proposals:');
  for (const p of proposals.filter((x) => x.proposedScope !== 'styling')) {
    console.log(`- [${p.proposedScope}] (${p.kind}) ${p.statement}`);
  }
  if (gapFlags.length) {
    console.log('\nFLAGGED for Sravan (mentions Gaps — review for retirement, not changed):');
    for (const g of gapFlags) console.log(`- ${g.id}: ${g.statement}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
