import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { auth } from './auth';
import { getDb, withTenantContext } from '@/db';
import { activityLog, mediaAssets, users } from '@/db/schema';
import { signReadUrl } from './r2';
import type { ProfileSummary, ShellData } from './types';

export const ACTIVE_USER_COOKIE = 'sfm_active_user';

export interface TenantContext {
  email: string;
  householdId: string;
  userId: string;
  activeUser: ProfileSummary;
  profiles: ProfileSummary[];
}

function toProfileSummary(row: typeof users.$inferSelect): ProfileSummary {
  return {
    id: row.id,
    userKey: row.userKey,
    displayName: row.displayName,
    defaultCurrency: row.defaultCurrency,
    repeatCapOverall: row.repeatCapOverall,
    tryonMode: row.tryonMode,
    homeLocation: row.homeLocation,
    sizes: Array.isArray(row.sizes) ? (row.sizes as ProfileSummary['sizes']) : [],
    brands: Array.isArray(row.brands) ? (row.brands as ProfileSummary['brands']) : [],
    budgetRules: Array.isArray(row.budgetRules)
      ? (row.budgetRules as ProfileSummary['budgetRules'])
      : [],
  };
}

/**
 * Resolves the signed-in household + active profile (supports switching profiles
 * via the sfm_active_user cookie so parents can manage kids' wardrobes).
 */
export async function getTenantContext(): Promise<TenantContext | null> {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return null;

  const db = getDb();
  const allActive = await db
    .select()
    .from(users)
    .where(eq(users.isActive, true))
    .orderBy(asc(users.displayName));

  if (allActive.length === 0) return null;

  // Match signed-in email if externalAuthId was populated; otherwise default to first active profile.
  const matched =
    allActive.find((u) => u.externalAuthId?.toLowerCase() === email) ?? allActive[0];
  const householdId = matched.householdId;
  const householdUsers = allActive.filter((u) => u.householdId === householdId);

  const cookieStore = await cookies();
  const preferredId = cookieStore.get(ACTIVE_USER_COOKIE)?.value;
  const activeRow =
    (preferredId ? householdUsers.find((u) => u.id === preferredId) : undefined) ?? matched;

  return {
    email,
    householdId,
    userId: activeRow.id,
    activeUser: toProfileSummary(activeRow),
    profiles: householdUsers.map(toProfileSummary),
  };
}

export async function requireTenantContext(): Promise<TenantContext> {
  const ctx = await getTenantContext();
  if (!ctx) redirect('/');
  return ctx;
}

export async function loadShellData(ctx: TenantContext): Promise<ShellData> {
  const count = await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    const [row] = await tx
      .select({ cnt: sql<number>`count(*)::int` })
      .from(activityLog)
      .where(
        and(
          eq(activityLog.householdId, ctx.householdId),
          eq(activityLog.userId, ctx.userId),
          eq(activityLog.kind, 'question'),
          eq(activityLog.status, 'open'),
        ),
      );
    return row?.cnt ?? 0;
  });

  return {
    email: ctx.email,
    householdId: ctx.householdId,
    activeUser: ctx.activeUser,
    profiles: ctx.profiles,
    openQuestionsCount: count,
  };
}

/**
 * Resolves primary media_assets keys for a list of entities into short-lived
 * signed R2 URLs. Gracefully passes through existing https:// URLs or returns
 * null if R2 credentials are absent locally.
 */
export async function resolvePrimaryMediaMap(
  householdId: string,
  userId: string,
  entityType: 'item' | 'outfit_tryon',
  entityIds: string[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (entityIds.length === 0) return result;

  const uniqueIds = [...new Set(entityIds)];
  const rows = await withTenantContext(householdId, userId, async (tx) =>
    tx
      .select({
        entityId: mediaAssets.entityId,
        storageUrl: mediaAssets.storageUrl,
        thumbnailUrl: mediaAssets.thumbnailUrl,
        isPrimary: mediaAssets.isPrimary,
        sortOrder: mediaAssets.sortOrder,
      })
      .from(mediaAssets)
      .where(
        and(
          eq(mediaAssets.householdId, householdId),
          eq(mediaAssets.entityType, entityType),
          inArray(mediaAssets.entityId, uniqueIds),
        ),
      )
      .orderBy(asc(mediaAssets.sortOrder)),
  );

  // Prefer explicit primary, otherwise first asset by sortOrder
  const chosen = new Map<string, string>();
  for (const row of rows) {
    const key = row.thumbnailUrl || row.storageUrl;
    if (!key) continue;
    if (row.isPrimary || !chosen.has(row.entityId)) {
      chosen.set(row.entityId, key);
    }
  }

  const hasR2 = Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY,
  );

  await Promise.all(
    [...chosen.entries()].map(async ([entityId, rawKey]) => {
      if (rawKey.startsWith('http://') || rawKey.startsWith('https://')) {
        result.set(entityId, rawKey);
        return;
      }
      if (!hasR2) return;
      try {
        const signed = await signReadUrl(rawKey, 3600);
        result.set(entityId, signed);
      } catch {
        // Omit broken URL rather than crashing the page
      }
    }),
  );

  return result;
}
