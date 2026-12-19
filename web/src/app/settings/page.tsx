import { AppShell } from '@/components/AppShell';
import { signOut } from '@/lib/auth';
import { loadShellData, requireTenantContext } from '@/lib/tenant';
import { SettingsClient } from './SettingsClient';

export default async function SettingsPage() {
  const ctx = await requireTenantContext();
  const shell = await loadShellData(ctx);

  async function handleSignOut() {
    'use server';
    await signOut({ redirectTo: '/' });
  }

  return (
    <AppShell shell={shell} title="Settings">
      <SettingsClient
        email={ctx.email}
        activeUser={ctx.activeUser}
        profiles={ctx.profiles}
        signOutAction={handleSignOut}
      />
    </AppShell>
  );
}
