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
import { and, eq, gte, inArray, ne, or } from 'drizzle-orm';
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
    db.select().from(outfits).where(or(ne(outfits.state, 'hidden'), eq(outfits.hiddenBy, 'you'))),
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

  const byUser = new Map<string, { ev: TasteGradeEvent; label: 0 | 1 | null; time: number }[]>();
  const seenOutfitIds = new Set<string>();
  const push = (uid: string, ev: TasteGradeEvent, label: 0 | 1 | null, time: number) => {
    const list = byUser.get(uid) ?? [];
    list.push({ ev, label, time });
    byUser.set(uid, list);
  };

  for (const fb of fbRows) {
    const out = outputById.get(fb.outputId);
    if (!out?.outfitId) continue;
    const outfit = outfitById.get(out.outfitId);
    const lookItems = edgesByOutfit.get(out.outfitId) ?? [];
    if (!outfit || !lookItems.length) continue;
    seenOutfitIds.add(outfit.id);
    const sc = scById.get(outfit.scenarioId);
    const t = new Date(fb.createdAt);
    const ev: TasteGradeEvent = {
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
          : classifyHideLearnable({ reasons: fb.reasons ?? [], rejectReason: outfit.rejectReason, note: outfit.notes }),
      items: lookItems,
    };
    const label: 0 | 1 | null = fb.event === 'rejected' ? 0 : fb.event === 'saved' || fb.event === 'liked' ? 1 : null;
    push(outfit.userId, ev, label, t.getTime());
  }

  for (const o of outfitRows) {
    if (seenOutfitIds.has(o.id) || o.state === 'new') continue;
    const lookItems = edgesByOutfit.get(o.id) ?? [];
    if (!lookItems.length) continue;
    const sc = scById.get(o.scenarioId);
    const t = new Date(o.updatedAt);
    const ev: TasteGradeEvent = {
      outputId: `manual:${o.id}`,
      outfitId: o.id,
      event: o.state === 'hidden' ? 'rejected' : 'saved',
      createdAt: t,
      scenarioSlug: sc?.slug ?? null,
      reasons: o.rejectionReasons ?? [],
      rejectReason: o.rejectReason,
      note: o.notes,
      learnable: o.state === 'hidden'
        ? classifyHideLearnable({ reasons: o.rejectionReasons, rejectReason: o.rejectReason, note: o.notes })
        : 'full',
      items: lookItems,
    };
    push(o.userId, ev, o.state === 'hidden' ? 0 : 1, t.getTime());
  }

  const allScores: number[] = [];
  const allLabels: (0 | 1)[] = [];
  let trainEventCount = 0;
  let activeLineCount = 0;
  const activeFeatureKeys: string[] = [];

  for (const [uid, list] of byUser.entries()) {
    list.sort((a, b) => a.time - b.time);
    let train: typeof list;
    let test: typeof list;
    let evalCutoff: Date;
    if (arg) {
      train = list.filter((x) => x.time < cutoff.getTime());
      test = list.filter((x) => x.time >= cutoff.getTime() && x.label !== null);
      evalCutoff = cutoff;
    } else {
      if (list.length < 10) continue;
      const split = Math.floor(list.length * 0.7);
      train = list.slice(0, split);
      test = list.slice(split).filter((x) => x.label !== null);
      evalCutoff = new Date(list[split].time);
    }
    const lines = rebuildLearnedTaste(train.map((x) => x.ev), { now: evalCutoff, itemMap });
    trainEventCount += train.length;
    const active = lines.filter((l) => l.status === 'active');
    activeLineCount += active.length;
    activeFeatureKeys.push(...active.map((l) => `${l.direction} ${l.featureKey}${l.lowConfidence ? ' [low]' : ''}`));
    const scores = test.map((tc) =>
      scoreCandidateByTaste(tc.ev.items, itemMap, lines, { scenarioSlug: tc.ev.scenarioSlug, weather: tc.ev.weather }).score,
    );
    const labels = test.map((tc) => tc.label as 0 | 1);
    const userAuc = computeTasteAuc(scores, labels);
    console.log({ userId: uid.slice(0, 8), train: train.length, test: test.length, activeLines: active.length, rocAuc: userAuc });
    allScores.push(...scores);
    allLabels.push(...labels);
  }

  const auc = computeTasteAuc(allScores, allLabels);
  const report = {
    generatedAt: new Date().toISOString(),
    method: arg ? `cutoff:${cutoff.toISOString()}` : 'chronological_70_30_all_graded_looks',
    trainEventCount,
    testCaseCount: allScores.length,
    activeLineCount,
    rocAuc: auc,
    targetMet: auc >= 0.7,
    activeFeatureKeys: activeFeatureKeys.slice(0, 40),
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
