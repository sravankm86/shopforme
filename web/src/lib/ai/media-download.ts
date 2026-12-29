import { and, eq } from 'drizzle-orm';
import { modelImage, modelReadable, sniffImageType } from './model-image';
import { getDb } from '@/db';
import { mediaAssets } from '@/db/schema';
import { putObjectBuffer } from '@/lib/r2';
import { readImageDimensions } from './image-dimensions';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
};

const MAX_BYTES = 12 * 1024 * 1024;

/**
 * Downloads a remote product image into private R2 and creates a media_assets row
 * ONLY after the R2 upload succeeds. Returns the new mediaAsset ID or null on failure.
 */
export async function downloadProductImageToR2(opts: {
  imageUrl: string | null | undefined;
  refererUrl?: string | null;
  householdId: string;
  userId: string;
  itemId: string;
  isPrimary?: boolean;
}): Promise<string | null> {
  const raw = opts.imageUrl?.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return null;

  try {
    const headers: Record<string, string> = {
      'User-Agent': UA,
      // Dec 29: ask for kinds every model reads; a store that still sends AVIF gets turned into a JPEG below.
      Accept: 'image/webp,image/jpeg,image/png,image/*;q=0.8,*/*;q=0.5',
    };
    if (opts.refererUrl && /^https?:\/\//i.test(opts.refererUrl)) {
      headers.Referer = opts.refererUrl;
    }

    const res = await fetch(raw, {
      redirect: 'follow',
      headers,
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;

    const rawMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const mimeType = rawMime.startsWith('image/') ? rawMime : '';
    const arrayBuf = await res.arrayBuffer();
    if (!arrayBuf.byteLength || arrayBuf.byteLength > MAX_BYTES) return null;

    let buffer = Buffer.from(arrayBuf);
    // Guard against HTML error pages served with 200 status
    if (!mimeType && !readImageDimensions(buffer) && !sniffImageType(buffer)) return null;
    if (mimeType === 'image/svg+xml') return null;
    let finalMime = mimeType || 'image/jpeg';
    if (!modelReadable({ buffer, mimeType: finalMime })) {
      const safe = await modelImage({ buffer, mimeType: finalMime });
      buffer = Buffer.from(safe.buffer);
      finalMime = safe.mimeType;
    }
    const dims = readImageDimensions(buffer);
    const ext = EXT_BY_MIME[finalMime] ?? '.jpg';
    const mediaId = crypto.randomUUID();
    const objectKey = `${opts.householdId}/item/${opts.itemId}/${mediaId}${ext}`;

    await putObjectBuffer(objectKey, buffer, finalMime);

    const db = getDb();
    const makePrimary = opts.isPrimary !== false;
    if (makePrimary) {
      await db
        .update(mediaAssets)
        .set({ isPrimary: false })
        .where(
          and(
            eq(mediaAssets.householdId, opts.householdId),
            eq(mediaAssets.entityType, 'item'),
            eq(mediaAssets.entityId, opts.itemId),
          ),
        );
    }

    const [inserted] = await db
      .insert(mediaAssets)
      .values({
        id: mediaId,
        householdId: opts.householdId,
        userId: opts.userId,
        entityType: 'item',
        entityId: opts.itemId,
        storageUrl: objectKey,
        mimeType: finalMime,
        width: dims?.width ?? null,
        height: dims?.height ?? null,
        sortOrder: makePrimary ? 0 : 10,
        isPrimary: makePrimary,
        isGenerated: false,
      })
      .returning({ id: mediaAssets.id });

    return inserted?.id ?? null;
  } catch {
    return null;
  }
}
