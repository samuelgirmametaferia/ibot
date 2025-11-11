import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { isGlobalAdmin } from '@/lib/rbac';
import { issueEmailVerificationToken } from '@/server/authFlow';
import { sendGlobalAdminInviteMail } from '@/server/mailer';

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().max(100).optional(),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const allowed = await isGlobalAdmin(sessionUser.id);
  if (!allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const assignments = await prisma.globalRoleAssignment.findMany({
    where: { role: 'GLOBAL_ADMIN' },
    orderBy: { createdAt: 'asc' },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          emailVerified: true,
        },
      },
    },
  });

  const admins = assignments
    .map((assignment: any) => assignment.user)
    .filter((user: any): user is NonNullable<typeof user> => Boolean(user?.email))
    .map((user: any) => ({
      id: user.id,
      email: user.email!,
      name: user.name,
      emailVerified: user.emailVerified ? user.emailVerified.toISOString() : null,
    }));

  return NextResponse.json({ admins });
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

  try {
    const json = await req.json();
    const data = bodySchema.parse(json);
    const email = data.email;

    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          name: data.name ?? null,
        },
      });
    } else if (data.name && !user.name) {
      user = await prisma.user.update({ where: { id: user.id }, data: { name: data.name } });
    }

    const existing = await prisma.globalRoleAssignment.findFirst({
      where: { userId: user.id, role: 'GLOBAL_ADMIN' },
    });
    if (existing) {
      return NextResponse.json({ success: true, alreadyGlobalAdmin: true });
    }

    await prisma.globalRoleAssignment.create({
      data: {
        userId: user.id,
        role: 'GLOBAL_ADMIN',
      },
    });

    const alreadyVerified = Boolean(user.emailVerified);
    if (!alreadyVerified) {
      await issueEmailVerificationToken(email);
    }

    await sendGlobalAdminInviteMail(email, {
      inviteeEmail: email,
      inviterName: sessionUser.name ?? undefined,
      alreadyVerified,
    });

    return NextResponse.json({ success: true, email });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return NextResponse.json({ error: issue?.message ?? 'Invalid input' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Unable to assign global admin role' }, { status: 500 });
  }
}
