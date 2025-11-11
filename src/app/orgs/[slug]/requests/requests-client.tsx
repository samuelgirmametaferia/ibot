"use client";

import { useMemo, useState } from 'react';
import type { RequestStatus } from '@prisma/client';
import { formatDate } from '@/lib/datetime';

const STATUS_LABEL: Record<RequestStatus, string> = {
  PENDING: 'Pending',
  SENT: 'Sent',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  FULFILLED: 'Fulfilled',
  CANCELLED: 'Cancelled',
};

const STATUS_TONE: Record<RequestStatus, string> = {
  PENDING: 'bg-yellow-100 text-yellow-900 border-yellow-200',
  SENT: 'bg-blue-100 text-blue-900 border-blue-200',
  APPROVED: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  REJECTED: 'bg-red-100 text-red-900 border-red-200',
  FULFILLED: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  CANCELLED: 'bg-slate-100 text-slate-700 border-slate-200',
};

type RequestActor = {
  id: string;
  name: string | null;
  email: string | null;
};

export type RequestEntry = {
  id: string;
  resourceName: string;
  quantity: number;
  unit: string | null;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  toEmail: string | null;
  project: { id: string; name: string } | null;
  requestedBy: RequestActor | null;
  holder: RequestActor | null;
};

type HolderOption = {
  id: string;
  name: string | null;
  email: string | null;
};

type Props = {
  organizationId: string;
  slug: string;
  organizationName: string;
  requests: RequestEntry[];
  assignableHolders: HolderOption[];
  canManageRequests: boolean;
  currentUserId: string | null;
};

type RequestAction = {
  key: string;
  label: string;
  nextStatus: RequestStatus;
  confirm?: string;
};

type FilterMode = 'open' | 'closed' | 'all';

function isOpen(status: RequestStatus) {
  return status === 'PENDING' || status === 'SENT' || status === 'APPROVED';
}

function getActions(status: RequestStatus): RequestAction[] {
  switch (status) {
    case 'PENDING':
      return [
        { key: 'approve', label: 'Approve', nextStatus: 'APPROVED' },
        { key: 'reject', label: 'Reject', nextStatus: 'REJECTED', confirm: 'Reject this request?' },
        { key: 'cancel', label: 'Cancel', nextStatus: 'CANCELLED', confirm: 'Cancel this request?' },
      ];
    case 'SENT':
      return [
        { key: 'approve', label: 'Approve', nextStatus: 'APPROVED' },
        { key: 'reject', label: 'Reject', nextStatus: 'REJECTED', confirm: 'Reject this request?' },
        { key: 'cancel', label: 'Cancel', nextStatus: 'CANCELLED', confirm: 'Cancel this request?' },
      ];
    case 'APPROVED':
      return [
        { key: 'fulfill', label: 'Mark fulfilled', nextStatus: 'FULFILLED' },
        { key: 'cancel', label: 'Cancel', nextStatus: 'CANCELLED', confirm: 'Cancel this request?' },
      ];
    case 'FULFILLED':
      return [{ key: 'reopen', label: 'Reopen (approved)', nextStatus: 'APPROVED' }];
    case 'REJECTED':
    case 'CANCELLED':
      return [{ key: 'reopen', label: 'Reopen (pending)', nextStatus: 'PENDING' }];
    default:
      return [];
  }
}

function serializeRequestForAdd(raw: RequestEntry): RequestEntry {
  return {
    ...raw,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date(raw.createdAt).toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date(raw.updatedAt).toISOString(),
  };
}

