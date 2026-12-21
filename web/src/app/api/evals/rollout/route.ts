import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { jobRolloutConfigs } from '@/db/schema';
import { evaluateShipGate } from '@/lib/ai/eval-loop';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const RolloutSchema = z.object({
  job: z.enum(['easy_intake', 'build_outfits', 'judge_watchlist', 'discover_shopping', 'generate_tryon']),
  action: z.enum(['set_candidate', 'promote', 'rollback']),
  activePromptVersion: z.string().min(1).max(64).optional(),
  activeModel: z.string().min(1).max(128).optional(),
  candidatePromptVersion: z.string().min(1).max(64).nullable().optional(),
  candidateModel: z.string().min(1).max(128).nullable().optional(),
  candidateSharePct: z.number().int().min(0).max(100).optional(),
  maxCostUsdPerRun: z.number().nonnegative().nullable().optional(),
  gateInput: z
    .object({
      syntheticPassed: z.boolean(),
      privatePassed: z.boolean(),
      holdoutIncluded: z.boolean(),
      slices: z.array(
        z.object({
          sliceKey: z.string(),
          baselineRate: z.number().min(0).max(1),
          candidateRate: z.number().min(0).max(1),
        }),
      ),
      candidateCostUsdPerRun: z.number().nonnegative(),
    })
    .optional(),
});

export async function GET() {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const db = getDb();
  const rows = await db
    .select()
    .from(jobRolloutConfigs)
    .where(eq(jobRolloutConfigs.householdId, session.householdId));
  return NextResponse.json({ ok: true, rollouts: rows });
}

export async function PATCH(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = RolloutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message ?? 'Invalid rollout payload');
  const d = parsed.data;
  const userId = session.members[0]?.id ?? null;

  const db = getDb();
  const [existing] = await db
    .select()
    .from(jobRolloutConfigs)
    .where(and(eq(jobRolloutConfigs.householdId, session.householdId), eq(jobRolloutConfigs.job, d.job)))
    .limit(1);

  const gateResult = d.gateInput
    ? evaluateShipGate({
        ...d.gateInput,
        maxCostUsdPerRun:
          d.maxCostUsdPerRun !== undefined
            ? d.maxCostUsdPerRun
            : existing?.maxCostUsdPerRun
              ? Number(existing.maxCostUsdPerRun)
              : null,
      })
    : undefined;

  if (d.action === 'set_candidate') {
    if (gateResult && !gateResult.passed) {
      return NextResponse.json(
        { ok: false, error: 'Ship gate failed; candidate not enabled.', gateStatus: gateResult },
        { status: 409 },
      );
    }
    const activePrompt = d.activePromptVersion ?? existing?.activePromptVersion;
    const activeModel = d.activeModel ?? existing?.activeModel;
    if (!activePrompt || !activeModel) {
      return badRequest('activePromptVersion and activeModel are required when creating a rollout config');
    }
    const values = {
      householdId: session.householdId,
      job: d.job,
      activePromptVersion: activePrompt,
      activeModel,
      candidatePromptVersion: d.candidatePromptVersion ?? existing?.candidatePromptVersion ?? null,
      candidateModel: d.candidateModel ?? existing?.candidateModel ?? null,
      candidateSharePct: d.candidateSharePct ?? 20,
      maxCostUsdPerRun:
        d.maxCostUsdPerRun !== undefined
          ? d.maxCostUsdPerRun === null
            ? null
            : d.maxCostUsdPerRun.toFixed(6)
          : (existing?.maxCostUsdPerRun ?? null),
      status: (d.candidatePromptVersion ?? existing?.candidatePromptVersion) ? 'canary' : 'stable',
      gateStatus: gateResult ?? (existing?.gateStatus ?? {}),
      canaryStartedAt: new Date(),
      updatedBy: userId,
      updatedAt: new Date(),
    };
    const [saved] = existing
      ? await db.update(jobRolloutConfigs).set(values).where(eq(jobRolloutConfigs.id, existing.id)).returning()
      : await db.insert(jobRolloutConfigs).values(values).returning();
    return NextResponse.json({ ok: true, rollout: saved });
  }

  if (!existing) return badRequest(`No rollout config exists yet for job "${d.job}"`);

  if (d.action === 'promote') {
    if (!existing.candidatePromptVersion || !existing.candidateModel) {
      return badRequest('No candidate configured to promote');
    }
    const [saved] = await db
      .update(jobRolloutConfigs)
      .set({
        activePromptVersion: existing.candidatePromptVersion,
        activeModel: existing.candidateModel,
        candidatePromptVersion: null,
        candidateModel: null,
        candidateSharePct: 0,
        status: 'stable',
        updatedBy: userId,
        updatedAt: new Date(),
      })
      .where(eq(jobRolloutConfigs.id, existing.id))
      .returning();
    return NextResponse.json({ ok: true, rollout: saved });
  }

  // rollback
  const [saved] = await db
    .update(jobRolloutConfigs)
    .set({
      candidateSharePct: 0,
      status: 'rolled_back',
      updatedBy: userId,
      updatedAt: new Date(),
    })
    .where(eq(jobRolloutConfigs.id, existing.id))
    .returning();
  return NextResponse.json({ ok: true, rollout: saved });
}
