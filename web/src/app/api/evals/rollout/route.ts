import { plainIssue } from '@/lib/api-errors';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { withTenantContext } from '@/db';
import { evalCases, evalResults, jobRolloutConfigs } from '@/db/schema';
import { evaluateShipGate, type GateSliceResult } from '@/lib/ai/eval-loop';
import { sliceDimensionKey } from '@/lib/ai/slices';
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
});

function loadSyntheticPassForVersion(version: string): { found: boolean; passed: boolean; file: string | null } {
  const dirs = [
    join(process.cwd(), 'evals', 'results'),
    join(process.cwd(), 'web', 'evals', 'results'),
  ];
  const dir = dirs.find((d) => existsSync(d));
  if (!dir) return { found: false, passed: false, file: null };

  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f.includes(version) && !f.includes('probe'))
    .sort()
    .reverse();
  if (!files.length) return { found: false, passed: false, file: null };

  try {
    const file = files[0];
    const parsed = JSON.parse(readFileSync(join(dir, file), 'utf8')) as {
      pass?: boolean;
      summary?: { passRate?: number; failed?: number };
      cases?: { pass?: boolean; ok?: boolean }[];
    };
    if (typeof parsed.pass === 'boolean') return { found: true, passed: parsed.pass, file };
    if (typeof parsed.summary?.failed === 'number') {
      return { found: true, passed: parsed.summary.failed === 0, file };
    }
    if (typeof parsed.summary?.passRate === 'number') {
      return { found: true, passed: parsed.summary.passRate >= 0.8, file };
    }
    if (Array.isArray(parsed.cases) && parsed.cases.length > 0) {
      const passedCount = parsed.cases.filter((c) => c.pass === true || c.ok === true).length;
      return { found: true, passed: passedCount / parsed.cases.length >= 0.8, file };
    }
    return { found: true, passed: false, file };
  } catch {
    return { found: false, passed: false, file: null };
  }
}

async function computeServerShipGate(input: {
  householdId: string;
  userId: string;
  job: string;
  activePromptVersion: string;
  candidatePromptVersion: string;
  maxCostUsdPerRun: number | null;
}) {
  const synth = loadSyntheticPassForVersion(input.candidatePromptVersion);

  return withTenantContext(input.householdId, input.userId, async (tx) => {
    const loadLatestGroup = async (promptVersion: string) => {
      const [latest] = await tx
        .select({ runGroupId: evalResults.runGroupId })
        .from(evalResults)
        .where(
          and(
            eq(evalResults.householdId, input.householdId),
            eq(evalResults.job, input.job),
            eq(evalResults.promptVersion, promptVersion),
          ),
        )
        .orderBy(desc(evalResults.createdAt))
        .limit(1);
      if (!latest) return [];
      return tx
        .select({
          passed: evalResults.passed,
          costUsd: evalResults.costUsd,
          isHoldout: evalCases.isHoldout,
          sliceTags: evalCases.sliceTags,
        })
        .from(evalResults)
        .innerJoin(evalCases, eq(evalCases.id, evalResults.caseId))
        .where(eq(evalResults.runGroupId, latest.runGroupId));
    };

    const [activeRows, candidateRows] = await Promise.all([
      loadLatestGroup(input.activePromptVersion),
      loadLatestGroup(input.candidatePromptVersion),
    ]);

    const rateBySlice = (rows: typeof candidateRows) => {
      const m = new Map<string, { ok: number; total: number }>();
      const add = (key: string, ok: boolean) => {
        const cur = m.get(key) ?? { ok: 0, total: 0 };
        cur.total += 1;
        if (ok) cur.ok += 1;
        m.set(key, cur);
      };
      for (const r of rows) {
        add(`${input.job}|all`, r.passed);
        const tags = (r.sliceTags ?? {}) as Record<string, string | null>;
        for (const dim of ['occasion', 'weather', 'category'] as const) {
          if (tags[dim]) add(sliceDimensionKey(input.job, dim, tags[dim]!), r.passed);
        }
      }
      return m;
    };

    const activeRates = rateBySlice(activeRows);
    const candRates = rateBySlice(candidateRows);
    const slices: GateSliceResult[] = [];
    for (const [sliceKey, c] of candRates) {
      const a = activeRates.get(sliceKey);
      if (!a || a.total === 0 || c.total === 0) continue;
      slices.push({
        sliceKey,
        baselineRate: a.ok / a.total,
        candidateRate: c.ok / c.total,
      });
    }

    const holdoutIncluded = candidateRows.some((r) => r.isHoldout);
    const privatePassed =
      candidateRows.length > 0 &&
      candidateRows.filter((r) => r.passed).length / candidateRows.length >= 0.8;
    const candidateCostUsdPerRun =
      candidateRows.length > 0
        ? candidateRows.reduce((acc, r) => acc + (Number(r.costUsd) || 0), 0) / candidateRows.length
        : 0;

    const gate = evaluateShipGate({
      syntheticPassed: synth.found && synth.passed,
      privatePassed,
      holdoutIncluded,
      slices,
      candidateCostUsdPerRun,
      maxCostUsdPerRun: input.maxCostUsdPerRun,
    });

    return {
      ...gate,
      evidence: {
        syntheticFile: synth.file,
        syntheticFound: synth.found,
        syntheticPassed: synth.passed,
        activeCasesRun: activeRows.length,
        candidateCasesRun: candidateRows.length,
        holdoutIncluded,
        candidateCostUsdPerRun: Math.round(candidateCostUsdPerRun * 1_000_000) / 1_000_000,
      },
    };
  });
}

