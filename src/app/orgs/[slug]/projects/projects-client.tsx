"use client";

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
// Mirror of server-side union; avoid importing types from @prisma/client in client code
type ProjectStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED';
import { formatDate } from '@/lib/datetime';
import Link from 'next/link';

const STATUS_LABEL: Record<ProjectStatus, string> = {
  DRAFT: 'Draft',
  PENDING: 'Pending review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
};

const STATUS_TONE: Record<ProjectStatus, string> = {
  DRAFT: 'bg-gray-100 text-gray-700 border-gray-200',
  PENDING: 'bg-yellow-100 text-yellow-900 border-yellow-200',
  APPROVED: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  REJECTED: 'bg-red-100 text-red-900 border-red-200',
  IN_PROGRESS: 'bg-blue-100 text-blue-900 border-blue-200',
  COMPLETED: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  ARCHIVED: 'bg-slate-100 text-slate-600 border-slate-200',
};

type ProjectRequirement = {
  id: string;
  name: string;
  quantity: number;
  unit: string | null;
  status: string;
};

type ProjectEntry = {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; name: string | null; email: string | null } | null;
  requirements: ProjectRequirement[];
};

type Props = {
  slug: string;
  organizationName: string;
  projects: ProjectEntry[];
  canManageProjects: boolean;
  canSubmitProjects: boolean;
};

type ActionDescriptor = {
  key: string;
  label: string;
  nextStatus: ProjectStatus;
  requiresManage?: boolean;
  requiresSubmit?: boolean;
  confirm?: string;
};

function statusBadge(status: ProjectStatus) {
  return STATUS_TONE[status] ?? STATUS_TONE.DRAFT;
}

function getActions(status: ProjectStatus): ActionDescriptor[] {
  switch (status) {
    case 'DRAFT':
      return [
        { key: 'submit', label: 'Submit for review', nextStatus: 'PENDING', requiresSubmit: true },
        { key: 'archive', label: 'Archive draft', nextStatus: 'ARCHIVED', requiresManage: true, confirm: 'Archive this draft? You can restore it later.' },
      ];
    case 'PENDING':
      return [
        { key: 'approve', label: 'Approve', nextStatus: 'APPROVED', requiresManage: true },
        { key: 'reject', label: 'Request revisions', nextStatus: 'REJECTED', requiresManage: true, confirm: 'Send back for revisions? Members will be able to edit.' },
        { key: 'return', label: 'Return to draft', nextStatus: 'DRAFT', requiresManage: true },
      ];
    case 'APPROVED':
      return [
        { key: 'start', label: 'Start project', nextStatus: 'IN_PROGRESS', requiresManage: true },
        { key: 'archive', label: 'Archive', nextStatus: 'ARCHIVED', requiresManage: true, confirm: 'Archive this approved project?' },
      ];
    case 'IN_PROGRESS':
      return [
        { key: 'complete', label: 'Mark complete', nextStatus: 'COMPLETED', requiresManage: true },
        { key: 'pause', label: 'Return to approved', nextStatus: 'APPROVED', requiresManage: true },
        { key: 'archive', label: 'Archive', nextStatus: 'ARCHIVED', requiresManage: true, confirm: 'Archive this in-progress project?' },
      ];
    case 'COMPLETED':
      return [
        { key: 'archive', label: 'Archive', nextStatus: 'ARCHIVED', requiresManage: true },
        { key: 'reopen', label: 'Reopen (in progress)', nextStatus: 'IN_PROGRESS', requiresManage: true },
      ];
    case 'REJECTED':
      return [
        { key: 'redraft', label: 'Restore to draft', nextStatus: 'DRAFT', requiresManage: true },
        { key: 'archive', label: 'Archive', nextStatus: 'ARCHIVED', requiresManage: true },
      ];
    case 'ARCHIVED':
      return [
        { key: 'restore', label: 'Restore to draft', nextStatus: 'DRAFT', requiresManage: true },
      ];
    default:
      return [];
  }
}

