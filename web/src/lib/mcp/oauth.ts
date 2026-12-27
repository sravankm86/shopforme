import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { verifyToken, type TokenBody } from './tokens';

// Dec 27: OAuth for the Muse connection. The person signs in with the app's Google sign-in; the Google email must be the
// one set as that profile's "Muse sign-in email" in Settings > Profile and limits, so each person reaches only their own
// profile. Removing that email in Settings ends the connection on Muse's next request.

export const originOf = (req: Request) => {
  const u = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') ?? u.host;
  const proto = req.headers.get('x-forwarded-proto') ?? u.protocol.replace(':', '');
  return `${proto}://${host}`;
};

export const resourceMetadata = (origin: string) => ({
  resource: `${origin}/api/mcp`,
  authorization_servers: [origin],
  scopes_supported: ['stylist.read'],
  bearer_methods_supported: ['header'],
  resource_name: 'Stylist',
});

export const authServerMetadata = (origin: string) => ({
  issuer: origin,
  authorization_endpoint: `${origin}/api/oauth/authorize`,
  token_endpoint: `${origin}/api/oauth/token`,
  registration_endpoint: `${origin}/api/oauth/register`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  scopes_supported: ['stylist.read'],
});

export interface AccessBody extends TokenBody { u: string; h: string; e: string; c: string }

/** The profile a request may read, or null when the token is missing, expired, or the profile's link was removed. */
export async function scopeFromBearer(req: Request): Promise<{ householdId: string; userId: string; email: string } | null> {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '');
  const t = verifyToken<AccessBody>(m?.[1]?.trim(), 'access');
  if (!t) return null;
  return stillLinked(t.h, t.u, t.e);
}

export async function stillLinked(householdId: string, userId: string, email: string) {
  const [u] = await getDb().select({ id: users.id, isActive: users.isActive, link: users.externalAuthId }).from(users).where(and(eq(users.id, userId), eq(users.householdId, householdId)));
  return u && u.isActive && (u.link ?? '').trim().toLowerCase() === email ? { householdId, userId, email } : null;
}

export const isLoopbackOrHttps = (uri: string) => { try { const u = new URL(uri); return u.protocol === 'https:' || ((u.protocol === 'http:') && ['localhost', '127.0.0.1'].includes(u.hostname)); } catch { return false; } };
