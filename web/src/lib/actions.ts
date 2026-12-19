'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { and, eq } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { activityLog, insights, items, outfits, users } from '@/db/schema';
import { inngest } from '@/inngest/client';
import { ACTIVE_USER_COOKIE, requireTenantContext } from './tenant';
import type { InsightStatus, ItemStage, PieceStatus, RejectionReason } from './types';

export async function switchProfile(userId: string) {
  const ctx = await requireTenantContext();
  if (!ctx.profiles.some((p) => p.id === userId)) return;
  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_USER_COOKIE, userId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 90 * 24 * 60 * 60,
  });
  revalidatePath('/', 'layout');
}

export async function toggleOutfitLock(outfitId: string, nextLocked: boolean) {
  const ctx = await requireTenantContext();
  await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    await tx
      .update(outfits)
      .set({ isLocked: nextLocked, lastUpdatedBy: ctx.activeUser.displayName, updatedAt: new Date() })
      .where(and(eq(outfits.id, outfitId), eq(outfits.householdId, ctx.householdId)));
  });
  revalidatePath('/outfits');
}

export async function rejectOutfit(
  outfitId: string,
  reason: string,
  reasons: RejectionReason[],
) {
  const ctx = await requireTenantContext();
  await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    await tx
      .update(outfits)
      .set({
        isRejected: true,
        isLocked: false,
        rejectReason: reason.trim(),
        rejectionReasons: reasons,
        lastUpdatedBy: ctx.activeUser.displayName,
        updatedAt: new Date(),
      })
      .where(and(eq(outfits.id, outfitId), eq(outfits.householdId, ctx.householdId)));
  });
  revalidatePath('/outfits');
}

export async function updateItemStage(itemId: string, stage: ItemStage, status?: PieceStatus) {
  const ctx = await requireTenantContext();
  await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    await tx
      .update(items)
      .set({
        stage,
        ...(status ? { status } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(items.id, itemId), eq(items.householdId, ctx.householdId)));
  });
  revalidatePath('/wardrobe');
  revalidatePath('/shopping');
}

export async function updateItemStatus(itemId: string, status: PieceStatus) {
  const ctx = await requireTenantContext();
  const nextStage: ItemStage | undefined =
    status === 'Returned' || status === 'Worn out' || status === 'Outgrown' || status === 'Passed on' || status === 'Out of style'
      ? 'archived'
      : status === 'Kept'
        ? 'owned'
        : undefined;

  await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    await tx
      .update(items)
      .set({
        status,
        ...(nextStage ? { stage: nextStage } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(items.id, itemId), eq(items.householdId, ctx.householdId)));
  });
  revalidatePath('/wardrobe');
  revalidatePath('/shopping');
}

export async function updateItemDecision(itemId: string, decision: 'Liked' | 'Passed') {
  const ctx = await requireTenantContext();
  await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    await tx
      .update(items)
      .set({
        decision,
        decidedOn: new Date().toISOString().slice(0, 10),
        updatedAt: new Date(),
      })
      .where(and(eq(items.id, itemId), eq(items.householdId, ctx.householdId)));
  });
  revalidatePath('/shopping');
}

export async function updateInsightStatus(insightId: string, status: InsightStatus) {
  const ctx = await requireTenantContext();
  await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    await tx
      .update(insights)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(insights.id, insightId), eq(insights.householdId, ctx.householdId)));
  });
  revalidatePath('/shopping');
}

export async function answerQuestion(activityId: string, answerText: string) {
  const clean = answerText.trim();
  if (!clean) return;
  const ctx = await requireTenantContext();
  await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    await tx
      .update(activityLog)
      .set({
        status: 'answered',
        answerText: clean,
        finishedAt: new Date(),
      })
      .where(
        and(
          eq(activityLog.id, activityId),
          eq(activityLog.householdId, ctx.householdId),
          eq(activityLog.kind, 'question'),
        ),
      );
  });

  try {
    await inngest.send({
      name: 'wardrobe/question.answered',
      data: { activityId, householdId: ctx.householdId, userId: ctx.userId, answerText: clean },
    });
  } catch {
    // Graceful no-op when Inngest isn't configured locally
  }

  revalidatePath('/inbox');
}

export async function dismissQuestion(activityId: string) {
  const ctx = await requireTenantContext();
  await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    await tx
      .update(activityLog)
      .set({ status: 'dismissed', finishedAt: new Date() })
      .where(
        and(
          eq(activityLog.id, activityId),
          eq(activityLog.householdId, ctx.householdId),
          eq(activityLog.kind, 'question'),
        ),
      );
  });
  revalidatePath('/inbox');
}

export async function updateUserSettings(input: {
  repeatCapOverall: number;
  defaultCurrency: string;
  tryonMode: 'off' | 'ai';
  homeLocation: string;
}) {
  const ctx = await requireTenantContext();
  const safeCap = Math.max(1, Math.min(20, Math.round(input.repeatCapOverall || 5)));
  const safeCurrency = (input.defaultCurrency || 'USD').toUpperCase().slice(0, 3);
  await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    await tx
      .update(users)
      .set({
        repeatCapOverall: safeCap,
        defaultCurrency: safeCurrency,
        tryonMode: input.tryonMode === 'ai' ? 'ai' : 'off',
        homeLocation: (input.homeLocation || '').trim(),
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, ctx.userId), eq(users.householdId, ctx.householdId)));
  });
  revalidatePath('/settings');
  revalidatePath('/outfits');
}
