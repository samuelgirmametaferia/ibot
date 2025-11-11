import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/server/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest) {
  try {
    // Ensure columns exist
    try {
      const cols = (await prisma.$queryRawUnsafe('PRAGMA table_info("Project")')) as Array<{ name?: string }>;
      const names = new Set(cols.map((c) => c?.name));
      if (!names.has('deadlineAt')) await prisma.$executeRawUnsafe('ALTER TABLE "Project" ADD COLUMN "deadlineAt" DATETIME');
      if (!names.has('nextReminderAt')) await prisma.$executeRawUnsafe('ALTER TABLE "Project" ADD COLUMN "nextReminderAt" DATETIME');
      if (!names.has('reminderIntervalDays')) await prisma.$executeRawUnsafe('ALTER TABLE "Project" ADD COLUMN "reminderIntervalDays" INTEGER');
    } catch (e) {
      // ignore
    }

    const now = new Date();
    const projects = await prisma.project.findMany({
      where: {
        nextReminderAt: { lte: now },
        status: { in: ['APPROVED', 'IN_PROGRESS'] as any },
      },
      select: {
        id: true,
        name: true,
        organizationId: true,
        participants: true,
        deadlineAt: true,
        reminderIntervalDays: true,
      },
      take: 100,
    });

    let sent = 0;
    for (const p of projects as any[]) {
      const org = await prisma.organization.findUnique({ where: { id: p.organizationId }, select: { name: true, slug: true } });
      const orgName = org?.name ?? 'Your organization';
      const link = org ? `/orgs/${org.slug}/projects/${p.id}` : undefined;
      const participants = Array.isArray(p.participants) ? p.participants : [];
      const emails = participants.filter((x: unknown): x is string => typeof x === 'string' && /.+@.+/.test(x));
      if (emails.length === 0) continue;
      const { sendProjectReminderMail } = await import('@/server/mailer');
      await Promise.all(
        emails.map((to: string) =>
          sendProjectReminderMail(to, {
            orgName,
            projectName: p.name,
            deadlineAt: p.deadlineAt ? new Date(p.deadlineAt) : undefined,
            link,
            message: 'Friendly reminder to add a project progress update.'
          }),
        ),
      );
      sent += emails.length;
      const days = Number.isFinite(p.reminderIntervalDays) && p.reminderIntervalDays > 0 ? p.reminderIntervalDays : 7;
      await prisma.project.update({
        where: { id: p.id },
        data: { nextReminderAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000) },
      });
    }

    return NextResponse.json({ ok: true, sent });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to run reminders' }, { status: 500 });
  }
}
