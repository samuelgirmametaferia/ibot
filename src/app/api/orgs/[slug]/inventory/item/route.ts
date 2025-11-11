import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const session = await getServerSession(authOptions);
    const user = session?.user as SessionUser | undefined;
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const org = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
    if (!org) return NextResponse.json({ error: 'Organization not found' }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const id = (searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

    // No select: return full record to avoid select validation issues if client types are stale
    const item = (await prisma.resourceItem.findFirst({
      where: { id, organizationId: org.id },
    })) as any;

    if (!item) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const payload = {
      id: item.id,
      name: item.name,
      description: item.description ?? null,
      unit: item.unit ?? null,
      location: item.location ?? null,
      sku: item.sku ?? null,
      imageUrl: item.imageUrl ?? null,
      quantity: item.quantity ?? 0,
      physicalQuantity: item.physicalQuantity ?? 0,
      inUseQuantity: item.inUseQuantity ?? 0,
      lostQuantity: item.lostQuantity ?? 0,
      createdAt: (item.createdAt instanceof Date ? item.createdAt : new Date(item.createdAt)).toISOString(),
      updatedAt: (item.updatedAt instanceof Date ? item.updatedAt : new Date(item.updatedAt)).toISOString(),
    };

    return NextResponse.json({ item: payload });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to fetch item' }, { status: 500 });
  }
}
