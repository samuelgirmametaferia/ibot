import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { getOrgViewerPermissions } from '@/server/orgPermissions';
import { sendOrganizationMembershipInviteMail } from '@/server/mailer';

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(['ORGANIZATION_ADMIN', 'MANAGER', 'HOLDER', 'MEMBER', 'VIEWER']),
  message: z.string().trim().max(500).optional(),
});

function serializeInvite(invite: Awaited<ReturnType<typeof fetchInvites>>[number]) {
  const now = new Date();
  const isCancelled = Boolean(invite.cancelledAt);
  const isAccepted = Boolean(invite.acceptedAt);
  const isExpired = invite.expiresAt.getTime() < now.getTime();
  let status: 'pending' | 'accepted' | 'cancelled' | 'expired' = 'pending';
  if (isAccepted) status = 'accepted';
  else if (isCancelled) status = 'cancelled';
  else if (isExpired) status = 'expired';

  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    status,
    createdAt: invite.createdAt.toISOString(),
    updatedAt: invite.updatedAt.toISOString(),
    expiresAt: invite.expiresAt.toISOString(),
    acceptedAt: invite.acceptedAt ? invite.acceptedAt.toISOString() : null,
    cancelledAt: invite.cancelledAt ? invite.cancelledAt.toISOString() : null,
    inviter: invite.inviter
      ? { name: invite.inviter.name, email: invite.inviter.email }
      : null,
  };
}

async function fetchInvites(organizationId: string) {
  return prisma.organizationInvite.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
    include: {
      inviter: { select: { name: true, email: true } },
    },
  });
}

export async function GET(_req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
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

  const invites = await fetchInvites(organization.id);
  return NextResponse.json({ invites: invites.map(serializeInvite) });
}

export async function POST(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, name: true },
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

  let parsed;
  try {
    const json = await req.json();
    parsed = bodySchema.parse(json);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return NextResponse.json({ error: issue?.message ?? 'Invalid input' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  // Disallow attempting to invite global admins through this endpoint (role field excludes it anyway)
  if ((parsed.role as string) === 'GLOBAL_ADMIN') {
    return NextResponse.json({ error: 'Cannot invite global administrators through this tool.' }, { status: 400 });
  }

  if (!permissions.allowedInviteRoles.includes(parsed.role)) {
    return NextResponse.json({ error: 'You cannot assign that role.' }, { status: 403 });
  }

  const email = parsed.email;
  const now = new Date();
  const expiration = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const token = crypto.randomBytes(32).toString('hex');

  try {
  const result = await prisma.$transaction(async (tx: typeof prisma) => {
      const existingUser = await tx.user.findUnique({ where: { email } });
      if (existingUser) {
        const existingMembership = await tx.organizationMembership.findFirst({
          where: { organizationId: organization.id, userId: existingUser.id, role: parsed.role },
        });
        if (existingMembership) {
          throw new Error('User is already a member with that role.');
        }
      }

      const existingInvite = await tx.organizationInvite.findFirst({
        where: {
          organizationId: organization.id,
          email,
          role: parsed.role,
          cancelledAt: null,
          acceptedAt: null,
        },
      });

      if (existingInvite) {
        return tx.organizationInvite.update({
          where: { id: existingInvite.id },
          data: {
            token,
            message: parsed.message ?? null,
            expiresAt: expiration,
            inviterId: sessionUser.id,
            cancelledAt: null,
          },
          include: { inviter: { select: { name: true, email: true } } },
        });
      }

      return tx.organizationInvite.create({
        data: {
          organizationId: organization.id,
          inviterId: sessionUser.id,
          email,
          role: parsed.role,
          token,
          message: parsed.message ?? null,
          expiresAt: expiration,
        },
        include: { inviter: { select: { name: true, email: true } } },
      });
    });

    await sendOrganizationMembershipInviteMail(email, {
      orgName: organization.name,
  role: parsed.role,
      token,
      inviterName: sessionUser.name,
      message: parsed.message ?? null,
    });

    return NextResponse.json({ invite: serializeInvite(result) }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'User is already a member with that role.') {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error(error);
    return NextResponse.json({ error: 'Unable to create invitation' }, { status: 500 });
  }
}
