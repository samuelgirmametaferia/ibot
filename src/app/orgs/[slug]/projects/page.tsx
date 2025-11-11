import { notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';
import ProjectsClient from './projects-client';

export default async function ProjectsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const org = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, name: true, visibility: true },
  });
  if (!org) return notFound();

  const session = await getServerSession(authOptions);
  const user = session?.user as SessionUser | undefined;
  const userId = user?.id ?? null;

  const hasAccess = await userHasOrganizationAccess(org.id, org.visibility, userId);
  if (!hasAccess) return notFound();

  const permissions = await getOrgViewerPermissions(org.id, userId);

  const projects = await prisma.project.findMany({
    where: { organizationId: org.id },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      description: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      createdBy: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      requirements: {
        select: {
          id: true,
          name: true,
          quantity: true,
          unit: true,
          status: true,
        },
      },
    },
  });

  const serializedProjects = projects.map((project) => ({
    id: project.id,
    name: project.name,
    description: project.description,
    status: project.status,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
    createdBy: project.createdBy
      ? {
          id: project.createdBy.id,
          name: project.createdBy.name,
          email: project.createdBy.email,
        }
      : null,
    requirements: project.requirements.map((req) => ({
      id: req.id,
      name: req.name,
      quantity: req.quantity,
      unit: req.unit,
      status: req.status,
    })),
  }));

  return (
    <ProjectsClient
      slug={slug}
      organizationName={org.name}
      projects={serializedProjects}
      canManageProjects={permissions.canManageProjects}
      canSubmitProjects={permissions.canSubmitProjects}
    />
  );
}