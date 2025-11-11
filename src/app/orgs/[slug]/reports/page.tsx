import { notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';
import ReportsClient from './reports-client';

export default async function ReportsPage({ params }: { params: Promise<{ slug: string }> }) {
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
  if (!permissions.canViewReports) {
    return notFound();
  }

  const [reports, members] = await Promise.all([
    prisma.report.findMany({
      where: { organizationId: organization.id },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { id: true, email: true, name: true } },
        targetUser: { select: { id: true, email: true, name: true } },
        resolvedBy: { select: { id: true, email: true, name: true } },
      },
    }),
    prisma.organizationMembership.findMany({
      where: { organizationId: organization.id },
      include: {
        user: { select: { id: true, email: true, name: true } },
      },
    }),
  ]);

  const reportTargets = members
    .map((membership) => membership.user)
    .filter((user): user is { id: string; email: string; name: string | null } => Boolean(user?.email))
    .map((user) => ({ id: user.id, email: user.email, name: user.name }));

  const serializedReports = reports.map((report) => ({
    id: report.id,
    title: report.title,
    description: report.description,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
    updatedAt: report.updatedAt.toISOString(),
    resolutionNotes: report.resolutionNotes,
    createdBy: report.createdBy,
    targetUser: report.targetUser,
    resolvedBy: report.resolvedBy,
  }));

  return (
    <ReportsClient
      slug={slug}
      organizationId={organization.id}
      organizationName={organization.name}
      reports={serializedReports}
      targets={reportTargets}
      canManageReports={permissions.canManageReports}
      viewerId={viewerId}
      viewerName={sessionUser?.name ?? null}
      viewerEmail={sessionUser?.email ?? null}
    />
  );
}
