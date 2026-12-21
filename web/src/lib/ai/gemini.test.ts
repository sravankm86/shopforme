import assert from 'node:assert/strict';
import test from 'node:test';
import { PRICES, costUsd, emptyUsage } from './gemini.ts';

test('gemini-3.1-flash-image pricing is defined at $0.50 in / $60 out per 1M tokens', () => {
  assert.ok(PRICES['gemini-3.1-flash-image']);
  assert.equal(PRICES['gemini-3.1-flash-image'].in, 0.5);
  assert.equal(PRICES['gemini-3.1-flash-image'].out, 60);

  const u = { ...emptyUsage(), inputTokens: 2000, outputTokens: 1290 };
  const usd = costUsd('gemini-3.1-flash-image', u);
  // 2000 * 0.5 / 1e6 + 1290 * 60 / 1e6 = 0.001 + 0.0774 = 0.0784
  assert.ok(Math.abs(usd - 0.0784) < 1e-6, `expected ~0.0784, got ${usd}`);
});

test('costUsd throws for unknown model when STRICT_PRICING=1', () => {
  const prev = process.env.STRICT_PRICING;
  process.env.STRICT_PRICING = '1';
  try {
    assert.throws(() => costUsd('unknown-model-xyz', emptyUsage()), /Unknown model "unknown-model-xyz"/);
  } finally {
    if (prev === undefined) delete process.env.STRICT_PRICING;
    else process.env.STRICT_PRICING = prev;
  }
});
