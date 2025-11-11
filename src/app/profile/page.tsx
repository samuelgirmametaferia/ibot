import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions, type SessionUser } from '@/server/auth';
import ProfileClient from './profile-client';
import { prisma } from '@/server/db';
import { getUserRanks } from '@/lib/rbac';

export default async function ProfilePage() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    redirect('/login');
  }

  const user = await prisma.user.findUnique({ where: { id: sessionUser.id } });
  if (!user) {
    redirect('/login');
  }

  const hydratedUser: SessionUser = {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerified ? user.emailVerified.toISOString() : null,
    status: user.status ?? null,
  };

  const ranks = await getUserRanks(user.id);

  return <ProfileClient user={hydratedUser} ranks={ranks} />;
}
