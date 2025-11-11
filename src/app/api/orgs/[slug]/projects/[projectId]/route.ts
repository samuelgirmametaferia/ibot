import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
type ProjectStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED';
type RequestStatus = 'PENDING' | 'SENT' | 'APPROVED' | 'REJECTED' | 'FULFILLED' | 'CANCELLED';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';

const updateSchema = z.object({
  status: z.enum(['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'IN_PROGRESS', 'COMPLETED', 'ARCHIVED']),
  // Only used when approving: ISO string date, optional
  deadlineAt: z.string().datetime().optional(),
  // Optional reminder interval in days (1-30)
  reminderIntervalDays: z.number().int().min(1).max(30).optional(),
});

type Requirement = 'manage' | 'submit';

const TRANSITION_RULES: Record<ProjectStatus, Partial<Record<ProjectStatus, Requirement>>> = {
  DRAFT: {
    PENDING: 'submit',
    ARCHIVED: 'manage',
  },
  PENDING: {
    APPROVED: 'manage',
    REJECTED: 'manage',
    DRAFT: 'manage',
  },
  APPROVED: {
    IN_PROGRESS: 'manage',
    ARCHIVED: 'manage',
  },
  IN_PROGRESS: {
    APPROVED: 'manage',
    COMPLETED: 'manage',
    ARCHIVED: 'manage',
  },
  COMPLETED: {
    IN_PROGRESS: 'manage',
    ARCHIVED: 'manage',
  },
  REJECTED: {
    DRAFT: 'manage',
    ARCHIVED: 'manage',
  },
  ARCHIVED: {
    DRAFT: 'manage',
  },
};

function serialize(project: Awaited<ReturnType<typeof fetchProject>>) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    deadlineAt: project.deadlineAt ? project.deadlineAt.toISOString() : null,
    nextReminderAt: project.nextReminderAt ? project.nextReminderAt.toISOString() : null,
    reminderIntervalDays: project.reminderIntervalDays ?? null,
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
  requirements: project.requirements.map((req: any) => ({
      id: req.id,
      name: req.name,
      quantity: req.quantity,
      unit: req.unit,
      status: req.status,
    })),
  };
}

async function fetchProject(projectId: string) {
  try {
    return await prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        deadlineAt: true,
        nextReminderAt: true,
        reminderIntervalDays: true,
        createdAt: true,
        updatedAt: true,
        organizationId: true,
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
  } catch (e) {
    // Fallback if fields aren't available on this client/DB yet
    const base = await prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        organizationId: true,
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
    return {
      ...base,
      deadlineAt: null as Date | null,
      nextReminderAt: null as Date | null,
      reminderIntervalDays: null as number | null,
    } as typeof base & { deadlineAt: Date | null; nextReminderAt: Date | null; reminderIntervalDays: number | null };
  }
}

