import { notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';
import RequestsClient from './requests-client';

export default async function RequestsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, name: true, visibility: true },
  });

  if (!organization) {
    return notFound();
  }

  const session = await getServerSession(authOptions);
  const user = session?.user as SessionUser | undefined;
  const userId = user?.id ?? null;

  const hasAccess = await userHasOrganizationAccess(organization.id, organization.visibility, userId);
  if (!hasAccess) {
    return notFound();
  }

  const permissions = await getOrgViewerPermissions(organization.id, userId);
  if (!permissions.canViewRequests) {
    return notFound();
  }

  const requests = await prisma.resourceRequest.findMany({
    where: { organizationId: organization.id },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      resourceName: true,
      quantity: true,
      unit: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      toEmail: true,
      project: { select: { id: true, name: true } },
      requestedBy: { select: { id: true, name: true, email: true } },
      holder: { select: { id: true, name: true, email: true } },
    },
  });

  const holderMemberships = await prisma.organizationMembership.findMany({
    where: {
      organizationId: organization.id,
  role: { in: ['HOLDER', 'MANAGER', 'ORGANIZATION_ADMIN'] },
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  });

  const assignableMap = new Map<string, { id: string; name: string | null; email: string | null }>();
  holderMemberships.forEach((entry: any) => {
    if (entry.user) {
      assignableMap.set(entry.user.id, {
        id: entry.user.id,
        name: entry.user.name,
        email: entry.user.email,
      });
    }
  });

  const serializedRequests = requests.map((request: any) => ({
    id: request.id,
    resourceName: request.resourceName,
    quantity: request.quantity,
    unit: request.unit,
    status: request.status,
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
    toEmail: request.toEmail,
    project: request.project
      ? {
          id: request.project.id,
          name: request.project.name,
        }
      : null,
    requestedBy: request.requestedBy
      ? {
          id: request.requestedBy.id,
          name: request.requestedBy.name,
          email: request.requestedBy.email,
        }
      : null,
    holder: request.holder
      ? {
          id: request.holder.id,
          name: request.holder.name,
          email: request.holder.email,
        }
      : null,
  }));

  return (
    <RequestsClient
      organizationId={organization.id}
      slug={slug}
      organizationName={organization.name}
      requests={serializedRequests}
      assignableHolders={Array.from(assignableMap.values())}
      canManageRequests={permissions.canManageRequests}
      currentUserId={userId}
    />
  );
}
