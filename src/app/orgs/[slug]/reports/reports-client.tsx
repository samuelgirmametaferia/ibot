"use client";

import { useMemo, useState } from 'react';
import type { ReportStatus } from '@prisma/client';
import { formatDateTime } from '@/lib/datetime';

type ReportEntry = {
  id: string;
  title: string;
  description: string;
  status: ReportStatus;
  createdAt: string;
  updatedAt: string;
  resolutionNotes: string | null;
  createdBy: { id: string; email: string; name: string | null };
  targetUser: { id: string; email: string; name: string | null } | null;
  resolvedBy: { id: string; email: string | null; name: string | null } | null;
};

type TargetOption = {
  id: string;
  email: string;
  name: string | null;
};

type Props = {
  slug: string;
  organizationId: string;
  organizationName: string;
  reports: ReportEntry[];
  targets: TargetOption[];
  canManageReports: boolean;
  viewerId: string | null;
  viewerName: string | null;
  viewerEmail: string | null;
};

const STATUS_LABEL: Record<ReportStatus, string> = {
  OPEN: 'Open',
  IN_REVIEW: 'In review',
  RESOLVED: 'Resolved',
  DISMISSED: 'Dismissed',
};

const STATUS_TONE: Record<ReportStatus, string> = {
  OPEN: 'bg-red-100 text-red-800 border-red-200',
  IN_REVIEW: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  RESOLVED: 'bg-green-100 text-green-800 border-green-200',
  DISMISSED: 'bg-gray-100 text-gray-700 border-gray-200',
};

const STATUS_ORDER: ReportStatus[] = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'];

