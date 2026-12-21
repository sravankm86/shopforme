// Exports a canonical slice-tagged manifest of all synthetic eval cases so the
// weekly distribution report can compare production share vs eval case count.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSliceTags, explodeSliceKeys, type SliceTags } from '../src/lib/ai/slices.ts';
import { intakeCases } from './fixtures/intake-cases.ts';
import { watchCases } from './fixtures/watchlist-cases.ts';
import { SCENARIO_IDS } from './fixtures/wardrobe.ts';
import { outfitInputCases } from './fixtures/outfit-input-cases.ts';
import { discoveryCases } from './fixtures/discovery-cases.ts';

export interface EvalManifestEntry {
  id: string;
  job: string;
  slices: SliceTags;
}

export interface EvalManifest {
  generatedAt: string;
  entries: EvalManifestEntry[];
  countsBySlice: Record<string, number>;
}

const SCENARIO_LABEL: Record<string, string> = {
  [SCENARIO_IDS.home]: 'Home',
  [SCENARIO_IDS.hot]: 'Hot',
  [SCENARIO_IDS.cold]: 'Cold',
  [SCENARIO_IDS.event]: 'Event',
};

function inferTryonPattern(focus: string, garments: string[]): 'print' | 'plain' {
  const text = `${focus} ${garments.join(' ')}`.toLowerCase();
  return /print|stripe|graphic|motif|embroid|breton|anchor|dino/.test(text) ? 'print' : 'plain';
}

export function buildSyntheticEvalManifest(): EvalManifest {
  const here = dirname(fileURLToPath(import.meta.url));
  const entries: EvalManifestEntry[] = [];

  for (const c of intakeCases) {
    entries.push({
      id: `intake:${c.id}`,
      job: 'easy_intake',
      slices: buildSliceTags({
        job: 'easy_intake',
        weather: c.gold.weather.length === 1 ? c.gold.weather[0] : 'All',
        category: c.gold.category.length === 1 ? c.gold.category[0] : null,
        layer: c.gold.layer.length === 1 ? c.gold.layer[0] : null,
        priceCents: c.gold.priceCents,
      }),
    });
  }

  for (const c of watchCases) {
    const scName = c.target.scenarioIds.map((id) => SCENARIO_LABEL[id]).find(Boolean) ?? null;
    entries.push({
      id: `watchlist:${c.id}`,
      job: 'judge_watchlist',
      slices: buildSliceTags({
        job: 'judge_watchlist',
        occasion: scName,
        weather: c.target.weatherMode,
        category: c.target.category,
        layer: c.target.layer,
        priceCents: c.target.priceCents,
        // No AI Buy / No buy verdict since the redesign (Dec 21).
      }),
    });
  }

  // Synthetic build_outfits covers the 4 standing scenarios
  for (const [slug, weather] of [
    ['home', 'All'],
    ['hot', 'Hot'],
    ['cold', 'Cold'],
    ['event', 'All'],
  ] as const) {
    entries.push({
      id: `outfits:${slug}`,
      job: 'build_outfits',
      slices: buildSliceTags({
        job: 'build_outfits',
        occasion: slug.charAt(0).toUpperCase() + slug.slice(1),
        weather,
      }),
    });
  }

  // Generate outfits with explicit inputs (occasion, weather, item, count, note)
  for (const c of outfitInputCases) {
    entries.push({
      id: `outfit-inputs:${c.id}`,
      job: 'build_outfits',
      slices: buildSliceTags({ job: 'build_outfits', occasion: SCENARIO_LABEL[c.scenarioId] ?? null, weather: c.weather }),
    });
  }

  // Find items with explicit inputs (category, occasion, weather, budget, brands, note)
  for (const c of discoveryCases) {
    entries.push({
      id: `discovery:${c.id}`,
      job: 'discover_shopping',
      slices: buildSliceTags({
        job: 'discover_shopping',
        occasion: c.scenarioName ?? null,
        weather: c.weatherMode ?? null,
        category: c.category ?? null,
        priceCents: c.maxPriceCents ?? undefined,
      }),
    });
  }

  const tryonPath = join(here, 'fixtures', 'tryon', 'cases.json');
  const tryonSpec = JSON.parse(readFileSync(tryonPath, 'utf8')) as {
    cases: { id: string; focus: string; garments: string[] }[];
  };
  for (const c of tryonSpec.cases) {
    entries.push({
      id: `tryon:${c.id}`,
      job: 'generate_tryon',
      slices: buildSliceTags({
        job: 'generate_tryon',
        patternType: inferTryonPattern(c.focus, c.garments),
      }),
    });
  }

  const countsBySlice: Record<string, number> = {};
  for (const e of entries) {
    for (const { key } of explodeSliceKeys(e.slices)) {
      countsBySlice[key] = (countsBySlice[key] ?? 0) + 1;
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    entries,
    countsBySlice,
  };
}

// Allow direct execution: node evals/manifest.ts
if (process.argv[1] && process.argv[1].endsWith('manifest.ts')) {
  const here = dirname(fileURLToPath(import.meta.url));
  const outDir = join(here, 'results');
  mkdirSync(outDir, { recursive: true });
  const manifest = buildSyntheticEvalManifest();
  const outPath = join(outDir, 'manifest.json');
  writeFileSync(outPath, JSON.stringify(manifest, null, 2));
  console.log(`Wrote ${manifest.entries.length} eval manifest entries to ${outPath}`);
}
