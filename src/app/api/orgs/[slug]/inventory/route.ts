import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';

const editableRoles = new Set<Role>(['ORGANIZATION_ADMIN', 'MANAGER', 'HOLDER']);

const baseSchema = z
  .object({
    name: z.string().min(1).max(160),
    description: z.string().max(800).nullish(),
  // Allow either external URLs or data URLs; keep it optional
  imageUrl: z.string().min(1).max(2_000_000).nullish(),
    unit: z.string().max(32).nullish(),
    location: z.string().max(160).nullish(),
    sku: z.string().max(80).nullish(),
    physicalQuantity: z.number().int().min(0),
    inUseQuantity: z.number().int().min(0),
    lostQuantity: z.number().int().min(0),
  })
  .superRefine((data, ctx) => {
    if (data.inUseQuantity + data.lostQuantity > data.physicalQuantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'In use + lost cannot exceed physical quantity.',
        path: ['inUseQuantity'],
      });
    }
  });

const createSchema = baseSchema;
const updateSchema = baseSchema.safeExtend({ id: z.string().min(1) });
const deleteSchema = z.object({ id: z.string().min(1) });

type ResourceItemRecord = {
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
  organizationId: string;
  createdAt: Date;
  updatedAt: Date;
};

type InventoryItemResponse = {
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

type ExtendedResourceItemCreateInput = {
  name: string;
  description: string | null;
  imageUrl?: string | null;
  unit: string | null;
  location: string | null;
  sku: string | null;
  physicalQuantity: number;
  inUseQuantity: number;
  lostQuantity: number;
  quantity: number;
  organizationId: string;
};

type ExtendedResourceItemUpdateInput = {
  name: string;
  description: string | null;
  imageUrl?: string | null;
  unit: string | null;
  location: string | null;
  sku: string | null;
  physicalQuantity: number;
  inUseQuantity: number;
  lostQuantity: number;
  quantity: number;
};

function computeAvailable(physical: number, inUse: number, lost: number) {
  return Math.max(physical - inUse - lost, 0);
}

function normalizeNullable(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function isMissingImageColumnError(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string };
  return err.code === 'P2022' && err.message?.includes('`imageUrl`');
}

async function ensureResourceItemImageColumnExists() {
  try {
    const columns = (await prisma.$queryRawUnsafe(
      'PRAGMA table_info("ResourceItem")',
    )) as Array<{ name?: string }>;
    const hasImageUrl = Array.isArray(columns)
      ? columns.some((col) => col?.name === 'imageUrl')
      : false;
    if (!hasImageUrl) {
      await prisma.$executeRawUnsafe('ALTER TABLE "ResourceItem" ADD COLUMN "imageUrl" TEXT');
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[inventory] Unable to ensure ResourceItem.imageUrl column exists:', err);
  }
}

function serializeItem(item: ResourceItemRecord): InventoryItemResponse {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    imageUrl: item.imageUrl ?? null,
    quantity: item.quantity,
    physicalQuantity: item.physicalQuantity,
    inUseQuantity: item.inUseQuantity,
    lostQuantity: item.lostQuantity,
    unit: item.unit,
    location: item.location,
    sku: item.sku,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

async function requireInventoryManager(sessionUser: SessionUser | undefined, slug: string) {
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true },
  });

  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const [membershipRoles, globalAdmin] = await Promise.all([
    prisma.organizationMembership.findMany({
      where: { organizationId: organization.id, userId: sessionUser.id },
      select: { role: true },
    }),
    prisma.globalRoleAssignment.findFirst({
      where: { userId: sessionUser.id, role: 'GLOBAL_ADMIN' },
      select: { id: true },
    }),
  ]);

  const canManage = Boolean(
    globalAdmin ||
      membershipRoles.some(({ role }: { role: Role }) => editableRoles.has(role)),
  );

  if (!canManage) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
  }

  return { organizationId: organization.id };
}

