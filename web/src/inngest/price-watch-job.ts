import { and, eq, isNotNull } from 'drizzle-orm';
import { inngest } from './client';
import { getDb } from '@/db';
import { items } from '@/db/schema';
import { extractProductFacts } from '@/lib/ai/page';
import { checkedPrice } from '@/lib/price-watch';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const BATCH = 20;

async function pagePrice(url: string): Promise<{ priceCents: number | null; currency: string; isBlocked: boolean } | null> {
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const f = extractProductFacts((await res.text()).slice(0, 400_000), res.url || url);
    return { priceCents: f.priceCents, currency: f.currency, isBlocked: f.isBlocked };
  } catch { return null; }
}

/** Dec 30 (his pick "Build both"): every morning, read the store page of each kept Shop item and save a new price.
 *  No AI and no switch; a page that fails or hides its price is skipped until the next day. */
export const priceWatchJob = inngest.createFunction(
  { id: 'price-watch-kept-items', retries: 1, concurrency: { limit: 1 } },
  [{ cron: 'TZ=America/Los_Angeles 0 7 * * *' }, { event: 'wardrobe/price.watch' }],
  async ({ step }) => {
    const kept = await step.run('list-kept-items', async () => getDb()
      .select({ id: items.id, productUrl: items.productUrl, priceCents: items.priceCents, currency: items.currency })
      .from(items)
      .where(and(eq(items.stage, 'watchlist'), eq(items.decision, 'Liked'), eq(items.isRejected, false), isNotNull(items.productUrl))));
    let checked = 0, changed = 0, skipped = 0;
    for (let i = 0; i < kept.length; i += BATCH) {
      const r = await step.run(`check-${i / BATCH}`, async () => {
        const db = getDb(), today = new Date().toISOString().slice(0, 10);
        let c = 0, n = 0, s = 0;
        await Promise.all(kept.slice(i, i + BATCH).map(async (it) => {
          if (!it.productUrl || !/^https?:\/\//i.test(it.productUrl)) { s++; return; }
          const page = await pagePrice(it.productUrl);
          if (!page) { s++; return; }
          const next = checkedPrice(it, page);
          await db.update(items).set(next != null ? { priceCents: next, lastCheckedOn: today, updatedAt: new Date() } : { lastCheckedOn: today })
            .where(and(eq(items.id, it.id), eq(items.decision, 'Liked')));
          c++; if (next != null) n++;
        }));
        return { c, n, s };
      });
      checked += r.c; changed += r.n; skipped += r.s;
    }
    return { kept: kept.length, checked, changed, skipped };
  },
);
