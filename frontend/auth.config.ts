import type { NextAuthConfig } from 'next-auth';

export const authConfig = {
    pages: {
      signIn: '/login'
    },
    session: {
      strategy: "jwt",
      maxAge: 30 * 60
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
          return false; // Redirect unauthenticated users to login page
        } else if (isLoggedIn) {
          return Response.redirect(new URL('/dashboard', nextUrl));
        }
        return true;
      },
    },
    providers: [],
  } satisfies NextAuthConfig;