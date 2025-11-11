"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function InviteClient({ token }: { token: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState<string>('');

  async function accept() {
    setStatus('working');
    setMessage('Accepting your invitation…');
    try {
      const res = await fetch('/api/orgs/invites/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to accept invitation');
      }
      const slug: string | undefined = data?.slug;
      setStatus('done');
      setMessage('Invitation accepted. Redirecting…');
      setTimeout(() => {
        if (slug) router.replace(`/orgs/${slug}`);
        else router.replace('/orgs');
      }, 800);
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof Error ? err.message : 'Unable to accept invitation.');
    }
  }

  useEffect(() => {
    accept();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <div className="rounded border bg-white p-4">
      {status === 'working' && <p className="text-sm text-gray-700">{message}</p>}
      {status === 'done' && <p className="text-sm text-green-700">{message}</p>}
      {status === 'error' && (
        <div className="space-y-3">
          <p className="text-sm text-red-700">{message}</p>
          <button
            type="button"
            onClick={accept}
            className="rounded border border-blue-500 px-3 py-1 text-sm text-blue-600 hover:bg-blue-500 hover:text-white"
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
