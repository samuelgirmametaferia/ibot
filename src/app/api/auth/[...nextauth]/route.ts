import 'server-only';
import NextAuth from 'next-auth';
import { authOptions } from '@/server/auth';

// Force this route to run on the Node.js runtime (not edge) and be dynamic
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
