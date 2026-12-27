import { NextRequest, NextResponse } from 'next/server';
import { and, asc, eq } from 'drizzle-orm';
import { auth, isAllowedEmail } from '@/lib/auth';
import { getDb } from '@/db';
import { households, users } from '@/db/schema';
import { CODE_TTL, MINUTE, signToken, verifyToken, type TokenBody } from '@/lib/mcp/tokens';

// Dec 27: the sign-in page Muse opens. The person signs in with Google, as in the app (his words: "My app does google
// oauth"): anyone allowed into the app can connect. They pick the profile the assistant works on and press Allow.

interface ClientBody extends TokenBody { r: string[]; n: string }
interface ConsentBody extends TokenBody { e: string; h: string; q: string }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const page = (title: string, body: string, status = 200) => new NextResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
body{font-family:-apple-system,system-ui,sans-serif;margin:0;background:#fafaf8;color:#161616;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{max-width:380px;padding:28px 22px}h1{font-size:22px;margin:0 0 12px}p{color:#5e5e5e;line-height:1.45;font-size:15px}
label.r{display:flex;align-items:center;gap:12px;padding:14px 0;border-bottom:1px solid rgba(127,127,127,.25);font-size:17px}label.r input{width:20px;height:20px}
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

/** The household's active profiles, as the app shows them; the one linked to this email (if any) first. */
async function profilesFor(email: string) {
  const db = getDb();
  const [hh] = await db.select({ id: households.id }).from(households).limit(1);
  if (!hh) return { householdId: '', list: [] as { id: string; name: string }[] };
  const rows = await db.select({ id: users.id, name: users.displayName, link: users.externalAuthId }).from(users).where(and(eq(users.householdId, hh.id), eq(users.isActive, true))).orderBy(asc(users.displayName));
  rows.sort((a, b) => Number((b.link ?? '').toLowerCase() === email) - Number((a.link ?? '').toLowerCase() === email));
  return { householdId: hh.id, list: rows.map((r) => ({ id: r.id, name: r.name })) };
}

export async function GET(req: NextRequest) {
  const p = readParams(req.nextUrl.searchParams);
  if ('error' in p) return page('Connection problem', `<h1>Can't connect</h1><p>${esc(p.error!)}</p>`, 400);
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return NextResponse.redirect(new URL(`/api/auth/signin?callbackUrl=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`, req.nextUrl.origin));
  if (!isAllowedEmail(email)) return page('Not allowed', `<h1>This account can't use the stylist</h1><p>You're signed in as ${esc(email)}, which isn't on the stylist's sign-in list.</p>`, 403);
  const { householdId, list } = await profilesFor(email);
  if (!list.length) return page('No profiles', '<h1>No profiles yet</h1><p>Add a profile in the stylist app first.</p>', 403);
  const consent = signToken({ k: 'consent', e: email, h: householdId, q: req.nextUrl.search, exp: Date.now() + 10 * MINUTE });
  return page('Connect to the stylist', `<h1>Let ${esc(p.client.n)} use the stylist?</h1>
<p>It works on one profile. Pick it:</p>
<form method="post" action="/api/oauth/authorize${esc(req.nextUrl.search)}"><input type="hidden" name="consent" value="${esc(consent)}">
${list.map((m, i) => `<label class="r"><input type="radio" name="u" value="${esc(m.id)}"${i === 0 ? ' checked' : ''}><span>${esc(m.name)}</span></label>`).join('')}
<p>It can read outfits, the wardrobe, items to buy, inspirations, sizes, brands and budgets, and edit, hide and keep them, using its own AI. It can't delete anything. To end this, disconnect it in ${esc(p.client.n)}.</p>
<div class="b"><button class="g" name="allow" value="no">Cancel</button><button class="p" name="allow" value="yes">Allow</button></div></form>`);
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
  const u = String(form?.get('u') ?? '');
  const [still] = isAllowedEmail(email) ? await getDb().select({ id: users.id }).from(users).where(and(eq(users.id, u), eq(users.householdId, c.h), eq(users.isActive, true))) : [];
  if (!still) return page('Connection problem', '<h1>Pick a profile</h1><p>Start again from Muse.</p>', 400);
  back.searchParams.set('code', signToken({ k: 'code', u, h: c.h, e: email, c: p.clientId, r: p.redirect, cc: p.challenge, exp: Date.now() + CODE_TTL }));
  return NextResponse.redirect(back, 303);
}
