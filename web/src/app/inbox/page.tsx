import { and, desc, eq } from 'drizzle-orm';
import { AppShell } from '@/components/AppShell';
import { withTenantContext } from '@/db';
import { activityLog } from '@/db/schema';
import { loadShellData, requireTenantContext } from '@/lib/tenant';
import type { ActivityDTO } from '@/lib/types';
import { InboxClient } from './InboxClient';

export default async function InboxPage() {
  const ctx = await requireTenantContext();
  const shell = await loadShellData(ctx);

  const rows = await withTenantContext(ctx.householdId, ctx.userId, async (tx) =>
    tx
      .select()
      .from(activityLog)
      .where(
        and(
          eq(activityLog.householdId, ctx.householdId),
          eq(activityLog.userId, ctx.userId),
          eq(activityLog.kind, 'question'),
        ),
      )
      .orderBy(desc(activityLog.createdAt))
      .limit(30),
  );

  const questionDTOs: ActivityDTO[] = rows.map((r) => ({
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
    <AppShell shell={shell} title="Inbox">
      <InboxClient questions={questionDTOs} />
    </AppShell>
  );
}
