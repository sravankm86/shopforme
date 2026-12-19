import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { mediaAssets } from '@/db/schema';
import { signUploadUrl } from '@/lib/r2';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const UploadReqSchema = z.object({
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
};

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = UploadReqSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.message);

  const { userId, entityType, entityId, mimeType, isPrimary } = parsed.data;
  const mediaId = crypto.randomUUID();
  const ext = EXT[mimeType.toLowerCase()] ?? '.jpg';
  const objectKey = `${session.householdId}/${entityType}/${entityId}/${mediaId}${ext}`;

  const uploadUrl = await signUploadUrl(objectKey, mimeType, 600);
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
      sortOrder: isPrimary ? 0 : 10,
      isPrimary: Boolean(isPrimary),
      isGenerated: entityType === 'outfit_tryon',
    })
    .returning();

  return NextResponse.json({ uploadUrl, media: inserted }, { status: 201 });
}
