import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { itemOwners, items, mediaAssets } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const Body = z.object({ userId: z.string().uuid(), limit: z.number().int().min(1).max(150).optional(), redoMade: z.boolean().optional() });

/** Dec 27: give one profile's items a clean collage photo (the one-time fix for items added before). Each item costs
 *  under 0.1 cent to check, plus 1 cent when Muse has to make the photo. Items that have one already are skipped. */
export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest('Choose a profile.');
  const { userId, limit = 150, redoMade = false } = parsed.data;
  if (!session.members.some((m) => m.id === userId)) return badRequest('That profile is not in this household.');
  if (redoMade) {
    // Dec 27: look again at items whose clean photo Muse made, now that a photo with a small watermark counts as clean.
    // If the pick still finds none, the made photo stays (no second Muse cost).
    const made = await getDb().select({ id: items.id }).from(items).innerJoin(mediaAssets, and(eq(mediaAssets.householdId, items.householdId), eq(mediaAssets.entityType, 'item'), eq(mediaAssets.entityId, items.id), eq(mediaAssets.isGenerated, true), sql`${items.collageCutoutUrl} = '/api/media/' || ${mediaAssets.id}::text`))
      .where(and(eq(items.householdId, session.householdId), or(eq(items.userId, userId), inArray(items.id, getDb().select({ id: itemOwners.itemId }).from(itemOwners).where(eq(itemOwners.userId, userId)))))).limit(limit);
    if (made.length) await inngest.send(made.map((r) => ({ name: 'wardrobe/item.clean-photo', data: { householdId: session.householdId, userId, itemId: r.id, force: true, keepIfNone: true } })));
    return NextResponse.json({ queued: made.length });
  }
  const rows = await getDb().select({ id: items.id }).from(items)
    .where(and(eq(items.householdId, session.householdId), or(eq(items.userId, userId), inArray(items.id, getDb().select({ id: itemOwners.itemId }).from(itemOwners).where(eq(itemOwners.userId, userId)))), inArray(items.stage, ['owned', 'watchlist']), eq(items.isRejected, false), or(isNull(items.collageCutoutUrl), eq(items.collageCutoutUrl, ''))))
    .limit(limit);
  if (rows.length) await inngest.send(rows.map((r) => ({ name: 'wardrobe/item.clean-photo', data: { householdId: session.householdId, userId, itemId: r.id } })));
  return NextResponse.json({ queued: rows.length });
}
