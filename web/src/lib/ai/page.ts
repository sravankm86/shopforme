// Pulls the facts Easy Add needs out of a product page: title/og tags plus schema.org
// Product JSON-LD (brand, colour, price, currency), which most shops publish.
export function productFactsFromHtml(html: string): string {
  const pick = (re: RegExp) => html.match(re)?.[1]?.trim() ?? '';
  const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const title = pick(/<title[^>]*>([^<]+)<\/title>/i);
  const ogTitle = pick(/property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
  const ogDesc = pick(/property=["']og:description["'][^>]*content=["']([^"']+)["']/i);
  const ogPrice = pick(/property=["'](?:og|product):price:amount["'][^>]*content=["']([^"']+)["']/i);
  const ogCur = pick(/property=["'](?:og|product):price:currency["'][^>]*content=["']([^"']+)["']/i);
  const facts: string[] = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim());
      const nodes: unknown[] = Array.isArray(data) ? data : data['@graph'] ?? [data];
      for (const n of nodes as Record<string, unknown>[]) {
        const type = String(n?.['@type'] ?? '');
        if (!/Product/i.test(type)) continue;
        const brand = typeof n.brand === 'string' ? n.brand : (n.brand as { name?: string })?.name;
        const offers = (Array.isArray(n.offers) ? n.offers[0] : n.offers) as Record<string, unknown> | undefined;
        const price = offers?.price ?? offers?.lowPrice;
        facts.push(
          [
            n.name && `name: ${n.name}`,
            brand && `brand: ${brand}`,
            n.color && `color: ${n.color}`,
            price !== undefined && `price: ${price} ${offers?.priceCurrency ?? ''}`.trim(),
            offers?.availability && `availability: ${String(offers.availability).split('/').pop()}`,
          ].filter(Boolean).join('; '),
        );
        break;
      }
    } catch {
      // ignore malformed JSON-LD
    }
    if (facts.length) break;
  }
  return decode(
    [ogTitle, title, ogDesc, ogPrice && `price: ${ogPrice} ${ogCur}`.trim(), facts[0] && `product data: ${facts[0]}`]
      .filter(Boolean)
      .join(' | '),
  ).slice(0, 1500);
}
