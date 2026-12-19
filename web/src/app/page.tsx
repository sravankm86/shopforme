import { redirect } from 'next/navigation';
import { SparklesIcon } from '@/components/Icons';
import { auth, signIn } from '@/lib/auth';

export default async function HomePage() {
  const session = await auth();
  if (session?.user?.email) {
    redirect('/outfits');
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center bg-[var(--bg)] px-6 py-10 text-[var(--ink)]">
      <div className="space-y-8">
        <div className="space-y-3">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <SparklesIcon size={24} />
          </div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.025em]">
            Wardrobe
          </h1>
          <p className="text-[14px] text-[var(--ink-muted)]">Private family closet & outfits.</p>
        </div>

        <form
          action={async () => {
            'use server';
            await signIn('google', { redirectTo: '/outfits' });
          }}
        >
          <button
            type="submit"
            className="w-full rounded-xl bg-[var(--accent)] px-4 py-3.5 text-[14px] font-semibold text-white transition hover:bg-[var(--accent-hover)] active:scale-[0.99]"
          >
            Continue with Google
          </button>
        </form>
      </div>
    </main>
  );
}
