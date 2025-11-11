import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';

type TransactionClient = typeof prisma;

const bodySchema = z.object({ token: z.string().min(16) });

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id || !sessionUser.email) {
    return NextResponse.json({ error: 'Sign in to accept this invitation.' }, { status: 401 });
  }

  let parsed;
  try {
    const json = await req.json();
    parsed = bodySchema.parse(json);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return NextResponse.json({ error: issue?.message ?? 'Invalid token' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const invite = await prisma.organizationInvite.findUnique({
    where: { token: parsed.token },
    include: {
      organization: { select: { id: true, slug: true, name: true, visibility: true } },
    },
  });

  if (!invite) {
    return NextResponse.json({ error: 'Invitation not found.' }, { status: 404 });
  }

  if (invite.cancelledAt) {
    return NextResponse.json({ error: 'This invitation was cancelled.' }, { status: 410 });
  }

  if (invite.acceptedAt) {
    return NextResponse.json({ success: true, slug: invite.organization.slug });
  }

  if (invite.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: 'This invitation has expired.' }, { status: 410 });
  }

  const normalizedInviteEmail = invite.email.trim().toLowerCase();
  const normalizedUserEmail = sessionUser.email.trim().toLowerCase();
  if (normalizedInviteEmail !== normalizedUserEmail) {
    return NextResponse.json({
      error: `This invitation was sent to ${invite.email}. Sign in with that email to accept it.`,
    }, { status: 403 });
  }

  try {
  await prisma.$transaction(async (tx: TransactionClient) => {
      const userRecord = await tx.user.findUnique({ where: { id: sessionUser.id }, select: { id: true } });
      if (!userRecord) {
        throw new Error('Your account could not be found. Try signing out and back in.');
      }

      await tx.organizationMembership.upsert({
        where: {
          unique_membership_per_role: {
            organizationId: invite.organizationId,
            userId: sessionUser.id,
            role: invite.role,
          },
        },
        create: {
          organizationId: invite.organizationId,
          userId: sessionUser.id,
          role: invite.role,
        },
        update: {},
      });

      await tx.organizationInvite.update({
        where: { id: invite.id },
        data: {
          acceptedAt: new Date(),
          cancelledAt: null,
        },
      });

      await tx.organizationInvite.updateMany({
        where: {
          organizationId: invite.organizationId,
          email: invite.email,
          id: { not: invite.id },
          acceptedAt: null,
        },
        data: { cancelledAt: new Date() },
      });
    });

    return NextResponse.json({ success: true, slug: invite.organization.slug });
  } catch (error) {
    console.error(error);
    if (error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2003') {
      return NextResponse.json({ error: 'We could not add you to this organization. Please ask an admin to resend the invite.' }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'Your account could not be found. Try signing out and back in.') {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return NextResponse.json({ error: 'Unable to accept invitation' }, { status: 500 });
  }
}
