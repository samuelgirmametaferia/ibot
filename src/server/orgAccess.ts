import { Prisma } from '@/server/prisma-shim';
type OrganizationVisibility = typeof Prisma.OrganizationVisibility extends object ? keyof typeof Prisma.OrganizationVisibility : any;
type Role = typeof Prisma.Role extends object ? keyof typeof Prisma.Role : any;
import { prisma } from './db';

export async function userHasOrganizationAccess(organizationId: string, visibility: OrganizationVisibility, userId: string | null | undefined) {
  if ((visibility as any) === 'PUBLIC') return true;
  if (!userId) return false;

  const [membership, globalAdmin, activeBan] = await Promise.all([
    prisma.organizationMembership.findFirst({ where: { organizationId, userId } }),
    prisma.globalRoleAssignment.findFirst({ where: { userId, role: 'GLOBAL_ADMIN' as any } }),
    prisma.userBan.findFirst({
      where: {
        userId,
        liftedAt: null,
        OR: [{ organizationId }, { organizationId: null }],
      },
      select: { id: true },
    }),
  ]);

  if (activeBan) {
    return false;
  }

  return Boolean(membership || globalAdmin);
}
