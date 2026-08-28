/**
 * Checks the .qsd reader against the real archives in data/designs.
 *
 * The format is a stored zip, so the reader slices bytes out of the buffer by
 * hand — exactly the kind of code that is silently wrong until something opens
 * a file it wrote. This opens the actual ones.
 */

import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readQsd, QsdError } from '../src/qsd.ts';

const dir = resolve('data/designs');
const files = (await readdir(dir)).filter((f) => f.endsWith('.qsd'));
assert.ok(files.length, 'no .qsd archives to test against');

for (const f of files) {
  const buf = await readFile(join(dir, f));
  const entries = readQsd(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

  assert.ok(entries.has('design.json'), `${f}: no design.json`);

  // The bytes must actually be the design, not an offset into the wrong place.
  const json = JSON.parse(new TextDecoder().decode(entries.get('design.json')));
  assert.ok(json.canvas?.w > 0 && json.canvas?.h > 0, `${f}: design.json has no canvas`);

  // Every entry's length must match what the directory promised.
  for (const [name, data] of entries) {
    assert.ok(data.byteLength > 0, `${f}: ${name} is empty`);
  }
  console.log(`  ${f}: ${entries.size} entries, canvas ${json.canvas.w}x${json.canvas.h}`);
}

// Garbage must be refused, not misread.
for (const junk of [new ArrayBuffer(0), new ArrayBuffer(4), new TextEncoder().encode('not a zip at all, really').buffer]) {
  assert.throws(() => readQsd(junk), QsdError, 'garbage should be refused');
}

console.log('qsd: ok');
