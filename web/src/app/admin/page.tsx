import { redirect } from 'next/navigation';
import { AdminEvalReview } from '@/components/AdminEvalReview';
// REMOVE WITH TRYON_BLIND_GRADING
import { isTryonGradingKillSwitchOn } from '@/lib/ai/tryon-grading';
// REMOVE WITH OUTFIT_COMPARE_MODELS
import { isOutfitCompareKillSwitchOn } from '@/lib/ai/outfit-compare';
import { requireAppSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await requireAppSession();
  if (!session) redirect('/');
  // REMOVE WITH TRYON_BLIND_GRADING / OUTFIT_COMPARE_MODELS
  return (
    <AdminEvalReview
      showTryonGrading={isTryonGradingKillSwitchOn()}
      showOutfitCompare={isOutfitCompareKillSwitchOn()}
    />
  );
}
