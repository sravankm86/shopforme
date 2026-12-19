import { AppShell } from '@/components/AppShell';
import { loadShellData, requireTenantContext } from '@/lib/tenant';
import { IntakeClient } from './IntakeClient';

export default async function IntakePage({
  searchParams,
}: {
  searchParams: Promise<{ title?: string; text?: string; url?: string }>;
}) {
  const ctx = await requireTenantContext();
  const shell = await loadShellData(ctx);
  const params = await searchParams;
  const initialText = [params.title, params.text].filter(Boolean).join('\n');

  return (
    <AppShell shell={shell} title="Add">
      <IntakeClient initialUrl={params.url ?? ''} initialText={initialText} />
    </AppShell>
  );
}
