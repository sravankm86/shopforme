import { NextRequest, NextResponse } from 'next/server';
import { isLoopbackOrHttps } from '@/lib/mcp/oauth';
import { signToken } from '@/lib/mcp/tokens';

/** Dec 27: dynamic client registration for Muse. The client id is signed and carries its redirect addresses. */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { redirect_uris?: unknown; client_name?: unknown } | null;
  const uris = Array.isArray(body?.redirect_uris) ? (body!.redirect_uris as unknown[]).filter((u): u is string => typeof u === 'string' && isLoopbackOrHttps(u)).slice(0, 5) : [];
  if (!uris.length) return NextResponse.json({ error: 'invalid_redirect_uri', error_description: 'Give at least one https redirect address.' }, { status: 400 });
  const name = typeof body?.client_name === 'string' ? body.client_name.slice(0, 80) : 'Connector';
  const clientId = signToken({ k: 'client', r: uris, n: name });
  return NextResponse.json({ client_id: clientId, client_name: name, redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }, { status: 201 });
}
