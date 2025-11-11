import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
type OrganizationVisibility = 'PUBLIC' | 'PRIVATE';
type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { isGlobalAdmin } from '@/lib/rbac';
import { issueEmailVerificationToken } from '@/server/authFlow';
import { sendOrganizationInviteMail } from '@/server/mailer';

const bodySchema = z.object({
  name: z.string().trim().min(1, 'Organization name is required').max(120, 'Organization name is too long'),
  slug: z.string().trim().max(60, 'Slug is too long').optional(),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).default('PUBLIC'),
  localAdminEmail: z.string().trim().toLowerCase().email('Local admin email must be valid'),
});

function slugify(input: string) {
  const base = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  if (base) return base;
  return `org-${Date.now().toString(36)}`;
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user as SessionUser | undefined;
    const userId = sessionUser?.id ?? null;

    let isGlobalAdminUser = false;
    if (userId) {
      isGlobalAdminUser = await isGlobalAdmin(userId);
    }

    const where = !userId
      ? { visibility: 'PUBLIC' }
      : isGlobalAdminUser
        ? undefined
        : {
            OR: [
              { visibility: 'PUBLIC' },
              { memberships: { some: { userId } } },
            ],
          };

    const organizations = await prisma.organization.findMany({
      where,
      orderBy: { name: 'asc' },
      select: { id: true, name: true, slug: true, visibility: true },
    });

    return NextResponse.json({ organizations }, { status: 200 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to load organizations' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user as SessionUser | undefined;
    if (!sessionUser?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const allowed = await isGlobalAdmin(sessionUser.id);
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const json = await req.json();
    const parsed = bodySchema.parse(json);

    const slug = slugify(parsed.slug?.length ? parsed.slug : parsed.name);

    const existing = await prisma.organization.findUnique({ where: { slug } });
    if (existing) {
      return NextResponse.json({ error: 'Slug already in use. Pick another slug.' }, { status: 400 });
    }

    const email = parsed.localAdminEmail;

  const result = await prisma.$transaction(async (tx: typeof prisma) => {
      let localAdmin = await tx.user.findUnique({ where: { email } });
      if (!localAdmin) {
        localAdmin = await tx.user.create({ data: { email } });
      }

      const organization = await tx.organization.create({
        data: {
          name: parsed.name,
          slug,
          visibility: parsed.visibility,
        },
      });

      const membership = await tx.organizationMembership.create({
        data: {
          organizationId: organization.id,
          userId: localAdmin.id,
          role: 'ORGANIZATION_ADMIN',
        },
      });

      return { organization, localAdmin, membership };
    });

    const inviteeVerified = Boolean(result.localAdmin.emailVerified);
    if (!inviteeVerified) {
      await issueEmailVerificationToken(email);
    }

    await sendOrganizationInviteMail(result.localAdmin.email, {
      orgName: result.organization.name,
      inviteeEmail: result.localAdmin.email,
      inviterName: sessionUser.name ?? undefined,
      alreadyVerified: inviteeVerified,
    });

    return NextResponse.json(
      {
        success: true,
        organization: {
          id: result.organization.id,
          name: result.organization.name,
          slug: result.organization.slug,
          visibility: result.organization.visibility,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return NextResponse.json({ error: issue?.message ?? 'Invalid input' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Unable to create organization' }, { status: 500 });
  }
}
