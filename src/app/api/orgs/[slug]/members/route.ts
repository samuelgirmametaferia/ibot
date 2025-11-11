import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { getUserRanks, ranksFromRoles, highestRankPriority } from '@/lib/rbac';

const bodySchema = z.object({
  userId: z.string().min(1),
});

export async function DELETE(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { slug } = await context.params;
  const json = await req.json().catch(() => null);
  const data = bodySchema.safeParse(json);
  if (!data.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const targetUserId = data.data.userId;

  const organization = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const [viewerMemberships, viewerRanks] = await Promise.all([
    prisma.organizationMembership.findMany({ where: { organizationId: organization.id, userId: sessionUser.id }, select: { role: true } }),
    getUserRanks(sessionUser.id),
  ]);

  const canManageMembers = viewerRanks.some((rank) => rank.key === 'GLOBAL_ADMIN')
    || viewerMemberships.some(({ role }: { role: string }) => role === 'ORGANIZATION_ADMIN' || role === 'MANAGER');

  const isSelf = sessionUser.id === targetUserId;
  if (!isSelf && !canManageMembers) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
  }

  const targetMemberships = await prisma.organizationMembership.findMany({ where: { organizationId: organization.id, userId: targetUserId }, select: { role: true } });
  if (targetMemberships.length === 0) {
    return NextResponse.json({ error: 'Member not found in this organization' }, { status: 404 });
  }

  const targetGlobalRoles = await prisma.globalRoleAssignment.findMany({ where: { userId: targetUserId }, select: { role: true } });
  const targetRanks = ranksFromRoles(
  targetGlobalRoles.map((entry: { role: string }) => entry.role),
  targetMemberships.map((entry: { role: string }) => entry.role),
  );

  const viewerHighestPriority = highestRankPriority(viewerRanks);
  const targetHighestPriority = highestRankPriority(targetRanks);
  if (!isSelf && targetHighestPriority < viewerHighestPriority) {
    return NextResponse.json({ error: 'Cannot remove a higher-ranked member' }, { status: 403 });
  }

  await prisma.organizationMembership.deleteMany({ where: { organizationId: organization.id, userId: targetUserId } });

  return NextResponse.json({ success: true });
}

// List members of an organization (id, name, email, role)
export async function GET(_req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  const { slug } = await context.params;

  const organization = await prisma.organization.findUnique({ where: { slug }, select: { id: true, visibility: true } });
  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  // Allow any signed-in user who has access to the org to view members (for suggesting participants)
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const memberships = await prisma.organizationMembership.findMany({
    where: { organizationId: organization.id },
    select: {
      role: true,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { role: 'asc' },
  });

  const members = memberships
    .map((m: any) => ({ id: m.user?.id ?? '', name: m.user?.name ?? null, email: m.user?.email ?? null, role: m.role }))
    .filter((m: any) => m.id && m.email);

  return NextResponse.json({ members });
}
