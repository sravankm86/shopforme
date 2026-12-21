// Product-link checks for shopping picks. Grounded search returns Google redirect links
// (vertexaisearch.cloud.google.com/grounding-api-redirect/...) or links the model wrote
// itself; neither is safe to save without checking where it lands.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';

export function brandKey(brand: string): string {
  return brand.toLowerCase().replace(/&/g, '').replace(/['’]/g, '').replace(/[^a-z0-9]/g, '');
}

export function hostMatchesBrand(host: string, brand: string): boolean {
  const h = host.toLowerCase().replace(/[^a-z0-9]/g, '');
  const b = brandKey(brand);
  if (!b) return false;
  if (h.includes(b)) return true;
  const short = brand.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !['and', 'the', 'kids', 'baby'].includes(w));
  return short.length > 0 && short.every((w) => h.includes(w.replace(/[^a-z0-9]/g, '')));
}

/** Follow a grounding redirect to the real page address without downloading the page. */
export async function resolveRedirect(url: string): Promise<string> {
  let current = url;
  for (let i = 0; i < 5; i++) {
    let host = '';
    try { host = new URL(current).hostname; } catch { return current; }
    if (!/vertexaisearch|google\.com$/.test(host)) return current;
    try {
      const res = await fetch(current, { redirect: 'manual', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
      const loc = res.headers.get('location');
      if (!loc) return current;
      current = new URL(loc, current).toString();
    } catch {
      return current;
    }
  }
  return current;
}

import { extractProductFacts, type ProductPageFacts } from './page.ts';

export type LinkVerdict = 'ok' | 'unverifiable' | 'dead' | 'off_brand' | 'not_product' | 'missing' | 'invalid' | 'redirect_link';

/** Decide whether a pick's link is a live product page on the brand's own site. */
export interface LinkSnapshot { fetchedAt: string; title: string; facts: string; factsData?: ProductPageFacts }

/** Decide whether a pick's link is a live product page on the brand's own site. The snapshot keeps what the page said at check time, so a page that later expires or changes price doesn't change a past score. */
export async function verifyProductLink(url: string | null, brand: string, productName: string): Promise<{ verdict: LinkVerdict; url: string | null; status?: number; snapshot?: LinkSnapshot }> {
  if (!url) return { verdict: 'missing', url: null };
  let host = '';
  try { host = new URL(url).hostname; } catch { return { verdict: 'invalid', url }; }
  if (/vertexaisearch|googleusercontent|(^|\.)google\./.test(host)) return { verdict: 'redirect_link', url };
  const onBrand = hostMatchesBrand(host, brand);
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(12000) });
    const finalUrl = res.url || url;
    const finalHost = new URL(finalUrl).hostname;
    if (res.status === 404 || res.status === 410) return { verdict: 'dead', url, status: res.status };
    if (!res.ok) return { verdict: onBrand ? 'unverifiable' : 'off_brand', url, status: res.status };
    if (!hostMatchesBrand(finalHost, brand)) return { verdict: 'off_brand', url: finalUrl, status: res.status };
    const rawHtml = (await res.text()).slice(0, 350000);
    const factsData = extractProductFacts(rawHtml, finalUrl);
    const snapshot: LinkSnapshot = {
      fetchedAt: new Date().toISOString(),
      title: factsData.title.slice(0, 200),
      facts: factsData.summary,
      factsData,
    };
    if (factsData.isBlocked) {
      return { verdict: 'unverifiable', url: finalUrl, status: res.status, snapshot };
    }
    const html = rawHtml.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    const words = productName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 3 && !['kids', 'baby', 'toddler', 'boys'].includes(w));
    const hits = words.filter((w) => html.includes(w)).length;
    const path = new URL(finalUrl).pathname;
    if (path.length <= 4 || (words.length > 0 && hits / words.length < 0.5)) return { verdict: 'not_product', url: finalUrl, status: res.status, snapshot };
    return { verdict: 'ok', url: finalUrl, status: res.status, snapshot };
  } catch {
    return { verdict: onBrand ? 'unverifiable' : 'off_brand', url };
  }
}
