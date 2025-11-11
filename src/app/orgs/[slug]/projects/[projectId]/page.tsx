import { getServerSession } from 'next-auth';
import { notFound } from 'next/navigation';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';
import { getOrgViewerPermissions } from '@/server/orgPermissions';
import ProjectDetailClient from './project-detail-client';

export default async function ProjectPage({ params }: { params: Promise<{ slug: string; projectId: string }> }) {
  const { slug, projectId } = await params;

  const session = await getServerSession(authOptions);
  const user = session?.user as SessionUser | undefined;

  const org = await prisma.organization.findUnique({ where: { slug }, select: { id: true, name: true } });
  if (!org) return notFound();

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      description: true,
      longDescription: true,
      posterUrl: true,
      milanoteUrl: true,
      ideas: true,
      updates: true,
      participants: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      createdBy: { select: { id: true, name: true, email: true } },
      requirements: {
        select: {
          id: true,
          name: true,
          quantity: true,
          unit: true,
          status: true,
          itemId: true,
          item: {
            select: {
              id: true,
              name: true,
              quantity: true,
              physicalQuantity: true,
              inUseQuantity: true,
              lostQuantity: true,
              unit: true,
              location: true,
            },
          },
        },
      },
      organizationId: true,
    },
  });

  if (!project || project.organizationId !== org.id) return notFound();

  const perms = await getOrgViewerPermissions(org.id, user?.id);

  const projectProps = {
    id: project.id,
    name: project.name,
    description: project.description,
    longDescription: project.longDescription ?? null,
    posterUrl: project.posterUrl ?? null,
    milanoteUrl: project.milanoteUrl ?? null,
    ideas: Array.isArray(project.ideas) ? (project.ideas as unknown as string[]) : [],
    updates: Array.isArray(project.updates) ? (project.updates as unknown as string[]) : [],
    participants: Array.isArray(project.participants) ? (project.participants as unknown as string[]) : [],
    status: project.status as any,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
    createdBy: project.createdBy ? { id: project.createdBy.id, name: project.createdBy.name, email: project.createdBy.email } : null,
    requirements: project.requirements.map((r: any) => {
      const available = Math.max(0, (r.item?.physicalQuantity ?? 0) - (r.item?.inUseQuantity ?? 0) - (r.item?.lostQuantity ?? 0));
      return {
        id: r.id,
        name: r.name,
        quantity: r.quantity,
        unit: r.unit as string | null,
        status: r.status as string,
        itemId: r.itemId ?? undefined,
        item: r.item
          ? {
              id: r.item.id,
              name: r.item.name,
              available,
              unit: r.item.unit as string | null,
              location: r.item.location as string | null,
              imageUrl: (r.item as any)?.imageUrl ?? null,
            }
          : undefined,
      };
    }),
  };

  return (
    <div className="space-y-6">
      <ProjectDetailClient
        slug={slug}
        orgName={org.name}
        project={projectProps}
        canManageProjects={perms.canManageProjects}
        canSubmitProjects={perms.canSubmitProjects}
      />
    </div>
  );
}
