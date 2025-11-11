import Link from 'next/link';
import InviteClient from './invite-client';

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;

  return (
    <div className="mx-auto max-w-xl space-y-6 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Organization Invitation</h1>
        <p className="text-sm text-gray-600">Accept an invitation to join an organization.</p>
      </header>

      {!token ? (
        <div className="rounded border bg-white p-4 text-sm text-gray-700">
          Missing invitation token. Please use the link from your email.
        </div>
      ) : (
        <InviteClient token={token} />
      )}

      <div className="text-sm text-gray-600">
        Need to sign in? <Link href="/login" className="text-blue-600 hover:underline">Go to sign in</Link>
      </div>
    </div>
  );
}
