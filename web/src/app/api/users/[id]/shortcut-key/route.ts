import { NextRequest, NextResponse } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { inAssistantCall } from '@/lib/mcp/context';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';
import { makeShortcutKey, newStamp, shortcutStamp } from '@/lib/shortcut-key';

/**
 * Dec 28: Settings > Share from iPhone. POST returns this profile's Shortcut key, making one when it has none.
 * POST {"off": true} turns it off, so every copy of the key stops working. An assistant never sees or changes it.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (inAssistantCall()) return NextResponse.json({ error: 'The Shortcut key is only shown in the app.' }, { status: 403 });
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const { id } = await params;
  const member = session.members.find((m) => m.id === id);
  if (!member || !member.isActive) return badRequest('Profile not found.');
  const body = (await req.json().catch(() => ({}))) as { off?: unknown };
  const db = getDb();
  const where = and(eq(users.id, id), eq(users.householdId, session.householdId));
  if (body?.off === true) {
    await db.update(users).set({ profile: sql`coalesce(${users.profile}, '{}'::jsonb) - 'shortcut'`, updatedAt: new Date() }).where(where);
    return NextResponse.json({ on: false });
  }
  // Only writes when there is no key yet, so two taps at once still end with one key.
  await db.update(users).set({ profile: sql`jsonb_set(coalesce(${users.profile}, '{}'::jsonb), '{shortcut}', ${JSON.stringify(newStamp())}::jsonb)`, updatedAt: new Date() })
    .where(and(where, sql`(${users.profile}->'shortcut') IS NULL`));
  const [row] = await db.select({ profile: users.profile }).from(users).where(where).limit(1);
  const stamp = row ? shortcutStamp(row.profile) : null;
  if (!stamp) return NextResponse.json({ error: 'Could not make the key. Try again.' }, { status: 500 });
  return NextResponse.json({ on: true, since: stamp.since, key: makeShortcutKey(id, stamp.nonce) });
}
