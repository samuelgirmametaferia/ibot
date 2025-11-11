import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
type ReportStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { getOrgViewerPermissions } from '@/server/orgPermissions';

const updateSchema = z.object({
  status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED']).optional(),
  resolutionNotes: z.string().trim().max(2000).optional(),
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

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string; reportId: string }> }) {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  if (!sessionUser?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { slug, reportId } = await params;
  const organization = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const permissions = await getOrgViewerPermissions(organization.id, sessionUser.id);
  if (!permissions.canManageReports) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = updateSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 });
  }

  const report = await prisma.report.findFirst({
    where: { id: reportId, organizationId: organization.id },
    select: { id: true },
  });

  if (!report) {
    return NextResponse.json({ error: 'Report not found' }, { status: 404 });
  }

  const updateData: {
    status?: ReportStatus;
    resolutionNotes?: string | null;
    resolvedById?: string | null;
    resolvedAt?: Date | null;
  } = {};

  if (parsed.data.status) {
    updateData.status = parsed.data.status;
    if (
      parsed.data.status === 'RESOLVED' ||
      parsed.data.status === 'DISMISSED'
    ) {
      updateData.resolvedById = sessionUser.id;
      updateData.resolvedAt = new Date();
    } else {
      updateData.resolvedById = null;
      updateData.resolvedAt = null;
    }
  }

  if (parsed.data.resolutionNotes !== undefined) {
    updateData.resolutionNotes = parsed.data.resolutionNotes?.length ? parsed.data.resolutionNotes : null;
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: 'No updates provided' }, { status: 400 });
  }

  const updated = await prisma.report.update({
    where: { id: reportId },
    data: updateData,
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

  return NextResponse.json({ report: serialize(updated) }, { status: 200 });
}
