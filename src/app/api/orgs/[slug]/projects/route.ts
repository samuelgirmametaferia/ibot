import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';

const urlRegex = /^(https?:\/\/)[\w.-]+(?:\.[\w\.-]+)+[\w\-\._~:\/?#\[\]@!$&'()*+,;=.]+$/i;
const createSchema = z.object({
  name: z.string().min(1, 'Project name is required').max(120, 'Keep the name under 120 characters'),
  description: z.string().max(800, 'Description too long').optional(),
  longDescription: z.string().max(5000, 'Long description too long').optional(),
  posterUrl: z.string().url('Poster must be a valid URL').optional(),
  milanoteUrl: z
    .string()
    .trim()
    .regex(urlRegex, 'Provide a valid URL')
    .refine((v) => !v || /milanote\.com\//i.test(v), 'Link must be a Milanote URL')
    .optional(),
  ideas: z.array(z.string().min(1)).max(100).optional(),
  updates: z.array(z.string().min(1)).max(200).optional(),
  participants: z.array(z.string().min(1)).max(200).optional(),
  requirements: z
    .array(
      z.object({
        name: z.string().min(1),
        quantity: z.number().int().min(1),
        unit: z.string().max(32).nullish(),
        itemId: z.string().optional(),
      }),
    )
    .max(500)
    .optional(),
});

function serializeProject(project: Awaited<ReturnType<typeof selectProject>>) {
  return {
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
  requirements: project.requirements.map((req: any) => ({
      id: req.id,
      name: req.name,
      quantity: req.quantity,
      unit: req.unit,
      status: req.status,
    })),
  };
}

function selectProject(projectId: string) {
  return prisma.project.findUniqueOrThrow({
    where: { id: projectId },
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
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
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

    const permissions = await getOrgViewerPermissions(org.id, user.id);
    if (!permissions.canSubmitProjects) {
      return NextResponse.json({ error: 'You are not allowed to create projects.' }, { status: 403 });
    }

    const json = await req.json().catch(() => ({}));
    const data = createSchema.parse(json);

    // If a Milanote URL is provided, ensure it is publicly reachable (no auth) and not 404.
    if (data.milanoteUrl) {
      try {
        const head = await fetch(data.milanoteUrl, { method: 'HEAD' });
        if (head.status === 404) {
          return NextResponse.json({ error: 'The Milanote link returned 404 (not found). Please provide a publicly viewable link.' }, { status: 422 });
        }
      } catch {
        // Network error or blocked; fail validation to avoid storing a broken link
        return NextResponse.json({ error: 'Could not verify the Milanote link (HEAD failed). Please check the URL and try again.' }, { status: 422 });
      }
    }

    // Create the project record
    const created = await prisma.project.create({
      data: {
        organizationId: org.id,
        name: data.name.trim(),
        description: data.description?.trim() ?? null,
        longDescription: data.longDescription?.trim() ?? null,
        posterUrl: data.posterUrl?.trim() ?? null,
        milanoteUrl: data.milanoteUrl?.trim() ?? null,
        ideas: Array.isArray(data.ideas)
          ? data.ideas.map((s) => s.trim()).filter(Boolean)
          : undefined,
        participants: Array.isArray(data.participants)
          ? data.participants.map((s) => s.trim()).filter(Boolean)
          : undefined,
        status: 'DRAFT',
        createdById: user.id,
      },
    });

    // Add initial requirements if provided
    if (Array.isArray(data.requirements) && data.requirements.length > 0) {
      try {
        await prisma.projectResource.createMany({
          data: data.requirements.map((r) => ({
            projectId: created.id,
            name: r.name.trim(),
            quantity: r.quantity,
            unit: r.unit ? r.unit.trim() : null,
            status: 'REQUIRED',
            itemId: r.itemId,
          })),
          skipDuplicates: false,
        });
      } catch (e) {
        // If adding requirements fails, proceed but report a safer message in dev
        console.error('Failed to add initial requirements:', e);
      }
    }

    const project = await selectProject(created.id);
    return NextResponse.json({ project: serializeProject(project) }, { status: 201 });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? 'Invalid input' }, { status: 422 });
    }
    const devMessage = process.env.NODE_ENV !== 'production' && error instanceof Error ? `Unable to create project: ${error.message}` : 'Unable to create project.';
    return NextResponse.json({ error: devMessage }, { status: 500 });
  }
}
