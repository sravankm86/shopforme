import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';

/** Dec 27: also used by the Muse connection, which signs in with the same Google allow list as the app. */
export function isAllowedEmail(email: string) { return allowedEmails().has(email.trim().toLowerCase()); }

function allowedEmails(): Set<string> {
  return new Set(
    (process.env.ALLOWED_EMAILS ?? '')
      .split(/[,;\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  providers: [Google],
  session: {
    strategy: 'jwt',
    // Long-lived iPhone Home Screen PWA session (90 days)
    maxAge: 90 * 24 * 60 * 60,
  },
  callbacks: {
    signIn({ user }) {
      const email = (user.email ?? '').trim().toLowerCase();
      const allow = allowedEmails();
      if (!email || allow.size === 0) return false;
      return allow.has(email);
    },
  },
});
