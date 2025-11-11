"use client";

import { useEffect, useMemo, useState } from 'react';
import { formatDateTime } from '@/lib/datetime';

const QUICK_BAN_REASONS = [
  'Code of conduct violation',
  'Security concern',
  'Spam or abuse',
];

type UserRow = {
  id: string;
  email: string;
  name: string | null;
  status: string;
  emailVerified: string | null;
  createdAt: string;
  isGloballyBanned: boolean;
};

type Props = {
  users: UserRow[];
  currentAdminEmail: string | null;
  currentAdminName: string | null;
  bans: GlobalBan[];
};

type GlobalBan = {
  id: string;
  reason: string | null;
  createdAt: string;
  user: { id: string; email: string; name: string | null };
  bannedBy: { id: string; email: string | null; name: string | null } | null;
};

export default function StatusControlsClient({ users, currentAdminEmail, currentAdminName, bans }: Props) {
  const [rows, setRows] = useState<UserRow[]>(users);
  const [drafts, setDrafts] = useState<Record<string, string>>(() => (
    users.reduce<Record<string, string>>((acc, user) => {
      acc[user.id] = user.status ?? '';
      return acc;
    }, {})
  ));
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [globalBans, setGlobalBans] = useState<GlobalBan[]>(bans);
  const [banFeedback, setBanFeedback] = useState<string | null>(null);
  const [banError, setBanError] = useState<string | null>(null);
  const [banPendingId, setBanPendingId] = useState<string | null>(null);

  useEffect(() => {
    setRows(users);
    setDrafts(
      users.reduce<Record<string, string>>((acc, user) => {
        acc[user.id] = user.status ?? '';
        return acc;
      }, {})
    );
  }, [users]);

  useEffect(() => {
    setGlobalBans(bans);
    const bannedIds = new Set(bans.map((ban) => ban.user.id));
    setRows((prev) => prev.map((row) => ({ ...row, isGloballyBanned: bannedIds.has(row.id) })));
  }, [bans]);

  useEffect(() => {
    if (!banFeedback) return;
    const timeout = window.setTimeout(() => setBanFeedback(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [banFeedback]);

  useEffect(() => {
    if (!banError) return;
    const timeout = window.setTimeout(() => setBanError(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [banError]);

  const filtered = useMemo(() => {
    if (!query.trim()) return rows;
    const lower = query.trim().toLowerCase();
    return rows.filter((user) => {
      const haystack = `${user.email} ${user.name ?? ''}`.toLowerCase();
      return haystack.includes(lower);
    });
  }, [rows, query]);

  function handleDraftChange(userId: string, next: string) {
    setDrafts((prev) => ({ ...prev, [userId]: next.slice(0, 280) }));
  }

  async function saveStatus(user: UserRow) {
    setPendingId(user.id);
    setFeedback(null);
    setError(null);
    const draft = drafts[user.id]?.trim() ?? '';
    try {
      const res = await fetch('/api/admin/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, status: draft.length > 0 ? draft : undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to update status');
      }
      const nextStatus = (data?.user?.status as string | undefined) ?? '';
      setRows((prev) => prev.map((row) => (row.id === user.id ? { ...row, status: nextStatus } : row)));
      setDrafts((prev) => ({ ...prev, [user.id]: nextStatus }));
      setFeedback(`Updated status for ${user.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status');
    } finally {
      setPendingId(null);
    }
  }

  async function handleBanAction(user: UserRow, mode: 'ban' | 'unban') {
    setBanFeedback(null);
    setBanError(null);
    setBanPendingId(user.id);
    try {
      if (mode === 'unban') {
        const res = await fetch('/api/admin/bans', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: user.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to lift global ban');
        }
        setGlobalBans((prev) => prev.filter((ban) => ban.user.id !== user.id));
        setRows((prev) => prev.map((row) => (row.id === user.id ? { ...row, isGloballyBanned: false } : row)));
        setBanFeedback(`${user.email} is no longer globally banned.`);
      } else {
        const defaultReason = QUICK_BAN_REASONS[0] ?? '';
        const reason = window.prompt('Provide a brief reason for the global ban.', defaultReason)?.trim() ?? '';
        if (!reason) {
          setBanError('Global ban cancelled — a short reason keeps the team aligned.');
          setBanPendingId(null);
          return;
        }
        const res = await fetch('/api/admin/bans', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: user.id, reason }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to apply global ban');
        }
        const ban = data?.ban as GlobalBan | undefined;
        if (ban) {
          setGlobalBans((prev) => [ban, ...prev.filter((entry) => entry.user.id !== ban.user.id)]);
        }
        setRows((prev) => prev.map((row) => (row.id === user.id ? { ...row, isGloballyBanned: true } : row)));
        setBanFeedback(`${user.email} is now banned across I-Bot.`);
      }
    } catch (err) {
      setBanError(err instanceof Error ? err.message : 'Unable to update ban');
    } finally {
      setBanPendingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-gray-900 dark:text-gray-100">User status controls</h1>
        <p className="text-sm text-gray-700 dark:text-gray-300 mt-2">
          Share quick updates across the team. Update or clear user status messages when needed.
        </p>
        <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
          Managing as {currentAdminName ?? currentAdminEmail ?? 'a global admin'}.
        </p>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <label className="text-sm text-gray-700 dark:text-gray-300 flex-1">
          <span className="sr-only">Search users</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email"
            className="border border-gray-300 dark:border-gray-600 rounded w-full p-2 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
          />
        </label>
        <span className="text-xs text-gray-600 dark:text-gray-400">
          Showing {filtered.length} of {rows.length} users
        </span>
      </div>

      {(banFeedback || banError) && (
        <div
          className={`rounded border px-3 py-2 text-sm ${banError ? 'border-red-200 bg-red-100 text-red-700' : 'border-green-200 bg-green-100 text-green-700'}`}
        >
          {banError ?? banFeedback}
        </div>
      )}

      <div className="space-y-4">
        {filtered.map((user) => {
          const draft = drafts[user.id] ?? '';
          const dirty = draft !== (user.status ?? '');
          const charCount = draft.length;
          const saving = pendingId === user.id;

          return (
            <div key={user.id} className="border border-gray-200 dark:border-gray-700 rounded p-4 space-y-3 bg-white dark:bg-gray-900/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-sm text-gray-800 dark:text-gray-100">{user.email}</div>
                  <div className="text-xs text-gray-600 dark:text-gray-400">{user.name ?? 'No display name'}</div>
                  {user.isGloballyBanned && (
                    <span className="mt-1 inline-flex items-center gap-1 rounded border border-red-400 bg-red-50 px-2 py-0.5 text-[11px] uppercase tracking-wide text-red-600">
                      Globally banned
                    </span>
                  )}
                </div>
                <div>
                  {user.emailVerified ? (
                    <span className="text-[11px] uppercase tracking-wide text-green-600 border border-green-500 px-2 py-0.5 rounded">
                      Verified
                    </span>
                  ) : (
                    <span className="text-[11px] uppercase tracking-wide text-orange-600 border border-orange-500 px-2 py-0.5 rounded">
                      Pending verification
                    </span>
                  )}
                </div>
              </div>
              <textarea
                className="border rounded w-full p-2 min-h-[96px] text-sm"
                value={draft}
                onChange={(e) => handleDraftChange(user.id, e.target.value)}
                placeholder="No status set. Add a quick note or leave blank to clear."
              />
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>{charCount}/280</span>
                <div className="flex gap-2">
                  {dirty && (
                    <button
                      type="button"
                      className="text-gray-600 underline"
                      onClick={() => setDrafts((prev) => ({ ...prev, [user.id]: user.status ?? '' }))}
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => saveStatus(user)}
                    disabled={saving || !dirty}
                    className="bg-black text-white px-3 py-1.5 rounded disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBanAction(user, user.isGloballyBanned ? 'unban' : 'ban')}
                    className="rounded border border-red-500 bg-red-50 px-3 py-1 text-xs font-medium text-red-600 transition hover:bg-red-500 hover:text-white disabled:opacity-50 dark:border-red-400 dark:bg-red-500/10 dark:text-red-300"
                    disabled={banPendingId === user.id}
                  >
                    {banPendingId === user.id
                      ? user.isGloballyBanned ? 'Unbanning…' : 'Banning…'
                      : user.isGloballyBanned ? 'Unban' : 'Ban globally'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="border border-dashed border-gray-200 dark:border-gray-700 rounded p-8 text-center text-sm text-gray-600 dark:text-gray-400">
            No users matched your search.
          </div>
        )}
      </div>

      <section className="rounded border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-700">Active global bans</h2>
            <p className="text-xs text-gray-500 mt-1">
              Review and lift bans from anywhere. Reasons help other admins understand what happened.
            </p>
          </div>
          <span className="text-xs uppercase tracking-wide text-gray-500">
            {globalBans.length} active
          </span>
        </div>

        <div className="mt-4 space-y-3">
          {globalBans.length === 0 && (
            <div className="rounded border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">
              No active bans. Everyone has full access.
            </div>
          )}

          {globalBans.map((ban) => {
            const userRow =
              rows.find((row) => row.id === ban.user.id) ?? {
                id: ban.user.id,
                email: ban.user.email,
                name: ban.user.name,
                status: '',
                emailVerified: null,
                createdAt: ban.createdAt,
                isGloballyBanned: true,
              };
            const isProcessing = banPendingId === ban.user.id;
            return (
              <div key={ban.id} className="rounded border border-gray-200 bg-gray-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-medium text-sm text-gray-700">{ban.user.email}</div>
                    <div className="text-xs text-gray-500">{ban.user.name ?? 'No display name'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleBanAction(userRow, 'unban')}
                    className="rounded border border-gray-300 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-900 hover:text-white transition disabled:opacity-60"
                    disabled={isProcessing}
                  >
                    {isProcessing ? 'Unbanning…' : 'Lift ban'}
                  </button>
                </div>
                <dl className="mt-3 space-y-1 text-xs text-gray-500">
                  <div className="flex flex-wrap gap-2">
                    <dt className="font-medium text-gray-600">Reason:</dt>
                    <dd className="text-gray-500">{ban.reason ?? 'No context provided'}</dd>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <dt className="font-medium text-gray-600">Banned:</dt>
                    <dd className="text-gray-500">{formatDateTime(ban.createdAt)}</dd>
                  </div>
                  {ban.bannedBy && (
                    <div className="flex flex-wrap gap-2">
                      <dt className="font-medium text-gray-600">By:</dt>
                      <dd className="text-gray-500">{ban.bannedBy.name ?? ban.bannedBy.email ?? 'Global admin'}</dd>
                    </div>
                  )}
                </dl>
              </div>
            );
          })}
        </div>
      </section>

      {feedback && <p className="text-sm text-green-600">{feedback}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
