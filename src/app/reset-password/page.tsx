import { Suspense } from 'react';
import ResetPasswordClient from './reset-password-client';

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={(
        <div className="max-w-md mx-auto">
          <h2 className="text-2xl font-semibold mb-4">Reset password</h2>
          <p className="text-sm text-gray-600">Loading reset link…</p>
        </div>
      )}
    >
      <ResetPasswordClient />
    </Suspense>
  );
}