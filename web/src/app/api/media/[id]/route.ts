import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { mediaAssets } from '@/db/schema';
import { getObjectBuffer, objectExists, putObjectBuffer, signReadUrl } from '@/lib/r2';
import { acceptableSource, MAX_SOURCE_BYTES, parseThumbWidth, thumbKey, THUMB_CACHE_HEADER, THUMB_SIGN_SECONDS, type ThumbWidth } from '@/lib/media-thumbs';

export const runtime = 'nodejs';

async function sourceBytes(storageUrl: string): Promise<Buffer | null> {
  if (!storageUrl.startsWith('http')) return (await getObjectBuffer(storageUrl)).buffer;
  const res = await fetch(storageUrl, { signal: AbortSignal.timeout(10_000), redirect: 'follow' });
  if (!res.ok) return null;
  const len = Number(res.headers.get('content-length'));
  if (!acceptableSource(res.headers.get('content-type'), Number.isFinite(len) && len > 0 ? len : null)) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.length > MAX_SOURCE_BYTES ? null : buf;
}

/** Returns a signed link to a small WebP preview, building it on first use. Null means "use the original". */
async function thumbnailUrl(assetId: string, storageUrl: string, width: ThumbWidth): Promise<string | null> {
  const key = thumbKey(assetId, width);
  try {
    if (!(await objectExists(key))) {
      const original = await sourceBytes(storageUrl);
      if (!original) return null;
      const sharp = (await import('sharp')).default;
      const out = await sharp(original, { failOn: 'none' })
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer();
      await putObjectBuffer(key, out, 'image/webp');
    }
    return await signReadUrl(key, THUMB_SIGN_SECONDS);
  } catch (e) {
    console.warn('thumbnail fallback', assetId, width, e instanceof Error ? e.message : e);
    return null;
  }
}
import { requireAppSession, unauthorized } from '@/lib/session';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const { id } = await context.params;
  const db = getDb();
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, id), eq(mediaAssets.householdId, session.householdId)))
    .limit(1);

  if (!rows.length) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const asset = rows[0];
  const width = parseThumbWidth(req.nextUrl.searchParams.get('w'));
  if (width) {
    const thumb = await thumbnailUrl(asset.id, asset.storageUrl, width);
    if (thumb) return NextResponse.redirect(thumb, { status: 302, headers: { 'Cache-Control': THUMB_CACHE_HEADER } });
  }
  const url = asset.storageUrl.startsWith('http')
    ? asset.storageUrl
    : await signReadUrl(asset.storageUrl, 3600);

  return NextResponse.redirect(url, {
    status: 302,
    headers: { 'Cache-Control': 'private, max-age=1800' },
  });
}

export async function PATCH(req:NextRequest, context:{params:Promise<{id:string}>}) {
  const session=await requireAppSession();
  if(!session)return unauthorized();
  const {id}=await context.params;
  const body=await req.json().catch(()=>null);
  if(body?.isPrimary!==true)return NextResponse.json({error:'Choose a main photo.'},{status:400});
  const db=getDb();
  const [asset]=await db.select().from(mediaAssets).where(and(eq(mediaAssets.id,id),eq(mediaAssets.householdId,session.householdId),eq(mediaAssets.entityType,'item'))).limit(1);
  if(!asset)return NextResponse.json({error:'Photo not found.'},{status:404});
  await db.transaction(async tx=>{
    await tx.update(mediaAssets).set({isPrimary:false}).where(and(eq(mediaAssets.householdId,session.householdId),eq(mediaAssets.entityType,'item'),eq(mediaAssets.entityId,asset.entityId)));
    await tx.update(mediaAssets).set({isPrimary:true}).where(and(eq(mediaAssets.id,id),eq(mediaAssets.householdId,session.householdId)));
  });
  return NextResponse.json({ok:true});
}
