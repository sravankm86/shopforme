import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { plainIssue } from './api-errors.ts';

test('validation errors name the field and say how to fix it', () => {
  const r = z.object({ name: z.string().max(5) }).safeParse({ name: 'too long name' });
  assert.equal(plainIssue(r.success ? undefined : r.error.issues[0], 'x'), 'Name is too long. Keep it to 5 characters or fewer.');
  const a = z.object({ items: z.array(z.string()).min(1) }).safeParse({ items: [] });
  assert.equal(plainIssue(a.success ? undefined : a.error.issues[0], 'x'), 'Items: choose at least one.');
  assert.equal(plainIssue(undefined, 'Fallback'), 'Fallback');
});
