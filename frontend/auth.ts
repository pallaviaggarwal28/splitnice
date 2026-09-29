import NextAuth from 'next-auth';
import { authConfig } from '@/auth.config';
import Credentials from 'next-auth/providers/credentials';
import { loginUser } from '@/app/lib/api/auth-api';

export const { auth, signIn, signOut } = NextAuth({
    ...authConfig,
    logger: {
        error(error) {
            // A wrong email or password is an expected outcome, not a fault, but Auth.js
            // logs it internally with a full stack trace before authenticate() ever sees
            // it. The trace points at Auth.js internals rather than anything actionable,
            // so it is reduced to one line; everything else is logged untouched.
            // `type` is a static string literal, unlike `name`, which is derived from the
            // class name and so would not survive minification in a production build.
            if ((error as any)?.type === 'CredentialsSignin') {
                console.warn('[auth] Sign-in failed: invalid credentials');
                return;
            }
            console.error(`error ${error}`);
        },
    },
    providers: [Credentials({
        credentials: {
            email: { label: "Username" },
            password: { label: "Password", type: "password" },
        },
        // @ts-ignore
        async authorize(credentials) {
            try {
                const { email, password } = credentials
                // @ts-ignore
                const response = await loginUser(email, password)
                if (!response.ok) {
                    const errorData = await response.json().catch(() => ({}));
                    
                    // Handle account deactivation (403 status) - recoverable within grace period
                    if (response.status === 403) {
                        const error = new Error('Account deactivated');
                        (error as any).status = 403;
                        (error as any).detail = errorData.detail || 'Account is deactivated';
                        throw error;
                    }
                    
                    // Handle account permanently deleted (410 status)
                    if (response.status === 410) {
                        const error = new Error('Account deleted');
                        (error as any).status = 410;
                        (error as any).detail = errorData.detail || 'Account has been permanently deleted';
                        throw error;
                    }
                    
                    return null;
                }
                const data = await response.json()
                return { "accessToken": data.access_token, "email": email }
            } catch (error) {
                // Re-throw deactivation/deletion errors with details
                if ((error as any)?.status === 403 || (error as any)?.status === 410) {
                    throw error;
                }
                console.error('Failed to fetch token data for user', error);
                throw new Error('Failed to fetch token data for user');
            }
        }
    })],
});