"use client";

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';

type OrganizationSummary = {
  id: string;
  name: string;
  slug: string;
  visibility: 'PUBLIC' | 'PRIVATE';
};

interface Props {
  initialOrganizations: OrganizationSummary[];
}

type OrganizationsResponse = {
  organizations: OrganizationSummary[];
};

export default function OrgsPageClient({ initialOrganizations }: Props) {
  const { status } = useSession();
  const [organizations, setOrganizations] = useState<OrganizationSummary[]>(initialOrganizations);
  const [loadingUserOrganizations, setLoadingUserOrganizations] = useState(false);

  useEffect(() => {
    if (status !== 'authenticated') {
      setOrganizations(initialOrganizations);
      setLoadingUserOrganizations(false);
      return;
    }

    let cancelled = false;
    setLoadingUserOrganizations(true);

    void fetch('/api/orgs', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to load organizations: ${response.status}`);
        }
        const payload = (await response.json()) as OrganizationsResponse;
        if (!cancelled && Array.isArray(payload.organizations)) {
          setOrganizations(payload.organizations);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          console.error(error);
          setOrganizations(initialOrganizations);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingUserOrganizations(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [status, initialOrganizations]);

  const emptyStateMessage = useMemo(() => {
    if (loadingUserOrganizations) {
      return 'Loading your organizations…';
    }
    return 'No organizations available.';
  }, [loadingUserOrganizations]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold">Organizations</h2>
        <Link className="text-sm underline" href="/">Back</Link>
      </div>
      <ul className="space-y-2">
        {organizations.map((org) => (
          <li key={org.id} className="border rounded p-3">
            <div className="flex items-center gap-2">
              <div className="font-medium">{org.name}</div>
              <span
                className={`text-[11px] uppercase tracking-wide border px-2 py-0.5 rounded ${org.visibility === 'PRIVATE' ? 'border-red-500 text-red-600' : 'border-green-500 text-green-600'}`}
              >
                {org.visibility.toLowerCase()}
              </span>
            </div>
            <div className="text-xs text-gray-600">/{org.slug}</div>
            <div className="mt-2 text-sm space-x-3">
              <Link className="underline" href={`/orgs/${org.slug}`}>Overview</Link>
              <Link className="underline" href={`/orgs/${org.slug}/projects`}>Projects</Link>
              <Link className="underline" href={`/orgs/${org.slug}/inventory`}>Inventory</Link>
            </div>
          </li>
        ))}
        {organizations.length === 0 && (
          <li className="text-sm text-gray-600">{emptyStateMessage}</li>
        )}
      </ul>
    </div>
  );
}
