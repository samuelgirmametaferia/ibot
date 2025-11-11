"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';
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

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      await postJSON('/api/auth/signup', { name: name || undefined, email, password });
      router.push(`/verify-email?email=${encodeURIComponent(email)}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign up');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto">
      <h2 className="text-3xl font-semibold mb-6">Create your I-Bot account</h2>
      <form onSubmit={handleSubmit} className="space-y-4">
        <input className="border rounded w-full p-2" placeholder="Name (optional)" value={name} onChange={e=>setName(e.target.value)} />
        <input className="border rounded w-full p-2" placeholder="Email" type="email" value={email} onChange={e=>setEmail(e.target.value)} required />
        <input className="border rounded w-full p-2" placeholder="Password" type="password" value={password} onChange={e=>setPassword(e.target.value)} required />
        <input className="border rounded w-full p-2" placeholder="Confirm password" type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} required />
        <p className="text-xs text-gray-600">
          Use at least 12 characters including uppercase, lowercase, number, and symbol characters.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="bg-black text-white px-4 py-2 rounded disabled:opacity-50" type="submit" disabled={loading}>
          {loading ? 'Creating account...' : 'Sign up'}
        </button>
      </form>
      <div className="text-sm mt-4 space-y-1">
        <p>We&apos;ll email you a verification link before you can sign in.</p>
        <p>
          Already have an account? <Link href="/login" className="underline">Sign in</Link>
        </p>
      </div>
    </div>
  );
}