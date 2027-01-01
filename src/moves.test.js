import assert from 'node:assert/strict';
import test from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { armBones, findMove, gait, idleMove, legBones, MOVES, sample } from './moves.js';

const near = (a, b, what) => assert.ok(a.distanceTo(b) < 1e-3, `${what}: ${a.toArray().map((n) => n.toFixed(3))}`);

test('an arm points where the pose says, palm included', () => {
  for (const side of [1, -1]) {
    const [u, f, h] = armBones([0.5, -0.5, 0.3, 0, 1, 0, 0, 0, 1], side);
    const fore = u.clone().multiply(f), out = new Vector3(side, 0, 0);
    near(out.clone().applyQuaternion(u), new Vector3(0.5 * side, -0.5, 0.3).normalize(), 'upper arm');
    near(out.clone().applyQuaternion(fore), new Vector3(0, 1, 0), 'forearm');
    near(new Vector3(0, -1, 0).applyQuaternion(fore.multiply(h)), new Vector3(0, 0, 1), 'palm');
  }
});
test('feet stay where they are when the hips move', () => {
  const leg = { joint: new Vector3(0.1, -0.05, 0), thigh: new Vector3(0.01, -0.4, 0.01), shin: new Vector3(0, -0.4, -0.03) };
  const to = new Vector3(0.11, 0.1, -0.02);
  for (const [hips, turn] of [[new Vector3(0, 0.95, 0), new Quaternion()], [new Vector3(0.05, 0.85, 0.02), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.1)]]) {
    const [u, l, f] = legBones(leg, hips, turn, to);
    const thigh = turn.clone().multiply(u), shin = thigh.clone().multiply(l);
    const ankle = leg.joint.clone().applyQuaternion(turn).add(hips).add(leg.thigh.clone().applyQuaternion(thigh)).add(leg.shin.clone().applyQuaternion(shin));
    near(ankle, to, 'ankle');
    assert.ok(Math.abs(shin.multiply(f).w) > 0.9999, 'the sole is level');
  }
});
test('every move runs from start to end', () => {
  for (const [name, { end, keys }] of Object.entries(MOVES)) {
    if (name === 'walk') continue; // never ends
    assert.ok(keys.every(([t], i) => t >= 0 && t <= end && (!i || t > keys[i - 1][0])), `${name}: keys in order`);
    for (let t = 0; t <= end; t += 0.1) assert.ok(JSON.stringify(Object.values(sample(name, t))).search(/null/) < 0, `${name} at ${t}`);
  }
});
test('walking: a foot on the ground moves back evenly, and the steps join up', () => {
  const z = (t) => gait(t, 1).fl[1], speed = (t) => (z(t + 0.01) - z(t)) / 0.01;
  for (const t of [0.05, 0.2, 0.4]) assert.ok(Math.abs(speed(t) - speed(0.1)) < 0.01, `slides at ${t}`);
  for (let t = 0; t < 2; t += 0.01) {
    const [a, b] = [gait(t, 1), gait(t + 0.01, 1)];
    for (const f of ['fl', 'fr']) a[f].forEach((v, i) => assert.ok(Math.abs(v - b[f][i]) < 4, `${f}[${i}] jumps at ${t}`));
    assert.ok(Math.min(a.fl[2], a.fr[2]) < 1.5, `no foot on the ground at ${t}`);
  }
});
test('words become moves', () => {
  assert.equal(findMove('Take hands'), 'take hands');
  assert.ok(MOVES[findMove('dance')].end > 5);
  assert.equal(findMove('sit'), 'sit');
  assert.equal(findMove('constructor'), null);
  assert.ok(MOVES[idleMove(12)] && MOVES[idleMove(2)]);
});
