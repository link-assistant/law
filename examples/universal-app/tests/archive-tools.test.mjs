import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const tar = require('tar');
const checksum = (data) => createHash('sha256').update(data).digest('hex');
const version = '24.0.0';
const headerRoot = `node-v${version}`;

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), 'law-archive-tools-'));
  try {
    const source = join(root, 'source');
    await mkdir(join(source, headerRoot, 'include', 'node'), {
      recursive: true,
    });
    await writeFile(
      join(source, headerRoot, 'include', 'node', 'node.h'),
      'header'
    );
    await writeFile(join(source, headerRoot, 'common.gypi'), '{}');
    await writeFile(join(source, headerRoot, 'ignored.txt'), 'ignored');
    const archive = join(root, 'headers.tgz');
    await tar.create({ file: archive, gzip: true, cwd: source }, [headerRoot]);
    const bytes = await readFile(archive);
    assert.ok(bytes.length < 16384);
    await run({ root, source, archive, bytes });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function installHeaders({ root, bytes }, mode = 'download') {
  const downloadModule = require('node-gyp/lib/download.js');
  const originalDownload = downloadModule.download;
  const installPath = require.resolve('node-gyp/lib/install.js');
  const library = Buffer.from('mock Windows import library');
  const requests = [];
  downloadModule.download = (_gyp, url) => {
    requests.push(url);
    let data;
    if (url.endsWith('SHASUMS256.txt')) {
      data = `${mode === 'checksum-error' ? '0'.repeat(64) : checksum(bytes)}  node-v${version}-headers.tar.gz\n${checksum(library)}  win-x64/node.lib\n`;
    } else if (url.endsWith('node.lib')) {
      data = library;
    } else {
      data = bytes;
    }
    const body =
      mode === 'stream-error' && url.endsWith('.tar.gz')
        ? Readable.from(
            (async function* () {
              yield bytes.subarray(0, 10);
              throw new Error('fixture download interrupted');
            })()
          )
        : Readable.from([data]);
    return Promise.resolve({
      status: 200,
      body,
      text: () => Promise.resolve(data.toString()),
    });
  };
  delete require.cache[installPath];
  const gyp = {
    opts: { 'dist-url': 'https://node-gyp.invalid', arch: 'x64' },
    devDir: join(root, 'dev'),
    package: require('node-gyp/package.json'),
    commands: {
      remove: async () => {
        await rm(join(root, 'dev', version), { recursive: true, force: true });
      },
    },
  };
  try {
    await require(installPath)(gyp, [version]);
    return { directory: join(gyp.devDir, version), requests };
  } finally {
    downloadModule.download = originalDownload;
    delete require.cache[installPath];
  }
}

test('all build-tool consumers resolve patched tar 8', () => {
  for (const consumer of ['@capacitor/cli', 'app-builder-lib', 'node-gyp']) {
    const fromConsumer = createRequire(
      require.resolve(`${consumer}/package.json`)
    );
    assert.equal(fromConsumer('tar/package.json').version, '8.1.2');
  }
});

test('node-gyp downloads, filters and verifies headers with tar 8', async () => {
  await fixture(async (data) => {
    const { directory, requests } = await installHeaders(data);
    assert.equal(
      await readFile(join(directory, 'include/node/node.h'), 'utf8'),
      'header'
    );
    assert.equal(await readFile(join(directory, 'common.gypi'), 'utf8'), '{}');
    assert.equal(
      (await readFile(join(directory, 'installVersion'), 'utf8')).trim(),
      String(require('node-gyp/package.json').installVersion)
    );
    await assert.rejects(readFile(join(directory, 'ignored.txt')), {
      code: 'ENOENT',
    });
    assert.ok(requests.some((url) => url.endsWith('SHASUMS256.txt')));
  });
});

test('node-gyp still rejects a checksum mismatch and rolls back', async () => {
  await fixture(async (data) => {
    await assert.rejects(
      installHeaders(data, 'checksum-error'),
      /not match remote/
    );
    await assert.rejects(
      readFile(join(data.root, 'dev', version, 'installVersion')),
      {
        code: 'ENOENT',
      }
    );
  });
});

test('node-gyp propagates download stream failures', async () => {
  await fixture(async (data) => {
    await assert.rejects(
      installHeaders(data, 'stream-error'),
      /fixture download interrupted/
    );
  });
});

test('Capacitor extracts mobile templates with tar 8', async () => {
  await fixture(async ({ root, archive }) => {
    const cliRoot = dirname(require.resolve('@capacitor/cli/package.json'));
    const { extractTemplate } = require(join(cliRoot, 'dist/util/template.js'));
    const output = join(root, 'mobile');
    await extractTemplate(archive, output);
    assert.equal(
      await readFile(join(output, headerRoot, 'common.gypi'), 'utf8'),
      '{}'
    );
  });
});

test('electron-builder creates and extracts tar archives with tar 8', async () => {
  await fixture(async ({ root, source }) => {
    const fromBuilder = createRequire(
      require.resolve('app-builder-lib/package.json')
    );
    const builderTar = fromBuilder('tar');
    const archive = join(root, 'desktop.tar.gz');
    // These are the file/prefix options used by app-builder-lib's ArchiveTarget.
    await builderTar.create(
      {
        file: archive,
        gzip: true,
        portable: true,
        cwd: source,
        prefix: 'desktop',
      },
      ['.']
    );
    const output = join(root, 'desktop');
    const {
      extractArchive,
    } = require('app-builder-lib/out/util/electronGet.js');
    await extractArchive(archive, output);
    assert.equal(
      await readFile(join(output, headerRoot, 'common.gypi'), 'utf8'),
      '{}'
    );
  });
});

test('the node-gyp install patch is idempotent', async () => {
  const installPath = require.resolve('node-gyp/lib/install.js');
  const before = await readFile(installPath, 'utf8');
  const result = spawnSync(
    process.execPath,
    [resolve('scripts/patch-node-gyp.mjs')],
    {
      encoding: 'utf8',
      timeout: 5000,
    }
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(installPath, 'utf8'), before);
});
