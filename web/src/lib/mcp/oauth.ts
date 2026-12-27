import { and, eq } from 'drizzle-orm';
import { isAllowedEmail } from '@/lib/auth';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { verifyToken, type TokenBody } from './tokens';

// Dec 27: OAuth for an assistant's connection. The person signs in with the app's own Google sign-in and picks a profile,
// as in the app (his words: "My app does google oauth"). Taking the email off the app's sign-in list, or archiving the
// profile, ends the connection on the assistant's next request.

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
  // Dec 27 (his words: "My app does google oauth"): anyone allowed to sign in to the app can connect an assistant, as in
  // the app itself. Taking an email off the app's sign-in list ends that assistant's access too.
  return u && u.isActive && isAllowedEmail(email) ? { householdId, userId, email } : null;
}

export const isLoopbackOrHttps = (uri: string) => { try { const u = new URL(uri); return u.protocol === 'https:' || ((u.protocol === 'http:') && ['localhost', '127.0.0.1'].includes(u.hostname)); } catch { return false; } };
