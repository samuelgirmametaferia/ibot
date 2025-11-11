import VerifyEmailClient from './verify-email-client';

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; email?: string }>;
}) {
  const params = await searchParams;
  return <VerifyEmailClient initialEmail={params.email ?? ''} token={params.token ?? null} />;
}
