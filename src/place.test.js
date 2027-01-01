import assert from 'node:assert/strict';
import test from 'node:test';
import { place } from './place.js';

const main = { x: 0, y: 0, width: 1920, height: 1040 };
const left = { x: -1920, y: 0, width: 1920, height: 1080 };
const size = { width: 360, height: 600 };
const corner = { x: 1560, y: 440 };

test('first run: bottom right of the main screen', () => assert.deepEqual(place(null, size, [main], main), corner));
test('a saved spot is kept, on a second screen too', () => {
  assert.deepEqual(place({ x: 100, y: 200 }, size, [main], main), { x: 100, y: 200 });
  assert.deepEqual(place({ x: -900, y: 200 }, size, [main, left], main), { x: -900, y: 200 });
});
test('the second screen was unplugged: back to the corner', () => assert.deepEqual(place({ x: -900, y: 200 }, size, [main], main), corner));
test('dragged almost off the screen, or a damaged save: back to the corner', () => {
  assert.deepEqual(place({ x: 1900, y: 200 }, size, [main], main), corner);
  assert.deepEqual(place({ x: null, y: 5 }, size, [main], main), corner);
});
