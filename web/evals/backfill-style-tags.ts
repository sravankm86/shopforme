/**
 * One-time Flash-Lite backfill for items.style_tags.
 * Defaults to --dry-run; pass --apply to write to Postgres.
 * Reports how many items had the deterministic fallback overwritten and
 * any disagreements on `pattern` or `formality`.
 *
 * Run: npx tsx evals/backfill-style-tags.ts [--apply]
 */
import { eq } from 'drizzle-orm';
import { getDb } from '../src/db';
import { items } from '../src/db/schema';
import { inferStyleTagsFallback } from '../src/lib/ai/taste';
import { tagItemStyleWithAi } from '../src/lib/ai/taste-db';

async function main() {
  const apply = process.argv.includes('--apply');
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is required.');
    process.exit(1);
  }
  const db = getDb();
  const rows = await db
    .select()
    .from(items)
    .where(eq(items.stage, 'owned'));

  let overwritten = 0;
  let patternDisagreements = 0;
  let formalityDisagreements = 0;
  const disagreements: { id: string; category: string; field: string; fallback: unknown; ai: unknown }[] = [];

  for (const row of rows) {
    const input = {
      id: row.id,
      name: row.name,
      shortName: row.shortName,
      category: row.category,
      layer: row.layer,
      color: row.color,
      notes: row.notes,
    };
    const fb = inferStyleTagsFallback(input);
    const ai = await tagItemStyleWithAi(input);
    const changed = JSON.stringify(fb) !== JSON.stringify(ai);
    if (changed) overwritten += 1;
    if (fb.pattern !== ai.pattern) {
      patternDisagreements += 1;
      disagreements.push({ id: row.id, category: row.category, field: 'pattern', fallback: fb.pattern, ai: ai.pattern });
    }
    if (fb.formality !== ai.formality) {
      formalityDisagreements += 1;
      disagreements.push({ id: row.id, category: row.category, field: 'formality', fallback: fb.formality, ai: ai.formality });
    }
    if (apply) {
      await db.update(items).set({ styleTags: ai, updatedAt: new Date() }).where(eq(items.id, row.id));
    }
  }

  console.log({
    mode: apply ? 'apply' : 'dry-run',
    totalOwned: rows.length,
    overwrittenFallback: overwritten,
    patternDisagreements,
    formalityDisagreements,
  });
  if (disagreements.length) {
    console.log('Sample disagreements (first 25):', disagreements.slice(0, 25));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
