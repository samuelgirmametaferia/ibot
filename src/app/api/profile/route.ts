import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { getUserRanks } from '@/lib/rbac';

const bodySchema = z.object({
  name: z.string().trim().max(100).optional(),
  status: z.string().trim().max(280).optional(),
});

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const json = await req.json();
    const data = bodySchema.parse(json);
    const user = await prisma.user.update({
      where: { id: sessionUser.id },
      data: { name: data.name ?? null, status: data.status ?? null },
    });
    return NextResponse.json({ success: true, name: user.name, status: user.status ?? null });
  } catch (error) {
    console.error(error);
    const message = error instanceof z.ZodError ? error.issues[0]?.message ?? 'Invalid data' : 'Unable to update profile';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;

  if (!sessionUser?.id) {
    return NextResponse.json({ ranks: [], isGlobalAdmin: false }, { status: 200 });
  }

  try {
    const ranks = await getUserRanks(sessionUser.id);
    const isGlobalAdminUser = ranks.some((entry) => entry.key === 'GLOBAL_ADMIN');
    return NextResponse.json({ ranks, isGlobalAdmin: isGlobalAdminUser }, { status: 200 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ ranks: [], isGlobalAdmin: false }, { status: 500 });
  }
}

export async function DELETE() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userId = sessionUser.id;

  const [isGlobalAdmin, totalAdmins] = await Promise.all([
    prisma.globalRoleAssignment.findFirst({ where: { userId, role: 'GLOBAL_ADMIN' } }),
    prisma.globalRoleAssignment.count({ where: { role: 'GLOBAL_ADMIN' } }),
  ]);

  if (isGlobalAdmin && totalAdmins <= 1) {
    return NextResponse.json({ error: 'Add another global admin before deleting this account.' }, { status: 409 });
  }

  try {
    await prisma.$transaction(async (tx: typeof prisma) => {
      const projects = await tx.project.findMany({ where: { createdById: userId }, select: { id: true } });
      const projectIds = projects.map((project: { id: string }) => project.id);

      if (projectIds.length > 0) {
        await tx.resourceRequest.deleteMany({ where: { projectId: { in: projectIds } } });
      }

      await tx.resourceRequest.deleteMany({
        where: {
          OR: [
            { requestedById: userId },
            { holderId: userId },
          ],
        },
      });

      if (projectIds.length > 0) {
        await tx.project.deleteMany({ where: { id: { in: projectIds } } });
      }

      await tx.organizationMembership.deleteMany({ where: { userId } });
      await tx.globalRoleAssignment.deleteMany({ where: { userId } });
      await tx.verificationCode.deleteMany({ where: { userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
      await tx.emailVerificationToken.deleteMany({ where: { userId } });

      await tx.user.delete({ where: { id: userId } });
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to delete account. Remove linked projects or requests and try again.' }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
