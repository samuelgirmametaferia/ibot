import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import sharp from 'sharp';

export const runtime = 'nodejs';

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string; canvasId: string }> }) {
  try {
    const { slug, projectId, canvasId } = await params;

    const session = await getServerSession(authOptions);
    const user = session?.user as SessionUser | undefined;
    const userId = user?.id ?? null;

    const org = await prisma.organization.findUnique({ where: { slug }, select: { id: true, visibility: true } });
    if (!org) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const project = await prisma.project.findFirst({ where: { id: projectId, organizationId: org.id }, select: { id: true } });
    if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const canvas = await prisma.projectCanvas.findFirst({ where: { id: canvasId, projectId: project.id }, select: { id: true } });
    if (!canvas) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const allowed = await userHasOrganizationAccess(org.id, org.visibility, userId);
    if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const formData = await req.formData();
    const files = formData.getAll('files');
    if (files.length === 0) {
      return NextResponse.json({ error: 'No files uploaded' }, { status: 400 });
    }

    const created: { id: string; url: string; mimeType: string; name: string }[] = [];
    for (const entry of files) {
      if (!(entry instanceof File)) continue;
      const ab = await entry.arrayBuffer();
      const inputBuf = Buffer.from(ab);
      const originalMime = entry.type || 'application/octet-stream';

      // If it's an image, compress and convert to WebP for better size/perf
      let outBuf: Buffer = inputBuf;
      let outMime = originalMime;
      try {
        if (originalMime.startsWith('image/')) {
          // Use a sane quality; allow lossless for PNG-like via effort, but default to quality 80
          outBuf = await sharp(inputBuf).webp({ quality: 80 }).toBuffer();
          outMime = 'image/webp';
        }
      } catch (e) {
        console.warn('[assets:POST] sharp transform failed, falling back to original buffer:', e);
        outBuf = inputBuf;
        outMime = originalMime;
      }

      const base64 = outBuf.toString('base64');
      const url = `data:${outMime};base64,${base64}`;
      const asset = await prisma.uploadedAsset.upsert({
        where: { url },
        create: {
          organizationId: org.id,
          url,
          mimeType: outMime,
          sizeBytes: entry.size ? Number(entry.size) : null,
          uploadedById: userId ?? undefined,
        },
        update: {},
        select: { id: true, url: true },
      });
      created.push({ ...asset, mimeType: outMime, name: (entry as File).name ?? 'file' });
    }

    // Create image/file nodes for each asset, laid out in a simple grid.
    const baseX = 80;
    const baseY = 80;
    const gapX = 240;
    const gapY = 200;
    let idx = 0;
    const createdNodes = await Promise.all(
      created.map(async (asset) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        idx++;
        const isImage = asset.mimeType.startsWith('image/');
        const nodeType = isImage ? 'IMAGE' : 'TEXT';
        const data = isImage ? { url: asset.url } : { kind: 'FILE', url: asset.url, name: asset.name, mime: asset.mimeType };
        // Try to reuse existing node with same URL in this canvas
        // Note: JSON-path filtering can be finicky across engines; fetch candidates and filter in JS
        const candidates = await prisma.canvasNode.findMany({
          where: { canvasId: canvas.id, type: nodeType as any },
          select: { id: true, type: true, x: true, y: true, width: true, height: true, zIndex: true, data: true },
        });
  const existing = candidates.find((n: any) => {
          try {
            const d = n.data as unknown as { url?: string } | null;
            return !!d && typeof d.url === 'string' && d.url === asset.url;
          } catch {
            return false;
          }
        });
        if (existing) return existing;
        return prisma.canvasNode.create({
          data: {
            canvasId: canvas.id,
            type: nodeType as any,
            x: baseX + col * gapX,
            y: baseY + row * gapY,
            zIndex: 1,
            data: data as unknown as object,
          },
          select: { id: true, type: true, x: true, y: true, width: true, height: true, zIndex: true, data: true },
        });
      }),
    );

    // Best-effort snapshot of new state
    try {
      const [nodes, edges, latest] = await Promise.all([
        prisma.canvasNode.findMany({
          where: { canvasId: canvas.id },
          select: { type: true, x: true, y: true, zIndex: true, data: true, width: true, height: true },
        }),
        prisma.canvasEdge.findMany({
          where: { canvasId: canvas.id },
          select: { sourceNodeId: true, targetNodeId: true, label: true },
        }),
        prisma.canvasSnapshot.findFirst({ where: { canvasId: canvas.id }, orderBy: { version: 'desc' }, select: { version: true } }),
      ]);
      const nextVersion = (latest?.version ?? 0) + 1;
      await prisma.canvasSnapshot.create({
        data: {
          canvasId: canvas.id,
          version: nextVersion,
          state: {
            nodes,
            edges,
          } as unknown as object,
        },
      });
    } catch (e) {
      console.warn('[assets:POST] Snapshot skipped:', e instanceof Error ? e.message : e);
    }

    return NextResponse.json({ assets: created, nodes: createdNodes }, { status: 201 });
  } catch (error) {
    console.error('Upload failed:', error);
    const message = process.env.NODE_ENV !== 'production' && error instanceof Error ? `Upload failed: ${error.message}` : 'Upload failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}