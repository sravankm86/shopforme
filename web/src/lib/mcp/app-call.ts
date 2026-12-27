import { NextRequest } from 'next/server';
import { and, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '@/db';
import { inspirations, itemOwners, items, outfits, scenarios } from '@/db/schema';
import { mcpCall } from './context';
import { LOCKED_USER_FIELDS, matchRoute } from './app-routes';
import type { McpScope } from './data';

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function handlerFor(path: string, method: string): Promise<Handler | null> {
  const mods: Record<string, () => Promise<Record<string, unknown>>> = {
    '/api/wardrobe': () => import('@/app/api/wardrobe/route'),
    '/api/items': () => import('@/app/api/items/route'),
    '/api/items/:id': () => import('@/app/api/items/[id]/route'),
    '/api/outfits': () => import('@/app/api/outfits/route'),
    '/api/outfits/:id': () => import('@/app/api/outfits/[id]/route'),
    '/api/scenarios': () => import('@/app/api/scenarios/route'),
    '/api/scenarios/:id': () => import('@/app/api/scenarios/[id]/route'),
    '/api/inspirations/:id': () => import('@/app/api/inspirations/[id]/route'),
    '/api/users/:id': () => import('@/app/api/users/[id]/route'),
    '/api/users/:id/brands-from-wardrobe': () => import('@/app/api/users/[id]/brands-from-wardrobe/route'),
    '/api/taste': () => import('@/app/api/taste/route'),
    '/api/taste/:id': () => import('@/app/api/taste/[id]/route'),
  };
  const load = mods[path];
  if (!load) return null;
  const mod = await load();
  return (mod[method] as Handler | undefined) ?? null;
}

/** The id belongs to this profile (an item it owns or shares, its outfit, occasion or inspiration, or itself). */
async function owns(scope: McpScope, path: string, id: string) {
  const db = getDb();
  const hh = scope.householdId;
  if (path.startsWith('/api/items/')) return !!(await db.select({ id: items.id }).from(items).where(and(eq(items.id, id), eq(items.householdId, hh), or(eq(items.userId, scope.userId), inArray(items.id, db.select({ id: itemOwners.itemId }).from(itemOwners).where(eq(itemOwners.userId, scope.userId)))))).limit(1))[0];
  if (path.startsWith('/api/outfits/')) return !!(await db.select({ id: outfits.id }).from(outfits).where(and(eq(outfits.id, id), eq(outfits.householdId, hh), eq(outfits.userId, scope.userId))).limit(1))[0];
  if (path.startsWith('/api/scenarios/')) return !!(await db.select({ id: scenarios.id }).from(scenarios).where(and(eq(scenarios.id, id), eq(scenarios.householdId, hh), eq(scenarios.userId, scope.userId))).limit(1))[0];
  if (path.startsWith('/api/inspirations/')) return !!(await db.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.id, id), eq(inspirations.householdId, hh), eq(inspirations.userId, scope.userId))).limit(1))[0];
  if (path.startsWith('/api/users/')) return id === scope.userId;
  return true; // taste ids are checked by the route against this profile's household
}

/** Run one app route for an assistant, as its profile, with no AI started and nothing deleted. */
export async function callApp(scope: McpScope & { email: string }, o: { method: string; path: string; query?: Record<string, string>; body?: Record<string, unknown> }) {
  const hit = matchRoute(o.method, o.path);
  if ('error' in hit) return { error: hit.error };
  const { route, id } = hit;
  if (id && !(await owns(scope, route.path, id))) return { error: 'That id is not in this profile.' };
  const body: Record<string, unknown> = { ...(o.body ?? {}) };
  if (route.path === '/api/users/:id') for (const k of LOCKED_USER_FIELDS) if (k in body) return { error: `${k} can only be changed in the app.` };
  if ('userId' in body && body.userId !== scope.userId) return { error: 'userId must be this profile.' };
  if (route.method === 'POST' && ['/api/items', '/api/outfits', '/api/scenarios', '/api/taste'].includes(route.path)) body.userId = scope.userId;
  const handler = await handlerFor(route.path, route.method);
  if (!handler) return { error: 'That route is not available.' };
  const url = new URL('https://stylist.internal' + (id ? route.path.replace(':id', id) : route.path));
  for (const [k, v] of Object.entries(o.query ?? {})) url.searchParams.set(k, String(v));
  if (route.path === '/api/wardrobe' || route.path === '/api/taste') url.searchParams.set('userId', scope.userId);
  const req = new NextRequest(url, route.method === 'GET' ? { method: 'GET' } : { method: route.method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const res = await mcpCall.run({ householdId: scope.householdId, userId: scope.userId, email: scope.email }, () => handler(req, { params: Promise.resolve((id ? { id } : {}) as Record<string, string>) }));
  const json = await res.json().catch(() => ({}));
  return res.ok ? json : { error: (json as { error?: string }).error ?? `The app answered ${res.status}.` };
}
