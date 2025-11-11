import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { isGlobalAdmin } from '@/lib/rbac';

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const slugParam = await params;
  const { slug } = slugParam;

  const allowed = await isGlobalAdmin(sessionUser.id);
  if (!allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const organization = await prisma.organization.findUnique({ where: { slug }, select: { id: true, name: true } });
  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  await prisma.organization.delete({ where: { id: organization.id } });

  return NextResponse.json({ success: true, deletedSlug: slug });
}