export async function PATCH(
  req: NextRequest,
  {
    params,
  }: {
    params: Promise<{ slug: string; projectId: string }>;
  },
) {
  try {
    const { slug, projectId } = await params;
    const session = await getServerSession(authOptions);
    const user = session?.user as SessionUser | undefined;
    if (!user?.id) {
      return NextResponse.json({ error: 'You must be signed in.' }, { status: 401 });
    }

    const org = await prisma.organization.findUnique({
      where: { slug },
      select: { id: true, visibility: true },
    });
    if (!org) {
      return NextResponse.json({ error: 'Organization not found.' }, { status: 404 });
    }

    const hasAccess = await userHasOrganizationAccess(org.id, org.visibility, user.id);
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied.' }, { status: 403 });
    }

    const json = await req.json().catch(() => ({}));
    const data = updateSchema.parse(json);

    const project = await fetchProject(projectId);
    if (project.organizationId !== org.id) {
      return NextResponse.json({ error: 'Project not found in this organization.' }, { status: 404 });
    }

    if (project.status === data.status) {
      return NextResponse.json({ error: 'Project already has this status.' }, { status: 400 });
    }

  const requirement = TRANSITION_RULES[project.status as ProjectStatus]?.[data.status as ProjectStatus];
    if (!requirement) {
      return NextResponse.json({ error: 'Invalid status transition.' }, { status: 400 });
    }

    const permissions = await getOrgViewerPermissions(org.id, user.id);
    if (requirement === 'manage' && !permissions.canManageProjects) {
      return NextResponse.json({ error: 'You are not allowed to perform this action.' }, { status: 403 });
    }
    if (requirement === 'submit' && !permissions.canSubmitProjects) {
      return NextResponse.json({ error: 'You are not allowed to submit projects.' }, { status: 403 });
    }

    // Helper: ensure new columns exist (for SQLite, avoid migration flake)
    async function ensureProjectReminderColumns() {
      try {
        const cols = (await prisma.$queryRawUnsafe('PRAGMA table_info("Project")')) as Array<{ name?: string }>;
        const names = new Set(cols.map((c) => c?.name));
        if (!names.has('deadlineAt')) await prisma.$executeRawUnsafe('ALTER TABLE "Project" ADD COLUMN "deadlineAt" DATETIME');
        if (!names.has('nextReminderAt')) await prisma.$executeRawUnsafe('ALTER TABLE "Project" ADD COLUMN "nextReminderAt" DATETIME');
        if (!names.has('reminderIntervalDays')) await prisma.$executeRawUnsafe('ALTER TABLE "Project" ADD COLUMN "reminderIntervalDays" INTEGER');
      } catch (err) {
        console.warn('[projects] ensureProjectReminderColumns failed:', err);
      }
    }

    let updated = project as any;
    if (data.status !== project.status || data.status === 'APPROVED') {
      await ensureProjectReminderColumns();
      updated = await prisma.project.update({
        where: { id: projectId },
        data: {
          status: data.status,
          ...(data.status === 'APPROVED'
            ? {
                deadlineAt: data.deadlineAt ? new Date(data.deadlineAt) : null,
                reminderIntervalDays: data.reminderIntervalDays ?? 7,
                nextReminderAt: new Date(Date.now() + ((data.reminderIntervalDays ?? 7) * 24 * 60 * 60 * 1000)),
              }
            : {}),
        },
      });
    }

    // If project was approved, allocate available inventory and notify holders for unavailable items
    if (data.status === 'APPROVED') {
      try {
        const requirements = await prisma.projectResource.findMany({
          where: { projectId },
          select: {
            id: true,
            name: true,
            quantity: true,
            unit: true,
            itemId: true,
            item: {
              select: {
                name: true,
                physicalQuantity: true,
                inUseQuantity: true,
                lostQuantity: true,
                imageUrl: true,
              },
            },
          },
        });

        // Allocate where possible (item linked and sufficient availability)
        const allocatable = requirements.filter((req: any) => {
          if (!req.itemId || !req.item) return false;
          const physical = req.item?.physicalQuantity ?? 0;
          const inUse = req.item?.inUseQuantity ?? 0;
          const lost = req.item?.lostQuantity ?? 0;
          const available = Math.max(0, physical - inUse - lost);
          return available >= req.quantity;
        });

        if (allocatable.length > 0) {
          await prisma.$transaction(async (tx: typeof prisma) => {
            for (const req of allocatable as any[]) {
              await tx.resourceItem.update({
                where: { id: req.itemId! },
                data: { inUseQuantity: { increment: req.quantity } },
              });
              await tx.projectResource.update({ where: { id: req.id }, data: { status: 'ALLOCATED' } });
            }
          });
        }

        const insufficient = requirements.filter((req: any) => {
          const physical = req.item?.physicalQuantity ?? 0;
          const inUse = req.item?.inUseQuantity ?? 0;
          const lost = req.item?.lostQuantity ?? 0;
          const available = Math.max(0, physical - inUse - lost);
          return available < req.quantity;
        });

        if (insufficient.length > 0) {
          // Create tracking requests (unassigned to a holder initially)
          await Promise.all(
            insufficient.map((req: any) =>
              prisma.resourceRequest.create({
                data: {
                  organizationId: org.id,
                  projectId,
                  resourceName: req.name,
                  quantity: req.quantity,
                  unit: req.unit,
                  status: 'PENDING',
                  requestedById: user.id,
                },
              }),
            ),
          );

          // Email all holders in the organization
          const holderMemberships = await prisma.organizationMembership.findMany({
            where: { organizationId: org.id, role: 'HOLDER' },
            select: { user: { select: { email: true, name: true } } },
          });
          const toEmails = holderMemberships.map((m: any) => m.user?.email).filter((e: any): e is string => !!e);

          if (toEmails.length > 0) {
            const { sendResourceRequestMail } = await import('@/server/mailer');
            const orgName = (await prisma.organization.findUnique({ where: { id: org.id }, select: { name: true } }))?.name ?? 'Your organization';
            const subject = `[I-Bot] Items needed for approved project: ${updated.name}`;
            const lines = insufficient
              .map((r: any) => `• ${r.name} — ${r.quantity}${r.unit ? ` ${r.unit}` : ''} (not currently available)`) 
              .join('\n');
            const text = `Project "${updated.name}" was approved in ${orgName}.\n\nThe following items are needed but not currently available:\n\n${lines}\n\nPlease review inventory or fulfill these needs.`;
            await Promise.all(toEmails.map((to: string) => sendResourceRequestMail(to, subject, text)));
          }
        }
      } catch (notifyErr) {
        console.error('Auto-holder notify failed:', notifyErr);
      }

      // Initial reminder email to participants (if emails are present)
      try {
        const orgName = (await prisma.organization.findUnique({ where: { id: org.id }, select: { name: true } }))?.name ?? 'Your organization';
        const participants = Array.isArray(project.participants) ? project.participants : [];
        const emailRegex = /.+@.+/;
        const emails = participants.filter((p: unknown): p is string => typeof p === 'string' && emailRegex.test(p));
        if (emails.length > 0) {
          const { sendProjectReminderMail } = await import('@/server/mailer');
          const deadlineText = updated.deadlineAt ? new Date(updated.deadlineAt).toDateString() : undefined;
          const link = `/orgs/${slug}/projects/${projectId}`;
          await Promise.all(
            emails.map((to: string) =>
              sendProjectReminderMail(to, {
                orgName,
                projectName: updated.name,
                deadlineAt: updated.deadlineAt ? new Date(updated.deadlineAt) : undefined,
                link,
                message: 'Your project was accepted. Please add an initial progress update.'
              }),
            ),
          );
        }
      } catch (e) {
        console.error('Participant notify failed:', e);
      }
    }

    const fresh = await fetchProject(updated.id);
    return NextResponse.json({ project: serialize(fresh) });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? 'Invalid input' }, { status: 422 });
    }
    return NextResponse.json({ error: 'Unable to update project.' }, { status: 500 });
  }
}
