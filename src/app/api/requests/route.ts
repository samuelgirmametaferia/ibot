import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { prisma } from '@/server/db';
import { sendResourceRequestMail } from '@/server/mailer';
import { authOptions, type SessionUser } from '@/server/auth';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';

const bodySchema = z.object({
  organizationId: z.string().min(1, 'Organization is required'),
  projectId: z.string().optional(),
  resourceName: z.string().trim().min(1, 'Resource name is required'),
  quantity: z.number().int().positive('Quantity must be positive'),
  unit: z.string().trim().max(40, 'Unit is too long').optional(),
  toEmail: z.string().trim().email('Notify email must be valid').optional(),
});

function formatEmailBody(orgName: string, resourceName: string, quantity: number, unit?: string | null, projectName?: string | null) {
  const qtyLabel = `${quantity}${unit ? ` ${unit}` : ''}`;
  const lines = [
    `Organization: ${orgName}`,
    `Resource: ${resourceName}`,
    `Quantity: ${qtyLabel}`,
    `Project: ${projectName ?? 'N/A'}`,
  ];
  const text = lines.join('\n');
  const html = lines.map((line) => `<p>${line}</p>`).join('');
  return { text, html };
}

function serialize(request: {
  id: string;
  resourceName: string;
  quantity: number;
  unit: string | null;
  status: string;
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

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user as SessionUser | undefined;
    if (!sessionUser?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const json = await req.json();
    const data = bodySchema.parse(json);

    const org = await prisma.organization.findUnique({
      where: { id: data.organizationId },
      select: { id: true, name: true, visibility: true },
    });

    if (!org) {
      return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
    }

    const hasAccess = await userHasOrganizationAccess(org.id, org.visibility, sessionUser.id);
    if (!hasAccess) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const permissions = await getOrgViewerPermissions(org.id, sessionUser.id);
    if (!permissions.canManageRequests) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const created = await prisma.resourceRequest.create({
      data: {
        organizationId: org.id,
        projectId: data.projectId ?? null,
        resourceName: data.resourceName,
        quantity: data.quantity,
        unit: data.unit ?? null,
        toEmail: data.toEmail ?? null,
        requestedById: sessionUser.id,
      },
    });

    const fallbackEmail = process.env.MAIL_FROM || 'itemizer@hmacademy.org';
    let to = data.toEmail ?? '';

    if (!to) {
      const holders = await prisma.organizationMembership.findMany({
        where: { organizationId: org.id, role: { equals: 'HOLDER' } },
        include: { user: { select: { email: true } } },
      });

      const emails = holders
        .map((holder) => holder.user?.email)
        .filter((email): email is string => Boolean(email));

      to = emails.length > 0 ? emails.join(',') : fallbackEmail;
    }

    if (!to) {
      to = fallbackEmail;
    }

    const project = created.projectId
      ? await prisma.project.findUnique({ where: { id: created.projectId }, select: { name: true } })
      : null;

    const { text, html } = formatEmailBody(org.name, data.resourceName, data.quantity, data.unit, project?.name ?? null);
    const subject = `[I-Bot] Resource Request: ${data.resourceName} x${data.quantity}${data.unit ? ` ${data.unit}` : ''}`;

    await sendResourceRequestMail(to, subject, text, html);

    const saved = await prisma.resourceRequest.update({
      where: { id: created.id },
      data: { status: 'SENT', emailSentAt: new Date() },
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

    return NextResponse.json({ request: serialize(saved) }, { status: 201 });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return NextResponse.json({ error: issue?.message ?? 'Invalid input' }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}