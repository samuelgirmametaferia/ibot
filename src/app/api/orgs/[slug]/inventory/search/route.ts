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
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();
    const unit = (searchParams.get('unit') || '').trim();
    const location = (searchParams.get('location') || '').trim();
    const minAvail = Number.parseInt(searchParams.get('minAvailable') || '', 10);
    const maxAvail = Number.parseInt(searchParams.get('maxAvailable') || '', 10);
  const takeParam = searchParams.get('take') || '';
  const wantAll = takeParam.toLowerCase() === 'all';
  const take = wantAll ? 10_000 : Math.min(Math.max(Number.parseInt(takeParam || '20', 10), 1), 1000);
    const cursor = searchParams.get('cursor') || undefined;

    const qLower = q.toLowerCase();
    const unitLower = unit.toLowerCase();
    const locationLower = location.toLowerCase();

    const org = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
    if (!org) return NextResponse.json({ error: 'Organization not found' }, { status: 404 });

    const where: Record<string, unknown> = { organizationId: org.id };
    if (q) {
      (where as any).OR = [
        { name: { contains: q } },
        { description: { contains: q } },
        { sku: { contains: q } },
        { location: { contains: q } },
      ];
    }
    if (unit) (where as any).unit = { equals: unit };
    if (location) (where as any).location = { contains: location };

    const items = await prisma.resourceItem.findMany({
      where: where as any,
      select: {
        id: true,
        name: true,
        description: true,
        unit: true,
        location: true,
        sku: true,
        quantity: true,
        physicalQuantity: true,
        inUseQuantity: true,
        lostQuantity: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { name: 'asc' },
      take: take + 1,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });

    const matchesAvailability = (it: {
      physicalQuantity: number;
      inUseQuantity: number;
      lostQuantity: number;
    }) => {
      const available = Math.max(0, (it.physicalQuantity ?? 0) - (it.inUseQuantity ?? 0) - (it.lostQuantity ?? 0));
      if (!Number.isNaN(minAvail) && minAvail > 0 && available < minAvail) return false;
      if (!Number.isNaN(maxAvail) && maxAvail >= 0 && available > maxAvail) return false;
      return true;
    };

    const matchesFilters = (it: any) => {
      if (!matchesAvailability(it)) return false;
      if (unitLower) {
        const itemUnit = String(it.unit ?? '').toLowerCase();
        if (itemUnit !== unitLower) return false;
      }
      if (locationLower) {
        const itemLocation = String(it.location ?? '').toLowerCase();
        if (!itemLocation.includes(locationLower)) return false;
      }
      if (qLower) {
        const name = String(it.name ?? '').toLowerCase();
        const desc = String(it.description ?? '').toLowerCase();
        const skuVal = String(it.sku ?? '').toLowerCase();
        const locVal = String(it.location ?? '').toLowerCase();
        if (!(name.includes(qLower) || desc.includes(qLower) || skuVal.includes(qLower) || locVal.includes(qLower))) {
          return false;
        }
      }
      return true;
    };

    let filtered = items.filter(matchesFilters);

    // Fallback matching when nothing is found but filters are present:
    // 1) lowercase includes on name/sku/location/description (client-side)
    // 2) if still none, token-based name section match (all tokens contained in name)
    const hasFilters = Boolean(q || unit || location || (!Number.isNaN(minAvail) && minAvail > 0) || (!Number.isNaN(maxAvail) && maxAvail >= 0));
    if (filtered.length === 0 && hasFilters) {
      // Fetch a broader set for client-side filtering
      const allItems = await prisma.resourceItem.findMany({
        where: { organizationId: org.id },
        select: {
          id: true,
          name: true,
          description: true,
          unit: true,
          location: true,
          sku: true,
          quantity: true,
          physicalQuantity: true,
          inUseQuantity: true,
          lostQuantity: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { name: 'asc' },
        take: 10_000,
      });

      let fallback = allItems.filter(matchesFilters);

      if (fallback.length === 0 && qLower) {
        const tokens = qLower.split(/\s+/).filter(Boolean);
        if (tokens.length > 0) {
          fallback = allItems.filter((it: any) => {
            if (!matchesAvailability(it)) return false;
            if (unitLower) {
              const itemUnit = String(it.unit ?? '').toLowerCase();
              if (itemUnit !== unitLower) return false;
            }
            if (locationLower) {
              const itemLocation = String(it.location ?? '').toLowerCase();
              if (!itemLocation.includes(locationLower)) return false;
            }
            const name = String(it.name ?? '').toLowerCase();
            return tokens.every((t) => name.includes(t));
          });
        }
      }

      filtered = fallback;
    }

    const hasMore = filtered.length > take;
    const trimmed = filtered.slice(0, take);
    const nextCursor = hasMore ? trimmed[trimmed.length - 1]?.id : undefined;

    return NextResponse.json({ items: trimmed, nextCursor });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to search inventory' }, { status: 500 });
  }
}
