import { and, desc, eq } from 'drizzle-orm';
import { AppShell } from '@/components/AppShell';
import { withTenantContext } from '@/db';
import { activityLog, insights, items, scenarios } from '@/db/schema';
import { loadShellData, requireTenantContext, resolvePrimaryMediaMap } from '@/lib/tenant';
import type { ActivityDTO, InsightDTO, ItemCardDTO } from '@/lib/types';
import { ShoppingClient } from './ShoppingClient';

export default async function ShoppingPage() {
  const ctx = await requireTenantContext();
  const shell = await loadShellData(ctx);

  const data = await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    const [watchlistRows, insightRows, scenarioRows, runRows] = await Promise.all([
      tx
        .select()
        .from(items)
        .where(
          and(
            eq(items.householdId, ctx.householdId),
            eq(items.userId, ctx.userId),
            eq(items.stage, 'watchlist'),
          ),
        )
        .orderBy(desc(items.updatedAt)),
      tx
        .select()
        .from(insights)
        .where(and(eq(insights.householdId, ctx.householdId), eq(insights.userId, ctx.userId)))
        .orderBy(desc(insights.createdAt)),
      tx
        .select({ id: scenarios.id, name: scenarios.name })
        .from(scenarios)
        .where(eq(scenarios.householdId, ctx.householdId)),
      tx
        .select()
        .from(activityLog)
        .where(
          and(
            eq(activityLog.householdId, ctx.householdId),
            eq(activityLog.userId, ctx.userId),
            eq(activityLog.kind, 'agent_run'),
          ),
        )
        .orderBy(desc(activityLog.createdAt))
        .limit(20),
    ]);
    return { watchlistRows, insightRows, scenarioRows, runRows };
  });

  const mediaMap = await resolvePrimaryMediaMap(
    ctx.householdId,
    ctx.userId,
    'item',
    data.watchlistRows.map((r) => r.id),
  );
  const scenarioNameMap = new Map(data.scenarioRows.map((s) => [s.id, s.name]));

  const watchlistDTOs: ItemCardDTO[] = data.watchlistRows.map((r) => ({
    id: r.id,
    stage: r.stage,
    status: r.status,
    brandName: r.brandName,
    name: r.name,
    shortName: r.shortName,
    category: r.category,
    layer: r.layer,
    color: r.color,
    sizeLabel: r.sizeLabel,
    weatherMode: r.weatherMode,
    priceCents: r.priceCents,
    originalPriceCents: r.originalPriceCents,
    currency: r.currency,
    productUrl: r.productUrl,
    decision: r.decision,
    recommendation: r.recommendation,
    reason: r.reason,
    isRejected: r.isRejected,
    notes: r.notes,
    imageUrl: mediaMap.get(r.id) ?? null,
  }));

  const insightDTOs: InsightDTO[] = data.insightRows.map((i) => ({
    id: i.id,
    scenarioName: i.scenarioId ? (scenarioNameMap.get(i.scenarioId) ?? null) : null,
    category: i.category,
    layer: i.layer,
    weatherBand: i.weatherBand,
    problem: i.problem,
    solution: i.solution,
    evidence: i.evidence,
    status: i.status,
    createdAt: i.createdAt.toISOString(),
  }));

  const runDTOs: ActivityDTO[] = data.runRows.map((r) => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    title: r.title,
    body: r.body,
    answerText: r.answerText,
    jobName: r.jobName,
    modelName: r.modelName,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    createdAt: r.createdAt.toISOString(),
  }));

  return (
    <AppShell shell={shell} title="Shop">
      <ShoppingClient insights={insightDTOs} watchlist={watchlistDTOs} runs={runDTOs} />
    </AppShell>
  );
}
