"use client";

import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { formatDateTime } from '@/lib/datetime';

type InventoryRecord = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  quantity: number;
  physicalQuantity: number;
  inUseQuantity: number;
  lostQuantity: number;
  unit: string | null;
  location: string | null;
  sku: string | null;
  createdAt: string;
  updatedAt: string;
};

type DraftItem = {
  name: string;
  description: string;
  imageUrl: string;
  unit: string;
  location: string;
  sku: string;
  physicalQuantity: number;
  inUseQuantity: number;
  lostQuantity: number;
};

type Props = {
  slug: string;
  items: InventoryRecord[];
  canManage: boolean;
};

type FormFeedback = { status: 'success' | 'error'; message: string } | null;

const EMPTY_DRAFT: DraftItem = {
  name: '',
  description: '',
  unit: '',
  location: '',
  sku: '',
  physicalQuantity: 0,
  inUseQuantity: 0,
  lostQuantity: 0,
  imageUrl: '',
};

function toDraft(item: InventoryRecord | null | undefined): DraftItem {
  if (!item) return { ...EMPTY_DRAFT };
  return {
    name: item.name,
    description: item.description ?? '',
  imageUrl: item.imageUrl ?? '',
    unit: item.unit ?? '',
    location: item.location ?? '',
    sku: item.sku ?? '',
    physicalQuantity: item.physicalQuantity,
    inUseQuantity: item.inUseQuantity,
    lostQuantity: item.lostQuantity,
  };
}

function normalizeItem(data: InventoryRecord): InventoryRecord {
  return {
    ...data,
    description: data.description ?? null,
    imageUrl: data.imageUrl ?? null,
    unit: data.unit ?? null,
    location: data.location ?? null,
    sku: data.sku ?? null,
  };
}

function calculateAvailable(draft: DraftItem) {
  const available = draft.physicalQuantity - draft.inUseQuantity - draft.lostQuantity;
  return available >= 0 ? available : 0;
}

function clampNonNegative(value: number) {
  return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0;
}