export default function ProjectsClient({
  slug,
  organizationName,
  projects: initialProjects,
  canManageProjects,
  canSubmitProjects,
}: Props) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectEntry[]>(initialProjects);
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createLongDescription, setCreateLongDescription] = useState('');
  const [createPosterUrl, setCreatePosterUrl] = useState('');
  const [createMilanoteUrl, setCreateMilanoteUrl] = useState('');
  const [createIdeas, setCreateIdeas] = useState('');
  const [createParticipants, setCreateParticipants] = useState<string[]>([]);
  const [participantInput, setParticipantInput] = useState('');
  const [memberSuggestions, setMemberSuggestions] = useState<{ id: string; name: string | null; email: string | null; role: string }[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Pre-submit requirements management
  type DraftReq = { id: string; name: string; quantity: number; unit: string | null; itemId?: string };
  const [draftRequirements, setDraftRequirements] = useState<DraftReq[]>([]);
  const [reqName, setReqName] = useState('');
  const [reqQty, setReqQty] = useState<number>(1);
  const [reqUnit, setReqUnit] = useState('');
  const [reqSearchOpen, setReqSearchOpen] = useState(false);
  const [reqSearchQuery, setReqSearchQuery] = useState('');
  const [reqSearchUnit, setReqSearchUnit] = useState('');
  const [reqSearchLocation, setReqSearchLocation] = useState('');
  const [reqResults, setReqResults] = useState<any[]>([]);
  const [reqPending, setReqPending] = useState(false);
  const [reqLinkId, setReqLinkId] = useState<string | null>(null);
  type SearchItem = {
    id: string;
    name: string;
    description: string | null;
    unit: string | null;
    location: string | null;
    sku: string | null;
    imageUrl?: string | null;
    quantity: number;
    physicalQuantity: number;
    inUseQuantity: number;
    lostQuantity: number;
  };
  const [reqPreview, setReqPreview] = useState<SearchItem | null>(null);
  const [reqPreviewLoading, setReqPreviewLoading] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);

  const openProjects = useMemo(() => projects.filter((project) => project.status !== 'ARCHIVED'), [projects]);

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmitProjects) return;

    const name = createName.trim();
    const description = createDescription.trim();
    const longDescription = createLongDescription.trim();
    const posterUrl = createPosterUrl.trim();
    const milanoteUrl = createMilanoteUrl.trim();
    const ideas = createIdeas
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const participants = createParticipants;
    if (!name) {
      setCreateError('Project name is required.');
      return;
    }
    if (!longDescription) {
      setCreateError('Please provide a longer description.');
      return;
    }
    if (!milanoteUrl) {
      setCreateError('Please include a publicly viewable Milanote link.');
      return;
    }
    if (participants.length === 0) {
      setCreateError('Please add at least one participant email.');
      return;
    }

    setCreating(true);
    setCreateError(null);
    setCreateSuccess(null);
    try {
      const res = await fetch(`/api/orgs/${slug}/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description: description || undefined,
          longDescription,
          posterUrl: posterUrl || undefined,
          milanoteUrl,
          ideas,
          participants,
          requirements: draftRequirements.map((r) => ({ name: r.name, quantity: r.quantity, unit: r.unit ?? null, itemId: r.itemId })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to create project');
      }
      const project: ProjectEntry | undefined = data?.project;
      if (project) {
        // Optimistically update list
        setProjects((prev) => [project, ...prev]);
        setCreateName('');
        setCreateDescription('');
        setCreateLongDescription('');
        setCreatePosterUrl('');
        setCreateMilanoteUrl('');
        setCreateIdeas('');
        setParticipantInput('');
        setCreateParticipants([]);
        setCreateSuccess('Draft created.');
        return;
      }
      router.refresh();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create project');
    } finally {
      setCreating(false);
    }
  }

  async function handleTransition(project: ProjectEntry, action: ActionDescriptor) {
    if (action.confirm && !window.confirm(action.confirm)) {
      return;
    }
    if (action.requiresManage && !canManageProjects) return;
    if (action.requiresSubmit && !canSubmitProjects) return;

    setUpdatingId(project.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/orgs/${slug}/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: action.nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to update project');
      }
      const updated: ProjectEntry | undefined = data?.project;
      if (updated) {
        setProjects((prev) => prev.map((entry) => (entry.id === project.id ? updated : entry)));
        setFeedback(`Project "${updated.name}" updated to ${STATUS_LABEL[updated.status]}.`);
      } else {
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update project');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold">Projects · {organizationName}</h1>
  <p className="text-sm text-gray-600">Track project proposals, approvals, and delivery milestones. Include a public Milanote link instead of using the built-in canvas.</p>
        <p className="text-xs text-gray-500">{openProjects.length} active projects · {projects.length} total</p>
      </header>

      {canSubmitProjects && (
        <section className="rounded-lg border border-gray-200 bg-white p-5 space-y-4">
          <div>
            <h2 className="text-xl font-semibold">Create a draft project</h2>
            <p className="text-sm text-gray-600">Start with a draft. You can submit for approval when you&apos;re ready.</p>
          </div>
          <form onSubmit={handleCreateProject} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-2 text-sm md:col-span-2">
                <span className="font-medium">Project name</span>
                <input
                  type="text"
                  className="w-full rounded border border-gray-300 p-2"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value.slice(0, 120))}
                  placeholder="Robotics competition build"
                  required
                />
              </label>
              <label className="space-y-2 text-sm md:col-span-2">
                <span className="font-medium">Overview (optional)</span>
                <textarea
                  className="w-full rounded border border-gray-300 p-2"
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value.slice(0, 800))}
                  placeholder="Outline the goal, timeline, or dependencies."
                  rows={3}
                />
              </label>
              <label className="space-y-2 text-sm md:col-span-2">
                <span className="font-medium">Long description</span>
                <textarea
                  className="w-full rounded border border-gray-300 p-2"
                  value={createLongDescription}
                  onChange={(e) => setCreateLongDescription(e.target.value.slice(0, 5000))}
                  placeholder="Provide more detail about the project scope, approach, milestones, and risks."
                  rows={6}
                  required
                />
              </label>
              <label className="space-y-2 text-sm">
                <span className="font-medium">Poster URL</span>
                <input
                  type="url"
                  className="w-full rounded border border-gray-300 p-2"
                  value={createPosterUrl}
                  onChange={(e) => setCreatePosterUrl(e.target.value)}
                  placeholder="https://…"
                />
              </label>
              <label className="space-y-2 text-sm">
                <span className="font-medium">Milanote link (public)</span>
                <input
                  type="url"
                  className="w-full rounded border border-gray-300 p-2"
                  value={createMilanoteUrl}
                  onChange={(e) => setCreateMilanoteUrl(e.target.value)}
                  placeholder="https://milanote.com/…"
                  required
                />
              </label>
              <label className="space-y-2 text-sm md:col-span-2">
                <span className="font-medium">New ideas (one per line)</span>
                <textarea
                  className="w-full rounded border border-gray-300 p-2"
                  value={createIdeas}
                  onChange={(e) => setCreateIdeas(e.target.value)}
                  placeholder="Idea 1\nIdea 2"
                  rows={3}
                />
              </label>
              <div className="space-y-2 text-sm md:col-span-2">
                <span className="font-medium">Participants (emails)</span>
                <div className="flex gap-2">
                  <input
                    type="email"
                    className="w-full rounded border border-gray-300 p-2"
                    value={participantInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setParticipantInput(val);
                      // Fetch suggestions when typing after @ or when string is 2+ chars
                      if (val.length >= 2) {
                        fetch(`/api/orgs/${slug}/members`).then((r) => r.json()).then((d) => {
                          const list = Array.isArray(d?.members) ? d.members : [];
                          const q = val.toLowerCase();
                          setMemberSuggestions(list.filter((m: any) => (m.email?.toLowerCase().includes(q) || m.name?.toLowerCase().includes(q))));
                        }).catch(() => setMemberSuggestions([]));
                      } else {
                        setMemberSuggestions([]);
                      }
                    }}
                    placeholder="user@example.com"
                  />
                  <button
                    type="button"
                    className="rounded border border-gray-300 px-3 py-1 text-xs"
                    onClick={() => {
                      const email = participantInput.trim();
                      if (email && !createParticipants.includes(email)) setCreateParticipants([...createParticipants, email]);
                      setParticipantInput('');
                      setMemberSuggestions([]);
                    }}
                  >
                    Add
                  </button>
                </div>
                {memberSuggestions.length > 0 && (
                  <div className="rounded border border-gray-200 bg-white shadow-sm divide-y">
                    {memberSuggestions.slice(0, 6).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm"
                        onClick={() => {
                          const email = m.email ?? '';
                          if (email && !createParticipants.includes(email)) setCreateParticipants([...createParticipants, email]);
                          setParticipantInput('');
                          setMemberSuggestions([]);
                        }}
                      >
                        <div className="font-medium">{m.name ?? m.email}</div>
                        {m.name && <div className="text-xs text-gray-500">{m.email}</div>}
                      </button>
                    ))}
                  </div>
                )}
                {createParticipants.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {createParticipants.map((email) => (
                      <span key={email} className="inline-flex items-center gap-1 rounded-full border border-gray-300 bg-white px-2 py-0.5 text-xs">
                        {email}
                        <button
                          type="button"
                          className="text-gray-500 hover:text-gray-900"
                          onClick={() => setCreateParticipants(createParticipants.filter((e) => e !== email))}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {/* Requirements builder */}
              <div className="space-y-2 text-sm md:col-span-2">
                <span className="font-medium">Initial requirements (optional)</span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={reqName}
                    onChange={(e) => setReqName(e.target.value)}
                    placeholder="Name"
                    className="min-w-[180px] flex-1 rounded border px-2 py-1"
                  />
                  <input
                    type="number"
                    min={1}
                    value={reqQty}
                    onChange={(e) => setReqQty(parseInt(e.target.value || '1', 10))}
                    placeholder="Qty"
                    className="w-20 rounded border px-2 py-1"
                  />
                  <input
                    value={reqUnit}
                    onChange={(e) => setReqUnit(e.target.value)}
                    placeholder="Unit"
                    className="w-28 rounded border px-2 py-1"
                  />
                  <button
                    type="button"
                    className="rounded border border-blue-500 px-3 py-1 text-xs text-blue-600 hover:bg-blue-500 hover:text-white"
                    onClick={() => {
                      const name = reqName.trim();
                      const qty = Number.isFinite(reqQty) && reqQty > 0 ? Math.floor(reqQty) : 0;
                      if (!name || qty <= 0) return;
                      setDraftRequirements((prev) => [...prev, { id: crypto.randomUUID(), name, quantity: qty, unit: reqUnit.trim() || null }]);
                      setReqName('');
                      setReqQty(1);
                      setReqUnit('');
                    }}
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    className="rounded border border-gray-300 px-3 py-1 text-xs"
                    onClick={() => setReqSearchOpen(true)}
                  >
                    + From inventory
                  </button>
                </div>
                {draftRequirements.length > 0 && (
                  <ul className="divide-y rounded border">
                    {draftRequirements.map((r) => (
                      <li key={r.id} className="flex flex-col gap-2 p-2 md:flex-row md:items-center md:justify-between">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <input
                            value={r.name}
                            onChange={(e) => setDraftRequirements((prev) => prev.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)))}
                            className="min-w-[180px] rounded border px-2 py-1"
                          />
                          <input
                            type="number"
                            min={1}
                            value={r.quantity}
                            onChange={(e) => {
                              const v = parseInt(e.target.value || '1', 10);
                              setDraftRequirements((prev) => prev.map((x) => (x.id === r.id ? { ...x, quantity: Math.max(1, v) } : x)));
                            }}
                            className="w-20 rounded border px-2 py-1"
                          />
                          <input
                            value={r.unit ?? ''}
                            onChange={(e) => setDraftRequirements((prev) => prev.map((x) => (x.id === r.id ? { ...x, unit: e.target.value } : x)))}
                            placeholder="Unit"
                            className="w-28 rounded border px-2 py-1"
                          />
                          {r.itemId && <span className="text-xs text-gray-500">linked</span>}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="rounded border border-blue-500 px-2 py-1 text-xs text-blue-600 hover:bg-blue-500 hover:text-white"
                            onClick={() => { setReqLinkId(r.id); setReqSearchOpen(true); }}
                          >
                            {r.itemId ? 'Relink item' : 'Link item'}
                          </button>
                          {r.itemId && (
                            <button
                              type="button"
                              className="rounded border border-gray-300 px-2 py-1 text-xs"
                              onClick={() => setDraftRequirements((prev) => prev.map((x) => (x.id === r.id ? { ...x, itemId: undefined } : x)))}
                            >
                              Unlink
                            </button>
                          )}
                          <button
                            type="button"
                            className="rounded border border-red-500 px-2 py-1 text-xs text-red-600 hover:bg-red-500 hover:text-white"
                            onClick={() => setDraftRequirements((prev) => prev.filter((x) => x.id !== r.id))}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="rounded bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                disabled={creating}
              >
                {creating ? 'Creating…' : 'Create draft'}
              </button>
              {createSuccess && <span className="text-sm text-green-600">{createSuccess}</span>}
              {createError && <span className="text-sm text-red-600">{createError}</span>}
            </div>
          </form>
        </section>
      )}

      {/* Inventory search modal for requirements during creation */}
      {reqSearchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded bg-white p-4 shadow">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-semibold">Search inventory</h3>
              <button type="button" className="text-sm" onClick={() => setReqSearchOpen(false)}>Close</button>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <input value={reqSearchQuery} onChange={(e) => setReqSearchQuery(e.target.value)} placeholder="Search terms" className="rounded border px-2 py-1 text-sm" />
              <input value={reqSearchUnit} onChange={(e) => setReqSearchUnit(e.target.value)} placeholder="Unit" className="rounded border px-2 py-1 text-sm" />
              <input value={reqSearchLocation} onChange={(e) => setReqSearchLocation(e.target.value)} placeholder="Location" className="rounded border px-2 py-1 text-sm" />
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  setReqError(null);
                  setReqPreview(null);
                  setReqPending(true);
                  try {
                    const url = new URL(`/api/orgs/${slug}/inventory/search`, window.location.origin);
                    if (reqSearchQuery) url.searchParams.set('q', reqSearchQuery);
                    if (reqSearchUnit) url.searchParams.set('unit', reqSearchUnit);
                    if (reqSearchLocation) url.searchParams.set('location', reqSearchLocation);
                    const res = await fetch(url.toString());
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Search failed');
                    setReqResults(Array.isArray(data?.items) ? data.items : []);
                  } catch (e) {
                    setReqError(e instanceof Error ? e.message : 'Search failed');
                    setReqResults([]);
                  } finally {
                    setReqPending(false);
                  }
                }}
                className="rounded bg-black px-3 py-1 text-sm text-white"
              >
                Search
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="max-h-80 overflow-auto">
                {reqPending ? (
                  <div className="text-sm text-gray-500">Searching…</div>
                ) : reqError ? (
                  <div className="text-sm text-red-600">{reqError}</div>
                ) : reqResults.length === 0 ? (
                  <div className="text-sm text-gray-500">No results</div>
                ) : (
                  <ul className="divide-y rounded border">
                    {reqResults.map((it: SearchItem) => (
                      <li key={it.id} className="p-3 text-sm flex items-center justify-between">
                        <button
                          type="button"
                          onClick={async () => {
                            setReqPreviewLoading(true);
                            setReqPreview(null);
                            try {
                              const res = await fetch(`/api/orgs/${slug}/inventory/item?id=${encodeURIComponent(it.id)}`);
                              const data = await res.json().catch(() => ({}));
                              if (res.ok && data?.item) setReqPreview(data.item as SearchItem);
                            } finally {
                              setReqPreviewLoading(false);
                            }
                          }}
                          className="text-left"
                        >
                          <div className="font-medium">{it.name}</div>
                          <div className="text-xs text-gray-500">Avail: {Math.max(0, it.physicalQuantity - it.inUseQuantity - it.lostQuantity)}</div>
                          {it.unit && <div className="text-xs text-gray-500">Unit: {it.unit}</div>}
                          {it.location && <div className="text-xs text-gray-500">Loc: {it.location}</div>}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (reqLinkId) {
                              setDraftRequirements((prev) => prev.map((x) => (x.id === reqLinkId ? { ...x, itemId: it.id, unit: x.unit ?? it.unit ?? null, name: x.name || it.name } : x)));
                              setReqLinkId(null);
                            } else {
                              setDraftRequirements((prev) => [
                                ...prev,
                                { id: crypto.randomUUID(), name: it.name, quantity: 1, unit: it.unit ?? null, itemId: it.id },
                              ]);
                            }
                            setReqSearchOpen(false);
                          }}
                          className="rounded border border-blue-500 px-3 py-1 text-xs text-blue-600 hover:bg-blue-500 hover:text-white"
                        >
                          {reqLinkId ? 'Link' : 'Select'}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded border p-3 min-h-[12rem]">
                {!reqPreview && !reqPreviewLoading && (
                  <div className="text-sm text-gray-500">Select a result to preview</div>
                )}
                {reqPreviewLoading && (
                  <div className="text-sm text-gray-500">Loading preview…</div>
                )}
                {!reqPreviewLoading && reqPreview && (
                  <div className="space-y-2">
                    {reqPreview.imageUrl && (
                      <img src={reqPreview.imageUrl} alt="" className="h-40 w-full rounded object-contain border" />
                    )}
                    <div className="font-medium">{reqPreview.name}</div>
                    <div className="text-xs text-gray-500">
                      Avail: {Math.max(0, (reqPreview.physicalQuantity ?? 0) - (reqPreview.inUseQuantity ?? 0) - (reqPreview.lostQuantity ?? 0))}
                      {reqPreview.unit ? ` · Unit: ${reqPreview.unit}` : ''}
                      {reqPreview.location ? ` · Loc: ${reqPreview.location}` : ''}
                    </div>
                    {reqPreview.description && (
                      <p className="text-sm text-gray-700">{reqPreview.description}</p>
                    )}
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          const it = reqPreview!;
                          if (reqLinkId) {
                            setDraftRequirements((prev) => prev.map((x) => (x.id === reqLinkId ? { ...x, itemId: it.id, unit: x.unit ?? it.unit ?? null, name: x.name || it.name } : x)));
                            setReqLinkId(null);
                          } else {
                            setDraftRequirements((prev) => [
                              ...prev,
                              { id: crypto.randomUUID(), name: it.name, quantity: 1, unit: it.unit ?? null, itemId: it.id },
                            ]);
                          }
                          setReqSearchOpen(false);
                        }}
                        className="rounded border border-blue-500 px-3 py-1 text-xs text-blue-600 hover:bg-blue-500 hover:text-white"
                      >
                        {reqLinkId ? 'Link this item' : 'Select this item'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">Project lifecycle</h2>
          {feedback && <span className="text-sm text-green-600">{feedback}</span>}
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
        <div className="space-y-3">
          {projects.map((project) => {
            const actions = getActions(project.status).filter((action) => {
              if (action.requiresManage && !canManageProjects) return false;
              if (action.requiresSubmit && !canSubmitProjects) return false;
              return true;
            });

            return (
              <article key={project.id} className="rounded-lg border border-gray-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-lg font-semibold text-gray-900">{project.name}</h3>
                    {project.description && <p className="text-sm text-gray-600 whitespace-pre-line clamp-3 break-anywhere">{project.description}</p>}
                    <div className="text-xs text-gray-500">
                      Created {formatDate(project.createdAt)}
                      {project.createdBy && (
                        <>
                          {' · '}by {project.createdBy.name ?? project.createdBy.email ?? 'Unknown'}
                        </>
                      )}
                    </div>
                  </div>
                  <span className={`rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-wide ${statusBadge(project.status)}`}>
                    {STATUS_LABEL[project.status]}
                  </span>
                </div>

                {project.requirements.length > 0 && (
                  <div className="rounded border border-dashed border-gray-200 bg-gray-50 p-4 space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">Requirements</div>
                    <ul className="space-y-1 text-sm text-gray-700">
                      {project.requirements.map((req) => (
                        <li key={req.id}>
                          {req.name} · {req.quantity}
                          {req.unit ? ` ${req.unit}` : ''} <span className="text-xs uppercase text-gray-500">({req.status.toLowerCase()})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {actions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {actions.map((action) => (
                      <button
                        key={action.key}
                        type="button"
                        onClick={() => handleTransition(project, action)}
                        className="rounded border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 transition hover:bg-gray-900 hover:text-white disabled:opacity-60"
                        disabled={updatingId === project.id}
                      >
                        {updatingId === project.id ? 'Updating…' : action.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex justify-end">
                  <Link href={`/orgs/${slug}/projects/${project.id}`} className="text-sm text-blue-600 hover:underline">
                    Review
                  </Link>
                </div>
              </article>
            );
          })}
          {projects.length === 0 && (
            <div className="rounded border border-dashed border-gray-300 bg-gray-50 p-8 text-center text-sm text-gray-500">
              No projects yet. Start by drafting one.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
