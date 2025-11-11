'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { signOut, useSession } from 'next-auth/react';
import RankBadge from '@/components/rank-badge';
import type { UserRank } from '@/types/rank';
import ThemeToggle from '@/components/theme-toggle';
import { useTheme } from '@/components/theme-provider';
import type { SessionUser } from '@/server/auth';

type RankResponse = {
  ranks: UserRank[];
  isGlobalAdmin: boolean;
};

export default function HeaderNav() {
  const { data: session, status } = useSession();
  const [isPending, startTransition] = useTransition();
  const { theme, toggleTheme, ready } = useTheme();
  const [ranks, setRanks] = useState<UserRank[]>([]);
  const [isGlobalAdmin, setIsGlobalAdmin] = useState(false);
  const [loadingRanks, setLoadingRanks] = useState(false);
  const sessionUserId = (session?.user as SessionUser | undefined)?.id ?? null;

  useEffect(() => {
    if (status !== 'authenticated' || !sessionUserId) {
      setRanks([]);
      setIsGlobalAdmin(false);
      setLoadingRanks(false);
      return;
    }

    let cancelled = false;
    setLoadingRanks(true);

  void fetch('/api/profile', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to load ranks: ${response.status}`);
        }
        const payload = (await response.json()) as RankResponse;
        if (!cancelled) {
          setRanks(Array.isArray(payload.ranks) ? payload.ranks : []);
          setIsGlobalAdmin(Boolean(payload.isGlobalAdmin));
        }
      })
      .catch((error) => {
        if (!cancelled) {
          console.error(error);
          setRanks([]);
          setIsGlobalAdmin(false);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingRanks(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [status, sessionUserId]);

  const rankBadges = useMemo(() => {
    if (ranks.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1">
        {ranks.map((entry) => (
          <RankBadge key={entry.key} rank={entry} />
        ))}
      </div>
    );
  }, [ranks]);

  const handleSignOut = () => {
    startTransition(() => {
      void signOut({ callbackUrl: '/' });
    });
  };

  const showAuthLinks = status !== 'loading' && !session;

  return (
    <nav className="text-sm text-gray-700 dark:text-gray-200 flex gap-3 sm:gap-4 items-center flex-wrap">
      <Link href="/" className="hover:underline">Home</Link>
      <Link href="/orgs" className="hover:underline">Organizations</Link>
      {session && isGlobalAdmin && (
        <>
          <Link href="/admin/status" className="hover:underline">Status controls</Link>
          <Link href="/orgs/manage" className="hover:underline">Manage orgs</Link>
        </>
      )}
      <button
        type="button"
        onClick={toggleTheme}
        disabled={!ready}
        className="rounded border border-gray-300 dark:border-gray-600 px-2 py-1 text-xs font-medium text-gray-700 dark:text-gray-200 transition hover:bg-black hover:text-white disabled:opacity-50"
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      >
        <span aria-hidden="true">{theme === 'dark' ? '🌙' : '☀️'}</span>
      </button>
      {session ? (
        <>
          <div className="flex items-center gap-2">
            <Link href="/profile" className="hover:underline">Profile</Link>
            {loadingRanks ? (
              <span className="text-xs text-gray-500">Checking ranks…</span>
            ) : (
              rankBadges
            )}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="hover:underline disabled:opacity-60"
            disabled={isPending}
          >
            {isPending ? 'Signing out…' : 'Sign out'}
          </button>
        </>
      ) : (
        <>
          {showAuthLinks && (
            <>
              <Link href="/login" className="hover:underline">Login</Link>
              <Link href="/signup" className="hover:underline">Sign up</Link>
            </>
          )}
        </>
      )}
      <ThemeToggle />
    </nav>
  );
}
