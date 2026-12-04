import { describe, it, expect } from 'test-anywhere';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { patchNodeGyp } from '../examples/universal-app/scripts/patch-node-gyp.mjs';

describe('node-gyp tar v8 backport', () => {
  function withSource(source, check) {
    const directory = mkdtempSync(join(tmpdir(), 'node-gyp-patch-'));
    const path = join(directory, 'install.js');
    try {
      writeFileSync(path, source);
      check(path);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  const original = '              tar.extract({\n                strip: 1,';

  it('passes the pipeline source as tar input and is idempotent', () => {
    withSource(original, (path) => {
      patchNodeGyp(path);
      const patched = readFileSync(path, 'utf8');
      expect(patched).toContain('(source) => tar.extract({');
      expect(patched).toContain('input: source,');
      patchNodeGyp(path);
      expect(readFileSync(path, 'utf8')).toBe(patched);
    });
  });

  for (const source of ['', `${original}\n${original}`, 'different API']) {
    it(`rejects unexpected source without modifying it (${source.length} bytes)`, () => {
      withSource(source, (path) => {
        expect(() => patchNodeGyp(path)).toThrow('Unexpected node-gyp');
        expect(readFileSync(path, 'utf8')).toBe(source);
      });
    });
  }
});
