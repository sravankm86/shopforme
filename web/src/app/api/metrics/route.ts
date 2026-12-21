import { NextRequest, NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { userIdAnySql } from '@/lib/db-sql';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

// Strict allowlist of aggregate/pivot-only v_metric_* views (no item names, URLs, or photos).
const ALLOWED_VIEWS: Record<string, { hasJob: boolean; hasPromptVersion: boolean }> = {
  v_metric_intake_field_correction: { hasJob: true, hasPromptVersion: true },
  v_metric_build_outfits: { hasJob: true, hasPromptVersion: true },
  v_metric_watchlist_judge: { hasJob: true, hasPromptVersion: true },
  v_metric_discover_shopping: { hasJob: true, hasPromptVersion: true },
  v_metric_tryon: { hasJob: true, hasPromptVersion: true },
  v_metric_tryon_runs: { hasJob: true, hasPromptVersion: true },
  v_metric_tryon_tag_share: { hasJob: false, hasPromptVersion: true },
  v_metric_cost_guardrail: { hasJob: true, hasPromptVersion: true },
  // REMOVE WITH OUTFIT_COMPARE_MODELS
  v_metric_outfit_compare: { hasJob: false, hasPromptVersion: true },
};

const VIEW_ALIASES: Record<string, string> = {
  intake: 'v_metric_intake_field_correction',
  outfits: 'v_metric_build_outfits',
  watchlist: 'v_metric_watchlist_judge',
  discover: 'v_metric_discover_shopping',
  tryon: 'v_metric_tryon',
  tryon_runs: 'v_metric_tryon_runs',
  tryon_tags: 'v_metric_tryon_tag_share',
  cost: 'v_metric_cost_guardrail',
  // REMOVE WITH OUTFIT_COMPARE_MODELS
  outfit_compare: 'v_metric_outfit_compare',
};

export async function GET(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const { searchParams } = new URL(req.url);
  const rawView = (searchParams.get('view') ?? '').trim();
  if (!rawView) {
    return NextResponse.json({
      ok: true,
      availableViews: Object.keys(ALLOWED_VIEWS),
      aliases: VIEW_ALIASES,
    });
  }

  const viewName = VIEW_ALIASES[rawView] ?? rawView;
  const meta = ALLOWED_VIEWS[viewName];
  if (!meta) {
    return badRequest(`Invalid view "${rawView}". Allowed: ${Object.keys(ALLOWED_VIEWS).join(', ')}`);
  }

  const weeksParam = Number.parseInt(searchParams.get('weeks') ?? '8', 10);
  const weeks = Number.isFinite(weeksParam) ? Math.max(1, Math.min(52, weeksParam)) : 8;
  const job = (searchParams.get('job') ?? '').trim() || null;
  const promptVersion = (searchParams.get('prompt_version') ?? '').trim() || null;

  // Watchlist AI verdict metrics (agreement / wrong Buy / missed Buy) are retired.
  if (viewName === 'v_metric_watchlist_judge') {
    return NextResponse.json({
      ok: true,
      view: viewName,
      weeks,
      filters: { job, promptVersion },
      retired: true,
      rowCount: 0,
      rows: [],
    });
  }

  const memberIds = session.members.map((m) => m.id);
  if (!memberIds.length) {
    return NextResponse.json({ ok: true, view: viewName, weeks, rows: [] });
  }

  const whereParts = [
    sql`week >= (date_trunc('week', NOW()) - (${weeks}::int * INTERVAL '1 week'))::date`,
    userIdAnySql(memberIds),
  ];
  if (job && meta.hasJob) whereParts.push(sql`job = ${job}`);
  if (promptVersion && meta.hasPromptVersion) whereParts.push(sql`prompt_version = ${promptVersion}`);

  const res = await withTenantContext(session.householdId, memberIds[0], (tx) =>
    tx.execute(
      sql`SELECT * FROM ${sql.identifier(viewName)} WHERE ${sql.join(whereParts, sql` AND `)} ORDER BY week DESC LIMIT 500`,
    ),
  );

  return NextResponse.json({
    ok: true,
    view: viewName,
    weeks,
    filters: { job, promptVersion },
    rowCount: res.rows.length,
    rows: res.rows,
  });
}
