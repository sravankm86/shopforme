import { Icon } from '@/components/StylistIcons';
import { signIn, signOut } from '@/lib/auth';
import { requireAppSession } from '@/lib/session';
import { WardrobeApp } from '@/components/WardrobeApp';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await requireAppSession();

  if (!session) {
    return (
      <main className="signin">
        <div>
          <div className="lead">
            <div className="mark">
              <Icon name="spark" size={24} />
            </div>
            <h1>
              Wardrobe
            </h1>
            <p>Private family closet & outfits.</p>
          </div>

          <form
            action={async () => {
              'use server';
              await signIn('google');
            }}
          >
            <button
              type="submit"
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
