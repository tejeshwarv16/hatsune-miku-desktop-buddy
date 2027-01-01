import assert from 'node:assert/strict';
import test from 'node:test';
import { around, diary, ledge } from './watch.js';

const min = 60000;
test('a remark knows what you did and for how long', () => {
  const d = diary();
  assert.equal(d.remark(0), '');
  for (let t = 0; t <= 5; t += 1) d.note({ app: 'Code', title: 'main.js' }, t * min);
  for (let t = 6; t <= 8; t += 1) d.note({ app: 'brave', title: 'Cats "are" great' }, t * min);
  const r = d.remark(8 * min);
  assert.match(r, /^\(The user /);
  assert.match(r, /for 2 min: brave, window title "Cats  are  great"/);
  assert.match(r, /Before that: Code, window title "main.js" \(5 min\)/);
  assert.equal(d.remark(12 * min), ''); // that was a while ago
});
test('no remarks in a meeting or about what is private', () => {
  const d = diary();
  d.note({ app: 'brave', title: 'Meet - Weekly sync' }, 0);
  assert.equal(d.remark(0), '');
  d.note({ app: '', title: '', private: true }, 1000);
  assert.equal(around({ app: '', title: '' }), '');
  assert.match(around({ app: 'Code', title: '' }), /Code\./);
});
test('she sits on the window if there is room, else on the taskbar', () => {
  const room = { x: 0, y: 0, width: 1920, height: 1032 }, at = (top, full = false) => ({ left: 300, right: 1500, top, bottom: 900, full });
  assert.deepEqual(ledge(at(400), room, 300), { y: 400, left: 300, right: 1500, small: 1, window: true });
  assert.equal(ledge(at(200), room, 300).small, 200 / 300);
  for (const p of [at(100), at(0, true), null, { ...at(400), right: 500 }]) assert.equal(ledge(p, room, 300).y, 1032);
});
