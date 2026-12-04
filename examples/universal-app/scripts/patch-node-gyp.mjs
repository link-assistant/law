import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Backport https://github.com/nodejs/node-gyp/pull/3396 while the example's
// node-gyp release still expects tar's removed writable-stream API.
const before = '              tar.extract({\n                strip: 1,';
const after =
  '              (source) => tar.extract({\n                input: source,\n                strip: 1,';

export function patchNodeGyp(installPath) {
  const source = readFileSync(installPath, 'utf8');
  if (source.includes(after) && !source.includes(before)) {
    return;
  }
  if (source.split(before).length !== 2 || source.includes(after)) {
    throw new Error(
      'Unexpected node-gyp install.js; review the tar v8 backport before updating dependencies.'
    );
  }
  writeFileSync(installPath, source.replace(before, after));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  patchNodeGyp(
    new URL('../node_modules/node-gyp/lib/install.js', import.meta.url)
  );
  console.log('Applied node-gyp tar v8 download backport.');
}
