import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const upsertSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(160),
  quantity: z.number().int().min(1),
  unit: z.string().max(32).nullish(),
  itemId: z.string().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string }> }) {
  const { projectId } = await params;
  const requirements = await prisma.projectResource.findMany({
    where: { projectId },
    select: { id: true, name: true, quantity: true, unit: true, status: true, itemId: true },
    orderBy: { name: 'asc' },
  });
  return NextResponse.json({ requirements });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string }> }) {
  try {
    const { projectId, slug } = await params;
    const session = await getServerSession(authOptions);
    const user = session?.user as SessionUser | undefined;
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const payload = await req.json().catch(() => null);
    const parsed = upsertSchema.safeParse(payload);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });

    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, organization: { select: { slug: true, id: true } } } });
    if (!project || project.organization.slug !== slug) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

    const created = await prisma.projectResource.create({
      data: {
        projectId,
        name: parsed.data.name.trim(),
        quantity: parsed.data.quantity,
        unit: parsed.data.unit?.trim() ?? null,
        status: 'REQUIRED',
        ...(parsed.data.itemId ? { itemId: parsed.data.itemId } : {}),
      },
    });

    return NextResponse.json({ requirement: created }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to create requirement' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string }> }) {
  try {
    const { projectId, slug } = await params;
    const session = await getServerSession(authOptions);
    const user = session?.user as SessionUser | undefined;
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const payload = await req.json().catch(() => null);
    const parsed = upsertSchema.extend({ id: z.string().min(1) }).safeParse(payload);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });

    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, organization: { select: { slug: true, id: true } } } });
    if (!project || project.organization.slug !== slug) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

    const updated = await prisma.projectResource.update({
      where: { id: parsed.data.id },
      data: {
        name: parsed.data.name.trim(),
        quantity: parsed.data.quantity,
        unit: parsed.data.unit?.trim() ?? null,
        ...(parsed.data.itemId ? { itemId: parsed.data.itemId } : { itemId: null }),
      },
    });

    return NextResponse.json({ requirement: updated });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to update requirement' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string }> }) {
  try {
    const { projectId, slug } = await params;
    const session = await getServerSession(authOptions);
    const user = session?.user as SessionUser | undefined;
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const payload = await req.json().catch(() => null);
    const id = typeof payload?.id === 'string' ? payload.id : '';
    if (!id) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });

    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, organization: { select: { slug: true, id: true } } } });
    if (!project || project.organization.slug !== slug) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

    await prisma.projectResource.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to delete requirement' }, { status: 500 });
  }
}
