// Dec 27 (his words): "I want to understand the ways in which i can get my outfits closer to that. Every generate outfit
// is a way to get there." Each Generate scores its outfits against the bar for their occasion. These helpers read those
// scores back for the outfit view and for "How close" on each occasion.
import type { ActivityRecord } from './types';

export type BarScore = { s: number; g: string };

/** Scores from every Generate the app still has, newest first, so a later score wins. */
export function barScoresFrom(runs: readonly ActivityRecord[]): Map<string, BarScore> {
  const out = new Map<string, BarScore>();
  for (const r of runs) for (const [id, v] of Object.entries(r.payload?.barScores ?? {})) if (!out.has(id)) out.set(id, v);
  return out;
}

export const barLine = (occasion: string, v: BarScore) =>
  `Close to your ${occasion} looks: ${v.s} of 5.${v.g ? ' ' + v.g.replace(/\.$/, '') + '.' : ''}`;

/** The occasion's closest outfit and the gaps that come up most, so he sees what would bring the rest closer. */
export function howClose<T extends { id: string }>(looks: readonly T[], scores: Map<string, BarScore>) {
  const scored = looks.filter((o) => scores.has(o.id)).sort((a, b) => scores.get(b.id)!.s - scores.get(a.id)!.s);
  if (!scored.length) return null;
  const best = scored[0];
  const counts = new Map<string, number>();
  for (const o of scored) { const g = scores.get(o.id)!.g.trim(); if (g) counts.set(g, (counts.get(g) ?? 0) + 1); }
  const gaps = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g).slice(0, 3);
  const avg = scored.reduce((n, o) => n + scores.get(o.id)!.s, 0) / scored.length;
  return { best, score: scores.get(best.id)!, gaps, count: scored.length, avg: Math.round(avg * 10) / 10 };
}
