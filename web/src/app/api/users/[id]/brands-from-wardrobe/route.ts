import { NextRequest, NextResponse } from 'next/server';
import { brandsFromWardrobe } from '@/lib/owned-brands';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

/** Dec 27: mark each brand's item types from what this profile owns, adding brands it owns that aren't saved yet. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const { id } = await params;
  if (!session.members.some((m) => m.id === id)) return badRequest('Profile not found.');
  return NextResponse.json(await brandsFromWardrobe(session.householdId, id));
}
