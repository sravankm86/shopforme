import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { latestPerSubject, pullProgress, PULL_THRESHOLD_PX, runsChanged, seenKey, shouldReloadOnReturn, trimSeen } from './load-savers.ts';

const src = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('seen keys: one per tile, a new try-on photo is new', () => {
  assert.equal(seenKey('u', 'look', 'o1'), 'u:look:o1');
  assert.notEqual(seenKey('u', 'tryon_image', 'o1', 'm1'), seenKey('u', 'tryon_image', 'o1', 'm2'));
  assert.deepEqual(trimSeen(['a', 'b', 'c'], 2), ['b', 'c']);
});

test('latest output per subject wins, in any order', () => {
  const rows = [
    { id: 'old', kind: 'look', itemId: null, outfitId: 'o1', createdAt: '2026-12-01' },
    { id: 'new', kind: 'look', itemId: null, outfitId: 'o1', createdAt: '2026-12-20' },
    { id: 't', kind: 'tryon_image', itemId: null, outfitId: 'o1', createdAt: '2026-12-02' },
    { id: 'p', kind: 'pick', itemId: 'i1', outfitId: null, createdAt: '2026-12-02' },
  ];
  const m = latestPerSubject(rows);
  assert.equal(m.get('look:o1')?.id, 'new');
  assert.equal(m.get('tryon_image:o1')?.id, 't');
  assert.equal(m.get('pick:i1')?.id, 'p');
});

test('a running task reloads the app only when it changes', () => {
  const known = new Map([['r1', { status: 'running', body: 'Working' }]]);
  assert.equal(runsChanged(['r1'], known, [{ id: 'r1', status: 'running', body: 'Working', finishedAt: null }]), false);
  assert.equal(runsChanged(['r1'], known, [{ id: 'r1', status: 'succeeded', body: 'Working', finishedAt: 'x' }]), true);
  assert.equal(runsChanged(['r1'], known, [{ id: 'r1', status: 'running', body: '2 of 3', finishedAt: null }]), true);
  assert.equal(runsChanged(['r1', 'r2'], known, [{ id: 'r1', status: 'running', body: 'Working', finishedAt: null }]), true);
});

test('coming back reloads, but not twice in a few seconds', () => {
  assert.equal(shouldReloadOnReturn(10_000, 12_000), false);
  assert.equal(shouldReloadOnReturn(10_000, 16_000), true);
});

test('pull to refresh fills as the finger travels', () => {
  assert.equal(pullProgress(0), 0);
  assert.equal(pullProgress(PULL_THRESHOLD_PX / 2), 0.5);
  assert.equal(pullProgress(PULL_THRESHOLD_PX * 3), 1);
});

test('the app has no 15-second reload, and seen goes in one call per screen', () => {
  const app = src('components/WardrobeApp.tsx');
  assert.ok(!/15000\)/.test(app), 'no idle reload interval');
  assert.ok(app.includes("'/api/feedback/seen'"));
  assert.ok(!/feedback\(\{kind,event:'seen'/.test(app));
  assert.ok(app.includes("'/api/agents/status?userId='"));
  assert.ok(app.includes('<PullRefresh'));
  assert.ok(!/setInterval\(\(\)=>\{void onRefresh\(\)\}/.test(src('components/StylistForms.tsx')));
});

test('a wardrobe reload writes nothing unless a task timed out', () => {
  const w = src('app/api/wardrobe/route.ts');
  assert.ok(!/^\s*await expireQueuedRuns\(hhId,uid\);/m.test(w));
  assert.ok(w.includes('QUEUE_TIMEOUT_MS'));
  assert.ok(w.includes('withoutBulk(m)'));
});
