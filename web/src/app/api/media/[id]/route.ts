import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { mediaAssets } from '@/db/schema';
import { signReadUrl } from '@/lib/r2';
import { requireAppSession, unauthorized } from '@/lib/session';

export async function GET(
  _req: NextRequest,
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
  const url = asset.storageUrl.startsWith('http')
    ? asset.storageUrl
    : await signReadUrl(asset.storageUrl, 3600);

  return NextResponse.redirect(url, {
    status: 302,
    headers: { 'Cache-Control': 'private, max-age=1800' },
  });
}
