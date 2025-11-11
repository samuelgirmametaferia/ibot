"use client";
import { useMemo, useState } from 'react';
import Link from 'next/link';

type ProjectStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED';

type LinkedItem = { id: string; name: string; available: number; unit: string | null; location: string | null; imageUrl: string | null };
type Requirement = { id: string; name: string; quantity: number; unit: string | null; status: string; itemId?: string; item?: LinkedItem };
type Project = {
  id: string;
  name: string;
  description: string | null;
  longDescription: string | null;
  posterUrl: string | null;
  milanoteUrl: string | null;
  ideas: string[];
  updates: string[];
  participants: string[];
  deadlineAt?: string | null;
  nextReminderAt?: string | null;
  reminderIntervalDays?: number | null;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; name: string | null; email: string | null } | null;
  requirements: Requirement[];
};

type Props = {
  slug: string;
  orgName: string;
  project: Project;
  canManageProjects: boolean;
  canSubmitProjects: boolean;
};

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

export default function ProjectDetailClient({ slug, orgName, project: initialProject, canManageProjects, canSubmitProjects }: Props) {
  const [project, setProject] = useState<Project>(initialProject);
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState('');
  const [unit, setUnit] = useState('');
  const [location, setLocation] = useState('');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [preview, setPreview] = useState<SearchItem | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [statusPending, setStatusPending] = useState(false);
  const [milanoteFullscreen, setMilanoteFullscreen] = useState(false);
  const [newReqName, setNewReqName] = useState('');
  const [newReqQty, setNewReqQty] = useState<number>(1);
  const [newReqUnit, setNewReqUnit] = useState('');
  const [linkReqId, setLinkReqId] = useState<string | null>(null);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [deadline, setDeadline] = useState<string>('');
  const [reminderDays, setReminderDays] = useState<number>(7);
  const [updateText, setUpdateText] = useState('');

  const requirements = project.requirements;

  const canAddReq = canManageProjects || canSubmitProjects;

  const canTransition = (to: ProjectStatus) => {
    const from = project.status;
    const rules: Partial<Record<ProjectStatus, ProjectStatus[]>> = {
      DRAFT: ['PENDING', 'ARCHIVED'],
      PENDING: ['APPROVED', 'REJECTED', 'DRAFT'],
      APPROVED: ['IN_PROGRESS', 'ARCHIVED'],
      IN_PROGRESS: ['APPROVED', 'COMPLETED', 'ARCHIVED'],
      COMPLETED: ['IN_PROGRESS', 'ARCHIVED'],
      REJECTED: ['DRAFT', 'ARCHIVED'],
      ARCHIVED: ['DRAFT'],
    };
    return (rules[from] ?? []).includes(to);
  };

  async function search() {
    const url = new URL(`/api/orgs/${slug}/inventory/search`, window.location.origin);
    if (q) url.searchParams.set('q', q);
    if (unit) url.searchParams.set('unit', unit);
    if (location) url.searchParams.set('location', location);
    const res = await fetch(url.toString());
    const data = await res.json().catch(() => ({}));
    if (Array.isArray(data?.items)) setResults(data.items);
  }

  async function addRequirementFromItem(item: SearchItem) {
    if (!canAddReq) return;
    setPending(true);
    try {
      if (linkReqId) {
        // Link existing requirement to this item
        const target = project.requirements.find((r) => r.id === linkReqId);
        const payload = {
          id: linkReqId,
          name: target?.name ?? item.name,
          quantity: target?.quantity ?? 1,
          unit: (target?.unit ?? item.unit) ?? null,
          itemId: item.id,
        };
        const res = await fetch(`/api/orgs/${slug}/projects/${project.id}/requirements`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.requirement) throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to link item');
        const updated: Requirement = data.requirement;
        setProject((prev) => ({ ...prev, requirements: prev.requirements.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)) }));
      } else {
        // Create new requirement from this item
        const res = await fetch(`/api/orgs/${slug}/projects/${project.id}/requirements`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: item.name, quantity: 1, unit: item.unit ?? null, itemId: item.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.requirement) throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to add requirement');
        const created: Requirement = data.requirement;
        setProject((prev) => ({ ...prev, requirements: [...prev.requirements, created] }));
      }
      setLinkReqId(null);
      setSearchOpen(false);
    } catch (e) {
      // noop UI error toast placeholder
    } finally {
      setPending(false);
    }
  }

  async function loadPreview(itemId: string) {
    setPreviewLoading(true);
    try {
      const res = await fetch(`/api/orgs/${slug}/inventory/item?id=${encodeURIComponent(itemId)}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.item) {
        setPreview(data.item as SearchItem);
      }
    } catch (e) {
      // noop
    } finally {
      setPreviewLoading(false);
    }
  }

  async function unlinkRequirement(req: Requirement) {
    if (!canAddReq || !req.itemId) return;
    setPending(true);
    try {
      const res = await fetch(`/api/orgs/${slug}/projects/${project.id}/requirements`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: req.id, name: req.name, quantity: req.quantity, unit: req.unit ?? null, itemId: undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.requirement) throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to unlink');
      const updated: Requirement = data.requirement;
      setProject((prev) => ({ ...prev, requirements: prev.requirements.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)) }));
    } catch (e) {
      // noop
    } finally {
      setPending(false);
    }
  }

  async function setStatus(to: ProjectStatus) {
    if (!canTransition(to)) return;
    setStatusPending(true);
    try {
      const body: any = { status: to };
      if (to === 'APPROVED') {
        if (deadline) body.deadlineAt = new Date(deadline).toISOString();
        if (Number.isFinite(reminderDays) && reminderDays > 0) body.reminderIntervalDays = Math.floor(reminderDays);
      }
      const res = await fetch(`/api/orgs/${slug}/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.project) throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to update status');
      setProject((prev) => ({ ...prev, ...data.project }));
      setAcceptOpen(false);
    } catch (e) {
      // noop error toast placeholder
    } finally {
      setStatusPending(false);
    }
  }

  async function createCustomRequirement() {
    if (!canAddReq) return;
    const name = newReqName.trim();
    const qty = Number.isFinite(newReqQty) && newReqQty > 0 ? Math.floor(newReqQty) : 0;
    if (!name || qty <= 0) return;
    setPending(true);
    try {
      const res = await fetch(`/api/orgs/${slug}/projects/${project.id}/requirements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, quantity: qty, unit: newReqUnit.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.requirement) throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to add requirement');
      setProject((prev) => ({ ...prev, requirements: [...prev.requirements, data.requirement] }));
      setNewReqName('');
      setNewReqQty(1);
      setNewReqUnit('');
    } catch (e) {
      // noop
    } finally {
      setPending(false);
    }
  }

  async function deleteRequirement(id: string) {
    if (!canAddReq) return;
    setPending(true);
    try {
      const res = await fetch(`/api/orgs/${slug}/projects/${project.id}/requirements`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success !== true) throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to delete requirement');
      setProject((prev) => ({ ...prev, requirements: prev.requirements.filter((r) => r.id !== id) }));
    } catch (e) {
      // noop
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{project.name}</h1>
          {project.description && <p className="text-sm text-gray-600 clamp-3 break-anywhere">{project.description}</p>}
          <p className="text-xs text-gray-500">Status: {project.status}</p>
          {(project.deadlineAt || project.nextReminderAt) && (
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-gray-600">
              {project.deadlineAt && (
                <>
                  <span>Deadline: {new Date(project.deadlineAt).toLocaleDateString()}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 uppercase tracking-wide ${(() => {
                      const days = Math.ceil((new Date(project.deadlineAt!).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
                      if (days < 0) return 'border border-red-500 text-red-600';
                      if (days <= 3) return 'border border-amber-500 text-amber-600';
                      return 'border border-emerald-500 text-emerald-600';
                    })()}`}
                    title={project.deadlineAt}
                  >
                    {(() => {
                      const days = Math.ceil((new Date(project.deadlineAt!).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
                      return days < 0 ? 'overdue' : `${days}d left`;
                    })()}
                  </span>
                </>
              )}
              {project.nextReminderAt && <span>Next reminder: {new Date(project.nextReminderAt).toLocaleDateString()}</span>}
            </div>
          )}
        </div>
        <Link href={`/orgs/${slug}/projects`} className="text-sm text-blue-600 hover:underline">Back to projects</Link>
      </header>

      {/* Project details block */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="space-y-3 md:col-span-2">
          {project.longDescription && (
            <div className="rounded border bg-white p-4">
              <h2 className="mb-2 text-lg font-semibold">Overview</h2>
              <p className="whitespace-pre-wrap text-sm text-gray-800">{project.longDescription}</p>
            </div>
          )}

          {(project.ideas?.length ?? 0) > 0 && (
            <div className="rounded border bg-white p-4">
              <h3 className="mb-2 text-base font-semibold">Ideas</h3>
              <ul className="list-disc pl-5 text-sm text-gray-800">
                {project.ideas.map((i, idx) => (
                  <li key={idx}>{i}</li>
                ))}
              </ul>
            </div>
          )}

          {(project.updates?.length ?? 0) > 0 && (
            <div className="rounded border bg-white p-4">
              <h3 className="mb-2 text-base font-semibold">Updates</h3>
              <ul className="list-disc pl-5 text-sm text-gray-800">
                {project.updates.map((u, idx) => (
                  <li key={idx}>{u}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <aside className="space-y-3">
          {project.posterUrl && (
            <div className="rounded border bg-white p-2">
              <img src={project.posterUrl} alt="Poster" className="h-auto w-full rounded" />
            </div>
          )}
          {(project.participants?.length ?? 0) > 0 && (
            <div className="rounded border bg-white p-4">
              <h3 className="mb-2 text-base font-semibold">Participants</h3>
              <ul className="list-disc pl-5 text-sm text-gray-800">
                {project.participants.map((p, idx) => (
                  <li key={idx}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Status actions */}
          <div className="rounded border bg-white p-4">
            <h3 className="mb-2 text-base font-semibold">Actions</h3>
            <div className="flex flex-wrap gap-2 text-sm">
              {(['PENDING','APPROVED','IN_PROGRESS','COMPLETED','ARCHIVED','DRAFT','REJECTED'] as ProjectStatus[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!canTransition(s) || statusPending}
                  onClick={() => {
                    if (s === 'APPROVED') { setAcceptOpen(true); } else { setStatus(s); }
                  }}
                  className={`rounded border px-2 py-1 ${canTransition(s) ? 'border-blue-500 text-blue-600 hover:bg-blue-500 hover:text-white' : 'border-gray-300 text-gray-400'} disabled:opacity-60`}
                >
                  Set {s.replace('_',' ')}
                </button>
              ))}
            </div>
          </div>
        </aside>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Requirements</h2>
          {canAddReq && (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="rounded border border-blue-500 px-3 py-1 text-sm text-blue-600 hover:bg-blue-500 hover:text-white"
            >
              + Add from inventory
            </button>
          )}
        </div>
        {canAddReq && (
          <div className="rounded border bg-white p-3 text-sm">
            <div className="mb-2 font-medium">Add a custom requirement</div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={newReqName}
                onChange={(e) => setNewReqName(e.target.value)}
                placeholder="Name"
                className="min-w-[180px] flex-1 rounded border px-2 py-1"
              />
              <input
                type="number"
                min={1}
                value={newReqQty}
                onChange={(e) => setNewReqQty(parseInt(e.target.value || '1', 10))}
                placeholder="Qty"
                className="w-20 rounded border px-2 py-1"
              />
              <input
                value={newReqUnit}
                onChange={(e) => setNewReqUnit(e.target.value)}
                placeholder="Unit"
                className="w-28 rounded border px-2 py-1"
              />
              <button
                type="button"
                disabled={pending}
                onClick={createCustomRequirement}
                className="rounded border border-blue-500 px-3 py-1 text-blue-600 hover:bg-blue-500 hover:text-white disabled:opacity-60"
              >
                Add
              </button>
            </div>
          </div>
        )}
        {/* Quick progress update */}
        <div className="rounded border bg-white p-3 text-sm">
          <div className="mb-2 font-medium">Add a progress update</div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={updateText}
              onChange={(e) => setUpdateText(e.target.value)}
              placeholder="What changed?"
              className="min-w-[240px] flex-1 rounded border px-2 py-1"
            />
            <button
              type="button"
              disabled={pending || !updateText.trim()}
              onClick={async () => {
                const text = updateText.trim();
                if (!text) return;
                setPending(true);
                try {
                  const res = await fetch(`/api/orgs/${slug}/projects/${project.id}/details`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ updateText: text }),
                  });
                  const data = await res.json().catch(() => ({}));
                  if (res.ok && data?.project) {
                    setProject((prev) => ({ ...prev, ...data.project }));
                    setUpdateText('');
                  }
                } finally {
                  setPending(false);
                }
              }}
              className="rounded border border-blue-500 px-3 py-1 text-blue-600 hover:bg-blue-500 hover:text-white disabled:opacity-60"
            >
              Add update
            </button>
          </div>
        </div>
        {requirements.length === 0 ? (
          <div className="rounded border border-dashed p-6 text-center text-sm text-gray-500">No requirements added yet.</div>
        ) : (
          <ul className="divide-y rounded border bg-white">
            {requirements.map((r) => (
              <li key={r.id} className="p-3 text-sm">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    {r.item?.imageUrl && (
                      <button type="button" onClick={() => setViewerUrl(r.item!.imageUrl!)} className="group">
                        <img src={r.item.imageUrl} alt="" className="h-12 w-12 rounded object-cover group-hover:opacity-90" />
                      </button>
                    )}
                    <div>
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-gray-500">
                        Needed: {r.quantity} {r.unit ?? ''} · {r.status}
                        {typeof r.item?.available === 'number' && (
                          <>
                            {' '}· Avail: {r.item.available}
                          </>
                        )}
                      </div>
                      {r.item && (
                        <div className="text-xs text-gray-500">
                          {r.item.unit ? `Unit: ${r.item.unit}` : ''} {r.item.location ? `· Loc: ${r.item.location}` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.itemId && <span className="text-xs text-gray-500">linked</span>}
                    {r.itemId && r.item && (
                      <a
                        href={`/orgs/${slug}/inventory`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"
                      >
                        View item
                      </a>
                    )}
                    {canAddReq && (
                      <>
                        <button
                          type="button"
                          onClick={() => { setLinkReqId(r.id); setSearchOpen(true); }}
                          className="rounded border border-blue-500 px-2 py-1 text-xs text-blue-600 hover:bg-blue-500 hover:text-white"
                        >
                          Link item
                        </button>
                        {r.itemId && (
                          <button
                            type="button"
                            onClick={() => unlinkRequirement(r)}
                            className="rounded border border-gray-400 px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"
                          >
                            Unlink
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteRequirement(r.id)}
                          className="rounded border border-red-500 px-2 py-1 text-xs text-red-600 hover:bg-red-500 hover:text-white"
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Milanote embed */}
      {project.milanoteUrl && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Milanote</h2>
          <div className="space-y-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMilanoteFullscreen(true)}
                className="rounded border border-blue-500 px-3 py-1 text-sm text-blue-600 hover:bg-blue-500 hover:text-white"
              >
                Open fullscreen
              </button>
              <a
                href={project.milanoteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded border border-gray-300 px-3 py-1 text-sm text-gray-700 hover:bg-gray-100"
              >
                Open in new tab
              </a>
            </div>
            <div className="overflow-hidden rounded border bg-white">
              <iframe
                title="Milanote"
                src={project.milanoteUrl}
                className="h-[600px] w-full"
                allow="clipboard-write; fullscreen"
              />
            </div>
          </div>
        </section>
      )}

      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded bg-white p-4 shadow">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-semibold">Search inventory</h3>
              <button type="button" className="text-sm" onClick={() => setSearchOpen(false)}>Close</button>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search terms" className="rounded border px-2 py-1 text-sm" />
              <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit" className="rounded border px-2 py-1 text-sm" />
              <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className="rounded border px-2 py-1 text-sm" />
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={search} className="rounded bg-black px-3 py-1 text-sm text-white">Search</button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="max-h-80 overflow-auto">
                {results.length === 0 ? (
                  <div className="text-sm text-gray-500">No results</div>
                ) : (
                  <ul className="divide-y rounded border">
                    {results.map((it) => (
                      <li key={it.id} className="p-3 text-sm flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => loadPreview(it.id)}
                          className="text-left"
                        >
                          <div className="font-medium">{it.name}</div>
                          <div className="text-xs text-gray-500">Avail: {Math.max(0, it.physicalQuantity - it.inUseQuantity - it.lostQuantity)}</div>
                          {it.unit && <div className="text-xs text-gray-500">Unit: {it.unit}</div>}
                          {it.location && <div className="text-xs text-gray-500">Loc: {it.location}</div>}
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => addRequirementFromItem(it)}
                          className="rounded border border-blue-500 px-3 py-1 text-xs text-blue-600 hover:bg-blue-500 hover:text-white disabled:opacity-60"
                        >
                          Select
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded border p-3 min-h-[12rem]">
                {!preview && !previewLoading && (
                  <div className="text-sm text-gray-500">Select a result to preview</div>
                )}
                {previewLoading && (
                  <div className="text-sm text-gray-500">Loading preview…</div>
                )}
                {!previewLoading && preview && (
                  <div className="space-y-2">
                    {preview.imageUrl && (
                      <img src={preview.imageUrl} alt="" className="h-40 w-full rounded object-contain border" />
                    )}
                    <div className="font-medium">{preview.name}</div>
                    <div className="text-xs text-gray-500">
                      Avail: {Math.max(0, (preview.physicalQuantity ?? 0) - (preview.inUseQuantity ?? 0) - (preview.lostQuantity ?? 0))}
                      {preview.unit ? ` · Unit: ${preview.unit}` : ''}
                      {preview.location ? ` · Loc: ${preview.location}` : ''}
                    </div>
                    {preview.description && (
                      <p className="text-sm text-gray-700">{preview.description}</p>
                    )}
                    <div>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => addRequirementFromItem(preview)}
                        className="rounded border border-blue-500 px-3 py-1 text-xs text-blue-600 hover:bg-blue-500 hover:text-white disabled:opacity-60"
                      >
                        Select this item
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {milanoteFullscreen && project.milanoteUrl && (
        <div className="fixed inset-0 z-[60] bg-black/90">
          <div className="absolute inset-0">
            <iframe
              title="Milanote Fullscreen"
              src={project.milanoteUrl}
              className="h-full w-full"
              allow="clipboard-write; fullscreen"
            />
          </div>
          <div className="absolute right-4 top-4">
            <button
              type="button"
              onClick={() => setMilanoteFullscreen(false)}
              className="rounded border border-white/60 px-3 py-1 text-sm text-white hover:bg-white hover:text-black"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {viewerUrl && (
        <div className="fixed inset-0 z-[70] bg-black/90 flex items-center justify-center p-4" onClick={() => setViewerUrl(null)}>
          <div className="relative max-h-full max-w-5xl">
            <img src={viewerUrl} alt="" className="max-h-[90vh] w-auto rounded shadow" />
            <button
              type="button"
              onClick={() => setViewerUrl(null)}
              className="absolute right-2 top-2 rounded border border-white/60 bg-black/40 px-3 py-1 text-sm text-white hover:bg-white hover:text-black"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {acceptOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded bg-white p-4 shadow">
            <div className="mb-3">
              <h3 className="text-lg font-semibold">Set deadline & reminders</h3>
              <p className="text-sm text-gray-600">When approving, set an optional deadline and how often to remind participants.</p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700">Deadline (optional)</label>
                <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-1 w-full rounded border px-2 py-1 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700">Reminder interval (days)</label>
                <input type="number" min={1} max={30} value={reminderDays} onChange={(e) => setReminderDays(parseInt(e.target.value || '7', 10))} className="mt-1 w-32 rounded border px-2 py-1 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAcceptOpen(false)} className="rounded border px-3 py-1 text-sm">Cancel</button>
                <button type="button" disabled={statusPending} onClick={() => setStatus('APPROVED')} className="rounded border border-blue-500 px-3 py-1 text-sm text-blue-600 hover:bg-blue-500 hover:text-white disabled:opacity-60">Approve</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
