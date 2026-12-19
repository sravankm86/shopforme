import { NextResponse } from 'next/server';
import { auth } from './auth';
import { getDb } from '@/db';
import { households, users } from '@/db/schema';
import { asc, eq } from 'drizzle-orm';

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
  let email = '';
  const session = await auth();
  if (session?.user?.email) {
    email = session.user.email.trim().toLowerCase();
  } else if (process.env.NODE_ENV !== 'production' && process.env.DEV_BYPASS_EMAIL) {
    email = process.env.DEV_BYPASS_EMAIL.trim().toLowerCase();
  }
  if (!email) return null;

  const db = getDb();
  const hhRows = await db.select().from(households).limit(1);
  if (!hhRows.length) return null;
  const hh = hhRows[0];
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

export function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}
