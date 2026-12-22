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
