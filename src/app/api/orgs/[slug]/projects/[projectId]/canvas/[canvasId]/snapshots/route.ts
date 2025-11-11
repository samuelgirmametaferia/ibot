import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { userHasOrganizationAccess } from '@/server/orgAccess';

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string; canvasId: string }> }) {
  const { slug, projectId, canvasId } = await params;
  const session = await getServerSession(authOptions);
  const user = session?.user as SessionUser | undefined;
  const userId = user?.id ?? null;

  const org = await prisma.organization.findUnique({ where: { slug }, select: { id: true, visibility: true } });
  if (!org) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const project = await prisma.project.findFirst({ where: { id: projectId, organizationId: org.id }, select: { id: true } });
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const canvas = await prisma.projectCanvas.findFirst({ where: { id: canvasId, projectId: project.id }, select: { id: true } });
  if (!canvas) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const allowed = await userHasOrganizationAccess(org.id, org.visibility, userId);
  if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const json = await req.json().catch(() => null);
  if (!json || typeof json !== 'object') {
    return NextResponse.json({ error: 'Invalid state' }, { status: 400 });
  }

  const latest = await prisma.canvasSnapshot.findFirst({
    where: { canvasId: canvas.id },
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  const nextVersion = (latest?.version ?? 0) + 1;

  const snapshot = await prisma.canvasSnapshot.create({
    data: {
      canvasId: canvas.id,
      version: nextVersion,
      state: json as unknown as object,
    },
    select: { id: true, version: true, createdAt: true },
  });

  return NextResponse.json({ snapshot }, { status: 201 });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string; canvasId: string }> }) {
  const { slug, projectId, canvasId } = await params;
  const org = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
  if (!org) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const project = await prisma.project.findFirst({ where: { id: projectId, organizationId: org.id }, select: { id: true } });
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const canvas = await prisma.projectCanvas.findFirst({ where: { id: canvasId, projectId: project.id }, select: { id: true } });
  if (!canvas) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const snapshots = await prisma.canvasSnapshot.findMany({
    where: { canvasId: canvas.id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, version: true, createdAt: true },
  });

  return NextResponse.json({ snapshots });
}