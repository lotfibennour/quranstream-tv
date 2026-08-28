/**
 * Geometry check for D-pad navigation.
 *
 * Pure rectangles, no DOM: the layout below mirrors the setup screen — three
 * columns of tiles plus a row of pills under the third — and asserts each
 * arrow press lands where a viewer expects. The bug this guards against is the
 * one the mockup shipped with, where right and down did the same thing.
 */

import assert from 'node:assert/strict';
import { nextFocus } from '../src/spatial.ts';

const rect = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });

/*
 *   col 1 (x 0)     col 2 (x 300)   col 3 (x 600)
 *   r0  y 0         s0  y 0         t0  y 0
 *   r1  y 120       s1  y 120       t1  y 120
 *   r2  y 240       s2  y 240       pills y 260: p0 p1 p2 p3
 */
const R = {
  r0: rect(0, 0, 250, 100),
  r1: rect(0, 120, 250, 100),
  r2: rect(0, 240, 250, 100),
  s0: rect(300, 0, 250, 100),
  s1: rect(300, 120, 250, 100),
  s2: rect(300, 240, 250, 100),
  t0: rect(600, 0, 250, 100),
  t1: rect(600, 120, 250, 100),
  p0: rect(600, 260, 55, 40),
  p1: rect(660, 260, 55, 40),
  p2: rect(720, 260, 55, 40),
  p3: rect(780, 260, 55, 40),
};

const names = Object.keys(R);
const all = names.map((n) => R[n]);

/** Where `from` lands on pressing `dir`, by name, or null. */
function go(from, dir) {
  const i = nextFocus(R[from], all, dir);
  return i === null ? null : names[i];
}

// Down and up walk a column rather than jumping across.
assert.equal(go('r0', 'down'), 'r1');
assert.equal(go('r1', 'down'), 'r2');
assert.equal(go('r2', 'up'), 'r1');
assert.equal(go('s0', 'down'), 's1');

// Right and left cross columns, staying on the same row.
assert.equal(go('r0', 'right'), 's0');
assert.equal(go('s0', 'right'), 't0');
assert.equal(go('s1', 'left'), 'r1');
assert.equal(go('t1', 'left'), 's1');

// The mockup's bug: right must NOT behave like down.
assert.notEqual(go('r0', 'right'), go('r0', 'down'));

// Edges stay put rather than wrapping.
assert.equal(go('r0', 'up'), null);
assert.equal(go('r0', 'left'), null);
assert.equal(go('t0', 'right'), null);
assert.equal(go('r2', 'down'), null);

// The pill row: left and right move within it, up returns to the column.
assert.equal(go('p0', 'right'), 'p1');
assert.equal(go('p2', 'left'), 'p1');
assert.equal(go('p0', 'up'), 't1');
assert.equal(go('t1', 'down'), 'p0');

// Reaching the pills from the surah column crosses, then comes back.
assert.equal(go('s2', 'right'), 'p0');

console.log('spatial: ok');
