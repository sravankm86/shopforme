import { plainIssue } from '@/lib/api-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { mediaAssets } from '@/db/schema';
import { putObjectBuffer } from '@/lib/r2';
import { readImageDimensions } from '@/lib/ai/image-dimensions';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const UploadMetaSchema = z.object({
  userId: z.string().uuid().nullable().optional(),
  entityType: z.enum(['user_reference', 'item', 'outfit_tryon']),
  entityId: z.string().uuid(),
  mimeType: z.string().min(3).default('image/jpeg'),
  isPrimary: z.boolean().optional(),
});

const EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/gif': '.gif',
};

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

/**
 * Proxies image uploads through the server to private R2 and inserts the
 * media_assets row ONLY after R2 confirms the write. This avoids cross-origin
 * R2 CORS failures across production and preview origins and prevents orphaned
 * DB rows when an upload fails.
 */
export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const contentType = req.headers.get('content-type') || '';
  if (!contentType.includes('multipart/form-data')) {
    return badRequest('Upload the photo using multipart form data.');
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return badRequest('Could not read uploaded photo.');
  }

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return badRequest('Choose a photo to upload.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return badRequest('Photo is too large (max 12 MB).');
  }

  const rawMime = (file.type || String(form.get('mimeType') || 'image/jpeg')).toLowerCase();
  if (!rawMime.startsWith('image/')) {
    return badRequest('Only image files can be uploaded.');
  }

  const rawUserId = form.get('userId');
  const parsed = UploadMetaSchema.safeParse({
    userId: typeof rawUserId === 'string' && rawUserId.trim() ? rawUserId.trim() : null,
    entityType: String(form.get('entityType') ?? ''),
    entityId: String(form.get('entityId') ?? ''),
    mimeType: rawMime,
    isPrimary: String(form.get('isPrimary') ?? 'false') === 'true',
  });
  if (!parsed.success) return badRequest(plainIssue(parsed.error.issues[0], 'Invalid upload metadata'));

  const { userId, entityType, entityId, mimeType, isPrimary } = parsed.data;
  const mediaId = crypto.randomUUID();
  const ext = EXT[mimeType] ?? '.jpg';
  const objectKey = `${session.householdId}/${entityType}/${entityId}/${mediaId}${ext}`;

  const buffer = Buffer.from(await file.arrayBuffer());
  const dims = readImageDimensions(buffer);

  try {
    await putObjectBuffer(objectKey, buffer, mimeType);
  } catch (err) {
    console.error('[media/upload] R2 upload failed:', err);
    return NextResponse.json(
      { error: "Couldn't upload the photo. Try again." },
      { status: 502 },
    );
  }

  const db = getDb();
  const [inserted] = await db
    .insert(mediaAssets)
    .values({
      id: mediaId,
      householdId: session.householdId,
      userId: userId ?? null,
      entityType,
      entityId,
      storageUrl: objectKey,
      mimeType,
      width: dims?.width ?? null,
      height: dims?.height ?? null,
      sortOrder: isPrimary ? 0 : 10,
      isPrimary: Boolean(isPrimary),
      isGenerated: entityType === 'outfit_tryon',
    })
    .returning();

  return NextResponse.json({ media: inserted }, { status: 201 });
}
