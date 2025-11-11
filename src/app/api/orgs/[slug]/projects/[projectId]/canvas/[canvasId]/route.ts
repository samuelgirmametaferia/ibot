import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { userHasOrganizationAccess } from '@/server/orgAccess';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string; canvasId: string }> }) {
  const { slug, projectId, canvasId } = await params;
  const org = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
  if (!org) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const project = await prisma.project.findFirst({ where: { id: projectId, organizationId: org.id }, select: { id: true } });
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const canvas = await prisma.projectCanvas.findFirst({ where: { id: canvasId, projectId: project.id }, select: { id: true } });
  if (!canvas) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const [nodes, edges] = await Promise.all([
    prisma.canvasNode.findMany({
      where: { canvasId: canvas.id },
      orderBy: [{ zIndex: 'asc' }],
      select: { id: true, type: true, x: true, y: true, width: true, height: true, zIndex: true, data: true },
    }),
    prisma.canvasEdge.findMany({
      where: { canvasId: canvas.id },
      select: { id: true, sourceNodeId: true, targetNodeId: true, label: true },
    }),
  ]);

  return NextResponse.json({ nodes, edges });
}

const nodeSchema = z.object({
  type: z.enum(['TEXT', 'IMAGE', 'NOTE']),
  x: z.number(),
  y: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  zIndex: z.number().optional(),
  data: z.record(z.string(), z.any()).default({}),
});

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
  if (!json) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  const parsed = nodeSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid node' }, { status: 422 });

  const node = await prisma.canvasNode.create({
    data: { canvasId: canvas.id, ...parsed.data, data: parsed.data.data as unknown as object },
    select: { id: true, type: true, x: true, y: true, width: true, height: true, zIndex: true, data: true },
  });

  return NextResponse.json({ node }, { status: 201 });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string; canvasId: string }> }) {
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

  // Expect { nodes: Array<{id, x, y, width?, height?, zIndex?, data?}>, edges?: Array<{id?, sourceNodeId, targetNodeId, label?}>, delete?: { nodes?: string[], edges?: string[] } }
  const json = await req.json().catch(() => null);
  if (!json || typeof json !== 'object') return NextResponse.json({ error: 'Invalid body' }, { status: 400 });

  const nodes: any[] = Array.isArray((json as any).nodes) ? (json as any).nodes : [];
  const edges: any[] = Array.isArray((json as any).edges) ? (json as any).edges : [];
  const del = (json as any).delete ?? {};
  const delNodes: string[] = Array.isArray(del.nodes) ? del.nodes : [];
  const delEdges: string[] = Array.isArray(del.edges) ? del.edges : [];

  await prisma.$transaction(async (tx: typeof prisma) => {
    // Deletions first
    if (delNodes.length > 0) {
      await tx.canvasNode.deleteMany({ where: { id: { in: delNodes }, canvasId: canvas.id } });
    }
    if (delEdges.length > 0) {
      await tx.canvasEdge.deleteMany({ where: { id: { in: delEdges }, canvasId: canvas.id } });
    }

    // Updates/creates
    for (const n of nodes) {
      if (!n?.id) continue;
      await tx.canvasNode.update({
        where: { id: n.id },
        data: {
          x: typeof n.x === 'number' ? n.x : undefined,
          y: typeof n.y === 'number' ? n.y : undefined,
          width: typeof n.width === 'number' ? n.width : undefined,
          height: typeof n.height === 'number' ? n.height : undefined,
          zIndex: typeof n.zIndex === 'number' ? n.zIndex : undefined,
          data: typeof n.data === 'object' && n.data ? (n.data as unknown as object) : undefined,
        },
      });
    }
    for (const e of edges) {
      if (e?.id) {
        await tx.canvasEdge.update({ where: { id: e.id }, data: { label: e.label } });
      } else if (e?.sourceNodeId && e?.targetNodeId) {
        await tx.canvasEdge.create({ data: { canvasId: canvas.id, sourceNodeId: e.sourceNodeId, targetNodeId: e.targetNodeId, label: e.label } });
      }
    }
  });

  // Best-effort snapshot after patch
  try {
    const [allNodes, allEdges, latest] = await Promise.all([
      prisma.canvasNode.findMany({ where: { canvasId: canvas.id }, select: { type: true, x: true, y: true, zIndex: true, data: true, width: true, height: true } }),
      prisma.canvasEdge.findMany({ where: { canvasId: canvas.id }, select: { sourceNodeId: true, targetNodeId: true, label: true } }),
      prisma.canvasSnapshot.findFirst({ where: { canvasId: canvas.id }, orderBy: { version: 'desc' }, select: { version: true } }),
    ]);
    const nextVersion = (latest?.version ?? 0) + 1;
    await prisma.canvasSnapshot.create({ data: { canvasId: canvas.id, version: nextVersion, state: { nodes: allNodes, edges: allEdges } as unknown as object } });
  } catch {}

  return NextResponse.json({ ok: true });
}
