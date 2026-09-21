import type { NextAuthConfig } from 'next-auth';

export const authConfig = {
    pages: {
      signIn: '/login'
    },
    session: {
      strategy: "jwt",
      // Must stay *below* the backend's ACCESS_TOKEN_EXPIRE_MINUTES (30). If the two
      // were equal, the session could still be considered valid while the bearer token
      // it carries has already expired, so every API call would 401 instead of the user
      // being cleanly bounced to the login page.
      maxAge: 25 * 60
    },
    callbacks: {
      async jwt({ token, user }) {
        if (user) {
          // @ts-ignore
          token.accessToken = user.accessToken
          token.email = user.email
        }
        return token
      },
      async session({ session, token }) {
        session.sessionToken = token.accessToken as string
        // @ts-ignore
        session.accessToken = token.accessToken
        session.user.email = token.email as string
        return session
      },
      async authorized({ auth, request: { nextUrl }}) {
        const isLoggedIn = !!auth?.user?.email; // !! to convert (also called cast) non-Boolean type values to Boolean type
        const isOnDashboard = nextUrl.pathname.startsWith('/dashboard');
        if (isOnDashboard) {
          if (isLoggedIn) return true;
          // Redirected explicitly rather than by returning false, so that the
          // callbackUrl is a relative path. The default carries the whole absolute
          // URL, which is noisy in the address bar and echoes the request host -
          // behind a tunnel or proxy that host is not necessarily the public one.
          const loginUrl = new URL('/login', nextUrl);
          loginUrl.searchParams.set('callbackUrl', nextUrl.pathname + nextUrl.search);
          return Response.redirect(loginUrl);
        } else if (isLoggedIn) {
          return Response.redirect(new URL('/dashboard', nextUrl));
        }
        return true;
      },
    },
    providers: [],
  } satisfies NextAuthConfig;