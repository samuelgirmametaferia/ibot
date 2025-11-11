import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions, type SessionUser } from '@/server/auth';
import { isGlobalAdmin } from '@/lib/rbac';
import { prisma } from '@/server/db';
import StatusControlsClient from './status-client';

export default async function StatusAdminPage() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    redirect('/login');
  }
  const allowed = await isGlobalAdmin(sessionUser.id);
  if (!allowed) {
    redirect('/');
  }

  const [users, globalBans] = await Promise.all([
    prisma.user.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.userBan.findMany({
      where: { organizationId: null, liftedAt: null },
      include: {
        user: { select: { id: true, email: true, name: true } },
        bannedBy: { select: { id: true, email: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const bannedUserIds = new Set(globalBans.map((ban) => ban.user.id));

  const mapped = users.map((user) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    status: user.status ?? '',
    emailVerified: user.emailVerified ? user.emailVerified.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    isGloballyBanned: bannedUserIds.has(user.id),
  }));

  const serializedBans = globalBans.map((ban) => ({
    id: ban.id,
    reason: ban.reason,
    createdAt: ban.createdAt.toISOString(),
    user: ban.user,
    bannedBy: ban.bannedBy,
  }));

  return (
    <StatusControlsClient
      users={mapped}
      currentAdminEmail={sessionUser.email ?? null}
      currentAdminName={sessionUser.name ?? null}
      bans={serializedBans}
    />
  );
}
