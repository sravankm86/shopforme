import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { learnedTaste } from '@/db/schema';
import { rebuildUserTasteInDb } from '@/lib/ai/taste-db';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

export async function GET(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const { searchParams } = new URL(req.url);
  const requestedUserId = searchParams.get('userId')?.trim() || '';
  const member =
    session.members.find((m) => m.id === requestedUserId && m.isActive) ??
    session.members.find((m) => m.isActive);
  if (!member) return badRequest('No active member found');

  const rows = await withTenantContext(session.householdId, member.id, (tx) =>
    tx
      .select()
      .from(learnedTaste)
      .where(
        and(
          eq(learnedTaste.householdId, session.householdId),
          eq(learnedTaste.userId, member.id),
          inArray(learnedTaste.status, ['active', 'fading']),
        ),
      )
      .orderBy(desc(learnedTaste.nEff)),
  );

  return NextResponse.json({
    ok: true,
    userId: member.id,
    lines: rows.map((r) => ({
      id: r.id,
      featureKey: r.featureKey,
      statement: r.statement,
      direction: r.direction,
      nEff: r.nEff,
      confidence: r.confidence,
      lowConfidence: r.lowConfidence,
      status: r.status,
      evidence: r.evidence,
      override: r.override,
      overrideAt: r.overrideAt,
      updatedAt: r.updatedAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { userId?: string };
  const member =
    session.members.find((m) => m.id === body.userId && m.isActive) ??
    session.members.find((m) => m.isActive);
  if (!member) return badRequest('No active member found');

  const res = await rebuildUserTasteInDb(session.householdId, member.id);
  return NextResponse.json({ ok: true, ...res });
}
