import { NextRequest, NextResponse } from 'next/server';
import { stillLinked, type AccessBody } from '@/lib/mcp/oauth';
import { ACCESS_TTL, REFRESH_TTL, pkceOk, signToken, verifyToken, type TokenBody } from '@/lib/mcp/tokens';

interface CodeBody extends AccessBody { r: string; cc: string }

const err = (error: string, description: string) => NextResponse.json({ error, error_description: description }, { status: 400, headers: { 'Cache-Control': 'no-store' } });

/** Dec 27: swaps Muse's sign-in code (with its PKCE check) or refresh token for a 1-hour access token. */
export async function POST(req: NextRequest) {
  const raw = (req.headers.get('content-type') ?? '').includes('json') ? Object.entries((await req.json().catch(() => ({}))) as Record<string, string>) : [...((await req.formData().catch(() => null))?.entries() ?? [])];
  const f = new Map(raw.map(([k, v]) => [k, String(v)]));
  let who: { u: string; h: string; e: string; c: string } | null = null;
  if (f.get('grant_type') === 'authorization_code') {
    const code = verifyToken<CodeBody>(f.get('code'), 'code');
    if (!code || code.c !== f.get('client_id') || code.r !== f.get('redirect_uri') || !pkceOk(f.get('code_verifier') ?? '', code.cc)) return err('invalid_grant', 'The sign-in code is not valid or has expired.');
    who = code;
  } else if (f.get('grant_type') === 'refresh_token') {
    const r = verifyToken<AccessBody & TokenBody>(f.get('refresh_token'), 'refresh');
    if (!r || (f.get('client_id') && r.c !== f.get('client_id'))) return err('invalid_grant', 'Sign in again from Muse.');
    who = r;
  } else return err('unsupported_grant_type', 'Use authorization_code or refresh_token.');
  if (!(await stillLinked(who.h, who.u, who.e))) return err('invalid_grant', 'This account can no longer use the stylist, or the profile is archived. Connect again from the assistant.');
  const base = { u: who.u, h: who.h, e: who.e, c: who.c };
  return NextResponse.json({
    access_token: signToken({ k: 'access', ...base, exp: Date.now() + ACCESS_TTL }),
    token_type: 'Bearer',
    expires_in: Math.floor(ACCESS_TTL / 1000),
    refresh_token: signToken({ k: 'refresh', ...base, exp: Date.now() + REFRESH_TTL }),
    scope: 'stylist.read',
  }, { headers: { 'Cache-Control': 'no-store' } });
}
