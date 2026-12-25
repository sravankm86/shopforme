import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { items } from '@/db/schema';
import { generateJson } from '@/lib/ai/gemini';
import { recordAiRun } from '@/lib/ai/telemetry';
import { EXPLORE_PROMPT_VERSION, LowestPriceSchema, cleanLowest, lowestPricePrompt } from '@/lib/explore';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

/** Dec 25 (Explore more): one grounded search for the lowest current price of an item on Watching. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const { id } = await params;
  const db = getDb();
  const [it] = await db.select().from(items).where(and(eq(items.id, id), eq(items.householdId, session.householdId), eq(items.stage, 'watchlist'))).limit(1);
  if (!it) return badRequest('This item is not on Watching.');
  const model = process.env.GEMINI_SEARCH_MODEL || 'gemini-3-flash-preview';
  const t0 = Date.now();
  const body = (await req.json().catch(() => ({}))) as { userId?: string };
  const userId = it.userId ?? session.members.find((m) => m.id === body.userId)?.id ?? session.members[0]?.id;
  if (!userId) return badRequest('Profile not found.');
  try {
    const res = await generateJson({ model, search: true, urlContext: !!it.productUrl, temperature: 0, schema: LowestPriceSchema, prompt: lowestPricePrompt(it) });
    const out = cleanLowest(res.object);
    await recordAiRun({ job: 'explore_item', householdId: session.householdId, userId, trigger: 'user', model, promptVersion: EXPLORE_PROMPT_VERSION, usage: res.usage, costUsd: res.costUsd, latencyMs: Date.now() - t0, status: 'ok', inputSnapshot: { itemId: it.id, found: out.found } });
    return NextResponse.json(out);
  } catch (err) {
    await recordAiRun({ job: 'explore_item', householdId: session.householdId, userId, trigger: 'user', model, promptVersion: EXPLORE_PROMPT_VERSION, latencyMs: Date.now() - t0, status: 'failed', error: err instanceof Error ? err.message.slice(0, 300) : 'failed' });
    return NextResponse.json({ error: 'Could not check prices online right now. Try again in a moment.' }, { status: 502 });
  }
}
