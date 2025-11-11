import path from 'path';
import { createRequire } from 'module';
// Load PrismaClient with a runtime fallback to a pre-generated client if @prisma/client isn't available
// or if instantiation fails due to missing .prisma artifacts. This helps avoid Windows file-lock issues.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let PrismaClientCtor: any;

function loadFallbackPrismaClientCtor() {
  // Build a resilient require function that bypasses webpack when possible
  const getRequire = (): NodeJS.Require => {
    const g = globalThis as Record<string, unknown>;
    const nonWebpack = g.__non_webpack_require__ as unknown;
    if (typeof nonWebpack === 'function') return nonWebpack as NodeJS.Require;
    try {
      const cr = createRequire(import.meta.url) as unknown;
      if (typeof cr === 'function') return cr as NodeJS.Require;
    } catch {}
    throw new Error('No runtime require available');
  };
  const nodeRequire = getRequire();
  const candidates = [
    // try directory import first (uses package.json "main")
    path.resolve(process.cwd(), 'generated/prisma'),
    path.resolve(process.cwd(), 'generated/prisma/index.js'),
    path.resolve(process.cwd(), 'generated/prisma/runtime/library.js'),
    // generated inside this project folder
    path.resolve(process.cwd(), 'generated/prisma/default.js'),
    // generated at repo root alongside this project folder
    path.resolve(process.cwd(), '../generated/prisma'),
    path.resolve(process.cwd(), '../generated/prisma/index.js'),
    path.resolve(process.cwd(), '../generated/prisma/runtime/library.js'),
    path.resolve(process.cwd(), '../generated/prisma/default.js'),
    // node_modules fallback if user has @prisma/client generated there
    path.resolve(process.cwd(), 'node_modules/.prisma/client/index.js'),
    path.resolve(process.cwd(), 'node_modules/@prisma/client'),
  ];
  let lastErr: unknown;
  for (const p of candidates) {
    try {
      const mod = nodeRequire(p) as any;
      if (mod && mod.PrismaClient) return mod.PrismaClient;
      // Some entry points may export under .default
      if (mod && mod.default && mod.default.PrismaClient) return mod.default.PrismaClient;
      lastErr = new Error(`Loaded module from ${p} but PrismaClient export not found`);
    } catch (e) {
      lastErr = e;
    }
  }
  // eslint-disable-next-line no-console
  console.warn('[prisma] Fallback Prisma client not found. Tried paths:', candidates);
  throw lastErr ?? new Error('Fallback Prisma client not found');
}

try {
  // Prefer the primary Prisma client; don't instantiate here to avoid triggering runtime engine
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  PrismaClientCtor = require('@prisma/client').PrismaClient;
} catch {
  // @prisma/client not resolvable; use fallback bundle
  PrismaClientCtor = loadFallbackPrismaClientCtor();
}

declare global {
  // eslint-disable-next-line no-var
  var prisma: InstanceType<typeof PrismaClientCtor> | undefined;
}

export const prisma = global.prisma ?? new PrismaClientCtor();
if (process.env.NODE_ENV !== 'production') global.prisma = prisma;
