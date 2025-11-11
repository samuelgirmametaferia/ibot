"use client";

import { useEffect, useMemo, useRef, useState } from 'react';

type Props = {
  slug: string;
  projectId: string;
  canvasId: string;
  projectName: string;
};

export default function CanvasEditor({ slug, projectId, canvasId, projectName }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeTool, setActiveTool] = useState<'select' | 'arrow' | 'blob' | 'text' | 'image' | 'column' | 'swatch' | 'todo' | 'link' | 'template'>('select');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [nodes, setNodes] = useState<any[]>([]);
  const [edges, setEdges] = useState<any[]>([]);
  const [drag, setDrag] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const saveTimer = useRef<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [edgeStartId, setEdgeStartId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const nodeRefs = useRef<Record<string, HTMLElement | null>>({});
  const nodesRef = useRef<any[]>(nodes);
  const edgesRef = useRef<any[]>(edges);

  useEffect(() => { nodesRef.current = nodes; }, [nodes]);
  useEffect(() => { edgesRef.current = edges; }, [edges]);

  useEffect(() => {
    (async () => {
      setError(null);
      try {
        const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to load canvas');
        setNodes(Array.isArray(data.nodes) ? data.nodes : []);
        setEdges(Array.isArray(data.edges) ? data.edges : []);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load canvas');
      }
    })();
  }, [slug, projectId, canvasId]);

  async function refreshEdges() {
    try {
      const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.edges)) setEdges(data.edges);
    } catch {}
  }

  function scheduleSave(nextNodes: any[], nextEdges: any[]) {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
    }
    saveTimer.current = window.setTimeout(async () => {
      try {
        await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nodes: nextNodes.map(n => ({ id: n.id, x: n.x, y: n.y, width: n.width, height: n.height, zIndex: n.zIndex, data: n.data })), edges: nextEdges }),
        });
        // Refresh edges to pick up server-assigned IDs
        await refreshEdges();
      } catch {}
    }, 400);
  }

  // Handle paste/drop of images/links
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (!e.clipboardData) return;
      const items = e.clipboardData.items;
      const files: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.kind === 'file') {
          const f = it.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        const form = new FormData();
        files.forEach((f) => form.append('files', f));
        setSaving(true);
        fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}/assets`, { method: 'POST', body: form })
          .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
          .then(({ ok, d }) => {
            if (!ok) throw new Error(typeof d?.error === 'string' ? d.error : 'Paste failed');
            if (Array.isArray(d?.nodes)) {
              const next = [...nodes, ...d.nodes];
              setNodes(next);
              scheduleSave(next, edges);
            }
          })
          .catch((err) => setError(err instanceof Error ? err.message : 'Paste failed'))
          .finally(() => setSaving(false));
      }
    }
    function onDrop(e: DragEvent) {
      if (!e.dataTransfer) return;
      const fileList = e.dataTransfer.files;
      if (fileList && fileList.length > 0) {
        e.preventDefault();
        const form = new FormData();
        Array.from(fileList).forEach((f) => form.append('files', f));
        setSaving(true);
        fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}/assets`, { method: 'POST', body: form })
          .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
          .then(({ ok, d }) => {
            if (!ok) throw new Error(typeof d?.error === 'string' ? d.error : 'Drop failed');
            if (Array.isArray(d?.nodes)) {
              const next = [...nodes, ...d.nodes];
              setNodes(next);
              scheduleSave(next, edges);
            }
          })
          .catch((err) => setError(err instanceof Error ? err.message : 'Drop failed'))
          .finally(() => setSaving(false));
      }
    }
    function onDragOver(e: DragEvent) { e.preventDefault(); }
    window.addEventListener('paste', onPaste as any);
    window.addEventListener('drop', onDrop as any);
    window.addEventListener('dragover', onDragOver as any);
    return () => {
      window.removeEventListener('paste', onPaste as any);
      window.removeEventListener('drop', onDrop as any);
      window.removeEventListener('dragover', onDragOver as any);
    };
  }, [slug, projectId, canvasId, nodes, edges]);

  // Delete selected node
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        const nextNodes = nodes.filter((n) => n.id !== selectedId);
        const removedEdges = edges.filter((e) => e.sourceNodeId === selectedId || e.targetNodeId === selectedId);
        const remainingEdges = edges.filter((e) => !removedEdges.includes(e));
        setNodes(nextNodes);
        setEdges(remainingEdges);
        scheduleSave(nextNodes, remainingEdges);
        setSelectedId(null);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, nodes, edges]);

  // Window-level dragging for smoother UX and to handle dragging outside container
  useEffect(() => {
    if (!drag) return;
    const container = containerRef.current;
    if (!container) return;

    const prevSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    const onMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const scrollLeft = container.scrollLeft || 0;
      const scrollTop = container.scrollTop || 0;
      const x = e.clientX - rect.left + scrollLeft - drag.offsetX;
      const y = e.clientY - rect.top + scrollTop - drag.offsetY;
      setNodes((prev) => prev.map((n) => (n.id === drag.id ? { ...n, x, y } : n)));
    };

    const onUp = () => {
      const currentNodes = nodesRef.current;
      const currentEdges = edgesRef.current;
      let next = currentNodes;
      const columns = currentNodes.filter((n: any) => n.data?.kind === 'COLUMN');
      const draggedNode = currentNodes.find((n: any) => n.id === drag.id);
      const draggedEl = draggedNode ? nodeRefs.current[draggedNode.id] : null;
      if (draggedNode && draggedEl) {
        const drect = draggedEl.getBoundingClientRect();
        for (const col of columns) {
          const colEl = nodeRefs.current[col.id];
          if (!colEl) continue;
          const crect = colEl.getBoundingClientRect();
          const inside = drect.left > crect.left && drect.right < crect.right && drect.top > crect.top && drect.bottom < crect.bottom;
          if (inside) {
            const relX = (draggedNode.x as number) - (col.x as number) + 8;
            const relY = (draggedNode.y as number) - (col.y as number) + 36; // header offset
            next = currentNodes.map((n: any) => (n.id === drag.id ? { ...n, data: { ...(n.data || {}), parentId: col.id }, x: relX, y: relY } : n));
            break;
          }
        }
      }
      scheduleSave(next, currentEdges);
      setDrag(null);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp, { once: true });
    return () => {
      window.removeEventListener('mousemove', onMove);
      document.body.style.userSelect = prevSelect;
      document.body.style.cursor = prevCursor;
    };
  }, [drag, scheduleSave]);

  const handleUploadClick = () => fileInputRef.current?.click();

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setSaving(true);
    try {
      const form = new FormData();
      for (const file of Array.from(files)) {
        form.append('files', file);
      }
      const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}/assets`, { method: 'POST', body: form });
      let payload: any = null;
      try { payload = await res.clone().json(); } catch { try { payload = await res.text(); } catch { payload = null; } }
      if (!res.ok) {
        const msg = typeof payload === 'object' && payload && typeof payload.error === 'string' ? payload.error : (typeof payload === 'string' && payload ? payload : 'Upload failed');
        throw new Error(msg);
      }
      if (payload && typeof payload === 'object' && Array.isArray(payload.nodes)) {
        const next = [...nodes, ...payload.nodes];
        setNodes(next);
        scheduleSave(next, edges);
      } else {
        // Fallback: refresh canvas state
        await (async () => {
          try {
            const r = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`);
            const d = await r.json().catch(() => ({}));
            if (r.ok) {
              if (Array.isArray(d.nodes)) setNodes(d.nodes);
              if (Array.isArray(d.edges)) setEdges(d.edges);
            }
          } catch {}
        })();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setSaving(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function toggleFullscreen() {
    setIsFullscreen((v) => !v);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Canvas · {projectName}</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => { setActiveTool('image'); handleUploadClick(); }}
            className="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-contrast focus-visible:ring-contrast"
            disabled={saving}
            title="Upload images"
          >
            {saving ? 'Uploading…' : 'Upload images'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-contrast focus-visible:ring-contrast"
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => handleFilesSelected(e.currentTarget.files)}
          />
        </div>
      </header>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3">
        {/* Side panel */}
        <aside className="w-48 shrink-0 rounded border border-gray-300 bg-white p-2">
          <div className="text-xs font-semibold mb-2">Tools</div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { key: 'select', label: 'Select' },
              { key: 'arrow', label: 'Arrow' },
              { key: 'blob', label: 'Blob' },
              { key: 'text', label: 'Text' },
              { key: 'image', label: 'Image' },
              { key: 'column', label: 'Column' },
              { key: 'swatch', label: 'Swatch' },
              { key: 'todo', label: 'Todo' },
              { key: 'link', label: 'Link' },
              { key: 'template', label: 'Template' },
            ].map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveTool(key as typeof activeTool);
                  if (key === 'image') handleUploadClick();
                }}
                className={`rounded border border-gray-300 px-2 py-1 text-xs hover:bg-contrast focus-visible:ring-contrast ${activeTool === key ? 'bg-gray-100' : ''}`}
              >
                {label}
              </button>
            ))}
            {activeTool === 'text' && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ type: 'NOTE', x: 100, y: 100, data: { text: 'New note' } }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to add note');
                    if (data?.node) {
                      const next = [...nodes, data.node];
                      setNodes(next);
                      scheduleSave(next, edges);
                    }
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Failed to add note');
                  }
                }}
                className="col-span-2 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-contrast focus-visible:ring-contrast"
              >
                Add note
              </button>
            )}
            {activeTool === 'column' && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ type: 'TEXT', x: 80, y: 80, data: { kind: 'COLUMN', title: 'Column', width: 280, height: 400 } }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to add column');
                    if (data?.node) {
                      const next = [...nodes, data.node];
                      setNodes(next);
                      scheduleSave(next, edges);
                    }
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Failed to add column');
                  }
                }}
                className="col-span-2 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-contrast focus-visible:ring-contrast"
              >
                Add column
              </button>
            )}
            {activeTool === 'swatch' && (
              <button
                type="button"
                onClick={async () => {
                  const color = prompt('Enter color (e.g., #ff6600 or rgb(255,102,0))') || '#ff6600';
                  try {
                    const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ type: 'TEXT', x: 120, y: 120, data: { kind: 'SWATCH', color } }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to add swatch');
                    if (data?.node) {
                      const next = [...nodes, data.node];
                      setNodes(next);
                      scheduleSave(next, edges);
                    }
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Failed to add swatch');
                  }
                }}
                className="col-span-2 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-contrast focus-visible:ring-contrast"
              >
                Add swatch
              </button>
            )}
            {activeTool === 'todo' && (
              <button
                type="button"
                onClick={async () => {
                  const initial = [{ text: 'First task', done: false }];
                  try {
                    const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ type: 'TEXT', x: 140, y: 140, data: { kind: 'TODO', items: initial } }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to add todo');
                    if (data?.node) {
                      const next = [...nodes, data.node];
                      setNodes(next);
                      scheduleSave(next, edges);
                    }
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Failed to add todo');
                  }
                }}
                className="col-span-2 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-contrast focus-visible:ring-contrast"
              >
                Add to-do list
              </button>
            )}
            {activeTool === 'link' && (
              <button
                type="button"
                onClick={async () => {
                  const url = prompt('Enter URL');
                  if (!url) return;
                  try {
                    const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ type: 'TEXT', x: 160, y: 160, data: { kind: 'LINK', url, title: url } }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to add link');
                    if (data?.node) {
                      const next = [...nodes, data.node];
                      setNodes(next);
                      scheduleSave(next, edges);
                    }
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Failed to add link');
                  }
                }}
                className="col-span-2 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-contrast focus-visible:ring-contrast"
              >
                Add link
              </button>
            )}
            {activeTool === 'template' && (
              <button
                type="button"
                onClick={async () => {
                  // Insert simple 3-column template
                  try {
                    const positions = [80, 380, 680];
                    const created: any[] = [];
                    for (let i = 0; i < 3; i++) {
                      const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/projects/${projectId}/canvas/${canvasId}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ type: 'TEXT', x: positions[i], y: 80, data: { kind: 'COLUMN', title: `Column ${i + 1}`, width: 260, height: 500 } }),
                      });
                      const data = await res.json().catch(() => ({}));
                      if (res.ok && data?.node) created.push(data.node);
                    }
                    const next = [...nodes, ...created];
                    setNodes(next);
                    scheduleSave(next, edges);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Failed to insert template');
                  }
                }}
                className="col-span-2 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-contrast focus-visible:ring-contrast"
              >
                3-column template
              </button>
            )}
          </div>
        </aside>
        {/* Canvas surface */}
        <div
          ref={containerRef}
          className={`${isFullscreen ? 'fixed inset-2 z-50' : 'h-[70vh]'} ${drag ? 'select-none cursor-grabbing' : ''} relative overflow-auto flex-1 rounded border border-dashed border-gray-300 bg-white`}
        >
          {/* Edges as SVG lines behind nodes */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 0 }}>
            {edges.map((e, idx) => {
              const src = nodes.find((n) => n.id === e.sourceNodeId);
              const tgt = nodes.find((n) => n.id === e.targetNodeId);
              const srcEl = src ? nodeRefs.current[src.id] : null;
              const tgtEl = tgt ? nodeRefs.current[tgt.id] : null;
              if (!src || !tgt || !srcEl || !tgtEl) return null;
              const srect = srcEl.getBoundingClientRect();
              const trect = tgtEl.getBoundingClientRect();
              const cont = containerRef.current?.getBoundingClientRect();
              if (!cont) return null;
              const x1 = srect.left - cont.left + srect.width / 2;
              const y1 = srect.top - cont.top + srect.height / 2;
              const x2 = trect.left - cont.left + trect.width / 2;
              const y2 = trect.top - cont.top + trect.height / 2;
              return (
                <line
                  key={e.id ?? `edge-${idx}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  className={selectedEdgeId === e.id ? 'edge-line edge-line--selected' : 'edge-line'}
                />
              );
            })}
          </svg>

          {nodes.map((n) => {
            if (n.type === 'TEXT' || n.type === 'NOTE') {
              // Column container
              if (n.data?.kind === 'COLUMN') {
                const width = n.data?.width ?? 260;
                const height = n.data?.height ?? 500;
                return (
                  <div
                    key={n.id}
                    ref={(el) => { nodeRefs.current[n.id] = el; }}
                    className={`absolute rounded border p-2 shadow-sm cursor-move column-card ${selectedId === n.id ? 'border-blue-500' : 'border-gray-300'}`}
                    style={{ left: n.x, top: n.y, zIndex: (n.zIndex ?? 1) - 1, width, height }}
                    onMouseDown={(e) => {
                      const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                      setDrag({ id: n.id, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top });
                      setSelectedId(n.id);
                    }}
                  >
                    <div
                      contentEditable
                      suppressContentEditableWarning
                      className="text-sm font-semibold outline-none mb-2"
                      onBlur={(e) => {
                        const title = e.currentTarget.innerText;
                        const next = nodes.map((x) => (x.id === n.id ? { ...x, data: { ...(x.data || {}), title } } : x));
                        setNodes(next);
                        scheduleSave(next, edges);
                      }}
                    >
                      {n.data?.title ?? 'Column'}
                    </div>
                    {/* Render children */}
                    {nodes.filter((c) => c.data?.parentId === n.id).map((c) => (
                      <div
                        key={c.id}
                        ref={(el) => { nodeRefs.current[c.id] = el; }}
                        className={`absolute rounded border p-2 shadow-sm cursor-move note-card text-sm ${selectedId === c.id ? 'border-blue-500' : 'border-gray-300'}`}
                        style={{ left: c.x, top: c.y, zIndex: c.zIndex ?? 1, minWidth: 120 }}
                        onMouseDown={(e) => {
                          const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                          setDrag({ id: c.id, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top });
                          setSelectedId(c.id);
                        }}
                      >
                        <div
                          contentEditable
                          suppressContentEditableWarning
                          className="outline-none"
                          onBlur={(e) => {
                            const text = e.currentTarget.innerText;
                            const next = nodes.map((x) => (x.id === c.id ? { ...x, data: { ...(x.data || {}), text } } : x));
                            setNodes(next);
                            scheduleSave(next, edges);
                          }}
                        >
                          {c.data?.text ?? 'Note'}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              }
              return (
                <div
                  key={n.id}
                  ref={(el) => { nodeRefs.current[n.id] = el; }}
                  className={`absolute rounded border p-2 shadow-sm cursor-move ${selectedId === n.id ? 'border-blue-500' : 'border-gray-300'} note-card`}
                  style={{ left: n.x, top: n.y, zIndex: n.zIndex ?? 1, minWidth: 120 }}
                  onMouseDown={(e) => {
                    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                    setDrag({ id: n.id, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top });
                    setSelectedId(n.id);
                    if (activeTool === 'arrow') {
                      if (!edgeStartId) setEdgeStartId(n.id);
                      else if (edgeStartId !== n.id) {
                        const newEdge = { sourceNodeId: edgeStartId, targetNodeId: n.id };
                        const nextEdges = [...edges, newEdge];
                        setEdges(nextEdges);
                        scheduleSave(nodes, nextEdges);
                        setEdgeStartId(null);
                      }
                    }
                  }}
                >
                  <div
                    contentEditable
                    suppressContentEditableWarning
                    className="text-sm outline-none"
                    onBlur={(e) => {
                      const text = e.currentTarget.innerText;
                      const next = nodes.map((x) => (x.id === n.id ? { ...x, data: { ...(x.data || {}), text } } : x));
                      setNodes(next);
                      scheduleSave(next, edges);
                    }}
                  >
                    {n.data?.text ?? 'New note'}
                  </div>
                  {/* Render TODO items */}
                  {Array.isArray(n.data?.items) && (
                    <ul className="mt-2 space-y-1">
                      {n.data.items.map((item: any, i: number) => (
                        <li key={i} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={!!item.done}
                            onChange={(e) => {
                              const next = nodes.map((x) =>
                                x.id === n.id
                                  ? { ...x, data: { ...(x.data || {}), items: n.data.items.map((it: any, j: number) => (j === i ? { ...it, done: e.currentTarget.checked } : it)) } }
                                  : x,
                              );
                              setNodes(next);
                              scheduleSave(next, edges);
                            }}
                          />
                          <input
                            className="flex-1 border-b border-dashed border-gray-300 bg-transparent outline-none"
                            value={item.text}
                            onChange={(e) => {
                              const next = nodes.map((x) =>
                                x.id === n.id
                                  ? { ...x, data: { ...(x.data || {}), items: n.data.items.map((it: any, j: number) => (j === i ? { ...it, text: e.currentTarget.value } : it)) } }
                                  : x,
                              );
                              setNodes(next);
                            }}
                            onBlur={() => scheduleSave(nodes, edges)}
                          />
                        </li>)
                      )}
                      <li>
                        <button
                          className="text-xs text-blue-600 hover:underline"
                          onClick={() => {
                            const next = nodes.map((x) =>
                              x.id === n.id
                                ? { ...x, data: { ...(x.data || {}), items: [...(n.data.items || []), { text: 'New task', done: false }] } }
                                : x,
                            );
                            setNodes(next);
                            scheduleSave(next, edges);
                          }}
                        >
                          + Add task
                        </button>
                      </li>
                    </ul>
                  )}
                </div>
              );
            }
            if (n.type === 'IMAGE') {
              return (
                <img
                  key={n.id}
                  src={n.data?.url}
                  className="absolute max-w-xs rounded border border-gray-200 shadow cursor-move select-none"
                  style={{ left: n.x, top: n.y, zIndex: n.zIndex ?? 1 }}
                  draggable={false}
                  onMouseDown={(e) => {
                    const rect = (e.currentTarget as HTMLImageElement).getBoundingClientRect();
                    setDrag({ id: n.id, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top });
                    setSelectedId(n.id);
                    if (activeTool === 'arrow') {
                      if (!edgeStartId) setEdgeStartId(n.id);
                      else if (edgeStartId !== n.id) {
                        const newEdge = { sourceNodeId: edgeStartId, targetNodeId: n.id };
                        const nextEdges = [...edges, newEdge];
                        setEdges(nextEdges);
                        scheduleSave(nodes, nextEdges);
                        setEdgeStartId(null);
                      }
                    }
                  }}
                  alt=""
                />
              );
            }
            // File card
            if (n.type === 'TEXT' && n.data?.kind === 'FILE') {
              return (
                 <a
                   key={n.id}
                   ref={(el) => { nodeRefs.current[n.id] = el; }}
                  href={n.data.url}
                  target="_blank"
                  rel="noreferrer"
                  className={`absolute rounded border bg-white p-2 shadow-sm cursor-move text-xs file-card ${selectedId === n.id ? 'border-blue-500' : 'border-gray-300'}`}
                  style={{ left: n.x, top: n.y, zIndex: n.zIndex ?? 1, minWidth: 160 }}
                  onMouseDown={(e) => {
                    const rect = (e.currentTarget as HTMLAnchorElement).getBoundingClientRect();
                    setDrag({ id: n.id, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top });
                    setSelectedId(n.id);
                  }}
                >
                  <div className="font-medium">{n.data.name ?? 'File'}</div>
                  <div className="text-gray-500">{n.data.mime ?? ''}</div>
                </a>
              );
            }
            // Color swatch
            if (n.type === 'TEXT' && n.data?.kind === 'SWATCH') {
              return (
                <div
                  key={n.id}
                  ref={(el) => { nodeRefs.current[n.id] = el; }}
                  className={`absolute rounded border p-2 shadow-sm cursor-move ${selectedId === n.id ? 'border-blue-500' : 'border-gray-300'}`}
                  style={{ left: n.x, top: n.y, zIndex: n.zIndex ?? 1 }}
                  onMouseDown={(e) => {
                    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                    setDrag({ id: n.id, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top });
                    setSelectedId(n.id);
                  }}
                >
                  <div className="w-24 h-16 rounded" style={{ background: n.data.color || '#ff6600' }} />
                  <div className="mt-1 text-xs text-gray-600">{n.data.color}</div>
                </div>
              );
            }
            // Link card
            if (n.type === 'TEXT' && n.data?.kind === 'LINK') {
              return (
                <a
                  key={n.id}
                  ref={(el) => { nodeRefs.current[n.id] = el; }}
                  href={n.data.url}
                  target="_blank"
                  rel="noreferrer"
                  className={`absolute rounded border bg-white p-2 shadow-sm cursor-move text-sm link-card ${selectedId === n.id ? 'border-blue-500' : 'border-gray-300'}`}
                  style={{ left: n.x, top: n.y, zIndex: n.zIndex ?? 1, minWidth: 200 }}
                  onMouseDown={(e) => {
                    const rect = (e.currentTarget as HTMLAnchorElement).getBoundingClientRect();
                    setDrag({ id: n.id, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top });
                    setSelectedId(n.id);
                  }}
                >
                  <div className="font-medium truncate">{n.data.title ?? n.data.url}</div>
                  <div className="text-xs text-blue-600 truncate">{n.data.url}</div>
                </a>
              );
            }
            return null;
          })}

          {/* Edge interactions overlay (click to select edge) */}
          <div
            className="absolute inset-0"
            style={{ zIndex: 1 }}
            onMouseDown={(e) => {
              // Hit testing edges is complex; deselect on background click
              if (e.target === e.currentTarget) {
                setSelectedEdgeId(null);
                setSelectedId(null);
              }
            }}
          />
        </div>
      </div>
      <p className="text-xs text-gray-500">Drag to move, click to connect, right-click for actions. (Coming soon)</p>
    </div>
  );
}
