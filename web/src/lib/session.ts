import { NextResponse } from 'next/server';
import { auth } from './auth';
import { getDb } from '@/db';
import { households, users } from '@/db/schema';
import { asc, eq } from 'drizzle-orm';
import { mcpCall } from './mcp/context';

export interface AppSession {
  email: string;
  householdId: string;
  householdName: string;
  members: (typeof users.$inferSelect)[];
}

/**
 * Resolves the authenticated family session + household.
 * In production, strictly requires Auth.js Google Sign-In.
 * Only in non-production local testing, DEV_BYPASS_EMAIL allows automated smoke tests.
 */
export async function requireAppSession(): Promise<AppSession | null> {
  // Dec 27: an assistant's call (Muse or another, over /api/mcp) acts as its one signed-in profile only.
  const call = mcpCall.getStore();
  if (call) {
    const db = getDb();
    const [hh] = await db.select().from(households).where(eq(households.id, call.householdId)).limit(1);
    if (!hh) return null;
    const memberRows = await db.select().from(users).where(eq(users.id, call.userId));
    return { email: call.email, householdId: hh.id, householdName: hh.name, members: memberRows };
  }
  let email = '';
  const session = await auth();
  if (session?.user?.email) {
    email = session.user.email.trim().toLowerCase();
  } else if (process.env.NODE_ENV !== 'production' && process.env.DEV_BYPASS_EMAIL) {
    email = process.env.DEV_BYPASS_EMAIL.trim().toLowerCase();
  }
  if (!email) return null;

  const db = getDb();
  const hh = await theHousehold();
  if (!hh) return null;
  const memberRows = await db
    .select()
    .from(users)
    .where(eq(users.householdId, hh.id))
    .orderBy(asc(users.displayName));

  return {
    email,
    householdId: hh.id,
    householdName: hh.name,
    members: memberRows,
  };
}

// Jan 1 (his pick "the first 4 + no idle"): the one household row never changes in the app, so a warm server
// keeps it for 5 minutes instead of asking the database on every call. Profiles are still read fresh each time.
const HOUSEHOLD_TTL_MS = 5 * 60_000;
let householdCache: { row: typeof households.$inferSelect; at: number } | null = null;
async function theHousehold() {
  if (householdCache && Date.now() - householdCache.at < HOUSEHOLD_TTL_MS) return householdCache.row;
  const [row] = await getDb().select().from(households).limit(1);
  householdCache = row ? { row, at: Date.now() } : null;
  return row ?? null;
}

export function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}
