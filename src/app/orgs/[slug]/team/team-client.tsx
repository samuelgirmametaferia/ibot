"use client";

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import RankBadge from '@/components/rank-badge';
import type { UserRank } from '@/types/rank';
import { formatDate, formatDateTime } from '@/lib/datetime';

type OrgRole = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';

type TeamMember = {
  id: string;
  email: string;
  name: string | null;
  status: string | null;
  orgRoles: OrgRole[];
  ranks: UserRank[];
  highestPriority: number;
  isGlobalAdmin: boolean;
};

type InviteStatus = 'pending' | 'accepted' | 'cancelled' | 'expired';

type InviteEntry = {
  id: string;
  email: string;
  role: OrgRole;
  status: InviteStatus;
  createdAt: string;
  expiresAt: string;
  inviter: { name: string | null; email: string | null } | null;
  message: string | null;
};

type Props = {
  slug: string;
  organizationName: string;
  members: TeamMember[];
  invites: InviteEntry[];
  viewerId: string | null;
  viewerHighestPriority: number;
  canManageMembers: boolean;
  allowedInviteRoles: OrgRole[];
  viewerEmail: string | null;
  bans: BanEntry[];
  canBanMembers: boolean;
  viewerIsGlobalAdmin: boolean;
};

type BanEntry = {
  id: string;
  reason: string | null;
  createdAt: string;
  user: { id: string; email: string; name: string | null };
  bannedBy: { id: string; email: string | null; name: string | null } | null;
};

const ROLE_LABEL: Record<OrgRole, string> = {
  GLOBAL_ADMIN: 'Global admin',
  ORGANIZATION_ADMIN: 'Org admin',
  MANAGER: 'Manager',
  HOLDER: 'Holder',
  MEMBER: 'Member',
  VIEWER: 'Viewer',
};

function formatRole(role: OrgRole) {
  return ROLE_LABEL[role] ?? role;
}

function formatTimestamp(value: string) {
  return formatDate(value);
}