export default function ReportsClient({
  slug,
  organizationName,
  reports: initialReports,
  targets,
  canManageReports,
  viewerName,
  viewerEmail,
}: Props) {
  const [reports, setReports] = useState<ReportEntry[]>(initialReports);
  const [filter, setFilter] = useState<ReportStatus | 'ALL'>('OPEN');
  const [search, setSearch] = useState('');
  const [createDraft, setCreateDraft] = useState({ title: '', description: '', targetUserId: '' });
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [createPending, setCreatePending] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const filteredReports = useMemo(() => {
    let list = reports;
    if (filter !== 'ALL') {
      list = list.filter((report) => report.status === filter);
    }
    if (search.trim()) {
      const needle = search.trim().toLowerCase();
      list = list.filter((report) => {
        const haystacks = [
          report.title,
          report.description,
          report.createdBy.name ?? '',
          report.createdBy.email ?? '',
          report.targetUser?.name ?? '',
          report.targetUser?.email ?? '',
        ];
        return haystacks.some((value) => value.toLowerCase().includes(needle));
      });
    }
    return list;
  }, [reports, filter, search]);

  const counts = useMemo(() => {
    const totals = reports.reduce<Record<ReportStatus, number>>((acc, report) => {
      acc[report.status] = (acc[report.status] ?? 0) + 1;
      return acc;
    }, { OPEN: 0, IN_REVIEW: 0, RESOLVED: 0, DISMISSED: 0 });
    return {
      open: totals.OPEN ?? 0,
      inReview: totals.IN_REVIEW ?? 0,
      resolved: totals.RESOLVED ?? 0,
      dismissed: totals.DISMISSED ?? 0,
      total: reports.length,
    };
  }, [reports]);

  async function handleCreateReport(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);
    setCreateSuccess(null);

    if (!createDraft.title.trim() || !createDraft.description.trim()) {
      setCreateError('Enter a title and describe the issue.');
      return;
    }

    setCreatePending(true);
    try {
      const res = await fetch(`/api/orgs/${slug}/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: createDraft.title.trim(),
          description: createDraft.description.trim(),
          targetUserId: createDraft.targetUserId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to submit report');
      }
      const report: ReportEntry | undefined = data?.report;
      if (report) {
        setReports((prev) => [report, ...prev]);
      }
      setCreateDraft({ title: '', description: '', targetUserId: '' });
      setCreateSuccess('Report submitted. A manager will review soon.');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to submit report');
    } finally {
      setCreatePending(false);
    }
  }

  async function handleUpdate(report: ReportEntry, nextStatus: ReportStatus, resolutionNotes: string | null) {
    setUpdatingId(report.id);
    setUpdateError(null);
    try {
      const res = await fetch(`/api/orgs/${slug}/reports/${report.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, resolutionNotes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to update report');
      }
      const updated: ReportEntry | undefined = data?.report;
      if (updated) {
        setReports((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
      }
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Unable to update report');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold">Reports · {organizationName}</h1>
        <p className="text-sm text-gray-600">Log issues and keep an audit trail for incidents across your organization.</p>
        <p className="text-xs text-gray-500">
          {counts.open} open · {counts.inReview} in review · {counts.resolved} resolved · {counts.total} total
        </p>
      </header>

      <section className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          {(['ALL', ...STATUS_ORDER] as Array<'ALL' | ReportStatus>).map((entry) => (
            <button
              key={entry}
              type="button"
              onClick={() => setFilter(entry)}
              className={`rounded border px-3 py-1 text-xs font-medium transition ${
                filter === entry
                  ? 'border-black bg-black text-white'
                  : 'border-gray-300 text-gray-700 hover:bg-gray-900 hover:text-white'
              }`}
            >
              {entry === 'ALL' ? 'All' : STATUS_LABEL[entry]}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search reports…"
          className="border border-gray-300 rounded px-3 py-1 text-xs flex-1 min-w-[200px]"
        />
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="text-xl font-semibold">Submit a report</h2>
          <p className="text-sm text-gray-600">
            {viewerName ?? viewerEmail ?? 'You'} can flag issues that require attention. Reports alert organization admins.
          </p>
        </div>
        <form onSubmit={handleCreateReport} className="space-y-4">
          <label className="block text-sm font-medium">
            Title
            <input
              className="mt-1 w-full rounded border border-gray-300 p-2"
              value={createDraft.title}
              onChange={(event) => setCreateDraft((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="Broken equipment in robotics lab"
              required
            />
          </label>
          <label className="block text-sm font-medium">
            Description
            <textarea
              className="mt-1 w-full rounded border border-gray-300 p-3"
              rows={4}
              value={createDraft.description}
              onChange={(event) => setCreateDraft((prev) => ({ ...prev, description: event.target.value }))}
              placeholder="Add context, steps to reproduce, or links."
              required
            />
          </label>
          <label className="block text-sm font-medium">
            Target (optional)
            <select
              className="mt-1 w-full rounded border border-gray-300 p-2"
              value={createDraft.targetUserId}
              onChange={(event) => setCreateDraft((prev) => ({ ...prev, targetUserId: event.target.value }))}
            >
              <option value="">— No specific person —</option>
              {targets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.name ? `${target.name} (${target.email})` : target.email}
                </option>
              ))}
            </select>
          </label>
          {createError && <p className="text-sm text-red-600">{createError}</p>}
          {createSuccess && <p className="text-sm text-green-600">{createSuccess}</p>}
          <button
            type="submit"
            className="rounded bg-indigo-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            disabled={createPending}
          >
            {createPending ? 'Submitting…' : 'Submit report'}
          </button>
        </form>
      </section>

      {updateError && <p className="text-sm text-red-600">{updateError}</p>}

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Report log</h2>
        <div className="space-y-3">
          {filteredReports.map((report) => (
            <article key={report.id} className="rounded-lg border border-gray-200 bg-white p-5 space-y-3">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">{report.title}</h3>
                  <p className="text-sm text-gray-600">Filed by {report.createdBy.name ?? report.createdBy.email}</p>
                  {report.targetUser && (
                    <p className="text-xs text-gray-500">
                      Target: {report.targetUser.name ?? report.targetUser.email}
                    </p>
                  )}
                  <p className="text-xs text-gray-500">
                    Created {formatDateTime(report.createdAt)} · Updated {formatDateTime(report.updatedAt)}
                  </p>
                </div>
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold tracking-wide ${STATUS_TONE[report.status]}`}>
                  {STATUS_LABEL[report.status]}
                </span>
              </header>

              <p className="whitespace-pre-wrap text-sm text-gray-700">{report.description}</p>

              {report.resolutionNotes && (
                <div className="rounded border border-green-200 bg-green-50 p-3 text-xs text-green-800">
                  <strong>Resolution:</strong> {report.resolutionNotes}
                </div>
              )}

              {canManageReports && (
                <div className="space-y-2 rounded border border-gray-200 bg-gray-50 p-4 text-sm">
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="space-y-1">
                      <span className="font-medium">Status</span>
                      <select
                        className="w-full rounded border border-gray-300 p-2"
                        value={report.status}
                        onChange={(event) => {
                          const next = event.target.value as ReportStatus;
                          const notes = next === 'RESOLVED' || next === 'DISMISSED'
                            ? report.resolutionNotes ?? ''
                            : report.resolutionNotes ?? '';
                          handleUpdate(report, next, notes?.length ? notes : null);
                        }}
                        disabled={updatingId === report.id}
                      >
                        {STATUS_ORDER.map((entry) => (
                          <option key={entry} value={entry}>
                            {STATUS_LABEL[entry]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium">Resolution notes</span>
                      <textarea
                        className="w-full rounded border border-gray-300 p-2"
                        rows={3}
                        value={report.resolutionNotes ?? ''}
                        onChange={(event) => {
                          const nextNotes = event.target.value;
                          setReports((prev) =>
                            prev.map((entry) =>
                              entry.id === report.id
                                ? { ...entry, resolutionNotes: nextNotes }
                                : entry,
                            ),
                          );
                        }}
                        onBlur={(event) => {
                          const nextNotes = event.target.value?.trim() || null;
                          handleUpdate(report, report.status, nextNotes);
                        }}
                        placeholder="Add outcome, follow-up actions, or context."
                        disabled={updatingId === report.id}
                      />
                    </label>
                  </div>
                  {updatingId === report.id && <p className="text-xs text-gray-500">Saving…</p>}
                </div>
              )}
            </article>
          ))}

          {filteredReports.length === 0 && (
            <div className="rounded border border-dashed border-gray-300 bg-gray-50 p-8 text-center text-sm text-gray-500">
              No reports match this view yet.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