export default function RequestsClient({
  organizationId,
  slug,
  organizationName,
  requests: initialRequests,
  assignableHolders,
  canManageRequests,
  currentUserId,
}: Props) {
  const [requests, setRequests] = useState<RequestEntry[]>(initialRequests);
  const [filter, setFilter] = useState<FilterMode>('open');
  const [search, setSearch] = useState('');

  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const [notificationType, setNotificationType] = useState<'success' | 'error' | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createValues, setCreateValues] = useState({
    resourceName: '',
    quantity: 1,
    unit: '',
    toEmail: '',
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const [createLoading, setCreateLoading] = useState(false);

  const filteredRequests = useMemo(() => {
    let list = requests;
    if (filter === 'open') {
      list = list.filter((request) => isOpen(request.status));
    } else if (filter === 'closed') {
      list = list.filter((request) => !isOpen(request.status));
    }

    if (search.trim()) {
      const needle = search.trim().toLowerCase();
      list = list.filter((request) => {
        const haystacks = [
          request.resourceName,
          request.project?.name ?? '',
          request.requestedBy?.name ?? '',
          request.requestedBy?.email ?? '',
          request.holder?.name ?? '',
          request.holder?.email ?? '',
        ];
        return haystacks.some((value) => value.toLowerCase().includes(needle));
      });
    }

    return list;
  }, [requests, filter, search]);

  const counts = useMemo(() => {
    const openCount = requests.filter((request) => isOpen(request.status)).length;
    const fulfilledCount = requests.filter((request) => request.status === 'FULFILLED').length;
    return {
      total: requests.length,
      open: openCount,
      fulfilled: fulfilledCount,
    };
  }, [requests]);

  function showNotification(message: string, type: 'success' | 'error') {
    setNotification(message);
    setNotificationType(type);
    window.setTimeout(() => {
      setNotification(null);
      setNotificationType(null);
    }, 4000);
  }

  async function mutateRequest(requestId: string, payload: Record<string, unknown>) {
    const res = await fetch(`/api/orgs/${slug}/requests/${requestId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = typeof data?.error === 'string' ? data.error : 'Unable to update request';
      throw new Error(msg);
    }
    return data.request as RequestEntry;
  }

  async function handleStatusChange(request: RequestEntry, action: RequestAction) {
    if (!canManageRequests) return;
    if (action.confirm && !window.confirm(action.confirm)) {
      return;
    }

    setUpdatingId(request.id);
    try {
      const updated = await mutateRequest(request.id, { status: action.nextStatus });
      setRequests((prev) => prev.map((entry) => (entry.id === updated.id ? serializeRequestForAdd(updated) : entry)));
      showNotification(`Request updated to ${STATUS_LABEL[updated.status]}.`, 'success');
    } catch (error) {
      showNotification(error instanceof Error ? error.message : 'Unable to update request', 'error');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleAssignHolder(request: RequestEntry, holderId: string | null) {
    if (!canManageRequests) return;
    setAssigningId(request.id);
    try {
      const updated = await mutateRequest(request.id, { holderId });
      setRequests((prev) => prev.map((entry) => (entry.id === updated.id ? serializeRequestForAdd(updated) : entry)));
      showNotification('Holder updated.', 'success');
    } catch (error) {
      showNotification(error instanceof Error ? error.message : 'Unable to update holder', 'error');
    } finally {
      setAssigningId(null);
    }
  }

  function resetCreateState() {
    setCreateValues({ resourceName: '', quantity: 1, unit: '', toEmail: '' });
    setCreateError(null);
    setCreateLoading(false);
  }

  async function handleCreateRequest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canManageRequests) return;
    if (!currentUserId) {
      setCreateError('You must be signed in to create a request.');
      return;
    }

    const { resourceName, quantity, unit, toEmail } = createValues;
    if (!resourceName.trim()) {
      setCreateError('Resource name is required.');
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setCreateError('Quantity must be a positive number.');
      return;
    }

    setCreateLoading(true);
    setCreateError(null);

    try {
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          resourceName: resourceName.trim(),
          quantity,
          unit: unit.trim() || undefined,
          toEmail: toEmail.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = typeof data?.error === 'string' ? data.error : 'Unable to create request';
        throw new Error(message);
      }

      const createdRequest = serializeRequestForAdd(data.request as RequestEntry);
      setRequests((prev) => [createdRequest, ...prev]);
      showNotification('Request created and notifications sent.', 'success');
      setShowCreate(false);
      resetCreateState();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create request';
      setCreateError(message);
      showNotification(message, 'error');
    } finally {
      setCreateLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold">Requests · {organizationName}</h1>
        <p className="text-sm text-gray-600">Balance outstanding requests and move fulfilled ones off your list.</p>
        <p className="text-xs text-gray-500">
          {counts.open} open · {counts.fulfilled} fulfilled · {counts.total} total
        </p>
      </header>

      {notification && notificationType && (
        <div
          className={`rounded border px-4 py-2 text-sm ${
            notificationType === 'success'
              ? 'border-green-300 bg-green-100 text-green-800'
              : 'border-red-300 bg-red-100 text-red-800'
          }`}
        >
          {notification}
        </div>
      )}

      <section className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          {(['open', 'closed', 'all'] as FilterMode[]).map((entry) => (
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
              {entry === 'open' ? 'Open' : entry === 'closed' ? 'Closed' : 'All'}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search requests, projects, or people…"
          className="border border-gray-300 rounded px-3 py-1 text-xs flex-1 min-w-[180px]"
        />

        {canManageRequests && (
          <button
            type="button"
            onClick={() => {
              resetCreateState();
              setShowCreate(true);
            }}
            className="ml-auto bg-indigo-700 text-white px-4 py-2 rounded text-xs font-semibold"
          >
            + New request
          </button>
        )}
      </section>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-30 p-4">
          <form
            onSubmit={handleCreateRequest}
            className="relative w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow-lg"
          >
            <button
              type="button"
              className="absolute right-3 top-3 text-lg text-gray-500"
              onClick={() => {
                resetCreateState();
                setShowCreate(false);
              }}
              aria-label="Close"
            >
              ×
            </button>

            <h2 className="text-xl font-semibold">Create resource request</h2>
            <p className="text-xs text-gray-500">
              Send a request to your holders. We notify holders via email when possible.
            </p>

            <label className="block text-sm font-medium">
              Resource name
              <input
                className="mt-1 w-full rounded border border-gray-300 p-2"
                value={createValues.resourceName}
                onChange={(event) => setCreateValues((prev) => ({ ...prev, resourceName: event.target.value }))}
                required
              />
            </label>

            <label className="block text-sm font-medium">
              Quantity
              <input
                className="mt-1 w-full rounded border border-gray-300 p-2"
                type="number"
                min={1}
                value={createValues.quantity}
                onChange={(event) =>
                  setCreateValues((prev) => ({ ...prev, quantity: Number(event.target.value) || 1 }))
                }
                required
              />
            </label>

            <label className="block text-sm font-medium">
              Unit (optional)
              <input
                className="mt-1 w-full rounded border border-gray-300 p-2"
                value={createValues.unit}
                onChange={(event) => setCreateValues((prev) => ({ ...prev, unit: event.target.value }))}
              />
            </label>

            <label className="block text-sm font-medium">
              Notify email (optional)
              <input
                className="mt-1 w-full rounded border border-gray-300 p-2"
                type="email"
                value={createValues.toEmail}
                onChange={(event) => setCreateValues((prev) => ({ ...prev, toEmail: event.target.value }))}
              />
            </label>

            {createError && <p className="text-sm text-red-600">{createError}</p>}

            <button
              type="submit"
              className="w-full rounded bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              disabled={createLoading}
            >
              {createLoading ? 'Creating…' : 'Create request'}
            </button>
          </form>
        </div>
      )}

      <section className="space-y-3">
        {filteredRequests.map((request) => {
          const actions = canManageRequests ? getActions(request.status) : [];
          const showActions = canManageRequests && actions.length > 0;

          return (
            <article key={request.id} className="space-y-4 rounded-lg border border-gray-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-lg font-semibold text-gray-900">
                    {request.resourceName} · {request.quantity}
                    {request.unit ? ` ${request.unit}` : ''}
                  </h3>
                  {request.project && <p className="text-sm text-gray-600">Project: {request.project.name}</p>}
                  <div className="text-xs text-gray-500">
                    Requested {formatDate(request.createdAt)}
                    {request.requestedBy && (
                      <>
                        {' · '}by {request.requestedBy.name ?? request.requestedBy.email ?? 'Unknown'}
                      </>
                    )}
                  </div>
                  {request.toEmail && <div className="text-xs text-gray-500">Notified: {request.toEmail}</div>}
                </div>

                <span
                  className={`rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-wide ${STATUS_TONE[request.status]}`}
                >
                  {STATUS_LABEL[request.status]}
                </span>
              </div>

              <div className="flex flex-wrap gap-3 text-sm text-gray-700">
                <div>
                  <span className="font-medium">Assigned holder:</span>{' '}
                  {canManageRequests ? (
                    <select
                      className="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
                      value={request.holder?.id ?? ''}
                      onChange={(event) => handleAssignHolder(request, event.target.value || null)}
                      disabled={assigningId === request.id}
                    >
                      <option value="">Unassigned</option>
                      {assignableHolders.map((holder) => (
                        <option key={holder.id} value={holder.id}>
                          {holder.name ?? holder.email ?? 'Unnamed holder'}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>{request.holder?.name ?? request.holder?.email ?? 'Unassigned'}</span>
                  )}
                </div>
                <div>
                  <span className="font-medium">Updated:</span> {formatDate(request.updatedAt)}
                </div>
              </div>

              {showActions && (
                <div className="flex flex-wrap gap-2">
                  {actions.map((action) => (
                    <button
                      key={action.key}
                      type="button"
                      className="rounded border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 transition hover:bg-gray-900 hover:text-white disabled:opacity-60"
                      disabled={updatingId === request.id}
                      onClick={() => handleStatusChange(request, action)}
                    >
                      {updatingId === request.id ? 'Updating…' : action.label}
                    </button>
                  ))}
                </div>
              )}
            </article>
          );
        })}

        {filteredRequests.length === 0 && (
          <div className="rounded border border-dashed border-gray-300 bg-gray-50 p-8 text-center text-sm text-gray-500">
            No requests in this view.
          </div>
        )}
      </section>
    </div>
  );
}