export default function InventoryClient({ slug, items, canManage }: Props) {
  const [inventory, setInventory] = useState<InventoryRecord[]>(() => items.map(normalizeItem));
  const [selectedId, setSelectedId] = useState<string | 'new'>(items[0]?.id ?? 'new');
  const [draft, setDraft] = useState<DraftItem>(() => toDraft(items[0] ?? null));
  const [feedback, setFeedback] = useState<FormFeedback>(null);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [preview, setPreview] = useState<InventoryRecord & { description: string | null; imageUrl: string | null } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [unitFilter, setUnitFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [searchPending, setSearchPending] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const selectedItem = useMemo(() => {
    if (selectedId === 'new') return null;
    return inventory.find((item) => item.id === selectedId) ?? null;
  }, [inventory, selectedId]);

  useEffect(() => {
    if (selectedId === 'new') {
      setDraft({ ...EMPTY_DRAFT });
    } else {
      setDraft(toDraft(selectedItem ?? null));
    }
  }, [selectedId, selectedItem]);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!previewId) return;
      setPreviewLoading(true);
      try {
        const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/inventory/item?id=${encodeURIComponent(previewId)}`);
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && data?.item) setPreview(data.item);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }
    run();
    return () => { cancelled = true; };
  }, [previewId, slug]);

  const summary = useMemo(() => {
    return inventory.reduce(
      (acc, item) => {
        acc.count += 1;
        acc.physical += item.physicalQuantity;
        acc.inUse += item.inUseQuantity;
        acc.lost += item.lostQuantity;
        acc.available += item.quantity;
        return acc;
      },
      { count: 0, physical: 0, inUse: 0, lost: 0, available: 0 },
    );
  }, [inventory]);

  const availableFromDraft = calculateAvailable(draft);

  function updateDraftField<K extends keyof DraftItem>(key: K, value: DraftItem[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    if (!canManage) return;

    const payload = {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      imageUrl: draft.imageUrl.trim() || null,
      unit: draft.unit.trim() || null,
      location: draft.location.trim() || null,
      sku: draft.sku.trim() || null,
      physicalQuantity: clampNonNegative(draft.physicalQuantity),
      inUseQuantity: clampNonNegative(draft.inUseQuantity),
      lostQuantity: clampNonNegative(draft.lostQuantity),
    };

    if (!payload.name) {
      setFeedback({ status: 'error', message: 'Item name is required.' });
      return;
    }

    if (payload.inUseQuantity + payload.lostQuantity > payload.physicalQuantity) {
      setFeedback({ status: 'error', message: 'In use + lost cannot exceed physical quantity.' });
      return;
    }

    setPending(true);
    setFeedback(null);

    const method = selectedId === 'new' ? 'POST' : 'PATCH';
    const body = JSON.stringify(
      selectedId === 'new'
        ? payload
        : { id: selectedId, ...payload },
    );

    try {
      const response = await fetch(`/api/orgs/${encodeURIComponent(slug)}/inventory`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body,
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.item) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to save item');
      }

      const savedItem: InventoryRecord = normalizeItem(data.item);
      setInventory((prev) => {
        const existingIndex = prev.findIndex((entry) => entry.id === savedItem.id);
        if (existingIndex === -1) {
          return [...prev, savedItem].sort((a, b) => a.name.localeCompare(b.name));
        }
        const updated = [...prev];
        updated[existingIndex] = savedItem;
        return updated.sort((a, b) => a.name.localeCompare(b.name));
      });
      setSelectedId(savedItem.id);
      setFeedback({ status: 'success', message: selectedId === 'new' ? 'Item added to inventory.' : 'Item updated.' });
    } catch (error) {
      setFeedback({ status: 'error', message: error instanceof Error ? error.message : 'Unable to save item.' });
    } finally {
      setPending(false);
    }
  }

  async function handleUpload(file: File) {
    if (!canManage || !file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/inventory/upload`, {
        method: 'POST',
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.asset?.url) throw new Error(typeof data?.error === 'string' ? data.error : 'Upload failed');
      updateDraftField('imageUrl', String(data.asset.url));
      setFeedback({ status: 'success', message: 'Image uploaded.' });
    } catch (err) {
      setFeedback({ status: 'error', message: err instanceof Error ? err.message : 'Upload failed' });
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete() {
    if (!canManage) return;
    if (!selectedItem) return;

    const confirmDelete = window.confirm(`Remove ${selectedItem.name} from this inventory?`);
    if (!confirmDelete) return;

    setDeleting(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/orgs/${encodeURIComponent(slug)}/inventory`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedItem.id }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to delete item');
      }

      setInventory((prev) => prev.filter((entry) => entry.id !== selectedItem.id));
      setSelectedId('new');
      setFeedback({ status: 'success', message: 'Item removed from inventory.' });
    } catch (error) {
      setFeedback({ status: 'error', message: error instanceof Error ? error.message : 'Unable to delete item.' });
    } finally {
      setDeleting(false);
    }
  }

  function setFieldFromInput(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const { name, value } = event.target;

    if (name === 'physicalQuantity' || name === 'inUseQuantity' || name === 'lostQuantity') {
      const parsed = Number.parseInt(value, 10);
      const normalized = clampNonNegative(Number.isNaN(parsed) ? 0 : parsed);
      updateDraftField(name, normalized);
      return;
    }

    if (name === 'name' || name === 'description' || name === 'unit' || name === 'location' || name === 'sku') {
      updateDraftField(name, value);
    }
  }

  function quickAdjust(field: 'physicalQuantity' | 'inUseQuantity' | 'lostQuantity', delta: number) {
    if (!canManage) return;
    setDraft((prev) => {
      const next = { ...prev, [field]: clampNonNegative(prev[field] + delta) } as DraftItem;
      if (next.inUseQuantity + next.lostQuantity > next.physicalQuantity) {
        if (field === 'physicalQuantity') {
          // physical changed, clamp others down if needed
          const overflow = next.inUseQuantity + next.lostQuantity - next.physicalQuantity;
          if (overflow > 0) {
            if (next.inUseQuantity >= overflow) {
              next.inUseQuantity = clampNonNegative(next.inUseQuantity - overflow);
            } else {
              const remaining = overflow - next.inUseQuantity;
              next.inUseQuantity = 0;
              next.lostQuantity = clampNonNegative(next.lostQuantity - remaining);
            }
          }
        } else {
          next[field] = clampNonNegative(next.physicalQuantity - (field === 'inUseQuantity' ? next.lostQuantity : next.inUseQuantity));
        }
      }
      return next;
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold">Search inventory</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search terms"
            className="rounded border px-2 py-1 text-sm"
          />
          <input
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            placeholder="Unit"
            className="rounded border px-2 py-1 text-sm"
          />
          <input
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            placeholder="Location"
            className="rounded border px-2 py-1 text-sm"
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={searchPending}
            onClick={async () => {
              setSearchError(null);
              setSearchPending(true);
              try {
                const url = new URL(`/api/orgs/${encodeURIComponent(slug)}/inventory/search`, window.location.origin);
                if (q) url.searchParams.set('q', q);
                if (unitFilter) url.searchParams.set('unit', unitFilter);
                if (locationFilter) url.searchParams.set('location', locationFilter);
                url.searchParams.set('take', 'all');
                const res = await fetch(url.toString());
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Search failed');
                const list: InventoryRecord[] = (Array.isArray(data?.items) ? data.items : []).map(normalizeItem);
                setInventory(list);
                if (list.length > 0) {
                  setSelectedId(list[0].id);
                  setPreviewId(list[0].id);
                }
              } catch (e) {
                setSearchError(e instanceof Error ? e.message : 'Search failed');
              } finally {
                setSearchPending(false);
              }
            }}
            className="rounded bg-black px-3 py-1 text-sm text-white disabled:opacity-60"
          >
            {searchPending ? 'Searching…' : 'Search / Show all'}
          </button>
          {searchError && <span className="text-sm text-red-600">{searchError}</span>}
        </div>
      </section>
      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Inventory summary</h2>
            <p className="text-sm text-gray-600">{summary.count} items tracked across the lab.</p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setSelectedId('new')}
              className={`rounded border border-blue-500 px-3 py-1 text-sm font-medium text-blue-600 transition hover:bg-blue-500 hover:text-white ${selectedId === 'new' ? 'bg-blue-500 text-white' : ''}`}
            >
              + Add item
            </button>
          )}
        </header>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded border p-3 text-center">
            <div className="text-xs uppercase text-gray-500">Physical on hand</div>
            <div className="text-2xl font-semibold">{summary.physical}</div>
          </div>
          <div className="rounded border p-3 text-center">
            <div className="text-xs uppercase text-gray-500">Available</div>
            <div className="text-2xl font-semibold">{summary.available}</div>
          </div>
          <div className="rounded border p-3 text-center">
            <div className="text-xs uppercase text-gray-500">In use</div>
            <div className="text-2xl font-semibold">{summary.inUse}</div>
          </div>
          <div className="rounded border p-3 text-center">
            <div className="text-xs uppercase text-gray-500">Lost / retired</div>
            <div className="text-2xl font-semibold">{summary.lost}</div>
          </div>
        </div>
      </section>

      <div className="lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-6">
        <section className="space-y-3">
          {inventory.length === 0 && (
            <div className="rounded border border-dashed p-8 text-center text-sm text-gray-500">
              No items recorded yet. {canManage ? 'Add your first item to get started.' : 'Ask an admin to add items.'}
            </div>
          )}
          {inventory.map((item) => {
            const isSelected = item.id === selectedId;
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => { setSelectedId(item.id); setPreviewId(item.id); }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSelectedId(item.id);
                    setPreviewId(item.id);
                  }
                }}
                className={`w-full rounded border p-4 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 ${isSelected ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200' : 'border-gray-200 hover:border-blue-300 hover:bg-blue-50/40'} cursor-pointer`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-sm">{item.name}</div>
                    {item.unit && <div className="text-xs text-gray-500">Unit: {item.unit}</div>}
                    {item.location && <div className="text-xs text-gray-500">Location: {item.location}</div>}
                  </div>
                  <div className="text-xs text-gray-500">Updated {formatDateTime(item.updatedAt)}</div>
                </div>
                {item.imageUrl && (
                  <div className="mt-2">
                    <img src={item.imageUrl} alt="thumbnail" className="max-h-24 rounded border object-contain" />
                  </div>
                )}
                {item.description && <p className="mt-2 text-sm text-gray-600 clamp-2 break-anywhere">{item.description}</p>}
                <div className="mt-3 grid gap-2 sm:grid-cols-4 text-sm">
                  <div className="rounded bg-white/70 p-2 text-center shadow-inner">
                    <div className="text-[11px] uppercase text-gray-500">Physical</div>
                    <div className="font-semibold">{item.physicalQuantity}</div>
                  </div>
                  <div className="rounded bg-white/70 p-2 text-center shadow-inner">
                    <div className="text-[11px] uppercase text-gray-500">Available</div>
                    <div className="font-semibold">{item.quantity}</div>
                  </div>
                  <div className="rounded bg-white/70 p-2 text-center shadow-inner">
                    <div className="text-[11px] uppercase text-gray-500">In use</div>
                    <div className="font-semibold">{item.inUseQuantity}</div>
                  </div>
                  <div className="rounded bg-white/70 p-2 text-center shadow-inner">
                    <div className="text-[11px] uppercase text-gray-500">Lost</div>
                    <div className="font-semibold">{item.lostQuantity}</div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setSelectedId(item.id); setPreviewId(item.id); }}
                    className="rounded border border-gray-300 px-2 py-1 text-xs"
                  >
                    View
                  </button>
                  {item.imageUrl && (
                    <a
                      href={item.imageUrl!}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="rounded border border-gray-300 px-2 py-1 text-xs"
                    >
                      Open image
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        <aside className="mt-6 space-y-4 rounded-lg border bg-white p-4 shadow-sm lg:mt-0">
          <header className="space-y-1">
            <h2 className="text-lg font-semibold">
              {selectedId === 'new'
                ? canManage
                  ? 'Add an item'
                  : 'No item selected'
                : selectedItem?.name ?? 'Select an item'}
            </h2>
            <p className="text-sm text-gray-600">
              {selectedId === 'new'
                ? canManage
                  ? 'Keep your inventory organized by entering the details below.'
                  : 'Once an admin adds inventory, you will see the details here.'
                : 'Adjust quantities or edit details for this item.'}
            </p>
          </header>

          {previewId && (
            <div className="rounded border p-3">
              <div className="mb-2 text-sm font-semibold">Item preview</div>
              <div className="text-sm">
                {previewLoading && <div className="text-gray-500">Loading…</div>}
                {!previewLoading && preview && (
                  <div className="space-y-2">
                    {preview.imageUrl && (
                      <button type="button" onClick={() => setViewerUrl(preview.imageUrl!)} className="group w-full">
                        <img src={preview.imageUrl} alt="" className="max-h-48 w-full rounded object-contain border group-hover:opacity-90" />
                      </button>
                    )}
                    <div className="font-medium">{preview.name}</div>
                    {preview.description && <div className="text-gray-700">{preview.description}</div>}
                    <div className="text-xs text-gray-500">
                      {preview.unit ? `Unit: ${preview.unit}` : ''} {preview.location ? `· Loc: ${preview.location}` : ''}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); handleSave(); }}>
            <div className="space-y-1">
              <label htmlFor="image" className="text-xs font-semibold uppercase text-gray-500">Image</label>
              {draft.imageUrl && (
                <div className="mb-2">
                  <img src={draft.imageUrl} alt="Item image" className="max-h-40 rounded border object-contain" />
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  id="image"
                  name="image"
                  type="file"
                  accept="image/*"
                  disabled={!canManage || pending || uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUpload(f);
                  }}
                  className="block w-full text-sm file:mr-3 file:rounded file:border file:border-gray-300 file:bg-white file:px-3 file:py-1 file:text-sm file:font-medium file:text-gray-700 hover:file:bg-gray-50"
                />
                {draft.imageUrl && (
                  <button
                    type="button"
                    onClick={() => updateDraftField('imageUrl', '')}
                    disabled={!canManage || pending}
                    className="rounded border px-3 py-1 text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="name" className="text-xs font-semibold uppercase text-gray-500">Name</label>
              <input
                id="name"
                name="name"
                type="text"
                value={draft.name}
                onChange={setFieldFromInput}
                disabled={!canManage || pending}
                className="w-full rounded border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring"
                placeholder="e.g., Raspberry Pi 5"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="description" className="text-xs font-semibold uppercase text-gray-500">Description</label>
              <textarea
                id="description"
                name="description"
                value={draft.description}
                onChange={setFieldFromInput}
                disabled={!canManage || pending}
                rows={3}
                className="w-full rounded border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring"
                placeholder="Optional notes about this item"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor="unit" className="text-xs font-semibold uppercase text-gray-500">Unit</label>
                <input
                  id="unit"
                  name="unit"
                  type="text"
                  value={draft.unit}
                  onChange={setFieldFromInput}
                  disabled={!canManage || pending}
                  className="w-full rounded border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring"
                  placeholder="pcs, m, kg"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="location" className="text-xs font-semibold uppercase text-gray-500">Location</label>
                <input
                  id="location"
                  name="location"
                  type="text"
                  value={draft.location}
                  onChange={setFieldFromInput}
                  disabled={!canManage || pending}
                  className="w-full rounded border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring"
                  placeholder="Shelf, bin, etc."
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="sku" className="text-xs font-semibold uppercase text-gray-500">SKU</label>
                <input
                  id="sku"
                  name="sku"
                  type="text"
                  value={draft.sku}
                  onChange={setFieldFromInput}
                  disabled={!canManage || pending}
                  className="w-full rounded border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring"
                  placeholder="Internal code"
                />
              </div>
            </div>

            <div className="rounded border p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Quantity breakdown</h3>
                <span className="text-xs text-gray-500">Available: {availableFromDraft}</span>
              </div>
              <div className="space-y-3">
                {(['physicalQuantity', 'inUseQuantity', 'lostQuantity'] as const).map((field) => (
                  <div key={field} className="flex items-center justify-between gap-3">
                    <label htmlFor={field} className="text-sm capitalize text-gray-700">
                      {field === 'physicalQuantity' ? 'Physical on hand' : field === 'inUseQuantity' ? 'In use' : 'Lost / retired'}
                    </label>
                    <div className="flex items-center gap-2">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => quickAdjust(field, -1)}
                          className="rounded border px-2 py-1 text-xs text-gray-600 hover:border-gray-400 hover:text-gray-800"
                          disabled={pending}
                        >
                          −
                        </button>
                      )}
                      <input
                        id={field}
                        name={field}
                        type="number"
                        min={0}
                        value={draft[field]}
                        onChange={setFieldFromInput}
                        disabled={!canManage || pending}
                        className="w-24 rounded border px-3 py-1 text-sm focus:border-blue-500 focus:outline-none focus:ring text-right"
                      />
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => quickAdjust(field, 1)}
                          className="rounded border px-2 py-1 text-xs text-gray-600 hover:border-gray-400 hover:text-gray-800"
                          disabled={pending}
                        >
                          +
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {feedback && (
              <p className={`text-sm ${feedback.status === 'success' ? 'text-green-600' : 'text-red-600'}`}>
                {feedback.message}
              </p>
            )}

            {canManage ? (
              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {pending ? 'Saving…' : selectedId === 'new' ? 'Add item' : 'Save changes'}
                </button>
                {selectedItem && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={pending || deleting}
                    className="rounded border border-red-500 px-4 py-2 text-sm font-medium text-red-600 transition hover:bg-red-500 hover:text-white disabled:opacity-60"
                  >
                    {deleting ? 'Removing…' : 'Remove item'}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                You need holder or manager permissions to change inventory.
              </p>
            )}
          </form>
        </aside>
      </div>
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
    </div>
  );
}
