'use strict';

/**
 * Which major version of Apollo Client the linted file uses. Set it with the
 * `apolloClientVersion` option; otherwise it is read from the project, and
 * falls back to 3.
 */

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_VERSION = 3;
const cache = new Map();

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** The first number in a version or range: '^4.0.1' -> 4, '~3.8' -> 3. */
function majorOf(range) {
  const match = typeof range === 'string' ? range.match(/\d+/) : null;
  return match ? Number(match[0]) : null;
}

/**
 * The Apollo Client major found from `dir` upwards: the installed
 * node_modules/@apollo/client first, then a package.json that lists
 * @apollo/client. Directories without either are skipped, so a monorepo
 * package finds the version hoisted to the root.
 */
function versionFrom(dir) {
  if (cache.has(dir)) return cache.get(dir);
  let version = null;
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

function apolloClientVersion(context, option) {
  if (option === 3 || option === 4) return option;
  const cwd = context.cwd ?? (context.getCwd ? context.getCwd() : process.cwd());
  const filename = context.filename ?? (context.getFilename ? context.getFilename() : '');
  const file = path.resolve(cwd, filename || '.');
  return versionFrom(path.dirname(file));
}

module.exports = { apolloClientVersion };