export default function TeamClient({
  slug,
  organizationName,
  members: initialMembers,
  invites: initialInvites,
  viewerId,
  viewerHighestPriority,
  canManageMembers,
  allowedInviteRoles,
  viewerEmail,
  bans: initialBans,
  canBanMembers,
  viewerIsGlobalAdmin,
}: Props) {
  const router = useRouter();
  const [members, setMembers] = useState<TeamMember[]>(initialMembers);
  const [invites, setInvites] = useState<InviteEntry[]>(initialInvites);
  const [pendingMemberId, setPendingMemberId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bans, setBans] = useState<BanEntry[]>(initialBans);
  const [banPendingId, setBanPendingId] = useState<string | null>(null);
  const [unbanningId, setUnbanningId] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrgRole>(allowedInviteRoles[0] ?? 'MEMBER');
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteStatus, setInviteStatus] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [cancelingInviteId, setCancelingInviteId] = useState<string | null>(null);

  const teamSummary = useMemo(() => {
    const total = members.length;
    const adminCount = members.filter((member) => member.orgRoles.includes('ORGANIZATION_ADMIN')).length;
    const managerCount = members.filter((member) => member.orgRoles.includes('MANAGER')).length;
    return { total, adminCount, managerCount };
  }, [members]);

  function canRemove(member: TeamMember) {
    if (member.id === viewerId) return true;
    if (!canManageMembers) return false;
    return member.highestPriority >= viewerHighestPriority;
  }

  function canBan(member: TeamMember) {
    if (!canBanMembers) return false;
    if (member.id === viewerId) return false;
    if (member.isGlobalAdmin && !viewerIsGlobalAdmin) return false;
    return member.highestPriority >= viewerHighestPriority;
  }

  async function handleRemove(member: TeamMember) {
    if (!canRemove(member)) return;

    const confirmText = member.id === viewerId
      ? 'Leave this organization? You’ll lose access to its projects and resources.'
      : `Remove ${member.name ?? member.email} from the organization?`;
    if (!window.confirm(confirmText)) return;

    setFeedback(null);
    setError(null);
    setPendingMemberId(member.id);
    try {
      const res = await fetch(`/api/orgs/${slug}/members`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: member.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to update membership');
      }
      setMembers((prev) => prev.filter((entry) => entry.id !== member.id));
      setFeedback(member.id === viewerId ? 'You left this organization.' : `${member.name ?? member.email} was removed.`);
      if (member.id === viewerId) {
        setTimeout(() => router.push('/orgs'), 1500);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update membership');
    } finally {
      setPendingMemberId(null);
    }
  }

  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    setInviteStatus(null);
    setInviteError(null);
    setFeedback(null);

    const email = inviteEmail.trim();
    if (!email) {
      setInviteError('Enter an email address.');
      return;
    }

    setInviteSubmitting(true);
    try {
      const res = await fetch(`/api/orgs/${slug}/invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          role: inviteRole,
          message: inviteMessage.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to send invite');
      }
      const invite: InviteEntry | undefined = data?.invite;
      if (invite) {
        setInvites((prev) => {
          const existingIndex = prev.findIndex((entry) => entry.id === invite.id);
          if (existingIndex >= 0) {
            const copy = [...prev];
            copy[existingIndex] = invite;
            return copy;
          }
          return [invite, ...prev];
        });
      }
      setInviteStatus(`Invitation sent to ${email}.`);
      setInviteEmail('');
      setInviteMessage('');
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Unable to send invite');
    } finally {
      setInviteSubmitting(false);
    }
  }

  async function handleCancelInvite(invite: InviteEntry) {
    if (invite.status !== 'pending') return;
    if (!window.confirm(`Cancel the invitation for ${invite.email}?`)) return;

    setCancelingInviteId(invite.id);
    setInviteStatus(null);
    setInviteError(null);
    try {
      const res = await fetch(`/api/orgs/${slug}/invites/${invite.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to cancel invite');
      }
      setInvites((prev) => prev.map((entry) => (entry.id === invite.id ? { ...entry, status: 'cancelled' } : entry)));
      setInviteStatus(`Invitation for ${invite.email} cancelled.`);
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Unable to cancel invite');
    } finally {
      setCancelingInviteId(null);
    }
  }

  const hasInviteAbility = canManageMembers && allowedInviteRoles.length > 0;

  async function handleBan(member: TeamMember) {
    if (!canBan(member)) return;
    const confirmMessage = `Ban ${member.name ?? member.email}? They will lose access to this organization until reinstated.`;
    if (!window.confirm(confirmMessage)) return;

    setFeedback(null);
    setError(null);
    setBanPendingId(member.id);
    try {
      const res = await fetch(`/api/orgs/${slug}/bans`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: member.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to ban member');
      }
      const ban: BanEntry | undefined = data?.ban;
      if (ban) {
        setBans((prev) => [ban, ...prev.filter((entry) => entry.user.id !== ban.user.id)]);
      }
      setMembers((prev) => prev.filter((entry) => entry.id !== member.id));
      setFeedback(`${member.name ?? member.email} has been banned from this organization.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to ban member');
    } finally {
      setBanPendingId(null);
    }
  }

  async function handleUnban(ban: BanEntry) {
    if (!canBanMembers) return;
    if (!window.confirm(`Reinstate ${ban.user.name ?? ban.user.email}?`)) return;

    setFeedback(null);
    setError(null);
    setUnbanningId(ban.id);
    try {
      const res = await fetch(`/api/orgs/${slug}/bans`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: ban.user.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to lift ban');
      }
      setBans((prev) => prev.filter((entry) => entry.id !== ban.id));
      setFeedback(`${ban.user.name ?? ban.user.email} is reinstated. Invite them again to restore access.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to lift ban');
    } finally {
      setUnbanningId(null);
    }
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold">Team · {organizationName}</h1>
        <p className="text-sm text-gray-600">Manage who can collaborate on projects, track inventory, and fulfill requests.</p>
        <p className="text-xs text-gray-500">
          {teamSummary.total} members • {teamSummary.adminCount} admins • {teamSummary.managerCount} managers
        </p>
      </header>

      {hasInviteAbility && (
        <section className="border border-gray-200 rounded-lg bg-white p-5 space-y-4">
          <div>
            <h2 className="text-xl font-semibold">Invite someone new</h2>
            <p className="text-sm text-gray-600">Send a role-based invitation. They&apos;ll get an email with a link to join.</p>
          </div>
          <form onSubmit={handleInviteSubmit} className="grid gap-4 md:grid-cols-2">
            <label className="space-y-2 text-sm">
              <span className="font-medium">Email address</span>
              <input
                type="email"
                className="w-full rounded border border-gray-300 p-2"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="crew@example.com"
                required
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">Role</span>
              <select
                className="w-full rounded border border-gray-300 p-2"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as OrgRole)}
              >
                {allowedInviteRoles.map((role) => (
                  <option key={role} value={role}>
                    {formatRole(role)}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-2 text-sm md:col-span-2">
              <span className="font-medium">Message (optional)</span>
              <textarea
                className="w-full rounded border border-gray-300 p-2"
                value={inviteMessage}
                onChange={(e) => setInviteMessage(e.target.value.slice(0, 500))}
                placeholder="Add context so they know what they&apos;ll be responsible for."
                rows={3}
              />
              <span className="text-xs text-gray-500">Sends from {viewerEmail ?? 'your account'}.</span>
            </label>
            <div className="md:col-span-2 flex items-center gap-3">
              <button
                type="submit"
                className="rounded bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                disabled={inviteSubmitting}
              >
                {inviteSubmitting ? 'Sending…' : 'Send invitation'}
              </button>
              {inviteStatus && <span className="text-sm text-green-600">{inviteStatus}</span>}
              {inviteError && <span className="text-sm text-red-600">{inviteError}</span>}
            </div>
          </form>
        </section>
      )}

      {invites.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-xl font-semibold">Invitations</h2>
            <p className="text-sm text-gray-600">Track pending invites and revoke them if plans change.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left border-b text-xs uppercase tracking-wide text-gray-500">
                  <th className="py-2">Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Sent</th>
                  <th>Expires</th>
                  <th className="w-32"></th>
                </tr>
              </thead>
              <tbody>
                {invites.map((invite) => (
                  <tr key={invite.id} className="border-b">
                    <td className="py-2 font-medium text-gray-900">{invite.email}</td>
                    <td>{formatRole(invite.role)}</td>
                    <td className="capitalize text-gray-700">{invite.status}</td>
                    <td className="text-gray-500">{formatTimestamp(invite.createdAt)}</td>
                    <td className="text-gray-500">{formatTimestamp(invite.expiresAt)}</td>
                    <td className="text-right">
                      {invite.status === 'pending' && canManageMembers && (
                        <button
                          type="button"
                          onClick={() => handleCancelInvite(invite)}
                          className="rounded border border-red-500 px-3 py-1 text-xs text-red-600 transition hover:bg-red-500 hover:text-white disabled:opacity-60"
                          disabled={cancelingInviteId === invite.id}
                        >
                          {cancelingInviteId === invite.id ? 'Canceling…' : 'Cancel'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(bans.length > 0 || canBanMembers) && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-semibold">Banned users</h2>
              <p className="text-sm text-gray-600">Reinstate access when circumstances change.</p>
            </div>
          </div>
          {bans.length === 0 ? (
            <div className="rounded border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-500">
              No banned users.
            </div>
          ) : (
            <div className="space-y-3">
              {bans.map((ban) => (
                <div key={ban.id} className="rounded-lg border border-gray-200 bg-white p-4 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-gray-900">{ban.user.name ?? ban.user.email}</div>
                      <div className="text-xs text-gray-500">{ban.user.email}</div>
                      <div className="text-xs text-gray-500">
                        Banned {formatDateTime(ban.createdAt)} by{' '}
                        {ban.bannedBy?.name ?? ban.bannedBy?.email ?? 'an administrator'}
                      </div>
                      {ban.reason && <div className="text-xs text-red-600">Reason: {ban.reason}</div>}
                    </div>
                    {canBanMembers && (
                      <button
                        type="button"
                        className="rounded border border-green-500 px-3 py-1 text-xs text-green-700 transition hover:bg-green-500 hover:text-white disabled:opacity-60"
                        onClick={() => handleUnban(ban)}
                        disabled={unbanningId === ban.id}
                      >
                        {unbanningId === ban.id ? 'Reinstating…' : 'Reinstate'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold">Members</h2>
            <p className="text-sm text-gray-600">See everyone with access and their badges.</p>
          </div>
          {feedback && <span className="text-sm text-green-600">{feedback}</span>}
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
        <div className="space-y-3">
          {members.map((member) => (
            <div key={member.id} className="rounded-lg border border-gray-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-gray-900">{member.name ?? member.email}</div>
                  <div className="text-xs text-gray-500">{member.email}</div>
                  {member.status && <div className="mt-1 text-xs text-gray-600">{member.status}</div>}
                  <div className="mt-2 flex flex-wrap gap-1">
                    {member.ranks.map((rank) => (
                      <RankBadge key={rank.key} rank={rank} />
                    ))}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <div className="flex flex-wrap justify-end gap-1">
                    {member.orgRoles.map((role) => (
                      <span
                        key={role}
                        className="rounded border border-gray-300 bg-gray-100 px-2 py-0.5 text-[11px] uppercase tracking-wide text-gray-700"
                      >
                        {formatRole(role)}
                      </span>
                    ))}
                  </div>
                  {canRemove(member) && (
                    <button
                      type="button"
                      onClick={() => handleRemove(member)}
                      className="rounded border border-red-500 px-3 py-1 text-xs text-red-600 transition hover:bg-red-500 hover:text-white disabled:opacity-60"
                      disabled={pendingMemberId === member.id}
                    >
                      {member.id === viewerId
                        ? pendingMemberId === member.id ? 'Leaving…' : 'Leave org'
                        : pendingMemberId === member.id ? 'Removing…' : 'Remove'}
                    </button>
                  )}
                  {canBan(member) && (
                    <button
                      type="button"
                      onClick={() => handleBan(member)}
                      className="rounded border border-red-500 px-3 py-1 text-xs text-red-600 transition hover:bg-red-500 hover:text-white disabled:opacity-60"
                      disabled={banPendingId === member.id}
                    >
                      {banPendingId === member.id ? 'Banning…' : 'Ban'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {members.length === 0 && (
            <div className="rounded border border-dashed border-gray-300 bg-gray-50 p-8 text-center text-sm text-gray-500">
              No members yet.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
