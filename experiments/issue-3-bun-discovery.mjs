// Reproduce Bun discovering app tests without the app's dependencies installed.
// Run with: node experiments/issue-3-bun-discovery.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cwd = await mkdtemp(join(tmpdir(), 'law-bun-discovery-'));
try {
  await mkdir(join(cwd, 'tests'));
  await mkdir(join(cwd, 'examples/app/tests'), { recursive: true });
  await writeFile(
    join(cwd, 'tests/root.test.js'),
    "import { test, expect } from 'bun:test'; test('root', () => expect(1).toBe(1));\n"
  );
  await writeFile(
    join(cwd, 'examples/app/tests/archive.test.mjs'),
    "import 'example-only-missing-dependency';\n"
  );
  const run = (args) =>
    spawnSync('bun', ['test', '--timeout', '30000', ...args], {
      cwd,
      encoding: 'utf8',
      timeout: 5000,
    });
  const unscoped = run([]);
  assert.equal(unscoped.status, 1, unscoped.stderr);
  assert.match(unscoped.stderr, /example-only-missing-dependency/);
  const scoped = run(['./tests']);
  assert.equal(scoped.status, 0, scoped.stderr);
  assert.doesNotMatch(scoped.stderr, /example-only-missing-dependency/);
  console.log('Unscoped discovery reproduces the failure; ./tests passes.');
} finally {
  await rm(cwd, { recursive: true, force: true });
}