export async function GET() {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  const userId = session.members[0]?.id;
  if (!userId) return badRequest('No active user');

  const rows = await withTenantContext(session.householdId, userId, (tx) =>
    tx.select().from(jobRolloutConfigs).where(eq(jobRolloutConfigs.householdId, session.householdId)),
  );
  return NextResponse.json({ ok: true, rollouts: rows });
}

export async function PATCH(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = RolloutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(plainIssue(parsed.error.issues[0], 'Invalid rollout payload'));
  const d = parsed.data;
  const userId = session.members[0]?.id;
  if (!userId) return badRequest('No active user');

  const [existing] = await withTenantContext(session.householdId, userId, (tx) =>
    tx
      .select()
      .from(jobRolloutConfigs)
      .where(and(eq(jobRolloutConfigs.householdId, session.householdId), eq(jobRolloutConfigs.job, d.job)))
      .limit(1),
  );

  if (d.action === 'set_candidate') {
    const activePrompt = d.activePromptVersion ?? existing?.activePromptVersion;
    const activeModel = d.activeModel ?? existing?.activeModel;
    const candidatePrompt = d.candidatePromptVersion ?? existing?.candidatePromptVersion ?? null;
    if (!activePrompt || !activeModel) {
      return badRequest('activePromptVersion and activeModel are required when creating a rollout config');
    }

    const maxCost =
      d.maxCostUsdPerRun !== undefined
        ? d.maxCostUsdPerRun
        : existing?.maxCostUsdPerRun
          ? Number(existing.maxCostUsdPerRun)
          : null;

    let gateStatus: Record<string, unknown> = (existing?.gateStatus as Record<string, unknown>) ?? {};
    if (candidatePrompt) {
      const computed = await computeServerShipGate({
        householdId: session.householdId,
        userId,
        job: d.job,
        activePromptVersion: activePrompt,
        candidatePromptVersion: candidatePrompt,
        maxCostUsdPerRun: maxCost,
      });
      gateStatus = computed as unknown as Record<string, unknown>;
      if (!computed.passed) {
        return NextResponse.json(
          { ok: false, error: 'Server-computed ship gate failed; candidate not enabled.', gateStatus: computed },
          { status: 409 },
        );
      }
    }

    const values = {
      householdId: session.householdId,
      job: d.job,
      activePromptVersion: activePrompt,
      activeModel,
      candidatePromptVersion: candidatePrompt,
      candidateModel: d.candidateModel ?? existing?.candidateModel ?? null,
      candidateSharePct: d.candidateSharePct ?? 20,
      maxCostUsdPerRun: maxCost === null ? null : maxCost.toFixed(6),
      status: candidatePrompt ? 'canary' : 'stable',
      gateStatus,
      canaryStartedAt: new Date(),
      updatedBy: userId,
      updatedAt: new Date(),
    };
    const [saved] = await withTenantContext(session.householdId, userId, (tx) =>
      existing
        ? tx.update(jobRolloutConfigs).set(values).where(eq(jobRolloutConfigs.id, existing.id)).returning()
        : tx.insert(jobRolloutConfigs).values(values).returning(),
    );
    return NextResponse.json({ ok: true, rollout: saved, gateStatus });
  }

  if (!existing) return badRequest(`No rollout config exists yet for job "${d.job}"`);

  if (d.action === 'promote') {
    if (!existing.candidatePromptVersion || !existing.candidateModel) {
      return badRequest('No candidate configured to promote');
    }
    const [saved] = await withTenantContext(session.householdId, userId, (tx) =>
      tx
        .update(jobRolloutConfigs)
        .set({
          activePromptVersion: existing.candidatePromptVersion!,
          activeModel: existing.candidateModel!,
          candidatePromptVersion: null,
          candidateModel: null,
          candidateSharePct: 0,
          status: 'stable',
          updatedBy: userId,
          updatedAt: new Date(),
        })
        .where(eq(jobRolloutConfigs.id, existing.id))
        .returning(),
    );
    return NextResponse.json({ ok: true, rollout: saved });
  }

  const [saved] = await withTenantContext(session.householdId, userId, (tx) =>
    tx
      .update(jobRolloutConfigs)
      .set({
        candidateSharePct: 0,
        status: 'rolled_back',
        updatedBy: userId,
        updatedAt: new Date(),
      })
      .where(eq(jobRolloutConfigs.id, existing.id))
      .returning(),
  );
  return NextResponse.json({ ok: true, rollout: saved });
}
