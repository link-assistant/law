// tar 8 extraction consumes an input iterable.
// Keep node-gyp's streaming checksum and error propagation in the pipeline.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const path = require.resolve('node-gyp/lib/install.js');
const source = readFileSync(path, 'utf8');
const before = `              tar.extract({
                strip: 1,`;
const after = `              // tar 8: consume the pipeline's checked input iterable.
              (input) => tar.extract({
                input,
                strip: 1,`;

if (source.includes(after)) {
  console.log('node-gyp tar 8 input patch already applied');
} else if (source.split(before).length === 2) {
  writeFileSync(path, source.replace(before, after));
  console.log('Applied node-gyp tar 8 input patch');
} else {
  throw new Error(
    'node-gyp install.js changed: review the tar 8 input patch and run npm run test:archive-tools before updating it'
  );
}
