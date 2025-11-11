"use client";

import { useEffect, useState } from 'react';

type Props = {
  initialEmail: string;
  token: string | null;
};

async function postJSON<T = unknown>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T) : ({} as T);
  if (!res.ok) {
    const message = (data as { error?: string }).error ?? 'Request failed';
    throw new Error(message);
  }
  return data;
}

export default function VerifyEmailClient({ initialEmail, token }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    setStatus(null);
    setError(null);
    postJSON<{ success: boolean; alreadyVerified?: boolean }>('/api/auth/verify-email', { token })
      .then((response) => {
        if (response.alreadyVerified) {
          setStatus('Your email was already verified. You can sign in now.');
        } else {
          setStatus('Success! Your email is now verified. You can sign in.');
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Unable to verify email');
      })
      .finally(() => setLoading(false));
  }, [token]);

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    setError(null);
    setLoading(true);
    try {
      const result = await postJSON<{ alreadyVerified?: boolean }>('/api/auth/verify-email/resend', { email });
      if (result.alreadyVerified) {
        setStatus('This email is already verified. You can sign in.');
      } else {
        setStatus('Verification email sent. Check your inbox.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification email');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto space-y-6">
      <div>
        <h2 className="text-3xl font-semibold">Verify your email</h2>
        <p className="text-gray-700 mt-2 text-sm">
          We require a verified email address before granting access. Check your inbox for a message from us and click the verification link.
        </p>
      </div>
      <form onSubmit={handleResend} className="space-y-3">
        <label className="block text-sm font-medium">Email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="border rounded w-full p-2"
          placeholder="you@example.com"
        />
        <button
          type="submit"
          className="bg-black text-white px-4 py-2 rounded disabled:opacity-50"
          disabled={loading}
        >
          {loading ? 'Sending…' : 'Resend verification email'}
        </button>
      </form>
      {status && <p className="text-sm text-green-600">{status}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
