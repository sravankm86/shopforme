import { redirect } from 'next/navigation';
import { AdminEvalReview } from '@/components/AdminEvalReview';
// REMOVE WITH TRYON_BLIND_GRADING
import { isTryonGradingKillSwitchOn } from '@/lib/ai/tryon-grading';
import { requireAppSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await requireAppSession();
  if (!session) redirect('/');
  // REMOVE WITH TRYON_BLIND_GRADING
  return <AdminEvalReview showTryonGrading={isTryonGradingKillSwitchOn()} />;
}