export async function POST(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;

  const { slug } = await context.params;

  const permissionResult = await requireInventoryManager(sessionUser, slug);
  if (permissionResult instanceof NextResponse) return permissionResult;

  const payload = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { physicalQuantity, inUseQuantity, lostQuantity } = parsed.data;
  const trimmedName = parsed.data.name.trim();
  if (!trimmedName) {
    return NextResponse.json({ error: 'Name is required.' }, { status: 400 });
  }
  const createData = {
    organizationId: permissionResult.organizationId,
    name: trimmedName,
    description: normalizeNullable(parsed.data.description),
    imageUrl: normalizeNullable(parsed.data.imageUrl),
    unit: normalizeNullable(parsed.data.unit),
    location: normalizeNullable(parsed.data.location),
    sku: normalizeNullable(parsed.data.sku),
    physicalQuantity,
    inUseQuantity,
    lostQuantity,
    quantity: computeAvailable(physicalQuantity, inUseQuantity, lostQuantity),
  } satisfies Record<string, unknown>;

  let item: ResourceItemRecord;
  try {
    item = (await prisma.resourceItem.create({
      data: createData as unknown as ExtendedResourceItemCreateInput,
    })) as unknown as ResourceItemRecord;
  } catch (e) {
    if (!isMissingImageColumnError(e)) throw e;
    await ensureResourceItemImageColumnExists();
    item = (await prisma.resourceItem.create({
      data: createData as unknown as ExtendedResourceItemCreateInput,
    })) as unknown as ResourceItemRecord;
  }

  return NextResponse.json({ item: serializeItem(item) }, { status: 201 });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;

  const { slug } = await context.params;

  const permissionResult = await requireInventoryManager(sessionUser, slug);
  if (permissionResult instanceof NextResponse) return permissionResult;

  const payload = await req.json().catch(() => null);
  const parsed = updateSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { id, physicalQuantity, inUseQuantity, lostQuantity } = parsed.data;
  const trimmedName = parsed.data.name.trim();
  if (!trimmedName) {
    return NextResponse.json({ error: 'Name is required.' }, { status: 400 });
  }

  const existing = await prisma.resourceItem.findFirst({
    where: { id, organizationId: permissionResult.organizationId },
    select: { id: true },
  });

  if (!existing) {
    return NextResponse.json({ error: 'Item not found' }, { status: 404 });
  }

  const updateData = {
    name: trimmedName,
    description: normalizeNullable(parsed.data.description),
    imageUrl: normalizeNullable(parsed.data.imageUrl),
    unit: normalizeNullable(parsed.data.unit),
    location: normalizeNullable(parsed.data.location),
    sku: normalizeNullable(parsed.data.sku),
    physicalQuantity,
    inUseQuantity,
    lostQuantity,
    quantity: computeAvailable(physicalQuantity, inUseQuantity, lostQuantity),
  } satisfies Record<string, unknown>;

  let item: ResourceItemRecord;
  try {
    item = (await prisma.resourceItem.update({
      where: { id },
      data: updateData as unknown as ExtendedResourceItemUpdateInput,
    })) as unknown as ResourceItemRecord;
  } catch (e) {
    if (!isMissingImageColumnError(e)) throw e;
    await ensureResourceItemImageColumnExists();
    item = (await prisma.resourceItem.update({
      where: { id },
      data: updateData as unknown as ExtendedResourceItemUpdateInput,
    })) as unknown as ResourceItemRecord;
  }

  return NextResponse.json({ item: serializeItem(item) });
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;

  const { slug } = await context.params;

  const permissionResult = await requireInventoryManager(sessionUser, slug);
  if (permissionResult instanceof NextResponse) return permissionResult;

  const payload = await req.json().catch(() => null);
  const parsed = deleteSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const existing = await prisma.resourceItem.findFirst({
    where: { id: parsed.data.id, organizationId: permissionResult.organizationId },
    select: { id: true },
  });

  if (!existing) {
    return NextResponse.json({ error: 'Item not found' }, { status: 404 });
  }

  await prisma.resourceItem.delete({ where: { id: parsed.data.id } });

  return NextResponse.json({ success: true });
}
