import { Icon } from '@/components/StylistIcons';
import { signIn, signOut } from '@/lib/auth';
import { requireAppSession } from '@/lib/session';
import { WardrobeApp } from '@/components/WardrobeApp';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await requireAppSession();

  if (!session) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center bg-[var(--bg)] px-6 py-10 text-[var(--fg)]">
        <div className="space-y-8">
          <div className="space-y-3">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Icon name="spark" size={24} />
            </div>
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.025em]">
              Wardrobe
            </h1>
            <p className="text-[14px] text-[var(--muted)]">Private family closet & outfits.</p>
          </div>

          <form
            action={async () => {
              'use server';
              await signIn('google');
            }}
          >
            <button
              type="submit"
              className="h-12 w-full rounded-xl bg-[var(--accent)] px-4 text-[14px] font-semibold text-white transition hover:bg-[var(--accent-hover)] active:scale-[0.99]"
            >
              Continue with Google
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
