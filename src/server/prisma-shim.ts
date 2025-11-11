import path from 'path';
import { createRequire } from 'module';

function getRuntimeRequire(): NodeJS.Require {
  const g = globalThis as Record<string, unknown>;
  const nonWebpack = g.__non_webpack_require__ as unknown;
  if (typeof nonWebpack === 'function') return nonWebpack as NodeJS.Require;
  try {
    return createRequire(import.meta.url);
  } catch {
    try {
      // eslint-disable-next-line no-new-func
      const realReq = Function('return require')();
      if (typeof realReq === 'function') return realReq as NodeJS.Require;
    } catch {
      // ignore
    }
    throw new Error('No runtime require available');
  }
}
const runtimeRequire = getRuntimeRequire();
// Re-export Prisma enums/types from either @prisma/client or the generated fallback.
// Keep this for type-level usage where needed; avoid crashing if @prisma/client isn't present.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let mod: any;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  mod = require('@prisma/client');
} catch {
  const candidates = [
    path.resolve(process.cwd(), 'generated/prisma/index.js'),
    path.resolve(process.cwd(), 'generated/prisma/runtime/library.js'),
    path.resolve(process.cwd(), '../generated/prisma/index.js'),
    path.resolve(process.cwd(), '../generated/prisma/runtime/library.js'),
    path.resolve(process.cwd(), 'node_modules/.prisma/client/index.js'),
    path.resolve(process.cwd(), 'node_modules/@prisma/client'),
  ];
  let lastErr: unknown;
  for (const p of candidates) {
    try {
      mod = runtimeRequire(p);
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!mod) {
    throw lastErr ?? new Error('Fallback Prisma index not found');
  }
}

export const Prisma = mod.Prisma;
export const $Enums = mod.$Enums;
export const PrismaClient = mod.PrismaClient;
