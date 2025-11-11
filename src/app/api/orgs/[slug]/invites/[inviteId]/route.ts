import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { getOrgViewerPermissions } from '@/server/orgPermissions';

export async function DELETE(_req: NextRequest, context: { params: Promise<{ slug: string; inviteId: string }> }) {
  const { slug, inviteId } = await context.params;

  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true },
  });

  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const permissions = await getOrgViewerPermissions(organization.id, sessionUser.id);
  if (!permissions.canManageMembers && permissions.allowedInviteRoles.length === 0) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
  }

  const invite = await prisma.organizationInvite.findFirst({
    where: { id: inviteId, organizationId: organization.id },
  });

  if (!invite) {
    return NextResponse.json({ error: 'Invitation not found' }, { status: 404 });
  }

  if (invite.acceptedAt) {
    return NextResponse.json({ error: 'Invitation was already accepted.' }, { status: 409 });
  }

  if (invite.cancelledAt) {
    return NextResponse.json({ success: true });
  }

  await prisma.organizationInvite.update({
    where: { id: invite.id },
    data: { cancelledAt: new Date() },
  });

  return NextResponse.json({ success: true });
}
