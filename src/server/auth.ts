import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcrypt';
import { prisma } from './db';
import { verifyLoginCode } from './authFlow';

function mapAuthUser(user: { id: string; email: string | null; name: string | null; emailVerified?: Date | null; status?: string | null }) {
  return {
    id: user.id,
    email: user.email ?? null,
    name: user.name ?? null,
    emailVerified: user.emailVerified ? user.emailVerified.toISOString() : null,
    status: user.status ?? null,
  } satisfies SessionUser;
}

export const authOptions: NextAuthOptions = {
  session: { strategy: 'jwt' },
  // Explicitly set secrets and URLs from env; NextAuth uses NEXTAUTH_URL and NEXTAUTH_SECRET
  // but providing defaults keeps dev from misconfig errors throwing HTML pages.
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'text' },
        password: { label: 'Password', type: 'password' },
        code: { label: 'Login Code', type: 'text' },
      },
      async authorize(credentials) {
        const email = credentials?.email?.toLowerCase().trim();
        if (!email) return null;

        const code = credentials?.code?.toString().trim();
        if (code) {
          const user = await verifyLoginCode(email, code);
          if (!user) return null;
          return mapAuthUser(user);
        }

        const password = credentials?.password;
        if (!password) return null;

        let user;
        try {
          user = await prisma.user.findUnique({ where: { email } });
        } catch (e) {
          // Translate internal errors to a safe auth null to avoid HTML error pages to the client
          return null;
        }
        if (!user?.hashedPassword) return null;
        if (!user.emailVerified) {
          throw new Error('Email not verified. Check your inbox for a verification link.');
        }
        const match = await bcrypt.compare(password, user.hashedPassword);
        if (!match) return null;
        return mapAuthUser(user);
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        const mappedUser = user as SessionUser;
        token.uid = mappedUser.id;
        (token as Record<string, unknown>).emailVerified = mappedUser.emailVerified ?? null;
        (token as Record<string, unknown>).status = mappedUser.status ?? null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && typeof token?.uid === 'string') {
        const sessionUser = session.user as SessionUser;
        sessionUser.id = token.uid;

        const tokenStore = token as Record<string, unknown>;
        let emailVerified = typeof tokenStore.emailVerified === 'string' ? tokenStore.emailVerified : null;
        let status = typeof tokenStore.status === 'string' ? tokenStore.status : null;

        if (emailVerified === null || status === null) {
          let refreshed: { emailVerified: Date | null; status: string | null } | null = null;
          try {
            refreshed = await prisma.user.findUnique({ where: { id: token.uid }, select: { emailVerified: true, status: true } });
          } catch {
            // If DB failed, keep existing token values; don't throw to client
          }
          if (emailVerified === null) {
            emailVerified = refreshed?.emailVerified ? refreshed.emailVerified.toISOString() : null;
          }
          if (status === null) {
            status = refreshed?.status ?? null;
          }
        }

        sessionUser.emailVerified = emailVerified;
        sessionUser.status = status;
        tokenStore.emailVerified = emailVerified;
        tokenStore.status = status;
      }
      return session;
    },
  },
};

export type SessionUser = { id: string; email?: string | null; name?: string | null; emailVerified?: string | null; status?: string | null };