import { redirect } from 'next/navigation';
import { AdminEvalReview } from '@/components/AdminEvalReview';
import { requireAppSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await requireAppSession();
  if (!session) redirect('/');
  return <AdminEvalReview />;
}
