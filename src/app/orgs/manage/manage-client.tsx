"use client";

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { OrganizationVisibility } from '@prisma/client';
import { formatDate } from '@/lib/datetime';

type OrgAdmin = { id: string; name: string | null; email: string | null };
type OrgSummary = {
  id: string;
  name: string;
  slug: string;
  visibility: OrganizationVisibility;
  createdAt: string;
  admins: OrgAdmin[];
};

type GlobalAdmin = {
  id: string;
  email: string;
  name: string | null;
  emailVerified: string | null;
};

const visibilityOptions: Array<{ label: string; value: OrganizationVisibility }> = [
  { label: 'Public (visible to everyone)', value: 'PUBLIC' },
  { label: 'Private (members only)', value: 'PRIVATE' },
];

type Props = {
  organizations: OrgSummary[];
  adminName: string | null;
  globalAdmins: GlobalAdmin[];
  currentAdminEmail: string | null;
};

export default function ManageOrgsClient({ organizations, adminName, globalAdmins, currentAdminEmail }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [orgList, setOrgList] = useState<OrgSummary[]>(organizations);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [visibility, setVisibility] = useState<OrganizationVisibility>('PUBLIC');
  const [localAdminEmail, setLocalAdminEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [globalAdminEmail, setGlobalAdminEmail] = useState('');
  const [globalAdminName, setGlobalAdminName] = useState('');
  const [globalAdminStatus, setGlobalAdminStatus] = useState<string | null>(null);
  const [globalAdminError, setGlobalAdminError] = useState<string | null>(null);
  const [addingGlobalAdmin, setAddingGlobalAdmin] = useState(false);
  const [deletingOrgId, setDeletingOrgId] = useState<string | null>(null);
  const [deleteStatus, setDeleteStatus] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setOrgList(organizations);
  }, [organizations]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      setSubmitting(true);
      const res = await fetch('/api/orgs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          slug: slug || undefined,
          visibility,
          localAdminEmail,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to create organization');
      }
      setStatus('Organization created and invitation sent.');
      setName('');
      setSlug('');
      setLocalAdminEmail('');
      setVisibility('PUBLIC');
      startTransition(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create organization');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddGlobalAdmin(e: React.FormEvent) {
    e.preventDefault();
    setGlobalAdminStatus(null);
    setGlobalAdminError(null);
    try {
      setAddingGlobalAdmin(true);
      const res = await fetch('/api/global-admins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: globalAdminEmail,
          name: globalAdminName || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to assign global admin');
      }
      if (data?.alreadyGlobalAdmin) {
        setGlobalAdminStatus('That email is already a global administrator.');
      } else {
        setGlobalAdminStatus('Global administrator added and notified.');
      }
      setGlobalAdminEmail('');
      setGlobalAdminName('');
      startTransition(() => router.refresh());
    } catch (err) {
      setGlobalAdminError(err instanceof Error ? err.message : 'Unable to assign global admin');
    } finally {
      setAddingGlobalAdmin(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-semibold">Global organization manager</h2>
        <p className="text-sm text-gray-600 mt-2">
          Create new organizations, assign a local admin, and automatically send them an invitation email.
          {adminName ? ` You are signed in as ${adminName}.` : ''}
        </p>
      </div>

      <div className="border rounded p-4 space-y-4">
        <div>
          <h3 className="text-xl font-semibold">Global administrators</h3>
          <p className="text-sm text-gray-600 mt-1">
            Add trusted teammates as global admins so they can manage every organization and assign others.
          </p>
        </div>

        <form onSubmit={handleAddGlobalAdmin} className="grid gap-3 md:grid-cols-2">
          <label className="space-y-2 text-sm md:col-span-1">
            <span className="font-medium">Admin email</span>
            <input
              className="border rounded w-full p-2"
              type="email"
              value={globalAdminEmail}
              onChange={(e) => setGlobalAdminEmail(e.target.value)}
              placeholder="principal@example.com"
              required
            />
          </label>
          <label className="space-y-2 text-sm md:col-span-1">
            <span className="font-medium">Name (optional)</span>
            <input
              className="border rounded w-full p-2"
              value={globalAdminName}
              onChange={(e) => setGlobalAdminName(e.target.value)}
              placeholder="Principal Smith"
            />
          </label>
          <div className="md:col-span-2 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="bg-black text-white px-4 py-2 rounded disabled:opacity-50"
              disabled={addingGlobalAdmin || isPending}
            >
              {addingGlobalAdmin || isPending ? 'Granting…' : 'Grant global admin access'}
            </button>
            {currentAdminEmail && (
              <span className="text-xs text-gray-500">
                You are assigning access as {currentAdminEmail}.
              </span>
            )}
          </div>
        </form>

        {globalAdminStatus && <p className="text-sm text-green-600">{globalAdminStatus}</p>}
        {globalAdminError && <p className="text-sm text-red-600">{globalAdminError}</p>}

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left border-b">
                <th className="py-2">Email</th>
                <th>Name</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {globalAdmins.map((admin) => (
                <tr key={admin.id} className="border-b">
                  <td className="py-2">
                    <div className="font-medium">{admin.email}</div>
                  </td>
                  <td>{admin.name ?? <span className="text-gray-500">No name</span>}</td>
                  <td>
                    {admin.emailVerified ? (
                      <span className="text-xs uppercase tracking-wide text-green-600 border border-green-500 px-2 py-0.5 rounded">
                        Verified
                      </span>
                    ) : (
                      <span className="text-xs uppercase tracking-wide text-orange-600 border border-orange-500 px-2 py-0.5 rounded">
                        Pending verification
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {globalAdmins.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-4 text-center text-gray-500">
                    No global admins yet. Add the first one above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="border rounded p-4 space-y-4">
        <div className="grid md:grid-cols-2 gap-4">
          <label className="space-y-2 text-sm">
            <span className="font-medium">Organization name</span>
            <input
              className="border rounded w-full p-2"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Robotics Club"
              required
            />
          </label>
          <label className="space-y-2 text-sm">
            <span className="font-medium">Slug (optional)</span>
            <input
              className="border rounded w-full p-2"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="robotics-club"
            />
            <span className="text-xs text-gray-500">If blank, we&apos;ll generate one from the name.</span>
          </label>
        </div>

        <label className="space-y-2 text-sm block">
          <span className="font-medium">Local admin email</span>
          <input
            className="border rounded w-full p-2"
            type="email"
            value={localAdminEmail}
            onChange={(e) => setLocalAdminEmail(e.target.value)}
            placeholder="admin@example.com"
            required
          />
        </label>

        <label className="space-y-2 text-sm block">
          <span className="font-medium">Visibility</span>
          <select
            className="border rounded w-full p-2"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as OrganizationVisibility)}
          >
            {visibilityOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        {status && <p className="text-sm text-green-600">{status}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          className="bg-black text-white px-4 py-2 rounded disabled:opacity-50"
          disabled={submitting || isPending}
        >
          {submitting || isPending ? 'Creating…' : 'Create organization'}
        </button>
      </form>

      <div className="border rounded p-4">
        <h3 className="text-xl font-semibold mb-4">Existing organizations</h3>
        {deleteStatus && <p className="text-sm text-green-600 mb-2">{deleteStatus}</p>}
        {deleteError && <p className="text-sm text-red-600 mb-2">{deleteError}</p>}
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left border-b">
                <th className="py-2">Name</th>
                <th>Slug</th>
                <th>Visibility</th>
                <th>Local admins</th>
                <th>Created</th>
                <th className="w-40"></th>
              </tr>
            </thead>
            <tbody>
              {orgList.map((org) => (
                <tr key={org.id} className="border-b align-top">
                  <td className="py-2">
                    <div className="font-medium">{org.name}</div>
                  </td>
                  <td>{org.slug}</td>
                  <td className="capitalize">{org.visibility.toLowerCase()}</td>
                  <td>
                    {org.admins.length === 0 && <span className="text-gray-500">No admins assigned</span>}
                    {org.admins.length > 0 && (
                      <ul className="space-y-1">
                        {org.admins.map((admin) => (
                          <li key={admin.id}>
                            {admin.email}
                            {admin.name ? ` (${admin.name})` : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                    <td>{formatDate(org.createdAt)}</td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      className="rounded border border-red-500 px-3 py-1 text-xs text-red-600 transition hover:bg-red-500 hover:text-white disabled:opacity-60"
                      disabled={deletingOrgId === org.id}
                      onClick={async () => {
                        const confirmMessage = `Delete ${org.name}? This permanently removes all projects, requests, inventory, and history for this organization. This cannot be undone.`;
                        if (!window.confirm(confirmMessage)) return;

                        setDeleteStatus(null);
                        setDeleteError(null);
                        setDeletingOrgId(org.id);
                        try {
                          const res = await fetch(`/api/orgs/${org.slug}`, {
                            method: 'DELETE',
                          });
                          const data = await res.json().catch(() => ({}));
                          if (!res.ok) {
                            throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to delete organization');
                          }
                          setOrgList((prev) => prev.filter((entry) => entry.id !== org.id));
                          setDeleteStatus(`${org.name} has been deleted.`);
                          startTransition(() => router.refresh());
                        } catch (err) {
                          setDeleteError(err instanceof Error ? err.message : 'Unable to delete organization');
                        } finally {
                          setDeletingOrgId(null);
                        }
                      }}
                    >
                      {deletingOrgId === org.id ? 'Deleting…' : 'Delete org'}
                    </button>
                  </td>
                </tr>
              ))}
              {orgList.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-gray-500">
                    No organizations yet. Use the form above to create one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
