import { NextRequest, NextResponse } from 'next/server';
import { and, asc, eq, gt, like } from 'drizzle-orm';
import { getDb } from '@/db';
import { mediaAssets } from '@/db/schema';
import { putObjectBuffer } from '@/lib/r2';
import { acceptableSource, copiedKey, imageMime, isCopyableUrl, MAX_SOURCE_BYTES, originKey } from '@/lib/media-thumbs';
import { requireAppSession, unauthorized } from '@/lib/session';

export const runtime = 'nodejs';
export const maxDuration = 60;

type Outcome = { id: string; status: 'copied' | 'skipped' | 'failed'; reason?: string; from?: string; to?: string };

/** Fetches a public image, following at most 3 redirects, each checked again. */
async function fetchImage(url: string): Promise<{ buf: Buffer; mime: string } | string> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    if (!isCopyableUrl(current)) return 'not a public https link';
    const res = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { accept: 'image/*' } });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location');
      if (!next) return 'redirect without location';
      current = new URL(next, current).toString();
      continue;
    }
    if (!res.ok) return `store answered ${res.status}`;
    const len = Number(res.headers.get('content-length'));
    const type = res.headers.get('content-type');
    if (!acceptableSource(type, Number.isFinite(len) && len > 0 ? len : null)) return 'not an image or too large';
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_SOURCE_BYTES) return 'empty or too large';
    return { buf, mime: imageMime(type) };
  }
  return 'too many redirects';
}

/**
 * Copies photos that still load from store websites into private storage.
 * Body: { dryRun?: boolean, limit?: number, afterId?: string }; pass back nextAfterId to go on. Keeps each original link beside the copy so it can be undone.
 * A photo that can't be copied is left exactly as it was.
 */
export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { dryRun?: boolean; limit?: number; afterId?: string };
  const afterId = typeof body.afterId === 'string' && /^[0-9a-f-]{36}$/i.test(body.afterId) ? body.afterId : null;
  const limit = Math.min(Math.max(Number(body.limit) || 20, 1), 40);
  const db = getDb();
  const remote = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.householdId, session.householdId), like(mediaAssets.storageUrl, 'http%'), afterId && !body.dryRun ? gt(mediaAssets.id, afterId) : undefined))
    .orderBy(asc(mediaAssets.id));

  if (body.dryRun) {
    const hosts: Record<string, number> = {};
    for (const a of remote) { try { const h = new URL(a.storageUrl).hostname; hosts[h] = (hosts[h] ?? 0) + 1; } catch { hosts['(bad link)'] = (hosts['(bad link)'] ?? 0) + 1; } }
    return NextResponse.json({ remaining: remote.length, hosts });
  }

  const results: Outcome[] = [];
  for (const asset of remote.slice(0, limit)) {
    const from = asset.storageUrl;
    try {
      const got = await fetchImage(from);
      if (typeof got === 'string') { results.push({ id: asset.id, status: 'skipped', reason: got, from }); continue; }
      const key = copiedKey(session.householdId, asset.entityType, asset.entityId, asset.id, got.mime);
      await putObjectBuffer(originKey(session.householdId, asset.id), Buffer.from(JSON.stringify({ assetId: asset.id, originalUrl: from, copiedTo: key, copiedAt: new Date().toISOString() })), 'application/json');
      await putObjectBuffer(key, got.buf, got.mime);
      const updated = await db
        .update(mediaAssets)
        .set({ storageUrl: key, mimeType: got.mime })
        .where(and(eq(mediaAssets.id, asset.id), eq(mediaAssets.householdId, session.householdId), eq(mediaAssets.storageUrl, from)))
        .returning({ id: mediaAssets.id });
      results.push(updated.length ? { id: asset.id, status: 'copied', from, to: key } : { id: asset.id, status: 'skipped', reason: 'changed meanwhile', from });
    } catch (e) {
      results.push({ id: asset.id, status: 'failed', reason: e instanceof Error ? e.message.slice(0, 120) : 'error', from });
    }
  }
  const copied = results.filter((r) => r.status === 'copied').length;
  const nextAfterId = remote.length > limit ? results[results.length - 1]?.id ?? null : null;
  return NextResponse.json({ processed: results.length, copied, nextAfterId, results });
}
