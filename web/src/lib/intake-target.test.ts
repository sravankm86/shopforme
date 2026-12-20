import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveIntakeTarget } from './intake-target.ts';
const a = {id:'a', userKey:'alpha', isActive:true};
const b = {id:'b', userKey:'beta', isActive:true};
const inactive = {id:'c', userKey:'gamma', isActive:false};

test('explicit shared-link member cannot fall back to another household member', () => {
  assert.equal(resolveIntakeTarget([a,b,inactive], 'a'), a);
  assert.equal(resolveIntakeTarget([a,b,inactive], undefined, 'BETA'), b);
  assert.equal(resolveIntakeTarget([a,b,inactive], 'a','beta'), undefined);
  assert.equal(resolveIntakeTarget([a,b,inactive], 'unknown'), undefined);
  assert.equal(resolveIntakeTarget([a,b,inactive], 'c'), undefined);
  assert.equal(resolveIntakeTarget([a,b,inactive], undefined, 'gamma'), undefined);
});

test('unnamed intake is only automatic for exactly one active member', () => {
  assert.equal(resolveIntakeTarget([a,b,inactive]), undefined);
  assert.equal(resolveIntakeTarget([a,inactive]), a);
  assert.equal(resolveIntakeTarget([inactive]), undefined);
});
