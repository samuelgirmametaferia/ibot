import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
type ReportStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';

const createSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120, 'Title is too long'),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(2000, 'Description is too long'),
  targetUserId: z.string().min(1).optional(),
});

function serialize(report: {
  id: string;
  title: string;
  description: string;
  status: ReportStatus;
  createdAt: Date;
  updatedAt: Date;
  resolutionNotes: string | null;
  createdBy: { id: string; email: string; name: string | null };
  targetUser: { id: string; email: string; name: string | null } | null;
  resolvedBy: { id: string; email: string | null; name: string | null } | null;
}) {
  return {
    id: report.id,
    title: report.title,
    description: report.description,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
    updatedAt: report.updatedAt.toISOString(),
    resolutionNotes: report.resolutionNotes,
    createdBy: report.createdBy,
    targetUser: report.targetUser,
    resolvedBy: report.resolvedBy,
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
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 });
  }

  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, visibility: true },
  });

  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const hasAccess = await userHasOrganizationAccess(organization.id, organization.visibility, sessionUser.id);
  if (!hasAccess) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const permissions = await getOrgViewerPermissions(organization.id, sessionUser.id);
  if (permissions.isBanned) {
    return NextResponse.json({ error: 'You are banned from this organization' }, { status: 403 });
  }

  if (!permissions.isGlobalAdmin && permissions.membershipRoles.length === 0) {
    return NextResponse.json({ error: 'Only members can submit reports' }, { status: 403 });
  }

  let targetUserId: string | undefined;
  if (parsed.data.targetUserId) {
    const target = await prisma.organizationMembership.findFirst({
      where: { organizationId: organization.id, userId: parsed.data.targetUserId },
    });
    if (!target) {
      return NextResponse.json({ error: 'Target user must belong to this organization' }, { status: 400 });
    }
    targetUserId = parsed.data.targetUserId;
  }

  const report = await prisma.report.create({
    data: {
      organizationId: organization.id,
      createdById: sessionUser.id,
      title: parsed.data.title,
      description: parsed.data.description,
  status: 'OPEN',
      targetUserId,
    },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      resolutionNotes: true,
      createdBy: { select: { id: true, email: true, name: true } },
      targetUser: { select: { id: true, email: true, name: true } },
      resolvedBy: { select: { id: true, email: true, name: true } },
    },
  });

  return NextResponse.json({ report: serialize(report) }, { status: 201 });
}
