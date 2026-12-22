/** Small preview images for grids. Thumbnails live in R2 at a derived key, so no database column is needed. */
export const THUMB_WIDTHS = [400, 800] as const;
export type ThumbWidth = (typeof THUMB_WIDTHS)[number];

/** Only the allowed widths make a thumbnail. Anything else means "serve the original". */
export function parseThumbWidth(value: string | null | undefined): ThumbWidth | null {
  const n = Number(value);
  return (THUMB_WIDTHS as readonly number[]).includes(n) ? (n as ThumbWidth) : null;
}

export function thumbKey(assetId: string, width: ThumbWidth): string {
  if (!/^[A-Za-z0-9_-]+$/.test(assetId)) throw new Error('Invalid media id');
  return `thumbs/${width}/${assetId}.webp`;
}

export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

/** Store-hosted originals are fetched only when they are images of a sane size. */
export function acceptableSource(contentType: string | null | undefined, contentLength: number | null | undefined): boolean {
  if (!contentType || !/^image\//i.test(contentType.trim())) return false;
  if (contentLength != null && Number.isFinite(contentLength) && contentLength > MAX_SOURCE_BYTES) return false;
  return true;
}

/** Signed thumbnail links last 7 days, the longest R2/S3 allows; the redirect itself is cached for a day. */
export const THUMB_SIGN_SECONDS = 7 * 24 * 3600;
export const THUMB_CACHE_HEADER = 'private, max-age=86400';

// --- Copying store-hosted photos into private storage -----------------------

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|\[?fe80:)/i;

/** Only public https photo links are fetched by the copy job. */
export function isCopyableUrl(url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || PRIVATE_HOST.test(host)) return false;
  return true;
}

const COPY_EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif', 'image/heic': '.heic' };

/** The bare image type from a content-type header, defaulting to JPEG. */
export function imageMime(contentType: string | null): string {
  const m = (contentType || '').split(';')[0].trim().toLowerCase();
  return COPY_EXT[m] ? m : 'image/jpeg';
}

/** Where a copied store photo lives, matching the upload route's layout. */
export function copiedKey(householdId: string, entityType: string, entityId: string, assetId: string, mime: string): string {
  for (const part of [householdId, entityType, entityId, assetId]) if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Error('Unsafe key part');
  return `${householdId}/${entityType}/${entityId}/${assetId}${COPY_EXT[mime] ?? '.jpg'}`;
}

/** Where the original store link is kept, so a copy can be undone. */
export function originKey(householdId: string, assetId: string): string {
  for (const part of [householdId, assetId]) if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Error('Unsafe key part');
  return `${householdId}/media-origin/${assetId}.json`;
}
