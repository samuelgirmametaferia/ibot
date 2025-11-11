"use client";

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { OrganizationVisibility } from '@prisma/client';
import RankBadge from '@/components/rank-badge';
import type { UserRank } from '@/types/rank';
import { formatDate } from '@/lib/datetime';

function formatVisibility(value: OrganizationVisibility) {
  return value === 'PUBLIC' ? 'Public organization' : 'Private organization';
}

// Removed redundant local formatDate helper

interface TeamPreview {
  id: string;
  email: string;
  name: string | null;
  ranks: UserRank[];
}

interface InventoryPreview {
  id: string;
  name: string;
  quantity: number;
  unit: string | null;
  location: string | null;
}

interface ProjectPreview {
  id: string;
  name: string;
  status: string;
  updatedAt: string;
  deadlineAt?: string | null;
  nextReminderAt?: string | null;
}

interface RequestPreview {
  id: string;
  resourceName: string;
  status: string;
  createdAt: string;
  projectName: string | null;
}

interface NeededItemPreview {
  id: string;
  name: string;
  quantity: number;
  unit: string | null;
  projectName: string | null;
  itemId: string | null;
  available: number;
}

interface OverviewStats {
  totalMembers: number;
  adminCount: number;
  managerCount: number;
  pendingInvites: number;
  inventoryItems: number;
  openRequests: number;
}

interface Props {
  slug: string;
  organizationName: string;
  visibility: OrganizationVisibility;
  stats: OverviewStats;
  teamPreview: TeamPreview[];
  canManageMembers: boolean;
  inventoryPreview: InventoryPreview[];
  projects: ProjectPreview[];
  requests: RequestPreview[];
  canViewRequests: boolean;
  neededItems: NeededItemPreview[];
}

