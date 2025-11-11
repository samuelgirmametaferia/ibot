import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { authOptions, type SessionUser } from '@/server/auth';
import { isGlobalAdmin } from '@/lib/rbac';
import { prisma } from '@/server/db';
import ManageOrgsClient from './manage-client';

export default async function ManageOrgsPage() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    redirect('/login');
  }

  const allowed = await isGlobalAdmin(sessionUser.id);
  if (!allowed) {
    redirect('/');
  }

  const organizations = await prisma.organization.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      slug: true,
      visibility: true,
      createdAt: true,
      memberships: {
        where: { role: 'ORGANIZATION_ADMIN' },
        select: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    },
  });

  const globalAssignments = await prisma.globalRoleAssignment.findMany({
    where: { role: 'GLOBAL_ADMIN' },
    orderBy: { createdAt: 'asc' },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          emailVerified: true,
        },
      },
    },
  });

  const mapped = organizations.map((org: any) => ({
    id: org.id,
    name: org.name,
    slug: org.slug,
    visibility: org.visibility,
    createdAt: org.createdAt.toISOString(),
    admins: org.memberships
      .map((membership: any) => membership.user)
      .filter((user: any): user is { id: string; name: string | null; email: string } => typeof user?.email === 'string')
      .map((user: any) => ({ ...user, email: user.email })),
  }));

  const globalAdmins = globalAssignments
    .map((assignment: any) => assignment.user)
    .filter((user: any): user is { id: string; email: string; name: string | null; emailVerified: Date | null } => typeof user?.email === 'string')
    .map((user: any) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerified ? user.emailVerified.toISOString() : null,
    }));

  return (
    <ManageOrgsClient
      organizations={mapped}
      adminName={sessionUser.name ?? null}
      globalAdmins={globalAdmins}
      currentAdminEmail={sessionUser.email ?? null}
    />
  );
}
