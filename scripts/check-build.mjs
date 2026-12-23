#!/usr/bin/env node
/**
 * Static consistency check.
 *
 * The app ships without a bundler, so nothing would otherwise catch a module
 * that was renamed but left stale in the service worker precache list, or an
 * asset referenced by index.html that does not exist. Both failures are
 * invisible in development (the network serves the real file) and only break
 * for users offline, so they are worth failing a build over.
 *
 * Exits non-zero on any problem.
 */

import { readFile, stat } from 'node:fs/promises';
import { glob } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const notes = [];

const exists = async (rel) => {
  try { await stat(path.join(root, rel)); return true; } catch { return false; }
};

/* ------------------------------------------- 1. service worker precache -- */

const sw = await readFile(path.join(root, 'sw.js'), 'utf8');
const shellBlock = sw.match(/const SHELL = \[([\s\S]*?)\];/);
if (!shellBlock) {
  problems.push('sw.js: could not find the SHELL precache array.');
} else {
  const listed = [...shellBlock[1].matchAll(/'([^']+)'/g)]
    .map((m) => m[1])
    .filter((entry) => entry !== './');

  for (const entry of listed) {
    const rel = entry.replace(/^\.\//, '');
    if (!(await exists(rel))) {
      problems.push(`sw.js precaches "${entry}", which does not exist.`);
    }
  }

  // Every shipped module must be precached, or it is missing offline.
  const shipped = [];
  for await (const file of glob('src/**/*.js', { cwd: root })) {
    shipped.push(`./${file.split(path.sep).join('/')}`);
  }
  for (const file of shipped) {
    if (!listed.includes(file)) {
      problems.push(`sw.js does not precache "${file}" — it will be unavailable offline.`);
    }
  }
  notes.push(`service worker precaches ${listed.length} files (${shipped.length} modules).`);
}

/* ------------------------------------------------- 2. index.html assets -- */

const html = await readFile(path.join(root, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:href|src)="(?!https?:|#|data:|mailto:)([^"]+)"/g)].map((m) => m[1]);
for (const ref of new Set(refs)) {
  if (!(await exists(ref))) problems.push(`index.html references "${ref}", which does not exist.`);
}
notes.push(`index.html references ${new Set(refs).size} local assets.`);

/* ---------------------------------------------------- 3. import targets -- */

for await (const file of glob('src/**/*.js', { cwd: root })) {
  const rel = file.split(path.sep).join('/');
  const source = await readFile(path.join(root, rel), 'utf8');
  for (const match of source.matchAll(/from\s+'(\.[^']+)'/g)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), match[1]));
    if (!(await exists(target))) {
      problems.push(`${rel} imports "${match[1]}", which resolves to a missing file.`);
    }
  }
}

/* ------------------------------------- 4. no secrets, no inline handlers -- */

if (/\b(api[_-]?key|secret|token)\s*[:=]\s*['"][A-Za-z0-9_\-]{12,}/i.test(html + sw)) {
  problems.push('A hard-coded credential appears to be present. Browser code is public.');
}
if (/\son(click|error|load)\s*=\s*"/i.test(html)) {
  problems.push('index.html contains an inline event handler, which the CSP forbids.');
}

/* ------------------------------------------------------------- report -- */

notes.forEach((note) => console.log(`  - ${note}`));
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  problems.forEach((p) => console.error(`  ✗ ${p}`));
  process.exit(1);
}
console.log('\nAll static checks passed.');
