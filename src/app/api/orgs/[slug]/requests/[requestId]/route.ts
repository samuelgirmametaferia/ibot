import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
type RequestStatus = 'PENDING' | 'SENT' | 'APPROVED' | 'REJECTED' | 'FULFILLED' | 'CANCELLED';
import { getServerSession } from 'next-auth';
import { prisma } from '@/server/db';
import { authOptions, type SessionUser } from '@/server/auth';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';

type RouteParams = Promise<{ slug: string; requestId: string }>;

const bodySchema = z
  .object({
  status: z.enum(['PENDING', 'SENT', 'APPROVED', 'REJECTED', 'FULFILLED', 'CANCELLED']).optional(),
    holderId: z.string().optional().nullable(),
  })
  .refine((data) => data.status !== undefined || data.holderId !== undefined, {
    message: 'No updates provided.',
  });

const TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  PENDING: ['SENT', 'APPROVED', 'REJECTED', 'CANCELLED'],
  SENT: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['FULFILLED', 'CANCELLED'],
  FULFILLED: ['APPROVED'],
  REJECTED: ['PENDING'],
  CANCELLED: ['PENDING'],
};

function canTransition(current: RequestStatus, next: RequestStatus) {
  if (current === next) return true;
  return TRANSITIONS[current]?.includes(next) ?? false;
}

function serialize(request: {
  id: string;
  resourceName: string;
  quantity: number;
  unit: string | null;
  status: RequestStatus;
  createdAt: Date;
  updatedAt: Date;
  toEmail: string | null;
  project: { id: string; name: string } | null;
  requestedBy: { id: string; name: string | null; email: string | null } | null;
  holder: { id: string; name: string | null; email: string | null } | null;
}) {
  return {
    id: request.id,
    resourceName: request.resourceName,
    quantity: request.quantity,
    unit: request.unit,
    status: request.status,
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
    toEmail: request.toEmail,
    project: request.project,
    requestedBy: request.requestedBy,
    holder: request.holder,
  };
}

export async function PATCH(req: NextRequest, { params }: { params: RouteParams }) {
  const { slug, requestId } = await params;

  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, visibility: true },
  });

  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const session = await getServerSession(authOptions);
  const user = session?.user as SessionUser | undefined;
  const userId = user?.id ?? null;

  const hasAccess = await userHasOrganizationAccess(organization.id, organization.visibility, userId);
  if (!hasAccess) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const permissions = await getOrgViewerPermissions(organization.id, userId);
  if (!permissions.canManageRequests) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let parsedBody: z.infer<typeof bodySchema>;
  try {
    const json = await req.json();
    parsedBody = bodySchema.parse(json);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid request body';
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const current = await prisma.resourceRequest.findFirst({
    where: { id: requestId, organizationId: organization.id },
    select: {
      id: true,
      status: true,
      holderId: true,
    },
  });

  if (!current) {
    return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  }

  if (parsedBody.status && !canTransition(current.status, parsedBody.status)) {
    return NextResponse.json({ error: 'Invalid status transition' }, { status: 400 });
  }

  let holderPayload: string | null | undefined = parsedBody.holderId;
  if (holderPayload !== undefined && holderPayload !== null && holderPayload.length === 0) {
    holderPayload = null;
  }

  if (holderPayload) {
    const holderMembership = await prisma.organizationMembership.findFirst({
      where: { organizationId: organization.id, userId: holderPayload },
      include: { user: { select: { id: true } } },
    });
    if (!holderMembership) {
      return NextResponse.json({ error: 'Holder must belong to the organization' }, { status: 400 });
    }
  }

  const updateData: { status?: RequestStatus; holderId?: string | null } = {};
  if (parsedBody.status && parsedBody.status !== current.status) {
    updateData.status = parsedBody.status;
  }
  if (holderPayload !== undefined) {
    updateData.holderId = holderPayload;
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: 'No changes to apply' }, { status: 400 });
  }

  const updated = await prisma.resourceRequest.update({
    where: { id: current.id },
    data: updateData,
    select: {
      id: true,
      resourceName: true,
      quantity: true,
      unit: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      toEmail: true,
      project: { select: { id: true, name: true } },
      requestedBy: { select: { id: true, name: true, email: true } },
      holder: { select: { id: true, name: true, email: true } },
    },
  });

  return NextResponse.json({ request: serialize(updated) }, { status: 200 });
}
