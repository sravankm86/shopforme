import { signIn, signOut } from '@/lib/auth';
import { requireAppSession } from '@/lib/session';
import { WardrobeApp } from '@/components/WardrobeApp';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await requireAppSession();

  if (!session) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
        <div className="space-y-6 rounded-3xl border border-[#E8E6E1] bg-white p-7 shadow-xs dark:border-[#27272A] dark:bg-[#18181B]">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#6E6E73] dark:text-[#A1A1AA]">
              ShopForMe
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Family Wardrobe</h1>
            <p className="text-sm leading-relaxed text-[#6E6E73] dark:text-[#A1A1AA]">
              Private family wardrobe studio, shopping watchlist, and managed AI stylist. Sign in with an allowlisted Google account to continue.
            </p>
          </div>

          <form
            action={async () => {
              'use server';
              await signIn('google');
            }}
          >
            <button
              type="submit"
              className="h-12 w-full rounded-2xl bg-[#1D1D1F] px-4 text-sm font-semibold text-white transition active:scale-[0.99] dark:bg-[#F5F5F7] dark:text-[#111113]"
            >
              Sign in with Google
            </button>
          </form>
        </div>
      </main>
    );
  }

  async function handleSignOut() {
    'use server';
    await signOut();
  }

  return <WardrobeApp onSignOut={handleSignOut} />;
}
