import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { isGlobalAdmin } from '@/lib/rbac';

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

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const allowed = await isGlobalAdmin(sessionUser.id);
  if (!allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: parsed.data.userId }, select: { id: true, email: true, name: true } });
  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  if (user.id === sessionUser.id) {
    return NextResponse.json({ error: 'You cannot ban yourself' }, { status: 400 });
  }

  const existing = await prisma.userBan.findFirst({
    where: { userId: user.id, organizationId: null, liftedAt: null },
    select: {
      id: true,
      reason: true,
      createdAt: true,
      user: { select: { id: true, email: true, name: true } },
      bannedBy: { select: { id: true, email: true, name: true } },
    },
  });

  if (existing) {
    return NextResponse.json({ ban: serialize(existing) }, { status: 200 });
  }

  const ban = await prisma.userBan.create({
    data: {
      userId: user.id,
      organizationId: null,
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

  await prisma.organizationMembership.deleteMany({ where: { userId: user.id } });

  return NextResponse.json({ ban: serialize(ban) }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const allowed = await isGlobalAdmin(sessionUser.id);
  if (!allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = deleteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const ban = await prisma.userBan.findFirst({
    where: { userId: parsed.data.userId, organizationId: null, liftedAt: null },
    select: { id: true },
  });

  if (!ban) {
    return NextResponse.json({ error: 'Ban not found' }, { status: 404 });
  }

  await prisma.userBan.update({ where: { id: ban.id }, data: { liftedAt: new Date() } });

  return NextResponse.json({ success: true });
}
