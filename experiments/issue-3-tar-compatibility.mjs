// Reproduce why overriding the example's tar 7 dependency with tar 8 is unsafe.
// Install diagnostic dependencies in an isolated directory, then run:
// npm install --prefix /tmp/law-tar-probe --ignore-scripts --no-audit --no-fund tar7@npm:tar@7.5.24 tar8@npm:tar@8.1.2
// node experiments/issue-3-tar-compatibility.mjs /tmp/law-tar-probe
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const require = createRequire(resolve(process.argv[2], 'package.json'));
const source = await mkdtemp(join(tmpdir(), 'law-tar-source-'));
const chunks = [];
try {
  await writeFile(join(source, 'probe.txt'), 'probe');
  for await (const chunk of require('tar7').create({ cwd: source }, [
    'probe.txt',
  ])) {
    chunks.push(chunk);
  }
} finally {
  await rm(source, { recursive: true, force: true });
}
const archive = Buffer.concat(chunks);
assert.ok(archive.length < 16384);
const results = [];
for (const name of ['tar7', 'tar8']) {
  const cwd = await mkdtemp(join(tmpdir(), 'law-tar-probe-'));
  try {
    const tar = require(name);
    const destination = tar.extract({ cwd });
    // tar 8 returns a rejected promise when no input/file is provided.
    // Observe it before passing the value to the legacy stream pipeline.
    const pending = destination.catch?.(() => {});
    try {
      await pipeline(Readable.from([archive]), destination);
      results.push({ name, success: true });
    } catch (error) {
      results.push({ name, success: false, error: error.message });
    }
    await pending;
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
console.log(JSON.stringify(results, null, 2));
assert.equal(results[0].success, true);
assert.equal(results[1].success, false);
