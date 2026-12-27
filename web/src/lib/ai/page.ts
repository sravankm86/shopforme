// Pulls the facts Easy Add and Find items need out of a product page: title/og tags,
// product image, current + was price, stock status, sizes, and schema.org Product JSON-LD.

export type StockAvailability = 'in_stock' | 'out_of_stock' | 'unknown';

export interface ProductPageFacts {
  title: string;
  ogTitle: string;
  description: string;
  name: string;
  brand: string;
  color: string;
  priceCents: number | null;
  originalPriceCents: number | null;
  currency: string;
  availability: StockAvailability;
  imageUrl: string | null;
  /** Dec 27: every product photo the page lists (JSON-LD images, then og:image), up to 8, for picking a clean one. */
  imageUrls: string[];
  sizes: string[];
  isBlocked: boolean;
  summary: string;
}

const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

function metaContent(html: string, attrName: 'property' | 'name', keyPattern: string): string {
  const re1 = new RegExp(
    `<meta[^>]+${attrName}=["'](?:${keyPattern})["'][^>]+content=["']([^"']+)["']`,
    'i',
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["'](?:${keyPattern})["']`,
    'i',
  );
  return (html.match(re1)?.[1] ?? html.match(re2)?.[1] ?? '').trim();
}

function parsePriceToCents(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw * 100);
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[^0-9.,]/g, '').trim();
  if (!cleaned) return null;
  // Handle European comma decimal like "25,95" vs US "1,250.00"
  const normalized =
    cleaned.includes(',') && !cleaned.includes('.') && /,\d{2}$/.test(cleaned)
      ? cleaned.replace(',', '.')
      : cleaned.replace(/,/g, '');
  const val = Number.parseFloat(normalized);
  if (!Number.isFinite(val) || val <= 0) return null;
  return Math.round(val * 100);
}

function allImageUrls(raw: unknown, pageUrl: string | undefined, out: string[]): void {
  if (!raw) return;
  if (Array.isArray(raw)) { for (const x of raw) allImageUrls(x, pageUrl, out); return; }
  const one = resolveImageUrl(raw, pageUrl);
  if (one && !out.includes(one)) out.push(one);
}

function resolveImageUrl(raw: unknown, pageUrl?: string): string | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const resolved = resolveImageUrl(item, pageUrl);
      if (resolved) return resolved;
    }
    return null;
  }
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as Record<string, unknown>;
    return resolveImageUrl(obj.url ?? obj.contentUrl ?? obj['@id'], pageUrl);
  }
  if (typeof raw !== 'string') return null;
  const trimmed = decodeEntities(raw);
  if (!trimmed || trimmed.startsWith('data:')) return null;
  try {
    const resolved = pageUrl ? new URL(trimmed, pageUrl).toString() : trimmed;
    if (/^https?:\/\//i.test(resolved)) return resolved;
  } catch {
    // ignore malformed URL
  }
  return null;
}

function parseAvailability(raw: unknown): StockAvailability {
  if (!raw) return 'unknown';
  const s = String(raw).toLowerCase();
  if (/outofstock|out_of_stock|out of stock|soldout|sold_out|sold out|discontinued|unavailable/.test(s)) {
    return 'out_of_stock';
  }
  if (/instock|in_stock|in stock|limitedavailability|onlineonly|preorder|backorder/.test(s)) {
    return 'in_stock';
  }
  return 'unknown';
}

export function looksLikeBotBlock(html: string): boolean {
  const trimmed = html.trim();
  if (!trimmed || trimmed.length < 120) return true;
  const head = trimmed.slice(0, 8000).toLowerCase();
  const title = (trimmed.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? '').trim().toLowerCase();
  const blockTitle =
    /^(access denied|just a moment|attention required|pardon our interruption|robot or human|verify you are human|blocked|403 forbidden|error 403|security check)/i.test(
      title,
    );
  if (blockTitle) return true;
  if (
    trimmed.length < 20_000 &&
    /(px-captcha|perimeterx|cf-browser-verification|challenges\.cloudflare\.com|akam-challenge|datadome|incapsula|access denied|enable javascript and cookies to continue)/i.test(
      head,
    )
  ) {
    return true;
  }
  return false;
}

