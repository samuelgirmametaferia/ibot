// Use string literal Role type to avoid importing @prisma/client at runtime
export type Role =
  | 'GLOBAL_ADMIN'
  | 'ORGANIZATION_ADMIN'
  | 'MANAGER'
  | 'HOLDER'
  | 'MEMBER'
  | 'VIEWER';
import { prisma } from './db';
import { ranksFromRoles, highestRankPriority } from '@/lib/rbac';

export type OrgViewerPermissions = {
  membershipRoles: Role[];
  globalRoles: Role[];
  isGlobalAdmin: boolean;
  ranks: ReturnType<typeof ranksFromRoles>;
  highestPriority: number;
  canManageMembers: boolean;
  canManageInventory: boolean;
  canViewRequests: boolean;
  canManageProjects: boolean;
  canSubmitProjects: boolean;
  // Derived per-project: for REJECTED (revisions) allow participants to edit
  canManageRequests: boolean;
  canViewReports: boolean;
  canManageReports: boolean;
  isBanned: boolean;
  allowedInviteRoles: Role[];
};

export async function getOrgViewerPermissions(
  organizationId: string,
  userId: string | null | undefined,
): Promise<OrgViewerPermissions> {
  if (!userId) {
    return {
      membershipRoles: [],
      globalRoles: [],
      isGlobalAdmin: false,
      ranks: ranksFromRoles([], []),
      highestPriority: highestRankPriority(null),
      canManageMembers: false,
      canManageInventory: false,
      canViewRequests: false,
      canManageProjects: false,
      canSubmitProjects: false,
      canManageRequests: false,
      canViewReports: false,
      canManageReports: false,
      isBanned: false,
      allowedInviteRoles: [],
    };
  }

  const [membershipEntries, globalEntries, activeBan] = await Promise.all([
    prisma.organizationMembership.findMany({
      where: { organizationId, userId },
      select: { role: true },
    }),
    prisma.globalRoleAssignment.findMany({
      where: { userId },
      select: { role: true },
    }),
    prisma.userBan.findFirst({
      where: {
        userId,
        liftedAt: null,
        OR: [{ organizationId }, { organizationId: null }],
      },
      select: { id: true },
    }),
  ]);

  const membershipRoles = membershipEntries.map((entry: { role: Role }) => entry.role);
  const globalRoles = globalEntries.map((entry: { role: Role }) => entry.role);
  const ranks = ranksFromRoles(globalRoles, membershipRoles);
  const highestPriority = highestRankPriority(ranks);
  const isGlobalAdmin = globalRoles.includes('GLOBAL_ADMIN');
  const isBanned = Boolean(activeBan);

  // --- Role hierarchy & inheritance ---
  // Highest to lowest
  const ROLE_HIERARCHY: Role[] = [
    'ORGANIZATION_ADMIN',
    'MANAGER',
    'HOLDER',
    'MEMBER',
    'VIEWER',
  ];

  const ALL_ROLES: Role[] = [...ROLE_HIERARCHY];

  const lowerOrEqualRoles = (role: Role): Role[] => {
    const idx = ROLE_HIERARCHY.indexOf(role);
    if (idx === -1) return [];
    return ROLE_HIERARCHY.slice(idx); // include self through lowest
  };

  const expandRolesWithInheritance = (roles: Role[]): Role[] => {
    const set = new Set<Role>();
    for (const r of roles) {
      lowerOrEqualRoles(r).forEach((x) => set.add(x));
    }
    return Array.from(set);
  };

  const effectiveMemberRoles: Role[] = isGlobalAdmin
    ? ALL_ROLES
    : expandRolesWithInheritance(membershipRoles);

  const includes = (role: Role) => effectiveMemberRoles.includes(role) || isGlobalAdmin;

  const canManageMembers = !isBanned && (includes('ORGANIZATION_ADMIN') || includes('MANAGER'));

  const canManageInventory = !isBanned && (includes('HOLDER'));

  const canManageProjects = !isBanned && (includes('MANAGER'));

  const canSubmitProjects = !isBanned && (canManageProjects || includes('MEMBER'));

  const canViewRequests = !isBanned && (canManageMembers || includes('HOLDER'));

  const canManageRequests = !isBanned && (includes('HOLDER'));

  const canManageReports = !isBanned && (includes('MANAGER'));

  const canViewReports = !isBanned && (canManageReports || membershipRoles.length > 0 || isGlobalAdmin);

  // Allowed invite roles follow previous policy: viewers cannot invite; others can invite at or below their highest role
  const allowedInviteRoles = new Set<Role>();
  if (!isBanned) {
    if (isGlobalAdmin) {
      ALL_ROLES.forEach((r) => allowedInviteRoles.add(r));
    } else if (membershipRoles.length > 0) {
      // Determine highest membership role
      const highest = ROLE_HIERARCHY.find((r) => membershipRoles.includes(r));
      if (highest === 'ORGANIZATION_ADMIN') {
        lowerOrEqualRoles('ORGANIZATION_ADMIN').forEach((r) => allowedInviteRoles.add(r));
      } else if (highest === 'MANAGER') {
        ['MANAGER', 'HOLDER', 'MEMBER', 'VIEWER'].forEach((r) => allowedInviteRoles.add(r as Role));
      } else if (highest === 'HOLDER') {
        ['HOLDER', 'MEMBER', 'VIEWER'].forEach((r) => allowedInviteRoles.add(r as Role));
      } else if (highest === 'MEMBER') {
        ['MEMBER', 'VIEWER'].forEach((r) => allowedInviteRoles.add(r as Role));
      } // VIEWER cannot invite
    }
  }

  return {
    membershipRoles,
    globalRoles,
    isGlobalAdmin,
    ranks,
    highestPriority,
    canManageMembers,
    canManageInventory,
    canViewRequests,
    canManageProjects,
    canSubmitProjects,
    canManageRequests,
    canViewReports,
    canManageReports,
    isBanned,
    allowedInviteRoles: Array.from(allowedInviteRoles),
  };
}

// Utility to decide if a user can edit a specific project based on its status and membership.
// Managers/Admins can always edit; when status is REJECTED, participants can edit too.
export async function canEditProject(
  organizationId: string,
  userId: string | null | undefined,
  projectId: string,
) {
  if (!userId) return false;
  const perms = await getOrgViewerPermissions(organizationId, userId);
  if (perms.canManageProjects) return true;
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { status: true } });
  if (!project) return false;
  if (project.status !== 'REJECTED') return false;
  // Participants membership check would need a ProjectParticipant table; until then allow any org member when REJECTED
  const membership = await prisma.organizationMembership.findFirst({ where: { organizationId, userId }, select: { id: true } });
  return Boolean(membership);
}
