"use client";

import { useState, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

async function postJSON<T = unknown>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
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

export default function ResetPasswordClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = useMemo(() => searchParams.get('token') ?? '', [searchParams]);

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!token) {
    return (
      <div className="max-w-md mx-auto">
        <h2 className="text-2xl font-semibold mb-4">Reset password</h2>
        <p className="text-red-600">Invalid reset link.</p>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      await postJSON('/api/auth/password/reset', { token, password });
      router.push('/login');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to reset password');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto">
      <h2 className="text-3xl font-semibold mb-6">Set a new password</h2>
      <form onSubmit={handleSubmit} className="space-y-4">
        <input className="border rounded w-full p-2" placeholder="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <input className="border rounded w-full p-2" placeholder="Confirm password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        <p className="text-xs text-gray-600">
          Passwords must be at least 12 characters and include uppercase, lowercase, number, and symbol characters.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="bg-black text-white px-4 py-2 rounded disabled:opacity-50" type="submit" disabled={loading}>
          {loading ? 'Updating...' : 'Update password'}
        </button>
      </form>
    </div>
  );
}
