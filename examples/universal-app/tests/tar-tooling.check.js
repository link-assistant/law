import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { promisify } from 'node:util';
import { create, extract } from 'tar';

const require = createRequire(import.meta.url);
const run = promisify(execFile);

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'tar-tooling-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = join(directory, 'node-v24.0.0');
  await mkdir(join(source, 'include', 'node'), { recursive: true });
  await writeFile(
    join(source, 'include', 'node', 'node.h'),
    '// header fixture'
  );
  await writeFile(join(source, 'include', 'node', 'config.gypi'), '{}');
  await writeFile(join(source, 'excluded.txt'), 'not a header');
  const archive = join(directory, 'node-v24.0.0-headers.tar.gz');
  await create({ cwd: directory, file: archive, gzip: true, portable: true }, [
    'node-v24.0.0',
  ]);
  return { directory, archive };
}

for (const validChecksum of [true, false]) {
  it(`downloads native headers and ${validChecksum ? 'verifies' : 'rejects'} the checksum`, async (t) => {
    const { directory, archive } = await fixture(t);
    const tarball = await readFile(archive);
    const library = Buffer.from('node.lib fixture');
    const checksum = (data) => createHash('sha256').update(data).digest('hex');
    const requests = [];
    const server = createServer((request, response) => {
      requests.push(request.url);
      if (request.url.endsWith('-headers.tar.gz')) {
        response.end(tarball);
      } else if (request.url.endsWith('SHASUMS256.txt')) {
        response.end(
          `${validChecksum ? checksum(tarball) : '0'.repeat(64)}  node-v24.0.0-headers.tar.gz\n` +
            `${checksum(library)}  win-x64/node.lib\n`
        );
      } else if (request.url.endsWith('/win-x64/node.lib')) {
        response.end(library);
      } else {
        response.writeHead(404).end();
      }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    });
    const cache = join(directory, 'cache');
    const args = [
      require.resolve('node-gyp/bin/node-gyp.js'),
      'install',
      '24.0.0',
      '--arch=x64',
      `--devdir=${cache}`,
      `--dist-url=http://127.0.0.1:${server.address().port}`,
    ];
    const result = run(process.execPath, args, {
      signal: AbortSignal.timeout(15000),
      maxBuffer: 128 * 1024,
      env: { ...process.env, NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' },
    });
    if (validChecksum) {
      await result;
      assert.equal(
        await readFile(
          join(cache, '24.0.0', 'include', 'node', 'node.h'),
          'utf8'
        ),
        '// header fixture'
      );
      await assert.rejects(readFile(join(cache, '24.0.0', 'excluded.txt')), {
        code: 'ENOENT',
      });
    } else {
      await assert.rejects(result, (error) => {
        assert.match(error.stderr, /checksum.*not match remote/);
        return true;
      });
      await assert.rejects(readFile(join(cache, '24.0.0', 'installVersion')), {
        code: 'ENOENT',
      });
    }
    assert.ok(requests.some((url) => url.endsWith('-headers.tar.gz')));
    assert.ok(requests.some((url) => url.endsWith('SHASUMS256.txt')));
  });
}

it('extracts electron-builder tool archives using tar v8', async (t) => {
  const { directory, archive } = await fixture(t);
  const { extractArchive } = require('app-builder-lib/out/util/electronGet.js');
  const output = join(directory, 'electron-tool');
  await extractArchive(archive, output);
  assert.equal(
    await readFile(join(output, 'include', 'node', 'node.h'), 'utf8'),
    '// header fixture'
  );
});

it('extracts the Capacitor Android and iOS templates using tar v8', async (t) => {
  const { directory } = await fixture(t);
  const { extractTemplate } = require('@capacitor/cli/dist/util/template.js');
  for (const template of ['android-template', 'ios-spm-template']) {
    const output = join(directory, template);
    await extractTemplate(
      require.resolve(`@capacitor/cli/assets/${template}.tar.gz`),
      output
    );
    const expected = template === 'android-template' ? 'build.gradle' : 'App';
    assert.ok(await stat(join(output, expected)));
  }
});

it('creates and extracts electron-builder archive options using tar v8', async (t) => {
  const { directory } = await fixture(t);
  const archive = join(directory, 'tool.tar');
  await create(
    { file: archive, portable: true, cwd: directory, prefix: 'tool' },
    ['node-v24.0.0']
  );
  const output = join(directory, 'unpacked');
  await mkdir(output);
  await extract({ file: archive, cwd: output, strip: 1 });
  assert.equal(
    await readFile(
      join(output, 'node-v24.0.0', 'include', 'node', 'node.h'),
      'utf8'
    ),
    '// header fixture'
  );
});
