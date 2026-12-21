import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { getTelemetryFailureStats } from '@/lib/ai/telemetry';

const REQUIRED_TABLES = [
  'ai_runs',
  'ai_outputs',
  'feedback_events',
  'eval_cases',
  'eval_results',
  'eval_sync_reports',
  'job_rollout_configs',
] as const;
const REQUIRED_VIEWS = [
  'v_metric_intake_field_correction',
  'v_metric_build_outfits',
  'v_metric_watchlist_judge',
  'v_metric_discover_shopping',
  'v_metric_tryon',
  'v_metric_tryon_runs',
  'v_metric_tryon_tag_share',
  'v_metric_cost_guardrail',
] as const;

export async function GET() {
  let telemetry: {
    schemaReady: boolean;
    tables: Record<string, boolean>;
    views: Record<string, boolean>;
    columns: Record<string, boolean>;
    writeFailures: ReturnType<typeof getTelemetryFailureStats>;
    checkError?: string;
  } = {
    schemaReady: false,
    tables: {},
    views: {},
    columns: {},
    writeFailures: getTelemetryFailureStats(),
  };

  if (process.env.DATABASE_URL) {
    try {
      const db = getDb();
      const [tblRes, viewRes, colRes] = await Promise.all([
        db.execute(sql`
          SELECT table_name
            FROM information_schema.tables
           WHERE table_schema = 'public'
             AND table_name IN (
               'ai_runs',
               'ai_outputs',
               'feedback_events',
               'eval_cases',
               'eval_results',
               'eval_sync_reports',
               'job_rollout_configs'
             )
        `),
        db.execute(sql`
          SELECT table_name
            FROM information_schema.views
           WHERE table_schema = 'public'
             AND table_name LIKE 'v_metric_%'
        `),
        db.execute(sql`
          SELECT column_name
            FROM information_schema.columns
           WHERE table_schema = 'public'
             AND table_name = 'ai_runs'
             AND column_name = 'input_snapshot'
        `),
      ]);
      const foundTables = new Set((tblRes.rows as { table_name: string }[]).map((r) => r.table_name));
      const foundViews = new Set((viewRes.rows as { table_name: string }[]).map((r) => r.table_name));
      const hasInputSnapshot = colRes.rows.length > 0;
      const tables = Object.fromEntries(REQUIRED_TABLES.map((t) => [t, foundTables.has(t)]));
      const views = Object.fromEntries(REQUIRED_VIEWS.map((v) => [v, foundViews.has(v)]));
      const columns = { 'ai_runs.input_snapshot': hasInputSnapshot };
      telemetry = {
        schemaReady:
          REQUIRED_TABLES.every((t) => foundTables.has(t)) &&
          REQUIRED_VIEWS.every((v) => foundViews.has(v)) &&
          hasInputSnapshot,
        tables,
        views,
        columns,
        writeFailures: getTelemetryFailureStats(),
      };
    } catch (err) {
      telemetry.checkError = err instanceof Error ? err.message : 'schema_check_failed';
    }
  }

  return NextResponse.json({
    ok: true,
    service: 'shopforme-web',
    configured: {
      database: Boolean(process.env.DATABASE_URL),
      auth: Boolean(process.env.AUTH_SECRET && process.env.AUTH_GOOGLE_ID),
      r2: Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID),
      gemini: Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY),
      workerEventKey: Boolean(process.env.INNGEST_EVENT_KEY),
      workerSigningKey: Boolean(process.env.INNGEST_SIGNING_KEY),
    },
    telemetry,
  });
}
