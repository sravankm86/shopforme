import { randomBytes } from 'node:crypto';
import { signToken, verifyToken } from './mcp/tokens.ts';

// Dec 28 (his ask): "I want to be able to add that outfit directly to the watch list through a link... it should just be
// a simple add it to the watch list." iPhone keeps web apps out of the share sheet, so an iOS Shortcut sends the shared
// link to Easy add. Each profile makes its own key in Settings > Share from iPhone. The key is signed with the app's
// secret and names the profile and a random stamp kept in users.profile.shortcut; turning it off drops the stamp, so
// every old key stops working. No table, no SQL.

export const KEY_PREFIX = 'sfm_';
export interface ShortcutStamp { nonce: string; since: string }

export const newStamp = (now = new Date()): ShortcutStamp => ({ nonce: randomBytes(12).toString('base64url'), since: now.toISOString() });

export function makeShortcutKey(userId: string, nonce: string, secret?: string): string {
  return KEY_PREFIX + signToken({ k: 'shortcut', u: userId, n: nonce }, secret);
}

/** The profile and stamp a key names, or null when it isn't a valid key. Check the stamp against the profile after. */
export function readShortcutKey(authorization: string | null | undefined, secret?: string): { userId: string; nonce: string } | null {
  // The Shortcut's header holds the key, with or without "Bearer " in front.
  const m = /^(?:Bearer\s+)?(\S+)\s*$/i.exec((authorization ?? '').trim());
  if (!m || !m[1].startsWith(KEY_PREFIX)) return null;
  const body = verifyToken<{ k: 'shortcut'; u?: unknown; n?: unknown }>(m[1].slice(KEY_PREFIX.length), 'shortcut', Date.now(), secret);
  if (!body || typeof body.u !== 'string' || typeof body.n !== 'string' || !body.u || !body.n) return null;
  return { userId: body.u, nonce: body.n };
}

export function shortcutStamp(profile: unknown): ShortcutStamp | null {
  const s = (profile && typeof profile === 'object' ? (profile as Record<string, unknown>).shortcut : null) as Partial<ShortcutStamp> | null | undefined;
  return s && typeof s.nonce === 'string' && s.nonce && typeof s.since === 'string' ? { nonce: s.nonce, since: s.since } : null;
}

/** What Settings shows: whether the key is on and since when. Never the stamp itself. */
export const shortcutState = (profile: unknown) => { const s = shortcutStamp(profile); return s ? { on: true, since: s.since } : { on: false as const }; };

/** The profile as sent to screens and assistants: without the stamp. */
export function withoutStamp<T>(profile: T): T {
  if (!profile || typeof profile !== 'object' || !('shortcut' in (profile as object))) return profile;
  const { shortcut: _drop, ...rest } = profile as Record<string, unknown>;
  void _drop;
  return rest as T;
}

/** The shared text can be a bare link or a sentence with one in it; send the link when there is one. */
export function sharedLink(input: string): { url?: string; text?: string } {
  const t = input.trim();
  const m = /https?:\/\/[^\s<>"]+/i.exec(t);
  if (!m) return t ? { text: t.slice(0, 4000) } : {};
  const rest = (t.slice(0, m.index) + t.slice(m.index + m[0].length)).trim();
  return { url: m[0].slice(0, 2000), ...(rest ? { text: rest.slice(0, 4000) } : {}) };
}
