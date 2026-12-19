import { auth, signIn, signOut } from '@/lib/auth';

export default async function HomePage() {
  const session = await auth();

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-between px-4 py-6">
      <section className="space-y-4">
        <header className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider opacity-60">ShopForMe PWA</p>
            <h1 className="text-2xl font-semibold tracking-tight">Family Wardrobe</h1>
          </div>
          {session?.user && (
            <form
              action={async () => {
                'use server';
                await signOut();
              }}
            >
              <button
                type="submit"
                className="rounded-full border border-current/20 px-3 py-1.5 text-xs font-medium"
              >
                Sign out
              </button>
            </form>
          )}
        </header>

        {!session?.user ? (
          <div className="rounded-2xl border border-current/10 p-5 space-y-4">
            <p className="text-sm opacity-80">
              Private family wardrobe app. Sign in with an allowlisted Google account to continue.
            </p>
            <form
              action={async () => {
                'use server';
                await signIn('google');
              }}
            >
              <button
                type="submit"
                className="w-full rounded-xl bg-[#1D1D1F] px-4 py-3 text-sm font-semibold text-white dark:bg-[#F5F5F7] dark:text-[#111113]"
              >
                Sign in with Google
              </button>
            </form>
          </div>
        ) : (
          <div className="rounded-2xl border border-current/10 p-5 space-y-2">
            <p className="text-sm font-medium">Signed in as {session.user.email}</p>
            <p className="text-xs opacity-70">
              Phase 1 foundation is live. Next: run the Airtable → Neon ETL and enable the Outfits,
              Wardrobe, Shopping, Inbox, and Settings screens.
            </p>
          </div>
        )}
      </section>

      <nav
        aria-label="Primary navigation"
        className="mt-8 grid grid-cols-4 gap-2 rounded-2xl border border-current/10 p-2 text-center text-xs font-medium"
      >
        <span className="rounded-xl py-2 opacity-90">Outfits</span>
        <span className="rounded-xl py-2 opacity-60">Wardrobe</span>
        <span className="rounded-xl py-2 opacity-60">Shopping</span>
        <span className="rounded-xl py-2 opacity-60">Profile</span>
      </nav>
    </main>
  );
}
