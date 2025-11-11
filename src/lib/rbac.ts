// Avoid importing Prisma enums at runtime; mirror Role as string literals
export type Role = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';
import { prisma } from '@/server/db';
import { USER_RANK_DETAILS, compareRanks, type UserRank, type UserRankKey } from '@/types/rank';

export async function hasGlobalRole(userId: string, role: Role) {
  const found = await prisma.globalRoleAssignment.findFirst({ where: { userId, role } });
  return !!found;
}

export async function hasOrgRole(userId: string, organizationId: string, roles: Role | Role[]) {
  const arr = Array.isArray(roles) ? roles : [roles];
  const count = await prisma.organizationMembership.count({ where: { userId, organizationId, role: { in: arr } } });
  return count > 0;
}

export async function isOrgAdmin(userId: string, organizationId: string) {
  return hasOrgRole(userId, organizationId, ['ORGANIZATION_ADMIN', 'MANAGER']);
}

export async function isGlobalAdmin(userId: string) {
  return hasGlobalRole(userId, 'GLOBAL_ADMIN');
}

export const ROLE_TO_RANK: Record<Role, UserRankKey> = {
  GLOBAL_ADMIN: 'GLOBAL_ADMIN',
  ORGANIZATION_ADMIN: 'ORGANIZATION_ADMIN',
  MANAGER: 'MANAGER',
  HOLDER: 'HOLDER',
  MEMBER: 'MEMBER',
  VIEWER: 'VIEWER',
};

export function ranksFromRoles(globalRoles: Role[], membershipRoles: Role[]): UserRank[] {
  const keys = new Set<UserRankKey>();
  for (const role of globalRoles) {
    keys.add(ROLE_TO_RANK[role]);
  }

  for (const role of membershipRoles) {
    keys.add(ROLE_TO_RANK[role]);
  }

  if (keys.size === 0) {
    keys.add('GUEST');
  }

  return Array.from(keys)
    .map((key) => USER_RANK_DETAILS[key])
    .sort(compareRanks);
}

export async function getUserRanks(userId: string): Promise<UserRank[]> {
  const [globalRoles, orgRoles] = await Promise.all([
    prisma.globalRoleAssignment.findMany({ where: { userId }, select: { role: true } }),
    prisma.organizationMembership.findMany({ where: { userId }, select: { role: true } }),
  ]);

  return ranksFromRoles(
    globalRoles.map((entry: { role: Role }) => entry.role),
    orgRoles.map((entry: { role: Role }) => entry.role),
  );
}

export function highestRankPriority(ranks: UserRank[] | null | undefined) {
  if (!ranks || ranks.length === 0) return USER_RANK_DETAILS.GUEST.priority;
  return ranks[0].priority;
}

export async function getUserRank(userId: string): Promise<UserRank> {
  const ranks = await getUserRanks(userId);
  return ranks[0] ?? USER_RANK_DETAILS.GUEST;
}
