/**
 * Round-trips writeQsd through readQsd.
 *
 * The writer lays out zip headers by hand, which is silently wrong until
 * something tries to open a file it produced. The reader — already checked
 * against the real archives by test-qsd.mjs — is what checks it here, so the
 * two halves of the format are held to each other rather than to a fixture.
 */
import assert from 'node:assert/strict';
import { readQsd, writeQsd, QsdError } from '../src/qsd.ts';

const design = JSON.stringify({ name: 'Test', version: 1 });
const video = new Uint8Array(5000).fill(7);

const archive = await writeQsd({
  'design.json': new Blob([design]),
  'background.mp4': new Blob([video]),
  'empty.bin': new Blob([]),
});
const back = readQsd(await archive.arrayBuffer());

assert.equal(back.size, 3, 'every entry survives the round trip');
assert.equal(new TextDecoder().decode(back.get('design.json')), design);
assert.equal(back.get('background.mp4').length, 5000);
assert.ok(back.get('background.mp4').every((b) => b === 7), 'payload is byte-exact');
assert.equal(back.get('empty.bin').length, 0, 'a zero-length entry is legal');

// A name the reader would silently drop must not be written in the first place.
await assert.rejects(
  () => writeQsd({ 'shapes/frame.png': new Blob([1]) }),
  QsdError,
  'a nested name is refused rather than written unreadable'
);

console.log('qsd write: ok');
