import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { CODE_TTL, MINUTE, signToken, verifyToken, type TokenBody } from '@/lib/mcp/tokens';

// Dec 27: the sign-in page Muse opens. The person signs in with Google; their email must be the "Muse sign-in email" of
// one profile (Settings > Profile and limits). They see what Muse can read and press Allow. Read only.

interface ClientBody extends TokenBody { r: string[]; n: string }
interface ConsentBody extends TokenBody { e: string; u: string; h: string; q: string }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const page = (title: string, body: string, status = 200) => new NextResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
body{font-family:-apple-system,system-ui,sans-serif;margin:0;background:#fafaf8;color:#161616;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{max-width:380px;padding:28px 22px}h1{font-size:22px;margin:0 0 12px}p{color:#5e5e5e;line-height:1.45;font-size:15px}
ul{padding-left:18px;color:#5e5e5e;font-size:15px;line-height:1.6}.b{display:flex;gap:10px;margin-top:22px}
button{flex:1;height:50px;border-radius:999px;border:0;font-size:16px;font-weight:600}.p{background:#161616;color:#fff}.g{background:#ecebe7;color:#161616}
@media(prefers-color-scheme:dark){body{background:#121212;color:#f2f2f2}p,ul{color:#a8a8a8}.p{background:#f2f2f2;color:#121212}.g{background:#2a2a2a;color:#f2f2f2}}
</style></head><body><main>${body}</main></body></html>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' } });

function readParams(sp: URLSearchParams) {
  const client = verifyToken<ClientBody>(sp.get('client_id'), 'client');
  const redirect = sp.get('redirect_uri') ?? '';
  if (!client || !client.r.includes(redirect)) return { error: 'This connection request is not valid. Start again from Muse.' } as const;
  if (sp.get('response_type') !== 'code' || sp.get('code_challenge_method') !== 'S256' || !sp.get('code_challenge')) return { error: 'This connection request is missing its security check. Start again from Muse.' } as const;
  return { client, redirect, challenge: sp.get('code_challenge')!, state: sp.get('state') ?? '', clientId: sp.get('client_id')! } as const;
}

async function linkedProfile(email: string) {
  const [u] = await getDb().select({ id: users.id, householdId: users.householdId, name: users.displayName, isActive: users.isActive }).from(users).where(eq(users.externalAuthId, email));
  return u && u.isActive ? u : null;
}

export async function GET(req: NextRequest) {
  const p = readParams(req.nextUrl.searchParams);
  if ('error' in p) return page('Connection problem', `<h1>Can't connect</h1><p>${esc(p.error!)}</p>`, 400);
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return NextResponse.redirect(new URL(`/api/auth/signin?callbackUrl=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`, req.nextUrl.origin));
  const who = await linkedProfile(email);
  if (!who) return page('Not linked yet', `<h1>This email isn't linked to a profile</h1><p>You're signed in as ${esc(email)}. In the stylist app, open Settings, then Profile and limits for your profile, and add this email as the Muse sign-in email. Then connect again from Muse.</p>`, 403);
  const consent = signToken({ k: 'consent', e: email, u: who.id, h: who.householdId, q: req.nextUrl.search, exp: Date.now() + 10 * MINUTE });
  return page('Connect to Muse', `<h1>Let ${esc(p.client.n)} use ${esc(who.name)}'s stylist?</h1>
<p>It will be able to read:</p><ul><li>Outfits and wardrobe</li><li>Items to buy</li><li>Inspirations</li><li>Sizes, brands and budgets</li></ul>
<p>It will be able to add an item or an outfit, and choose an item's collage photo. It does its own thinking, so the stylist makes no AI calls for it. It can't hide, buy or delete anything. You can end this any time by removing the Muse sign-in email in Settings.</p>
<form method="post" action="/api/oauth/authorize${esc(req.nextUrl.search)}"><input type="hidden" name="consent" value="${esc(consent)}"><div class="b"><button class="g" name="allow" value="no">Cancel</button><button class="p" name="allow" value="yes">Allow</button></div></form>`);
}

export async function POST(req: NextRequest) {
  const p = readParams(req.nextUrl.searchParams);
  if ('error' in p) return page('Connection problem', `<h1>Can't connect</h1><p>${esc(p.error!)}</p>`, 400);
  const form = await req.formData().catch(() => null);
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  const c = verifyToken<ConsentBody>(String(form?.get('consent') ?? ''), 'consent');
  if (!email || !c || c.e !== email || c.q !== req.nextUrl.search) return page('Connection problem', '<h1>That page expired</h1><p>Start again from Muse.</p>', 400);
  const back = new URL(p.redirect);
  if (p.state) back.searchParams.set('state', p.state);
  if (form?.get('allow') !== 'yes') { back.searchParams.set('error', 'access_denied'); return NextResponse.redirect(back, 303); }
  const [still] = await getDb().select({ id: users.id }).from(users).where(and(eq(users.id, c.u), eq(users.externalAuthId, email)));
  if (!still) return page('Not linked', '<h1>This email is no longer linked</h1><p>Add it again in Settings, then connect from Muse.</p>', 403);
  back.searchParams.set('code', signToken({ k: 'code', u: c.u, h: c.h, e: email, c: p.clientId, r: p.redirect, cc: p.challenge, exp: Date.now() + CODE_TTL }));
  return NextResponse.redirect(back, 303);
}
