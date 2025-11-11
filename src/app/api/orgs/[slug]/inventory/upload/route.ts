import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { parseDataUrl, storage } from '@/server/storage';

function guessMimeFromName(name: string): string | null {
  const ext = name.trim().toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    case 'bmp':
      return 'image/bmp';
    case 'avif':
      return 'image/avif';
    case 'heic':
      return 'image/heic';
    default:
      return null;
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Very simple upload handler: accepts a multipart/form-data with a single file field "file".
// For demo/local dev, we do not persist files to disk; instead, we accept a data URL or external URL in JSON.
// If a file is provided, we store it as a data URL in UploadedAsset (not recommended for large images),
// but works for small images and avoids filesystem permission issues on Windows.

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const session = await getServerSession(authOptions);
    const user = session?.user as SessionUser | undefined;
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const org = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
    if (!org) return NextResponse.json({ error: 'Organization not found' }, { status: 404 });

    // Prefer JSON payload with { url: string } or { dataUrl: string }
    let url: string | null = null;
    let dataUrl: string | null = null;
    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await req.json().catch(() => ({}));
      if (typeof body?.url === 'string') url = body.url.trim();
      if (typeof body?.dataUrl === 'string') dataUrl = body.dataUrl.trim();
    } else if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const maybeFile = form.get('file');
      if (maybeFile && typeof maybeFile === 'object' && 'arrayBuffer' in maybeFile) {
        const file = maybeFile as File;
        const buf = Buffer.from(await file.arrayBuffer());
        let mime = file.type || '';
        if (!mime || !mime.startsWith('image/')) {
          const guessed = guessMimeFromName(file.name || '');
          if (guessed) {
            mime = guessed;
          } else {
            return NextResponse.json({ error: 'Only image uploads are allowed' }, { status: 415 });
          }
        }
        // Save to local uploads and expose a public URL
        const saved = await storage.save(buf, {
          orgId: org.id,
          fileName: file.name,
          contentType: mime,
          maxBytes: 5 * 1024 * 1024,
        });
        const asset = await prisma.uploadedAsset.create({
          data: {
            organizationId: org.id,
            url: saved.url,
            mimeType: saved.mimeType,
            sizeBytes: saved.sizeBytes,
            uploadedById: user.id,
          },
        });
        return NextResponse.json({ asset: { id: asset.id, url: asset.url, mimeType: asset.mimeType } }, { status: 201 });
      }
    }

    if (!url && !dataUrl) {
      return NextResponse.json({ error: 'Provide a url or file' }, { status: 400 });
    }

    // If a data URL was provided directly, parse it and save as a real file
    if (dataUrl) {
      const parsed = parseDataUrl(dataUrl);
      if (!parsed) return NextResponse.json({ error: 'Invalid dataUrl' }, { status: 400 });
      if (!parsed.mime.startsWith('image/')) {
        return NextResponse.json({ error: 'Only image data URLs are allowed' }, { status: 415 });
      }
      const saved = await storage.save(parsed.data, {
        orgId: org.id,
        fileName: `upload-${Date.now()}`,
        contentType: parsed.mime,
        maxBytes: 5 * 1024 * 1024,
      });
      const asset = await prisma.uploadedAsset.create({
        data: {
          organizationId: org.id,
          url: saved.url,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          uploadedById: user.id,
        },
      });
      return NextResponse.json({ asset: { id: asset.id, url: asset.url, mimeType: asset.mimeType } }, { status: 201 });
    }

    // External URL passthrough
    const asset = await prisma.uploadedAsset.create({
      data: {
        organizationId: org.id,
        url: url!,
        mimeType: 'url/external',
        uploadedById: user.id,
      },
    });
    return NextResponse.json({ asset: { id: asset.id, url: asset.url, mimeType: asset.mimeType } }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}
