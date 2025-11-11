import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions, canEditProject } from '@/server/orgPermissions';

const updateDetailsSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(800).optional(),
  updateText: z.string().min(1).max(1000).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string }> }) {
  const { slug, projectId } = await params;
  const session = await getServerSession(authOptions);
  const user = session?.user as SessionUser | undefined;
  if (!user?.id) {
    return NextResponse.json({ error: 'You must be signed in.' }, { status: 401 });
  }

  const org = await prisma.organization.findUnique({ where: { slug }, select: { id: true, visibility: true } });
  if (!org) return NextResponse.json({ error: 'Organization not found.' }, { status: 404 });

  const hasAccess = await userHasOrganizationAccess(org.id, org.visibility, user.id);
  if (!hasAccess) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const json = await req.json().catch(() => null);
  const parsed = updateDetailsSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 422 });
  const body = parsed.data;

  const perms = await getOrgViewerPermissions(org.id, user.id);
  const allowed = perms.canManageProjects || (await canEditProject(org.id, user.id, projectId));
  if (!allowed) return NextResponse.json({ error: 'Insufficient permissions to edit this project.' }, { status: 403 });

  // If updateText provided, append to updates JSON array
  if (typeof body.updateText === 'string' && body.updateText.trim().length > 0) {
    const current = await prisma.project.findUnique({ where: { id: projectId }, select: { updates: true } });
    const prev = Array.isArray(current?.updates) ? current?.updates : [];
    const next = [...prev, body.updateText.trim()].slice(-200); // cap at 200 to avoid unbounded growth
    await prisma.project.update({ where: { id: projectId }, data: { updates: next } });
  }

  const updated = await prisma.project.update({
    where: { id: projectId },
    data: {
      ...(typeof body.name === 'string' ? { name: body.name } : {}),
      ...(typeof body.description === 'string' ? { description: body.description } : {}),
    },
    select: {
      id: true,
      name: true,
      description: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      createdBy: { select: { id: true, name: true, email: true } },
      requirements: { select: { id: true, name: true, quantity: true, unit: true, status: true } },
      updates: true,
    },
  });

  return NextResponse.json({ project: {
    id: updated.id,
    name: updated.name,
    description: updated.description,
    status: updated.status,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
    createdBy: updated.createdBy ? { id: updated.createdBy.id, name: updated.createdBy.name, email: updated.createdBy.email } : null,
  requirements: updated.requirements.map((r: any) => ({ id: r.id, name: r.name, quantity: r.quantity, unit: r.unit, status: r.status })),
  updates: Array.isArray(updated.updates) ? updated.updates : [],
  } });
}
