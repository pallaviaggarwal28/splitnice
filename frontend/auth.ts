import NextAuth from 'next-auth';
import { authConfig } from '@/auth.config';
import Credentials from 'next-auth/providers/credentials';
import { loginUser } from '@/app/lib/data';

export const { auth, signIn, signOut } = NextAuth({
    ...authConfig,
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
                if (!response.ok) return null
                const data = await response.json()
                return { "accessToken": data.access_token, "email": email }
            } catch (error) {
                console.error('Failed to fetch token data for user', error);
                throw new Error('Failed to fetch token data for user');
            }
        }
    })],
});