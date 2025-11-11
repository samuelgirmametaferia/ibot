"use client";
import { useState } from 'react';
import Link from 'next/link';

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

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setLoading(true);
    try {
      await postJSON('/api/auth/password/forgot', { email });
      setMessage('If that email is registered, you will receive a reset link shortly.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to send reset email');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto">
      <h2 className="text-3xl font-semibold mb-6">Forgot password</h2>
      <p className="text-sm text-gray-700 mb-4">
        Enter your email and we will send you a link to reset your password.
      </p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <input className="border rounded w-full p-2" placeholder="Email" type="email" value={email} onChange={e=>setEmail(e.target.value)} required />
        <button className="bg-black text-white px-4 py-2 rounded disabled:opacity-50" type="submit" disabled={loading}>
          {loading ? 'Sending...' : 'Send reset link'}
        </button>
      </form>
      {message && <p className="text-sm text-green-600 mt-4">{message}</p>}
      {error && <p className="text-sm text-red-600 mt-4">{error}</p>}
      <p className="text-sm mt-4">
        Remembered it? <Link href="/login" className="underline">Back to login</Link>
      </p>
    </div>
  );
}