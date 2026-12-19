import { createHash } from 'crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import {
  insights,
  itemScenarios,
  items,
  outfitItems,
  outfits,
  policies,
  scenarios,
  users,
} from '@/db/schema';
import type { GuardItem, GuardOutfit, RepeatCapConfig, Role } from '@/lib/validation';

export interface TenantGuardState {
  user: {
    id: string;
    displayName: string;
    defaultCurrency: string;
    repeatCapOverall: number;
    repeatExemptCats: string[];
    tryonMode: string;
    homeLocation: string;
    sizes: unknown[];
    brands: unknown[];
    budgetRules: unknown[];
  };
  scenarios: {
    id: string;
    name: string;
    slug: string;
    weatherBand: string;
    targetOutfits: number;
    repeatCap: number;
    brief: string;
  }[];
  policies: {
    id: string;
    kind: string;
    title: string;
    statement: string;
    scenarioId: string | null;
  }[];
  openInsights: {
    id: string;
    category: string | null;
    problem: string;
    solution: string;
  }[];
  guardItems: GuardItem[];
  guardOutfits: GuardOutfit[];
  caps: RepeatCapConfig;
  nextOutfitNumber: number;
}

export async function loadTenantGuardState(
  householdId: string,
  userId: string,
): Promise<TenantGuardState> {
  return withTenantContext(householdId, userId, async (tx) => {
    const [userRow] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.householdId, householdId)));
    if (!userRow) throw new Error(`Active user ${userId} not found in household.`);

    const [scenarioRows, itemRows, outfitRows, policyRows, insightRows] = await Promise.all([
      tx
        .select()
        .from(scenarios)
        .where(and(eq(scenarios.householdId, householdId), eq(scenarios.isActive, true)))
        .orderBy(asc(scenarios.sortOrder), asc(scenarios.name)),
      tx
        .select()
        .from(items)
        .where(and(eq(items.householdId, householdId), eq(items.userId, userId))),
      tx
        .select()
        .from(outfits)
        .where(and(eq(outfits.householdId, householdId), eq(outfits.userId, userId))),
      tx
        .select()
        .from(policies)
        .where(
          and(
            eq(policies.householdId, householdId),
            eq(policies.userId, userId),
            eq(policies.status, 'active'),
          ),
        ),
      tx
        .select()
        .from(insights)
        .where(
          and(
            eq(insights.householdId, householdId),
            eq(insights.userId, userId),
            eq(insights.status, 'Open'),
          ),
        ),
    ]);

    const itemIds = itemRows.map((i) => i.id);
    const scLinks = itemIds.length
      ? await tx
          .select({ itemId: itemScenarios.itemId, scenarioId: itemScenarios.scenarioId })
          .from(itemScenarios)
          .where(inArray(itemScenarios.itemId, itemIds))
      : [];

    const scByItem = new Map<string, string[]>();
    for (const link of scLinks) {
      const list = scByItem.get(link.itemId) ?? [];
      list.push(link.scenarioId);
      scByItem.set(link.itemId, list);
    }

    const outfitIds = outfitRows.map((o) => o.id);
    const edges = outfitIds.length
      ? await tx
          .select({
            outfitId: outfitItems.outfitId,
            itemId: outfitItems.itemId,
            role: outfitItems.role,
          })
          .from(outfitItems)
          .where(inArray(outfitItems.outfitId, outfitIds))
      : [];

    const edgesByOutfit = new Map<string, { itemId: string; role: Role }[]>();
    for (const e of edges) {
      const list = edgesByOutfit.get(e.outfitId) ?? [];
      list.push({ itemId: e.itemId, role: e.role });
      edgesByOutfit.set(e.outfitId, list);
    }

    const scenarioSlugById = new Map(scenarioRows.map((s) => [s.id, s.slug]));
    const perScenario: Record<string, number> = {};
    for (const s of scenarioRows) perScenario[s.id] = s.repeatCap;

    const maxNum = outfitRows.reduce((acc, o) => Math.max(acc, o.outfitNumber), 0);

    return {
      user: {
        id: userRow.id,
        displayName: userRow.displayName,
        defaultCurrency: userRow.defaultCurrency,
        repeatCapOverall: userRow.repeatCapOverall,
        repeatExemptCats: userRow.repeatExemptCats ?? ['Shoes'],
        tryonMode: userRow.tryonMode,
        homeLocation: userRow.homeLocation,
        sizes: Array.isArray(userRow.sizes) ? userRow.sizes : [],
        brands: Array.isArray(userRow.brands) ? userRow.brands : [],
        budgetRules: Array.isArray(userRow.budgetRules) ? userRow.budgetRules : [],
      },
      scenarios: scenarioRows.map((s) => ({
        id: s.id,
        name: s.name,
        slug: s.slug,
        weatherBand: s.weatherBand,
        targetOutfits: s.targetOutfits,
        repeatCap: s.repeatCap,
        brief: s.brief,
      })),
      policies: policyRows.map((p) => ({
        id: p.id,
        kind: p.kind,
        title: p.title,
        statement: p.statement,
        scenarioId: p.scenarioId,
      })),
      openInsights: insightRows.map((i) => ({
        id: i.id,
        category: i.category,
        problem: i.problem,
        solution: i.solution,
      })),
      guardItems: itemRows.map((i) => ({
        id: i.id,
        stage: i.stage,
        status: i.status,
        category: i.category,
        layer: i.layer,
        weatherMode: i.weatherMode,
        isRejected: i.isRejected,
        scenarioIds: scByItem.get(i.id) ?? [],
        brandName: i.brandName,
        name: i.name,
        color: i.color,
        sizeLabel: i.sizeLabel,
        productUrl: i.productUrl,
        orderRef: i.orderRef,
        sku: i.sku,
      })),
      guardOutfits: outfitRows.map((o) => ({
        id: o.id,
        scenarioId: o.scenarioId,
        scenarioSlug: scenarioSlugById.get(o.scenarioId),
        items: edgesByOutfit.get(o.id) ?? [],
        isLocked: o.isLocked,
        isRejected: o.isRejected,
        isRetired: o.isRetired,
      })),
      caps: {
        overall: userRow.repeatCapOverall,
        perScenario,
        exemptCategories: userRow.repeatExemptCats ?? ['Shoes'],
      },
      nextOutfitNumber: maxNum + 1,
    };
  });
}

export function computeTryonSignature(itemIds: string[]): string {
  const canonical = [...new Set(itemIds)].sort().join('|');
  return createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}