export default function OrganizationOverviewClient({
  slug,
  organizationName,
  visibility,
  stats,
  teamPreview,
  canManageMembers,
  inventoryPreview,
  projects,
  requests,
  canViewRequests,
  neededItems,
}: Props) {
  // Fetch item thumbnails lazily for needed items
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const entries = await Promise.all(
        neededItems
          .filter((n) => n.itemId && !(n.itemId in thumbs))
          .slice(0, 8)
          .map(async (n) => {
            try {
              const url = new URL(`/api/orgs/${slug}/inventory/item`, window.location.origin);
              url.searchParams.set('id', n.itemId!);
              const res = await fetch(url.toString());
              const data = await res.json().catch(() => ({}));
              const imageUrl = data?.item?.imageUrl ?? null;
              return [n.id, imageUrl] as const;
            } catch {
              return [n.id, null] as const;
            }
          }),
      );
      if (!cancelled) {
        const next: Record<string, string | null> = {};
        for (const [id, url] of entries) next[id] = url;
  setThumbs((prev: Record<string, string | null>) => ({ ...prev, ...next }));
      }
    }
    if (neededItems.length > 0) load();
    return () => { cancelled = true; };
  }, [neededItems, slug]);
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{organizationName}</h1>
        <p className="text-sm text-gray-600">{formatVisibility(visibility)}</p>
        <div className="flex flex-wrap gap-3 text-xs text-gray-500">
          <span>{stats.totalMembers} members</span>
          <span>{stats.adminCount} admins</span>
          <span>{stats.managerCount} managers</span>
          <span>{stats.inventoryItems} inventory items</span>
          {canViewRequests && <span>{stats.openRequests} open requests</span>}
          {canManageMembers && <span>{stats.pendingInvites} pending invites</span>}
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold">Team snapshot</h2>
              <p className="text-sm text-gray-600">Your most active collaborators.</p>
            </div>
            <Link href={`/orgs/${slug}/team`} className="text-sm font-medium text-black underline">
              Manage team
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {teamPreview.length > 0 ? (
              teamPreview.map((member) => (
                <div key={member.id} className="flex flex-col rounded border border-gray-200 bg-gray-50 px-3 py-2">
                  <span className="text-sm font-medium text-gray-900">{member.name ?? member.email}</span>
                  <span className="text-xs text-gray-500">{member.email}</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {member.ranks.map((rank) => (
                      <RankBadge key={rank.key} rank={rank} />
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">No members yet.</p>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold">Inventory spotlight</h2>
              <p className="text-sm text-gray-600">Recently updated equipment.</p>
            </div>
            <Link href={`/orgs/${slug}/inventory`} className="text-sm font-medium text-black underline">
              Open inventory
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {inventoryPreview.length > 0 ? (
              inventoryPreview.map((item) => (
                <div key={item.id} className="rounded border border-gray-200 bg-gray-50 px-3 py-2">
                  <div className="font-medium text-sm text-gray-900">{item.name}</div>
                  <div className="text-xs text-gray-500">
                    {item.quantity}
                    {item.unit ? ` ${item.unit}` : ''}
                    {item.location ? ` • ${item.location}` : ''}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">No inventory recorded yet.</p>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold">Projects</h2>
            <p className="text-sm text-gray-600">Latest initiatives from your team.</p>
          </div>
          <Link href={`/orgs/${slug}/projects`} className="text-sm font-medium text-black underline">
            View all projects
          </Link>
        </div>
        <div className="space-y-3">
          {projects.length > 0 ? (
            projects.map((project) => (
              <div key={project.id} className="grid gap-2 rounded border border-gray-200 bg-gray-50 px-3 py-3 md:grid-cols-[1fr_auto]">
                <div>
                  <div className="text-sm font-medium text-gray-900">{project.name}</div>
                  <div className="text-xs text-gray-500">Updated {formatDate(project.updatedAt)}</div>
                </div>
                <div className="flex items-center gap-2 justify-end">
                  {project.deadlineAt && (
                    <span className={`self-start rounded-full px-2 py-0.5 text-xs uppercase tracking-wide ${(() => {
                      const days = Math.ceil((new Date(project.deadlineAt).getTime() - Date.now()) / (24*60*60*1000));
                      if (days < 0) return 'border border-red-500 text-red-600';
                      if (days <= 3) return 'border border-amber-500 text-amber-600';
                      return 'border border-emerald-500 text-emerald-600';
                    })()}`}>
                      {(() => {
                        const days = Math.ceil((new Date(project.deadlineAt!).getTime() - Date.now()) / (24*60*60*1000));
                        return days < 0 ? 'overdue' : `${days}d left`;
                      })()}
                    </span>
                  )}
                  {project.nextReminderAt && (
                    <span className={`self-start rounded-full px-2 py-0.5 text-xs uppercase tracking-wide border border-sky-500 text-sky-600`}>
                      {(() => {
                        const days = Math.ceil((new Date(project.nextReminderAt!).getTime() - Date.now()) / (24*60*60*1000));
                        if (days <= 0) return 'reminds today';
                        return `reminds in ${days}d`;
                      })()}
                    </span>
                  )}
                  <span className="self-start rounded-full border border-gray-300 px-2 py-0.5 text-xs uppercase tracking-wide text-gray-600">
                    {project.status.replace(/_/g, ' ').toLowerCase()}
                  </span>
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-gray-500">No projects yet. Launch one to get started.</p>
          )}
        </div>
      </section>

      {neededItems.length > 0 && (
        <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold">Needed items</h2>
              <p className="text-sm text-gray-600">Requirements awaiting allocation.</p>
            </div>
            <Link href={`/orgs/${slug}/projects`} className="text-sm font-medium text-black underline">
              View projects
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {neededItems.map((n) => (
              <div key={n.id} className="flex items-center gap-3 rounded border border-gray-200 bg-gray-50 p-3">
                {thumbs[n.id] ? (
                  <img src={thumbs[n.id] ?? undefined} alt="" className="h-12 w-12 rounded object-cover" />
                ) : (
                  <div className="h-12 w-12 rounded bg-white ring-1 ring-gray-200 flex items-center justify-center text-xs text-gray-400">No image</div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-gray-900">{n.name}</div>
                  <div className="truncate text-xs text-gray-500">Need: {n.quantity}{n.unit ? ` ${n.unit}` : ''} · Avail: {n.available}</div>
                  {n.projectName && (
                    <div className="truncate text-xs text-gray-600">Project · {n.projectName}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {canViewRequests && (
        <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold">Active requests</h2>
              <p className="text-sm text-gray-600">Keep track of materials that still need attention.</p>
            </div>
            <Link href={`/orgs/${slug}/requests`} className="text-sm font-medium text-black underline">
              Manage requests
            </Link>
          </div>
          <div className="space-y-3">
            {requests.length > 0 ? (
              requests.map((request) => (
                <div key={request.id} className="rounded border border-gray-200 bg-gray-50 px-3 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-medium text-gray-900">{request.resourceName}</div>
                    <span className="rounded-full border border-gray-300 px-2 py-0.5 text-xs uppercase tracking-wide text-gray-600">
                      {request.status.replace(/_/g, ' ').toLowerCase()}
                    </span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1">Opened {formatDate(request.createdAt)}</div>
                  {request.projectName && (
                    <div className="text-xs text-gray-600 mt-1">Project · {request.projectName}</div>
                  )}
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">No open requests. Everything is up to date.</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
