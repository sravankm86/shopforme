import { NextRequest, NextResponse } from 'next/server';
import { handleRpc } from '@/lib/mcp/server';
import { inspirationList, outfitList, profileOf, wardrobe } from '@/lib/mcp/data';
import { addItem, addOutfit, photoFixes, setCollagePhoto, styleGuide } from '@/lib/mcp/writes';
import { originOf, scopeFromBearer } from '@/lib/mcp/oauth';
import { callApp } from '@/lib/mcp/app-call';
import { saveTryon, tryonKit } from '@/lib/mcp/tryon-kit';
import { APP_ROUTES } from '@/lib/mcp/app-routes';

export const runtime = 'nodejs';

const unauthorized = (req: NextRequest) => new NextResponse(JSON.stringify({ error: 'invalid_token' }), {
  status: 401,
  headers: { 'Content-Type': 'application/json', 'WWW-Authenticate': `Bearer resource_metadata="${originOf(req)}/.well-known/oauth-protected-resource", scope="stylist.read"` },
});

/** Dec 27: Muse's connection to one profile: reads, plus adding an item or an outfit (MCP over streamable HTTP, JSON replies). */
export async function POST(req: NextRequest) {
  const scope = await scopeFromBearer(req);
  if (!scope) return unauthorized(req);
  const body = await req.json().catch(() => null);
  const data = { profile: () => profileOf(scope), outfits: (o: Parameters<typeof outfitList>[1]) => outfitList(scope, o), wardrobe: (o: Parameters<typeof wardrobe>[1]) => wardrobe(scope, o), inspirations: () => inspirationList(scope), addItem: (o: Parameters<typeof addItem>[1]) => addItem(scope, o), addOutfit: (o: Parameters<typeof addOutfit>[1]) => addOutfit(scope, o), styleGuide: () => styleGuide(scope), photoFixes: () => photoFixes(scope), setCollagePhoto: (o: Parameters<typeof setCollagePhoto>[1]) => setCollagePhoto(scope, o), appRoutes: async () => APP_ROUTES, callApp: (o: Parameters<typeof callApp>[1]) => callApp(scope, o), tryonKit: (outfitId: string) => tryonKit(scope, outfitId), saveTryon: (o: Parameters<typeof saveTryon>[1]) => saveTryon(scope, o) };
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleRpc(m, data)))).filter(Boolean);
    return out.length ? NextResponse.json(out) : new NextResponse(null, { status: 202 });
  }
  if (!body || typeof body !== 'object') return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 });
  const reply = await handleRpc(body, data);
  return reply ? NextResponse.json(reply) : new NextResponse(null, { status: 202 });
}

export async function GET(req: NextRequest) {
  if (!(await scopeFromBearer(req))) return unauthorized(req);
  return new NextResponse('This server replies with JSON only.', { status: 405, headers: { Allow: 'POST' } });
}

export async function DELETE() { return new NextResponse(null, { status: 204 }); }
