import { notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
type RequestStatus = 'PENDING' | 'SENT' | 'APPROVED' | 'REJECTED' | 'FULFILLED' | 'CANCELLED';
type ProjectStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { ranksFromRoles, highestRankPriority } from '@/lib/rbac';
import { getOrgViewerPermissions } from '@/server/orgPermissions';
import OrganizationOverviewClient from './overview-client';

export default async function OrganizationOverviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, name: true, visibility: true },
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

  const membershipsPromise = prisma.organizationMembership.findMany({
    where: { organizationId: organization.id },
    include: {
      user: {
        select: { id: true, email: true, name: true },
      },
    },
  });

  const pendingInviteCountPromise = prisma.organizationInvite.count({
    where: {
      organizationId: organization.id,
      cancelledAt: null,
      acceptedAt: null,
      expiresAt: { gt: new Date() },
    },
  });

  const inventoryPreviewPromise = prisma.resourceItem.findMany({
    where: { organizationId: organization.id },
    orderBy: { updatedAt: 'desc' },
    take: 4,
    select: {
      id: true,
      name: true,
      quantity: true,
      unit: true,
      location: true,
    },
  });

  const inventoryCountPromise = prisma.resourceItem.count({ where: { organizationId: organization.id } });

  const projectPreviewsPromise = (async () => {
    try {
      return await prisma.project.findMany({
        where: { organizationId: organization.id },
        orderBy: { updatedAt: 'desc' },
        take: 3,
        select: {
          id: true,
          name: true,
          status: true,
          updatedAt: true,
          deadlineAt: true,
          nextReminderAt: true,
        },
      });
    } catch (err) {
      // Fallback if Prisma client or DB doesn't yet include deadline/reminder columns
      const basic = await prisma.project.findMany({
        where: { organizationId: organization.id },
        orderBy: { updatedAt: 'desc' },
        take: 3,
        select: {
          id: true,
          name: true,
          status: true,
          updatedAt: true,
        },
      });
      return basic.map((p: { id: string; name: string; status: ProjectStatus; updatedAt: Date }) => ({
        ...p,
        deadlineAt: null as Date | null,
        nextReminderAt: null as Date | null,
      }));
    }
  })();

  const requestPreviewsPromise = permissions.canViewRequests
    ? prisma.resourceRequest.findMany({
        where: { organizationId: organization.id },
        orderBy: { createdAt: 'desc' },
        take: 4,
        select: {
          id: true,
          resourceName: true,
          status: true,
          createdAt: true,
          project: { select: { name: true } },
        },
      })
    : Promise.resolve([] as {
        id: string;
        resourceName: string;
        status: RequestStatus;
        createdAt: Date;
        project: { name: string } | null;
      }[]);

  const neededItemsPromise = prisma.projectResource.findMany({
    where: {
      project: { organizationId: organization.id, status: { in: ['APPROVED', 'IN_PROGRESS'] as ProjectStatus[] } },
      status: 'REQUIRED' as any,
    },
    select: {
      id: true,
      name: true,
      quantity: true,
      unit: true,
      project: { select: { name: true } },
      item: {
        select: {
          id: true,
          physicalQuantity: true,
          inUseQuantity: true,
          lostQuantity: true,
        },
      },
    },
    take: 6,
  });

  const [memberships, pendingInviteCount, inventoryPreview, inventoryCount, projectPreviews, requestPreviews, neededItems] = await Promise.all(
    [
      membershipsPromise,
      pendingInviteCountPromise,
      inventoryPreviewPromise,
      inventoryCountPromise,
      projectPreviewsPromise,
      requestPreviewsPromise,
      neededItemsPromise,
    ] as const,
  );

  const memberMap = new Map<
    string,
    {
      user: { id: string; email: string; name: string | null };
      roles: Role[];
    }
  >();

  for (const membership of memberships) {
    const entry =
      memberMap.get(membership.userId) ??
      {
        user: membership.user,
        roles: [] as Role[],
      };
    entry.roles.push(membership.role);
    memberMap.set(membership.userId, entry);
  }

  const memberIds = Array.from(memberMap.keys());
  const globalAssignmentsForMembers = memberIds.length
    ? await prisma.globalRoleAssignment.findMany({
        where: { userId: { in: memberIds } },
        select: { userId: true, role: true },
      })
    : [];

  const globalRoleByUser = new Map<string, Role[]>();
  for (const assignment of globalAssignmentsForMembers) {
    const list = globalRoleByUser.get(assignment.userId) ?? [];
    list.push(assignment.role);
    globalRoleByUser.set(assignment.userId, list);
  }

  const team = Array.from(memberMap.values())
    .map(({ user, roles }) => {
      const globalRoles = globalRoleByUser.get(user.id) ?? [];
      const ranks = ranksFromRoles(globalRoles, roles);
      return {
        id: user.id,
        email: user.email,
        name: user.name,
        ranks,
        roles,
        highestPriority: highestRankPriority(ranks),
      };
    })
    .sort((a, b) => {
      if (a.highestPriority !== b.highestPriority) return a.highestPriority - b.highestPriority;
      const nameA = a.name ?? a.email;
      const nameB = b.name ?? b.email;
      return nameA.localeCompare(nameB);
    });

  const teamPreview = team.slice(0, 4).map(({ id, email, name, ranks }) => ({ id, email, name, ranks }));

  const adminCount = team.filter((member) => member.roles.includes('ORGANIZATION_ADMIN')).length;
  const managerCount = team.filter((member) => member.roles.includes('MANAGER')).length;

  const inventoryPreviewList: {
    id: string;
    name: string;
    quantity: number;
    unit: string | null;
    location: string | null;
  }[] = inventoryPreview;

  const projectPreviewsList: {
    id: string;
    name: string;
    status: ProjectStatus;
    updatedAt: Date;
    deadlineAt: Date | null;
    nextReminderAt: Date | null;
  }[] = projectPreviews;

  const requestPreviewsList: {
    id: string;
    resourceName: string;
    status: RequestStatus;
    createdAt: Date;
    project: { name: string } | null;
  }[] = requestPreviews;

  const inventoryItems = inventoryCount;
  const openRequests = permissions.canViewRequests
    ? requestPreviewsList.filter(
  (request) => request.status !== 'FULFILLED' && request.status !== 'CANCELLED',
      ).length
    : 0;

  const overviewStats = {
    totalMembers: team.length,
    adminCount,
    managerCount,
    pendingInvites: pendingInviteCount,
    inventoryItems,
    openRequests,
  };

  return (
    <OrganizationOverviewClient
      slug={slug}
      organizationName={organization.name}
      visibility={organization.visibility}
      stats={overviewStats}
      teamPreview={teamPreview}
      canManageMembers={permissions.canManageMembers}
      inventoryPreview={inventoryPreviewList}
      projects={projectPreviewsList.map((project) => ({
        id: project.id,
        name: project.name,
        status: project.status,
        updatedAt: project.updatedAt.toISOString(),
        deadlineAt: project.deadlineAt ? project.deadlineAt.toISOString() : null,
        nextReminderAt: project.nextReminderAt ? project.nextReminderAt.toISOString() : null,
      }))}
      requests={requestPreviewsList.map((request) => ({
        id: request.id,
        resourceName: request.resourceName,
        status: request.status,
        createdAt: request.createdAt.toISOString(),
        projectName: request.project?.name ?? null,
      }))}
      canViewRequests={permissions.canViewRequests}
      neededItems={neededItems.map((n: any) => ({
        id: n.id,
        name: n.name,
        quantity: n.quantity,
        unit: n.unit,
        projectName: n.project?.name ?? null,
        itemId: n.item?.id ?? null,
        available: Math.max(0, (n.item?.physicalQuantity ?? 0) - (n.item?.inUseQuantity ?? 0) - (n.item?.lostQuantity ?? 0)),
      }))}
    />
  );
}
