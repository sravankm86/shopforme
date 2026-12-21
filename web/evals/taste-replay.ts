/**
 * Offline replay eval for adaptive taste.
 * Trains learned_taste on grades strictly before cutoffDate, scores graded looks
 * on/after cutoffDate with scoreCandidateByTaste, computes ROC-AUC, and saves
 * aggregate results to web/evals/results/taste-replay.json (no photos/names).
 *
 * Run: npx tsx evals/taste-replay.ts [--cutoff=YYYY-MM-DD]
 */
import fs from 'node:fs';
import path from 'node:path';
import { and, eq, gte, inArray } from 'drizzle-orm';
import { getDb } from '../src/db';
import { aiOutputs, feedbackEvents, items, outfitItems, outfits, scenarios } from '../src/db/schema';
import {
  classifyHideLearnable,
  computeTasteAuc,
  rebuildLearnedTaste,
  scoreCandidateByTaste,
  type ItemStyleTags,
  type TasteGradeEvent,
  type TasteItemInput,
} from '../src/lib/ai/taste';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is required.');
    process.exit(1);
  }
  const arg = process.argv.find((a) => a.startsWith('--cutoff='));
  const cutoff = arg
    ? new Date(`${arg.split('=')[1]}T00:00:00Z`)
    : new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const since = new Date(cutoff.getTime() - 60 * 24 * 60 * 60 * 1000);

  const db = getDb();
  const [itemRows, scRows, outfitRows, edgeRows, outputRows, fbRows] = await Promise.all([
    db.select().from(items),
    db.select().from(scenarios),
    db.select().from(outfits).where(eq(outfits.isRetired, false)),
    db.select().from(outfitItems),
    db.select().from(aiOutputs).where(and(eq(aiOutputs.kind, 'look'), gte(aiOutputs.createdAt, since))),
    db.select().from(feedbackEvents).where(and(gte(feedbackEvents.createdAt, since), inArray(feedbackEvents.event, ['saved', 'liked', 'rejected', 'cleared', 'edited']))),
  ]);

  const itemMap = new Map<string, TasteItemInput>(
    itemRows.map((i) => [
      i.id,
      {
        id: i.id,
        name: i.name,
        shortName: i.shortName,
        category: i.category,
        layer: i.layer,
        color: i.color,
        notes: i.notes,
        styleTags: (i.styleTags as Partial<ItemStyleTags> | null) ?? null,
      },
    ]),
  );
  const scById = new Map(scRows.map((s) => [s.id, s]));
  const outfitById = new Map(outfitRows.map((o) => [o.id, o]));
  const edgesByOutfit = new Map<string, { itemId: string; role: string }[]>();
  for (const e of edgeRows) {
    const list = edgesByOutfit.get(e.outfitId) ?? [];
    list.push({ itemId: e.itemId, role: e.role });
    edgesByOutfit.set(e.outfitId, list);
  }
  const outputById = new Map(outputRows.map((o) => [o.id, o]));

  const trainEvents: TasteGradeEvent[] = [];
  const testCases: { items: { itemId: string; role: string }[]; label: 0 | 1; scenarioSlug: string | null; weather: string | null }[] = [];

  for (const fb of fbRows) {
    const out = outputById.get(fb.outputId);
    if (!out?.outfitId) continue;
    const outfit = outfitById.get(out.outfitId);
    const lookItems = edgesByOutfit.get(out.outfitId) ?? [];
    if (!lookItems.length) continue;
    const sc = outfit ? scById.get(outfit.scenarioId) : undefined;
    const t = new Date(fb.createdAt);

    if (t < cutoff) {
      trainEvents.push({
        outputId: out.id,
        outfitId: out.outfitId,
        event: fb.event as TasteGradeEvent['event'],
        createdAt: t,
        scenarioSlug: sc?.slug ?? null,
        weather: out.weather ?? null,
        reasons: fb.reasons ?? [],
        learnable:
          fb.learnable === 'full' || fb.learnable === 'finicky'
            ? fb.learnable
            : classifyHideLearnable({ reasons: fb.reasons ?? [], rejectReason: outfit?.rejectReason, note: outfit?.notes }),
        items: lookItems,
      });
    } else if (fb.event === 'saved' || fb.event === 'liked' || fb.event === 'rejected') {
      testCases.push({
        items: lookItems,
        label: fb.event === 'rejected' ? 0 : 1,
        scenarioSlug: sc?.slug ?? null,
        weather: out.weather ?? null,
      });
    }
  }

  const lines = rebuildLearnedTaste(trainEvents, { now: cutoff, itemMap });
  const scores = testCases.map((tc) =>
    scoreCandidateByTaste(tc.items, itemMap, lines, { scenarioSlug: tc.scenarioSlug, weather: tc.weather }).score,
  );
  const labels = testCases.map((tc) => tc.label);
  const auc = computeTasteAuc(scores, labels);

  const report = {
    generatedAt: new Date().toISOString(),
    cutoff: cutoff.toISOString(),
    trainEventCount: trainEvents.length,
    testCaseCount: testCases.length,
    learnedLineCount: lines.length,
    activeLineCount: lines.filter((l) => l.status === 'active').length,
    rocAuc: auc,
    targetMet: auc >= 0.7,
    activeFeatureKeys: lines.filter((l) => l.status === 'active').map((l) => `${l.direction} ${l.featureKey}${l.lowConfidence ? ' [low]' : ''}`),
  };

  const outPath = path.join(process.cwd(), 'evals', 'results', 'taste-replay.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
  console.log('Saved taste replay report:', report);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
