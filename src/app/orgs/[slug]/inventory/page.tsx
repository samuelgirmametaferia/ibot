import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import InventoryClient from './inventory-client';

type InventoryItemPayload = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  quantity: number;
  physicalQuantity: number;
  inUseQuantity: number;
  lostQuantity: number;
  unit: string | null;
  location: string | null;
  sku: string | null;
  createdAt: string;
  updatedAt: string;
};

export default async function InventoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, name: true, visibility: true },
  });
  if (!organization) return notFound();

  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  const userId = sessionUser?.id ?? null;

  const hasAccess = await userHasOrganizationAccess(
    organization.id,
    organization.visibility,
    userId,
  );
  if (!hasAccess) return notFound();

  const items = await prisma.resourceItem.findMany({
    where: { organizationId: organization.id },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      description: true,
      quantity: true,
      physicalQuantity: true,
      inUseQuantity: true,
      lostQuantity: true,
      unit: true,
      location: true,
      sku: true,
      createdAt: true,
      updatedAt: true,
      // imageUrl intentionally omitted for compatibility with older DBs
    },
  });

  const [membershipRoles, globalAdmin] = await Promise.all([
    userId
      ? prisma.organizationMembership.findMany({
          where: { organizationId: organization.id, userId },
          select: { role: true },
        })
      : Promise.resolve([]),
    userId
      ? prisma.globalRoleAssignment.findFirst({
          where: { userId, role: 'GLOBAL_ADMIN' },
        })
      : Promise.resolve(null),
  ]);

  const canManageInventory = Boolean(
    globalAdmin ||
      membershipRoles.some(
        ({ role }: { role: Role }) =>
          role === 'ORGANIZATION_ADMIN' || role === 'MANAGER' || role === 'HOLDER',
      ),
  );

  const serializedItems: InventoryItemPayload[] = items.map((item: any) => {
    const enriched = item as unknown as InventoryItemPayload & { createdAt: Date; updatedAt: Date };
    return {
      id: enriched.id,
      name: enriched.name,
      description: enriched.description ?? null,
      imageUrl: (enriched as any).imageUrl ?? null,
      quantity: enriched.quantity,
      physicalQuantity: enriched.physicalQuantity,
      inUseQuantity: enriched.inUseQuantity,
      lostQuantity: enriched.lostQuantity,
      unit: enriched.unit ?? null,
      location: enriched.location ?? null,
      sku: enriched.sku ?? null,
      createdAt: enriched.createdAt.toISOString(),
      updatedAt: enriched.updatedAt.toISOString(),
    } satisfies InventoryItemPayload;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Inventory · {organization.name}</h1>
          <p className="text-sm text-gray-600">
            Track what&apos;s on the shelf, what&apos;s deployed, and what needs replacing.
          </p>
        </div>
        <Link className="text-sm underline" href={`/orgs/${slug}`}>
          Organization overview
        </Link>
      </div>
      <InventoryClient slug={slug} items={serializedItems} canManage={canManageInventory} />
    </div>
  );
}