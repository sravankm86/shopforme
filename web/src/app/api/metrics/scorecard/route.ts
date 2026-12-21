import { NextResponse } from 'next/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { userIdAnySql } from '@/lib/db-sql';
import { evalCases, evalSyncReports, jobRolloutConfigs, policies } from '@/db/schema';
import { getTelemetryFailureStats } from '@/lib/ai/telemetry';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

export async function GET() {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const memberIds = session.members.map((m) => m.id);
  const userId = memberIds[0];
  if (!userId) return badRequest('No active user');

  const data = await withTenantContext(session.householdId, userId, async (db) => {

  const [
    costRows,
    intakeRows,
    outfitRows,
    watchlistRows,
    discoverRows,
    tryonRows,
    tryonRunRows,
    latestDistribution,
    latestCorrelation,
    harvestCounts,
    pendingPolicies,
    rollouts,
  ] = await Promise.all([
    memberIds.length
      ? db.execute(sql`
          SELECT job, prompt_version, model,
                 SUM(run_count)::int AS runs,
                 SUM(total_cost_usd)::numeric(12,6) AS total_cost_usd,
                 SUM(accepted_outputs)::int AS accepted_outputs
            FROM v_metric_cost_guardrail
           WHERE ${userIdAnySql(memberIds)}
             AND week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
           GROUP BY job, prompt_version, model
           ORDER BY job
        `)
      : Promise.resolve({ rows: [] }),
    memberIds.length
      ? db.execute(sql`
          SELECT prompt_version,
                 SUM(filled_count)::int AS filled,
                 SUM(corrected_count)::int AS corrected,
                 SUM(invented_count)::int AS invented
            FROM v_metric_intake_field_correction
           WHERE ${userIdAnySql(memberIds)}
             AND week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
           GROUP BY prompt_version
        `)
      : Promise.resolve({ rows: [] }),
    memberIds.length
      ? db.execute(sql`
          SELECT prompt_version,
                 SUM(seen_looks)::int AS seen_looks,
                 SUM(rejected_looks)::int AS rejected_looks,
                 SUM(edited_looks)::int AS edited_looks
            FROM v_metric_build_outfits
           WHERE ${userIdAnySql(memberIds)}
             AND week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
           GROUP BY prompt_version
        `)
      : Promise.resolve({ rows: [] }),
    memberIds.length
      ? db.execute(sql`
          SELECT
            COUNT(*) FILTER (WHERE decision = 'Liked')::int AS kept,
            COUNT(*) FILTER (WHERE decision = 'Passed')::int AS hidden,
            COUNT(*) FILTER (WHERE stage = 'owned' AND was_watchlisted = true)::int AS moved_to_wardrobe
            FROM items
           WHERE household_id = ${session.householdId}::uuid
             AND ${userIdAnySql(memberIds)}
        `)
      : Promise.resolve({ rows: [] }),
    memberIds.length
      ? db.execute(sql`
          SELECT prompt_version,
                 SUM(checked_count)::int AS checked_count,
                 SUM(invalid_count)::int AS invalid_count,
                 SUM(blocked_count)::int AS blocked_count,
                 SUM(seen_picks)::int AS seen_picks,
                 SUM(saved_seen_picks)::int AS saved_picks
            FROM v_metric_discover_shopping
           WHERE ${userIdAnySql(memberIds)}
             AND week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
           GROUP BY prompt_version
        `)
      : Promise.resolve({ rows: [] }),
    memberIds.length
      ? db.execute(sql`
          SELECT prompt_version,
                 SUM(first_try_seen)::int AS first_try_seen,
                 SUM(first_try_accepted)::int AS first_try_accepted,
                 SUM(fix_attempts_seen)::int AS fix_attempts_seen,
                 SUM(fix_attempts_accepted)::int AS fix_attempts_accepted
            FROM v_metric_tryon
           WHERE ${userIdAnySql(memberIds)}
             AND week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
           GROUP BY prompt_version
        `)
      : Promise.resolve({ rows: [] }),
    memberIds.length
      ? db.execute(sql`
          SELECT prompt_version,
                 SUM(total_runs)::int AS total_runs,
                 SUM(failed_runs)::int AS failed_runs
            FROM v_metric_tryon_runs
           WHERE ${userIdAnySql(memberIds)}
             AND week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
           GROUP BY prompt_version
        `)
      : Promise.resolve({ rows: [] }),
    db
      .select()
      .from(evalSyncReports)
      .where(
        and(
          eq(evalSyncReports.householdId, session.householdId),
          eq(evalSyncReports.reportType, 'distribution'),
        ),
      )
      .orderBy(desc(evalSyncReports.createdAt))
      .limit(1),
    db
      .select()
      .from(evalSyncReports)
      .where(
        and(
          eq(evalSyncReports.householdId, session.householdId),
          eq(evalSyncReports.reportType, 'correlation'),
        ),
      )
      .orderBy(desc(evalSyncReports.createdAt))
      .limit(1),
    db
      .select({
        status: evalCases.status,
        count: sql<number>`COUNT(*)::int`,
      })
      .from(evalCases)
      .where(eq(evalCases.householdId, session.householdId))
      .groupBy(evalCases.status),
    db
      .select({ id: policies.id, kind: policies.kind, title: policies.title, statement: policies.statement, createdAt: policies.createdAt })
      .from(policies)
      .where(and(eq(policies.householdId, session.householdId), eq(policies.status, 'proposed')))
      .orderBy(desc(policies.createdAt))
      .limit(20),
    db
      .select()
      .from(jobRolloutConfigs)
      .where(eq(jobRolloutConfigs.householdId, session.householdId)),
  ]);

  return {
    costRows,
    intakeRows,
    outfitRows,
    watchlistRows,
    discoverRows,
    tryonRows,
    tryonRunRows,
    latestDistribution,
    latestCorrelation,
    harvestCounts,
    pendingPolicies,
    rollouts,
  };
  });

  const {
    costRows,
    intakeRows,
    outfitRows,
    watchlistRows,
    discoverRows,
    tryonRows,
    tryonRunRows,
    latestDistribution,
    latestCorrelation,
    harvestCounts,
    pendingPolicies,
    rollouts,
  } = data;

  const tryonByVersion = new Map<string, Record<string, unknown>>();
  for (const r of tryonRunRows.rows as Record<string, unknown>[]) {
    const pv = String(r.prompt_version ?? '');
    tryonByVersion.set(pv, {
      prompt_version: pv,
      total_runs: Number(r.total_runs) || 0,
      failed_runs: Number(r.failed_runs) || 0,
      first_try_seen: 0,
      first_try_accepted: 0,
      fix_attempts_seen: 0,
      fix_attempts_accepted: 0,
    });
  }
  for (const r of tryonRows.rows as Record<string, unknown>[]) {
    const pv = String(r.prompt_version ?? '');
    const cur = tryonByVersion.get(pv) ?? {
      prompt_version: pv,
      total_runs: 0,
      failed_runs: 0,
      first_try_seen: 0,
      first_try_accepted: 0,
      fix_attempts_seen: 0,
      fix_attempts_accepted: 0,
    };
    tryonByVersion.set(pv, {
      ...cur,
      first_try_seen: Number(r.first_try_seen) || 0,
      first_try_accepted: Number(r.first_try_accepted) || 0,
      fix_attempts_seen: Number(r.fix_attempts_seen) || 0,
      fix_attempts_accepted: Number(r.fix_attempts_accepted) || 0,
    });
  }

  const distPayload = (latestDistribution[0]?.payload ?? {}) as { flaggedSlices?: unknown[] };
  const corrPayload = (latestCorrelation[0]?.payload ?? {}) as { entries?: unknown[] };
  const harvestByStatus = Object.fromEntries(harvestCounts.map((r) => [r.status, r.count]));

  const wlRow = (watchlistRows.rows[0] ?? {}) as { kept?: number; hidden?: number; moved_to_wardrobe?: number };

  return NextResponse.json({
    ok: true,
    window: '4w',
    generatedAt: new Date().toISOString(),
    jobs: {
      easy_intake: intakeRows.rows,
      build_outfits: outfitRows.rows,
      judge_watchlist: [],
      discover_shopping: discoverRows.rows,
      generate_tryon: [...tryonByVersion.values()],
    },
    watchlistOutcomes: {
      kept: Number(wlRow.kept) || 0,
      hidden: Number(wlRow.hidden) || 0,
      movedToWardrobe: Number(wlRow.moved_to_wardrobe) || 0,
    },
    costGuardrail: costRows.rows,
    flaggedSlices: distPayload.flaggedSlices ?? [],
    lastDistributionAt: latestDistribution[0]?.createdAt ?? null,
    correlationEntries: corrPayload.entries ?? [],
    lastCorrelationAt: latestCorrelation[0]?.createdAt ?? null,
    harvestQueue: {
      proposed: harvestByStatus.proposed ?? 0,
      approved: harvestByStatus.approved ?? 0,
      rejected: harvestByStatus.rejected ?? 0,
    },
    pendingRuleProposals: pendingPolicies,
    rollouts,
    telemetryWriteFailures: getTelemetryFailureStats(),
  });
}
