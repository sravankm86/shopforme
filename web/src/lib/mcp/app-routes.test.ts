import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_ROUTES, matchRoute } from './app-routes.ts';

const id = '0f178e85-879e-4b14-bad6-968e8370400d';

test('assistants can edit and hide, never delete', () => {
  assert.ok(!APP_ROUTES.some((r) => (r.method as string) === 'DELETE'));
  assert.match((matchRoute('DELETE', `/api/outfits/${id}`) as { error: string }).error, /Hide it instead/);
  assert.match((matchRoute('delete', `/api/inspirations/${id}`) as { error: string }).error, /deleted/);
});

test('open routes match with their id; AI routes stay closed', () => {
  const hit = matchRoute('patch', `/api/outfits/${id}/`) as { route: { path: string }; id: string };
  assert.equal(hit.route.path, '/api/outfits/:id');
  assert.equal(hit.id, id);
  assert.equal((matchRoute('GET', '/api/wardrobe?ui=2') as { route: { path: string } }).route.path, '/api/wardrobe');
  for (const [m, p] of [['POST', '/api/agents/trigger'], ['POST', '/api/intake'], ['POST', '/api/outfits/inspire'], ['POST', `/api/items/${id}/explore`], ['POST', '/api/items/clean-photos'], ['POST', '/api/inspirations'], ['PATCH', '/api/items/not-an-id']])
    assert.ok('error' in matchRoute(m, p), `${m} ${p}`);
});