export function extractProductFacts(html: string, pageUrl?: string): ProductPageFacts {
  const title = decodeEntities(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ?? '');
  const ogTitle = decodeEntities(metaContent(html, 'property', 'og:title'));
  const description = decodeEntities(
    metaContent(html, 'property', 'og:description') || metaContent(html, 'name', 'description'),
  );
  const ogPrice = metaContent(html, 'property', 'og:price:amount|product:price:amount');
  const ogCur = metaContent(html, 'property', 'og:price:currency|product:price:currency');
  const ogOriginalPrice = metaContent(
    html,
    'property',
    'og:price:standard_amount|product:original_price:amount|product:price:standard_amount',
  );
  const ogAvail = metaContent(html, 'property', 'og:availability|product:availability');
  const ogImage =
    resolveImageUrl(metaContent(html, 'property', 'og:image:secure_url|og:image'), pageUrl) ??
    resolveImageUrl(metaContent(html, 'name', 'twitter:image|twitter:image:src'), pageUrl);

  let name = '';
  let brand = '';
  let color = '';
  let priceCents = parsePriceToCents(ogPrice);
  let originalPriceCents = parsePriceToCents(ogOriginalPrice);
  let currency = ogCur ? ogCur.trim().toUpperCase() : '';
  let availability: StockAvailability = parseAvailability(ogAvail);
  let jsonLdImage: string | null = null;
  const gallery: string[] = [];
  const sizesSet = new Set<string>();
  const facts: string[] = [];

  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim());
      const queue: unknown[] = Array.isArray(data) ? [...data] : data?.['@graph'] ? [...data['@graph']] : [data];
      while (queue.length) {
        const node = queue.shift() as Record<string, unknown> | null;
        if (!node || typeof node !== 'object') continue;
        const typeRaw = node['@type'];
        const type = Array.isArray(typeRaw) ? typeRaw.join(' ') : String(typeRaw ?? '');
        if (!/Product/i.test(type)) continue;

        if (!name && typeof node.name === 'string') name = decodeEntities(node.name);
        if (!brand) {
          const b = typeof node.brand === 'string' ? node.brand : (node.brand as { name?: string })?.name;
          if (typeof b === 'string') brand = decodeEntities(b);
        }
        if (!color && typeof node.color === 'string') color = decodeEntities(node.color);
        if (!jsonLdImage) jsonLdImage = resolveImageUrl(node.image, pageUrl);
        allImageUrls(node.image, pageUrl, gallery);
        if (typeof node.size === 'string' && node.size.trim()) sizesSet.add(node.size.trim());

        const rawOffers = node.offers;
        const offerList: Record<string, unknown>[] = Array.isArray(rawOffers)
          ? rawOffers
          : rawOffers && typeof rawOffers === 'object'
            ? [rawOffers as Record<string, unknown>]
            : [];

        let anyInStock = false;
        let anyOutOfStock = false;
        let ldPrice: number | null = null;
        let ldOriginal: number | null = null;
        let ldCur = '';

        for (const off of offerList) {
          if (!off || typeof off !== 'object') continue;
          const avail = parseAvailability(off.availability);
          if (avail === 'in_stock') anyInStock = true;
          else if (avail === 'out_of_stock') anyOutOfStock = true;

          const p = parsePriceToCents(off.price ?? off.lowPrice);
          if (p !== null && (ldPrice === null || p < ldPrice)) ldPrice = p;

          const hi = parsePriceToCents(off.highPrice);
          if (hi !== null && (ldOriginal === null || hi > ldOriginal)) ldOriginal = hi;

          // schema.org priceSpecification list (e.g. ListPrice / StrikeThroughPrice)
          const specs = Array.isArray(off.priceSpecification)
            ? off.priceSpecification
            : off.priceSpecification
              ? [off.priceSpecification]
              : [];
          for (const sp of specs as Record<string, unknown>[]) {
            const spType = String(sp?.priceType ?? sp?.['@type'] ?? '').toLowerCase();
            const spPrice = parsePriceToCents(sp?.price);
            if (spPrice !== null) {
              if (/listprice|strikethrough|original|compare|regular|msrp/.test(spType)) {
                if (ldOriginal === null || spPrice > ldOriginal) ldOriginal = spPrice;
              } else if (ldPrice === null) {
                ldPrice = spPrice;
              }
            }
          }

          if (!ldCur && typeof off.priceCurrency === 'string') ldCur = off.priceCurrency.trim().toUpperCase();
          if (typeof off.sku === 'string' && typeof off.name === 'string') {
            const sz = off.name.match(/\b(size\s*[:\-]?\s*)([0-9]{1,2}(?:\s*-\s*[0-9]{1,2})?[tymw]?|xs|s|m|l|xl|xxl)\b/i);
            if (sz?.[2]) sizesSet.add(sz[2].trim());
          }
        }

        if (ldPrice !== null) priceCents = ldPrice;
        if (ldOriginal !== null && priceCents !== null && ldOriginal > priceCents) {
          originalPriceCents = ldOriginal;
        }
        if (ldCur) currency = ldCur;
        if (anyInStock) availability = 'in_stock';
        else if (anyOutOfStock && availability === 'unknown') availability = 'out_of_stock';

        // Also inspect hasVariant (ProductGroup)
        if (Array.isArray(node.hasVariant)) {
          for (const v of node.hasVariant as Record<string, unknown>[]) {
            if (typeof v?.size === 'string' && v.size.trim()) sizesSet.add(v.size.trim());
            if (!jsonLdImage && v?.image) jsonLdImage = resolveImageUrl(v.image, pageUrl);
            if (v?.image && gallery.length < 8) allImageUrls(v.image, pageUrl, gallery);
          }
        }

        facts.push(
          [
            name && `name: ${name}`,
            brand && `brand: ${brand}`,
            color && `color: ${color}`,
            priceCents !== null && `price: ${(priceCents / 100).toFixed(2)} ${currency || 'USD'}`.trim(),
            originalPriceCents !== null &&
              `was: ${(originalPriceCents / 100).toFixed(2)} ${currency || 'USD'}`.trim(),
            availability !== 'unknown' && `availability: ${availability}`,
            sizesSet.size > 0 && `sizes: ${[...sizesSet].slice(0, 12).join(', ')}`,
          ]
            .filter(Boolean)
            .join('; '),
        );
        break;
      }
    } catch {
      // ignore malformed JSON-LD
    }
    if (facts.length) break;
  }

  // Fallback HTML check for explicit out-of-stock or was-price markers when structured data didn't have them
  if (originalPriceCents === null && priceCents !== null) {
    const wasMatch = html.match(
      /(?:was|orig\.?|reg\.?|regular|compare at|list price)\s*:?\s*\$\s*([0-9]+(?:\.[0-9]{2})?)/i,
    );
    const wasCents = parsePriceToCents(wasMatch?.[1]);
    if (wasCents !== null && wasCents > priceCents) {
      originalPriceCents = wasCents;
    }
  }
  if (availability === 'unknown') {
    if (/"availability"\s*:\s*"[^"]*(?:OutOfStock|SoldOut)"/i.test(html)) {
      availability = 'out_of_stock';
    } else if (/"availability"\s*:\s*"[^"]*InStock"/i.test(html)) {
      availability = 'in_stock';
    }
  }

  const imageUrl = jsonLdImage ?? ogImage;
  if (ogImage && !gallery.includes(ogImage)) gallery.push(ogImage);
  const isBlocked = !facts.length && !priceCents && !imageUrl && looksLikeBotBlock(html);
  const effectiveCurrency = /^[A-Z]{3}$/.test(currency) ? currency : 'USD';

  const summary = decodeEntities(
    [
      ogTitle,
      title && title !== ogTitle ? title : '',
      description,
      !facts.length && priceCents !== null ? `price: ${(priceCents / 100).toFixed(2)} ${effectiveCurrency}` : '',
      !facts.length && originalPriceCents !== null
        ? `was: ${(originalPriceCents / 100).toFixed(2)} ${effectiveCurrency}`
        : '',
      !facts.length && availability !== 'unknown' ? `availability: ${availability}` : '',
      facts[0] ? `product data: ${facts[0]}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  ).slice(0, 1500);

  return {
    title,
    ogTitle,
    description,
    name: name || ogTitle || title,
    brand,
    color,
    priceCents,
    originalPriceCents,
    currency: effectiveCurrency,
    availability,
    imageUrl,
    imageUrls: gallery.slice(0, 8),
    sizes: [...sizesSet].slice(0, 20),
    isBlocked,
    summary,
  };
}

export function productFactsFromHtml(html: string, pageUrl?: string): string {
  return extractProductFacts(html, pageUrl).summary;
}
