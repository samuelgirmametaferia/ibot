import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';

export type SaveOptions = {
  orgId: string;
  fileName?: string; // hint without path traversal
  contentType?: string;
  // If provided, hard limit in bytes; default ~5MB
  maxBytes?: number;
};

export type SavedAsset = {
  url: string; // public URL
  filePath: string; // absolute path (local provider)
  mimeType: string;
  sizeBytes: number;
};

const DEFAULT_MAX = 5 * 1024 * 1024; // 5MB

function sanitizeName(name: string): string {
  const base = name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 100) || 'file';
  return base.startsWith('.') ? `_${base}` : base;
}

function extFromMime(mime: string | undefined): string {
  if (!mime) return '';
  const [type, subtype] = mime.split('/');
  if (!type || !subtype) return '';
  if (type === 'image') {
    if (subtype.includes('jpeg') || subtype.includes('jpg')) return '.jpg';
    if (subtype.includes('png')) return '.png';
    if (subtype.includes('gif')) return '.gif';
    if (subtype.includes('webp')) return '.webp';
    if (subtype.includes('svg')) return '.svg';
    if (subtype.includes('bmp')) return '.bmp';
    if (subtype.includes('avif')) return '.avif';
  }
  return '';
}

export class LocalStorageProvider {
  constructor(private publicDir: string = path.join(process.cwd(), 'public')) {}

  async save(buffer: Buffer, opts: SaveOptions): Promise<SavedAsset> {
    const maxBytes = opts.maxBytes ?? DEFAULT_MAX;
    if (buffer.byteLength > maxBytes) {
      throw new Error('File too large');
    }

    const uploadsRoot = path.join(this.publicDir, 'uploads', opts.orgId);
    await fs.mkdir(uploadsRoot, { recursive: true });

    const hintName = sanitizeName(opts.fileName ?? 'upload');
    const hintExt = path.extname(hintName).toLowerCase();
    const mimeExt = extFromMime(opts.contentType);
    let ext = (hintExt && ['.jpg','.jpeg','.png','.gif','.webp','.svg','.bmp','.avif'].includes(hintExt))
      ? hintExt
      : (mimeExt || hintExt || '');

    // Optional compression for images using sharp if available
    let outBuffer = buffer;
    let outMime = opts.contentType || 'application/octet-stream';
    try {
      if (outMime.startsWith('image/') && !outMime.includes('svg')) {
        // dynamic import to avoid build-time dependency if sharp is not installed in some envs
        const sharpMod = await import('sharp').catch(() => null as any);
        if (sharpMod) {
          const sharp = (sharpMod as any).default || sharpMod;
          const MAX = 1600;
          const pipeline = sharp(buffer).rotate();
          const meta = await pipeline.metadata();
          if ((meta.width && meta.width > MAX) || (meta.height && meta.height > MAX)) {
            pipeline.resize({ width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true });
          }
          // Convert to webp for good compression unless original already webp/avif
          pipeline.webp({ quality: 80 });
          outBuffer = await pipeline.toBuffer();
          outMime = 'image/webp';
          ext = '.webp';
        }
      }
    } catch {
      // Ignore compression errors; fall back to original buffer
      outBuffer = buffer;
      outMime = opts.contentType || outMime;
    }

    // Generate a random file name to avoid collisions and hide original names
    const rand = crypto.randomBytes(8).toString('hex');
  const finalName = `${Date.now()}-${rand}${ext}`;
    const outPath = path.join(uploadsRoot, finalName);

  await fs.writeFile(outPath, outBuffer);

    const relative = path.join('/uploads', opts.orgId, finalName).replace(/\\/g, '/');

    return {
      url: relative,
      filePath: outPath,
      mimeType: outMime || 'application/octet-stream',
      sizeBytes: outBuffer.byteLength,
    };
  }
}

export function parseDataUrl(dataUrl: string): { mime: string; data: Buffer } | null {
  // data:[<mime>][;base64],<data>
  const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl);
  if (!match) return null;
  try {
    const mime = match[1];
    const data = Buffer.from(match[2], 'base64');
    return { mime, data };
  } catch {
    return null;
  }
}

export const storage = new LocalStorageProvider();
