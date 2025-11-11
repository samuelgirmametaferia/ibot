import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { getOrgViewerPermissions } from '@/server/orgPermissions';
import { ranksFromRoles, highestRankPriority } from '@/lib/rbac';

const createSchema = z.object({
  userId: z.string().min(1),
  reason: z.string().trim().max(500).optional(),
});

const deleteSchema = z.object({
  userId: z.string().min(1),
});

function serialize(ban: {
  id: string;
  reason: string | null;
  createdAt: Date;
  user: { id: string; email: string; name: string | null };
  bannedBy: { id: string; email: string | null; name: string | null } | null;
}) {
  return {
    id: ban.id,
    reason: ban.reason,
    createdAt: ban.createdAt.toISOString(),
    user: ban.user,
    bannedBy: ban.bannedBy,
  };
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { slug } = await params;
  const json = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, name: true },
  });

  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const permissions = await getOrgViewerPermissions(organization.id, sessionUser.id);
  const canBan = permissions.isGlobalAdmin || permissions.membershipRoles.includes('ORGANIZATION_ADMIN');
  if (!canBan) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const targetUserId = parsed.data.userId;
  if (targetUserId === sessionUser.id) {
    return NextResponse.json({ error: 'You cannot ban yourself' }, { status: 400 });
  }

  const [targetUser, existingBan, targetMemberships, targetGlobalRoles] = await Promise.all([
    prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true, email: true, name: true } }),
    prisma.userBan.findFirst({
      where: {
        userId: targetUserId,
        organizationId: organization.id,
        liftedAt: null,
      },
      select: {
        id: true,
        reason: true,
        createdAt: true,
        user: { select: { id: true, email: true, name: true } },
        bannedBy: { select: { id: true, email: true, name: true } },
      },
    }),
    prisma.organizationMembership.findMany({
      where: { organizationId: organization.id, userId: targetUserId },
      select: { role: true },
    }),
    prisma.globalRoleAssignment.findMany({ where: { userId: targetUserId }, select: { role: true } }),
  ]);

  if (!targetUser) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  if (existingBan) {
    return NextResponse.json({ ban: serialize(existingBan) }, { status: 200 });
  }

  const targetGlobalRoleValues = targetGlobalRoles.map((entry: { role: Role }) => entry.role);
  const targetMembershipRoleValues = targetMemberships.map((entry: { role: Role }) => entry.role);
  const targetRanks = ranksFromRoles(targetGlobalRoleValues, targetMembershipRoleValues);
  const targetPriority = highestRankPriority(targetRanks);
  const viewerPriority = permissions.highestPriority;

  if (!permissions.isGlobalAdmin && targetPriority < viewerPriority) {
    return NextResponse.json({ error: 'Cannot ban a higher-ranked member' }, { status: 403 });
  }

  if (!permissions.isGlobalAdmin && targetGlobalRoleValues.includes('GLOBAL_ADMIN')) {
    return NextResponse.json({ error: 'Only global admins can ban another global admin' }, { status: 403 });
  }

  const ban = await prisma.userBan.create({
    data: {
      userId: targetUserId,
      organizationId: organization.id,
      bannedById: sessionUser.id,
      reason: parsed.data.reason ?? null,
    },
    select: {
      id: true,
      reason: true,
      createdAt: true,
      user: { select: { id: true, email: true, name: true } },
      bannedBy: { select: { id: true, email: true, name: true } },
    },
  });

  await prisma.organizationMembership.deleteMany({ where: { organizationId: organization.id, userId: targetUserId } });

  return NextResponse.json({ ban: serialize(ban) }, { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { slug } = await params;
  const json = await req.json().catch(() => null);
  const parsed = deleteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const organization = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const permissions = await getOrgViewerPermissions(organization.id, sessionUser.id);
  const canBan = permissions.isGlobalAdmin || permissions.membershipRoles.includes('ORGANIZATION_ADMIN');
  if (!canBan) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { userId } = parsed.data;
  const ban = await prisma.userBan.findFirst({
    where: {
      userId,
      organizationId: organization.id,
      liftedAt: null,
    },
    select: { id: true },
  });

  if (!ban) {
    return NextResponse.json({ error: 'Ban not found' }, { status: 404 });
  }

  await prisma.userBan.update({ where: { id: ban.id }, data: { liftedAt: new Date() } });

  return NextResponse.json({ success: true });
}
