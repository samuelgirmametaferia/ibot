import { notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';
import { ranksFromRoles, highestRankPriority } from '@/lib/rbac';
import TeamClient from './team-client';

export default async function OrganizationTeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const organization = await prisma.organization.findUnique({
    where: { slug },
    include: {
      memberships: {
        include: {
          user: {
            select: {
              id: true,
              email: true,
              name: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!organization) {
    return notFound();
  }

  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  const viewerId = sessionUser?.id ?? null;

  const hasAccess = await userHasOrganizationAccess(organization.id, organization.visibility, viewerId);
  if (!hasAccess) {
    return notFound();
  }

  const permissions = await getOrgViewerPermissions(organization.id, viewerId);

  const memberMap = new Map<
    string,
    {
      user: { id: string; email: string; name: string | null; status: string | null };
      roles: Role[];
    }
  >();

  for (const membership of organization.memberships) {
    const entry = memberMap.get(membership.userId) ?? {
      user: membership.user,
      roles: [] as Role[],
    };
    entry.roles.push(membership.role as Role);
    memberMap.set(membership.userId, entry);
  }

  const memberIds = Array.from(memberMap.keys());
  const globalAssignments = memberIds.length
    ? await prisma.globalRoleAssignment.findMany({
        where: { userId: { in: memberIds } },
        select: { userId: true, role: true },
      })
    : [];

  const globalRoleByUser = new Map<string, Role[]>();
  for (const assignment of globalAssignments) {
    const list = globalRoleByUser.get(assignment.userId) ?? [];
    list.push(assignment.role as Role);
    globalRoleByUser.set(assignment.userId, list);
  }

  const members = Array.from(memberMap.values())
    .map(({ user, roles }) => {
      const globalRoles = globalRoleByUser.get(user.id) ?? [];
      const ranks = ranksFromRoles(globalRoles, roles);
      return {
        id: user.id,
        email: user.email,
        name: user.name,
        status: user.status,
        orgRoles: roles,
        ranks,
        highestPriority: highestRankPriority(ranks),
  isGlobalAdmin: globalRoles.includes('GLOBAL_ADMIN'),
      };
    })
    .sort((a, b) => {
      if (a.highestPriority !== b.highestPriority) return a.highestPriority - b.highestPriority;
      const nameA = a.name ?? a.email;
      const nameB = b.name ?? b.email;
      return nameA.localeCompare(nameB);
    });

  const now = new Date();
  const invites = await prisma.organizationInvite.findMany({
    where: { organizationId: organization.id },
    orderBy: { createdAt: 'desc' },
    include: { inviter: { select: { name: true, email: true } } },
  });

  const serializedInvites = invites.map((invite: any) => {
    const isCancelled = Boolean(invite.cancelledAt);
    const isAccepted = Boolean(invite.acceptedAt);
    const isExpired = invite.expiresAt.getTime() < now.getTime();
    let status: 'pending' | 'accepted' | 'cancelled' | 'expired' = 'pending';
    if (isAccepted) status = 'accepted';
    else if (isCancelled) status = 'cancelled';
    else if (isExpired) status = 'expired';

    return {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      status,
      createdAt: invite.createdAt.toISOString(),
      expiresAt: invite.expiresAt.toISOString(),
      inviter: invite.inviter ? { name: invite.inviter.name, email: invite.inviter.email } : null,
      message: invite.message,
    };
  });

  const orgBans = await prisma.userBan.findMany({
    where: { organizationId: organization.id, liftedAt: null },
    orderBy: { createdAt: 'desc' },
    include: {
      user: { select: { id: true, email: true, name: true } },
      bannedBy: { select: { id: true, email: true, name: true } },
    },
  });

  const serializedBans = orgBans.map((ban: any) => ({
    id: ban.id,
    reason: ban.reason,
    createdAt: ban.createdAt.toISOString(),
    user: ban.user,
    bannedBy: ban.bannedBy,
  }));

  const canBanMembers = permissions.isGlobalAdmin || permissions.membershipRoles.includes('ORGANIZATION_ADMIN');

  return (
    <TeamClient
      slug={slug}
      organizationName={organization.name}
      members={members}
      invites={serializedInvites}
      viewerId={viewerId}
      viewerHighestPriority={permissions.highestPriority}
      canManageMembers={permissions.canManageMembers}
      allowedInviteRoles={permissions.allowedInviteRoles}
      viewerEmail={sessionUser?.email ?? null}
      bans={serializedBans}
      canBanMembers={canBanMembers}
      viewerIsGlobalAdmin={permissions.isGlobalAdmin}
    />
  );
}
