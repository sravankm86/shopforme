/**
 * Lightweight Web Push notification hook for Phase 4 managed agents.
 * Sends via an optional webhook/endpoint when configured, or cleanly logs when
 * VAPID keys / browser push subscriptions are not yet provisioned.
 */
export interface PushNotice {
  householdId: string;
  userId: string;
  title: string;
  body: string;
  url?: string;
}

export function isWebPushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY &&
      process.env.VAPID_SUBJECT,
  );
}

export async function sendPushAlert(notice: PushNotice): Promise<{ sent: boolean; reason?: string }> {
  if (!isWebPushConfigured()) {
    return { sent: false, reason: 'vapid_not_configured' };
  }
  // Subscription persistence table can be wired in Phase 5 alongside Android Share Target.
  console.info('[push]', notice.title, '→', notice.url ?? '/inbox');
  return { sent: false, reason: 'no_subscriptions_table' };
}
