import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { signUploadUrl } from '@/lib/r2';
import { getTenantContext } from '@/lib/tenant';

const UploadSchema = z.object({
  filename: z.string().min(1).max(160),
  contentType: z.string().regex(/^image\/(jpeg|png|webp|heic|heif)$/i),
  purpose: z.enum(['item', 'intake']).default('intake'),
});

export async function POST(request: Request) {
  const ctx = await getTenantContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = UploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Unsupported file type or payload.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const ext = parsed.data.filename.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const objectKey = `households/${ctx.householdId}/${parsed.data.purpose}/${randomUUID()}.${ext}`;

  try {
    const uploadUrl = await signUploadUrl(objectKey, parsed.data.contentType, 600);
    return NextResponse.json({ ok: true, uploadUrl, objectKey });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'R2 upload URL unavailable' },
      { status: 503 },
    );
  }
}
