export type UserRankKey =
  | 'GLOBAL_ADMIN'
  | 'ORGANIZATION_ADMIN'
  | 'MANAGER'
  | 'HOLDER'
  | 'MEMBER'
  | 'VIEWER'
  | 'GUEST';

export type UserRank = {
  key: UserRankKey;
  label: string;
  description: string;
  theme: string;
  priority: number;
};

export const USER_RANK_DETAILS: Record<UserRankKey, UserRank> = {
  GLOBAL_ADMIN: {
    key: 'GLOBAL_ADMIN',
    label: 'Global Admin',
    description: 'Full access across every organization and system setting.',
    theme: 'bg-purple-100 text-purple-700 border-purple-300',
    priority: 1,
  },
  ORGANIZATION_ADMIN: {
    key: 'ORGANIZATION_ADMIN',
    label: 'Org Admin',
    description: 'Manages a specific organization, including projects and members.',
    theme: 'bg-blue-100 text-blue-700 border-blue-300',
    priority: 2,
  },
  MANAGER: {
    key: 'MANAGER',
    label: 'Manager',
    description: 'Coordinates projects and inventory within an organization.',
    theme: 'bg-sky-100 text-sky-700 border-sky-300',
    priority: 3,
  },
  HOLDER: {
    key: 'HOLDER',
    label: 'Holder',
    description: 'Responsible for fulfilling resource requests and tracking inventory.',
    theme: 'bg-amber-100 text-amber-700 border-amber-300',
    priority: 4,
  },
  MEMBER: {
    key: 'MEMBER',
    label: 'Member',
    description: 'Participates in projects and collaborates with the team.',
    theme: 'bg-emerald-100 text-emerald-700 border-emerald-300',
    priority: 5,
  },
  VIEWER: {
    key: 'VIEWER',
    label: 'Viewer',
    description: 'Read-only access to stay informed about active projects.',
    theme: 'bg-gray-200 text-gray-700 border-gray-300',
    priority: 6,
  },
  GUEST: {
    key: 'GUEST',
    label: 'Guest',
    description: 'No assigned roles yet—ask an admin to join an organization.',
    theme: 'bg-gray-100 text-gray-600 border-gray-300',
    priority: 7,
  },
};

export function compareRanks(a: UserRank, b: UserRank) {
  return a.priority - b.priority;
}
