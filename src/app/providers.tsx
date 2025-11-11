"use client";
import { SessionProvider } from 'next-auth/react';
import type { Session } from 'next-auth';
import { ReactNode } from 'react';
import { ThemeProvider } from '@/components/theme-provider';

type ProvidersProps = {
  children: ReactNode;
  initialSession?: Session | null;
};

export default function Providers({ children, initialSession = null }: ProvidersProps) {
  return (
    <SessionProvider
      session={initialSession ?? undefined}
      refetchOnWindowFocus={false}
      refetchInterval={0}
      refetchWhenOffline={false}
    >
      <ThemeProvider>{children}</ThemeProvider>
    </SessionProvider>
  );
}
