import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

// Dec 27 (his words): "i expect my wife to use this app through muse. I want muse to have access to all the data in this
// app for the signed in user." Muse connects as a custom connector (remote MCP with OAuth). These are the signed tokens
// for that sign-in: no table, each one carries what it allows and when it ends, signed with the app's AUTH_SECRET.

export type TokenKind = 'client' | 'consent' | 'code' | 'access' | 'refresh' | 'shortcut';
export interface TokenBody { k: TokenKind; exp?: number; [key: string]: unknown }

const b64 = (b: Buffer) => b.toString('base64url');
function key(secret?: string) {
  const s = secret ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? '';
  if (!s) throw new Error('AUTH_SECRET is not set');
  return createHash('sha256').update('stylist-mcp:' + s).digest();
}

export function signToken(body: TokenBody, secret?: string): string {
  const payload = b64(Buffer.from(JSON.stringify(body)));
  return payload + '.' + b64(createHmac('sha256', key(secret)).update(payload).digest());
}

export function verifyToken<T extends TokenBody>(token: string | null | undefined, kind: TokenKind, now = Date.now(), secret?: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const want = createHmac('sha256', key(secret)).update(payload).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T;
    if (body.k !== kind) return null;
    if (typeof body.exp === 'number' && body.exp < now) return null;
    return body;
  } catch { return null; }
}

/** PKCE S256: the verifier's SHA-256, base64url, must equal the challenge sent at sign-in. */
export const pkceOk = (verifier: string, challenge: string) => !!verifier && !!challenge && b64(createHash('sha256').update(verifier).digest()) === challenge;

export const MINUTE = 60_000;
export const ACCESS_TTL = 60 * MINUTE;
export const REFRESH_TTL = 60 * 24 * 60 * MINUTE;
export const CODE_TTL = 5 * MINUTE;
