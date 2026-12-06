// The Apollo Client major of the linted file: the `apolloClientVersion` option, else read from the project, else 3.
import fs = require('node:fs');
import path = require('node:path');
import type { Context } from './types';

const DEFAULT_VERSION = 3;
const cache = new Map<string, number>();

interface PackageJson {
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

function readJson(file: string): PackageJson | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** The first number in a version or range: '^4.0.1' -> 4, '~3.8' -> 3. */
function majorOf(range: unknown): number | null {
  const match = typeof range === 'string' ? range.match(/\d+/) : null;
  return match ? Number(match[0]) : null;
}

/** Walks up from `dir`, skipping directories without Apollo, so a monorepo package finds the hoisted version. */
function versionFrom(dir: string): number {
  const cached = cache.get(dir);
  if (cached !== undefined) return cached;
  let version: number | null = null;
  const installed = readJson(path.join(dir, 'node_modules', '@apollo', 'client', 'package.json'));
  if (installed) version = majorOf(installed.version);
  if (version === null) {
    const pkg = readJson(path.join(dir, 'package.json'));
    if (pkg) {
      const range =
        pkg.dependencies?.['@apollo/client'] ??
        pkg.devDependencies?.['@apollo/client'] ??
        pkg.peerDependencies?.['@apollo/client'];
      version = majorOf(range);
    }
  }
  if (version === null) {
    const parent = path.dirname(dir);
    version = parent === dir ? DEFAULT_VERSION : versionFrom(parent);
  }
  cache.set(dir, version);
  return version;
}

export function apolloClientVersion(context: Context, option: unknown): number {
  if (option === 3 || option === 4) return option;
  const cwd = context.cwd ?? (context.getCwd ? context.getCwd() : process.cwd());
  const filename = context.filename ?? (context.getFilename ? context.getFilename() : '');
  const file = path.resolve(cwd, filename || '.');
  return versionFrom(path.dirname(file));
}
