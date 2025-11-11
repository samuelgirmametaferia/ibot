"use client";

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import RankBadge from '@/components/rank-badge';
import type { UserRank } from '@/types/rank';
import type { SessionUser } from '@/server/auth';

async function postJSON<T = unknown>(url: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(url, {
    method: options.method ?? 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) {
    let message = 'Request failed';
    if (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string') {
      message = (data as { error: string }).error;
    }
    throw new Error(message);
  }
  return (data as T) ?? ({} as T);
}

export default function ProfileClient({ user, ranks }: { user: SessionUser; ranks: UserRank[] }) {
  const [name, setName] = useState(user.name ?? '');
  const [statusMessage, setStatusMessage] = useState(user.status ?? '');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [resending, setResending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const emailVerified = Boolean(user.emailVerified);
  const statusChars = useMemo(() => statusMessage.length, [statusMessage]);

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    setUpdating(true);
    try {
      const response = await postJSON<{ name?: string | null; status?: string | null }>(
        '/api/profile',
        {
          method: 'PATCH',
          body: {
            name: name || undefined,
            status: statusMessage.trim().length > 0 ? statusMessage : undefined,
          },
        }
      );
      setName(response.name ?? '');
      setStatusMessage(response.status ?? '');
      setFeedback('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile');
    } finally {
      setUpdating(false);
    }
  }

  async function handleResend() {
    setFeedback(null);
    setError(null);
    setDeleteError(null);
    setResending(true);
    try {
      const result = await postJSON<{ alreadyVerified?: boolean }>('/api/auth/verify-email/resend', {
        body: { email: user.email ?? '' },
      });
      if (result.alreadyVerified) {
        setFeedback('You are already verified.');
      } else {
        setFeedback('Verification email sent. Check your inbox.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification email');
    } finally {
      setResending(false);
    }
  }

  async function handleDelete() {
    const confirmation = window.confirm('This will permanently remove your account, memberships, and related requests. This cannot be undone.');
    if (!confirmation) return;

    setFeedback(null);
    setError(null);
    setDeleteError(null);
    setDeleting(true);

    try {
      await postJSON('/api/profile', { method: 'DELETE' });
      await signOut({ callbackUrl: '/signup?accountDeleted=1' });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete account');
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-xl">
      <div>
        <h2 className="text-3xl font-semibold">Your profile</h2>
        <p className="text-sm text-gray-600">Update your name, share a short status, or resend verification reminders.</p>
      </div>
      <div className="border rounded p-4 space-y-4">
        <div>
          <p className="text-xs uppercase text-gray-500">Email</p>
          <div className="flex items-center gap-2">
            <p className="text-base font-medium">{user.email}</p>
            <div className="flex flex-wrap items-center gap-1">
              {ranks.map((entry) => (
                <RankBadge key={entry.key} rank={entry} />
              ))}
            </div>
          </div>
          <p className="text-xs mt-1 text-gray-600">
            {emailVerified ? 'Verified email address.' : 'Pending verification. Check your inbox or resend a link.'}
          </p>
        </div>
        {!emailVerified && (
          <button
            type="button"
            onClick={handleResend}
            className="border border-black text-black px-4 py-2 rounded disabled:opacity-50"
            disabled={resending}
          >
            {resending ? 'Sending…' : 'Resend verification email'}
          </button>
        )}
      </div>
      <form onSubmit={handleUpdate} className="border rounded p-4 space-y-4">
        <div>
          <label className="block text-sm font-medium">Display name</label>
          <input
            className="border rounded w-full p-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your display name"
          />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label className="block text-sm font-medium">Status message</label>
            <span className="text-xs text-gray-500">{statusChars}/280</span>
          </div>
          <textarea
            className="border rounded w-full p-2 min-h-[96px] text-sm"
            value={statusMessage}
            onChange={(e) => setStatusMessage(e.target.value.slice(0, 280))}
            placeholder="Share what you're working on or how others can reach you."
          />
        </div>
        <button className="bg-black text-white px-4 py-2 rounded disabled:opacity-50" type="submit" disabled={updating}>
          {updating ? 'Saving…' : 'Save changes'}
        </button>
      </form>
      <div className="text-sm text-gray-600 space-y-1">
        <p>
          Want to join or create more organizations? Visit the <Link href="/orgs" className="underline">organizations directory</Link>.
        </p>
      </div>
      <div className="border border-red-200 bg-red-50 p-4 rounded space-y-3">
        <div>
          <h3 className="text-lg font-semibold text-red-700">Delete account</h3>
          <p className="text-sm text-red-700/80">Deleting your account removes your profile, statuses, memberships, and any projects or requests you created.</p>
        </div>
        {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}
        <button
          type="button"
          onClick={handleDelete}
          className="border border-red-600 text-red-700 px-4 py-2 rounded hover:bg-red-600 hover:text-white transition disabled:opacity-60"
          disabled={deleting}
        >
          {deleting ? 'Deleting…' : 'Delete my account'}
        </button>
      </div>
      {feedback && <p className="text-sm text-green-600">{feedback}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
