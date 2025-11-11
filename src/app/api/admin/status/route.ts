import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { isGlobalAdmin } from '@/lib/rbac';
import { prisma } from '@/server/db';

const bodySchema = z.object({
  userId: z.string().min(1, 'User is required'),
  status: z.string().trim().max(280).optional(),
});

async function requireGlobalAdmin() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const allowed = await isGlobalAdmin(sessionUser.id);
  if (!allowed) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { sessionUser };
}

export async function GET() {
  const guard = await requireGlobalAdmin();
  if ('error' in guard) return guard.error;

  const users = await prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
  const payload = users.map((user) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    status: user.status ?? '',
    emailVerified: user.emailVerified ? user.emailVerified.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  }));

  return NextResponse.json({ users: payload });
}

export async function POST(req: NextRequest) {
  const guard = await requireGlobalAdmin();
  if ('error' in guard) return guard.error;

  try {
    const json = await req.json();
    const data = bodySchema.parse(json);
    const updated = await prisma.user.update({
      where: { id: data.userId },
      data: { status: data.status ?? null },
    });

    return NextResponse.json({
      success: true,
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        status: updated.status ?? '',
        emailVerified: updated.emailVerified ? updated.emailVerified.toISOString() : null,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return NextResponse.json({ error: issue?.message ?? 'Invalid input' }, { status: 400 });
    }
    console.error(error);
    return NextResponse.json({ error: 'Unable to update status' }, { status: 500 });
  }
}
