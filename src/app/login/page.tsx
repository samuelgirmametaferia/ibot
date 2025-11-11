"use client";
import { useState } from 'react';
import { signIn } from 'next-auth/react';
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

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [loading, setLoading] = useState(false);
    const [resendLoading, setResendLoading] = useState(false);
    const [resendMessage, setResendMessage] = useState<string | null>(null);
    const [resendError, setResendError] = useState<string | null>(null);

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await signIn('credentials', { email, password, redirect: false });
      if (res?.ok) {
        // Decide destination based on role
        try {
          const prof = await fetch('/api/profile', { cache: 'no-store' }).then(r => r.json()).catch(() => null) as { isGlobalAdmin?: boolean } | null;
          const dest = prof?.isGlobalAdmin ? '/admin/status' : '/';
          router.push(dest);
          return;
        } catch {}
        router.push('/');
        return;
      }
      throw new Error(res?.error ?? 'Invalid credentials');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  async function handleSendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      await postJSON('/api/auth/send-code', { email });
      setCodeSent(true);
      setMessage('Check your email for a 6-digit sign-in code.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to send code');
    } finally {
      setLoading(false);
    }
  }

  async function handleCodeLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await signIn('credentials', { email, code, redirect: false });
      if (res?.ok) {
        try {
          const prof = await fetch('/api/profile', { cache: 'no-store' }).then(r => r.json()).catch(() => null) as { isGlobalAdmin?: boolean } | null;
          const dest = prof?.isGlobalAdmin ? '/admin/status' : '/';
          router.push(dest);
          return;
        } catch {}
        router.push('/');
        return;
      }
      throw new Error(res?.error ?? 'Invalid code');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign in with code');
    } finally {
      setLoading(false);
    }
  }

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    setResendError(null);
    setResendMessage(null);
    setResendLoading(true);
    try {
      const result = await postJSON<{ alreadyVerified?: boolean }>(
        '/api/auth/verify-email/resend',
        { email }
      );
      if (result.alreadyVerified) {
        setResendMessage('This email is already verified. You can sign in.');
      } else {
        setResendMessage('Verification email sent. Check your inbox for the latest link.');
      }
    } catch (err) {
      setResendError(err instanceof Error ? err.message : 'Unable to send verification email');
    } finally {
      setResendLoading(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto space-y-8">
      <div>
        <h2 className="text-2xl font-semibold mb-4">Sign in with password</h2>
        <form onSubmit={handlePasswordLogin} className="space-y-3">
          <input className="border rounded w-full p-2" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required />
          <input className="border rounded w-full p-2" type="password" placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} required />
          <button className="bg-black text-white px-4 py-2 rounded disabled:opacity-50" type="submit" disabled={loading}>Sign In</button>
        </form>
        <div className="text-sm mt-2">
          <Link href="/forgot-password" className="underline">Forgot password?</Link>
        </div>
      </div>

      <div>
        <h2 className="text-2xl font-semibold mb-4">Or use a one-time code</h2>
        <form onSubmit={handleSendCode} className="space-y-3">
          <input className="border rounded w-full p-2" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required />
          <button className="border border-black text-black px-4 py-2 rounded disabled:opacity-50" type="submit" disabled={loading}>Send code</button>
        </form>
        {codeSent && (
          <form onSubmit={handleCodeLogin} className="space-y-3 mt-4">
            <input className="border rounded w-full p-2" placeholder="6-digit code" value={code} onChange={e=>setCode(e.target.value)} required />
            <button className="bg-black text-white px-4 py-2 rounded disabled:opacity-50" type="submit" disabled={loading}>Sign in with code</button>
          </form>
        )}
      </div>

      <div>
        <h2 className="text-2xl font-semibold mb-4">Need another verification email?</h2>
        <form onSubmit={handleResend} className="space-y-3">
          <input
            className="border rounded w-full p-2"
            placeholder="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <button
            className="border border-black text-black px-4 py-2 rounded disabled:opacity-50"
            type="submit"
            disabled={resendLoading}
          >
            {resendLoading ? 'Sending…' : 'Resend verification email'}
          </button>
        </form>
        {resendMessage && <p className="text-sm text-green-600 mt-2">{resendMessage}</p>}
        {resendError && <p className="text-sm text-red-600 mt-2">{resendError}</p>}
      </div>

      {message && <p className="text-sm text-green-600">{message}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="text-sm space-y-2">
        <div>
          Need an account? <Link href="/signup" className="underline">Sign up</Link>
        </div>
        <div>
          Waiting on verification? <Link href={`/verify-email${email ? `?email=${encodeURIComponent(email)}` : ''}`} className="underline">Manage verification</Link>
        </div>
      </div>
    </div>
  );
}