import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { inspirations, mediaAssets } from '@/db/schema';
import { THUMB_WIDTHS, thumbKey } from '@/lib/media-thumbs';
import { deleteObject } from '@/lib/r2';
import { plainIssue } from '@/lib/api-errors';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const Patch = z.object({ scenarioIds: z.array(z.string().uuid()).max(20) });

/** Change which occasions an inspiration is for. Tags are plain data: the note is not read again. */
export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const { id } = await context.params;
  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(plainIssue(parsed.error.issues[0], 'Pick occasions again.'));
  const db = getDb();
  const [row] = await db.update(inspirations).set({ scenarioIds: [...new Set(parsed.data.scenarioIds)], updatedAt: new Date() })
    .where(and(eq(inspirations.id, id), eq(inspirations.householdId, session.householdId))).returning();
  if (!row) return NextResponse.json({ error: 'Inspiration not found' }, { status: 404 });
  return NextResponse.json({ inspiration: { id: row.id, scenarioIds: row.scenarioIds, note: row.note } });
}

/** Remove an inspiration and its photo, including the stored copy and its previews. */
export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const { id } = await context.params;
  const db = getDb();
  const [row] = await db.delete(inspirations).where(and(eq(inspirations.id, id), eq(inspirations.householdId, session.householdId))).returning({ id: inspirations.id });
  if (!row) return NextResponse.json({ error: 'Inspiration not found' }, { status: 404 });
  const media = await db.delete(mediaAssets).where(and(eq(mediaAssets.householdId, session.householdId), eq(mediaAssets.entityType, 'inspiration'), eq(mediaAssets.entityId, id))).returning({ id: mediaAssets.id, storageUrl: mediaAssets.storageUrl });
  for (const m of media) {
    for (const key of [m.storageUrl, ...THUMB_WIDTHS.map((w) => thumbKey(m.id, w))]) {
      if (key.startsWith('http')) continue;
      try { await deleteObject(key); } catch (e) { console.warn('[inspirations] could not delete', key, e instanceof Error ? e.message : e); }
    }
  }
  return NextResponse.json({ ok: true });
}
