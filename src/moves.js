// Her gestures and dances: key poses and how they become bone rotations. Poses are written for a figure
// facing you (+z) with her left at +x; for an arm, x points away from her body on either side.
//   h   hips moved [side, up] in % of her height     hr, s, n  turn of hips, spine, head in degrees [down, left, tilt]
//   L R an arm: direction of upper arm, of forearm, and of the palm        l r  a hand from HANDS
//   fl fr a foot moved [side, forward, up] in %, then how far its heel is up in degrees      turn  the whole figure
import { Quaternion, Vector3 } from 'three';

const HANDS = { // curl of index, middle, ring, little, then thumb; 1 is closed
  soft: [0.15, 0.2, 0.25, 0.3, 0.1], open: [0, 0, 0, 0, 0], fist: [1, 1, 1, 1, 1], point: [0, 1, 1, 1, 1],
  peace: [0, 0, 1, 1, 1], cup: [0.35, 0.35, 0.35, 0.35, 0.3],
};
const ARM = {
  down: [0.2, -1, 0.02, 0.12, -1, 0.2, -1, 0, 0],
  up: [0.35, 1, 0.1, -0.1, 1, 0.1, 0, 0, 1],
  high: [0.6, 0.75, 0.15, 0.15, 1, 0.1, 0, 0, 1],
  hip: [0.75, -0.75, -0.25, -0.75, -0.55, 0.35, -0.3, -0.6, -0.6],
  reach: [0.15, -0.55, 0.75, -0.05, 0.12, 1, 0, 1, 0.1],
  wave: [0.75, -0.45, 0.25, 0.25, 1, 0.3, 0, 0, 1],
  waveIn: [0.75, -0.4, 0.25, -0.3, 1, 0.3, 0, 0, 1],
  chest: [0.35, -0.8, 0.35, -0.6, 0.45, 0.65, -0.5, 0, -0.9],
  clapOut: [0.35, -0.7, 0.5, -0.1, 0.45, 0.9, -1, 0, 0],
  clap: [0.25, -0.7, 0.55, -0.52, 0.5, 0.75, -1, 0, 0],
  chin: [0.2, -0.75, 0.6, -0.28, 1, 0.12, -0.2, 0.1, -1],
  prop: [0.15, -0.95, 0.3, -0.95, 0.12, 0.35, 0, 1, 0],
  mouth: [0.3, -0.85, 0.5, -0.5, 0.85, 0.32, -0.3, 0, -1],
  cheek: [0.45, -0.8, 0.5, -0.3, 1, 0.1, -0.4, 0, -1],
  brow: [0.35, -0.2, 0.9, -0.5, 1, -0.25, -0.1, 0, -1],
  shrug: [0.5, -0.9, 0.1, 0.75, 0.25, 0.6, 0, 1, 0.1],
  wide: [0.9, -0.1, 0.35, 0.3, 0.45, 0.7, 0, 0.2, 1],
  wrap: [0.3, -0.45, 0.85, -0.9, 0.15, 0.4, 0, 0, -1],
  heart: [0.7, 0.75, 0.1, -0.65, 0.8, 0.1, -0.3, -1, 0],
  sky: [0.55, 0.85, 0.2, 0.45, 0.9, 0.15, 0, 0, 1],
  low: [-0.1, -0.8, 0.55, -0.55, -0.75, 0.45, 0, -0.3, -1],
  square: [0.95, 0, 0.1, 0, 1, 0.1, 0, 0, 1],
  squareDown: [0.95, 0, 0.1, 0, -1, 0.1, 0, 0, -1],
  swing: [0.5, -0.85, -0.2, 0.35, -0.9, 0.2, -1, 0, 0],
  front: [0.1, -0.15, 1, 0, 0.05, 1, 0, -1, 0],
  cross: [0.28, -1, 0.35, -0.95, 0.08, 0.42, 0, -0.4, -1],
  wag: [0.35, -0.75, 0.6, -0.05, 1, 0.45, 0, 0, 1],
  eyes: [0.35, -0.55, 0.75, -0.42, 1, -0.05, -0.2, 0, -1],
  five: [0.55, -0.15, 0.7, 0.05, 1, 0.45, 0, 0.1, 1],
  salute: [0.9, -0.05, 0.25, -0.7, 0.75, 0.15, 0, -1, 0.3],
  flossOut: [0.75, -0.8, 0.3, 0.75, -0.8, 0.3, -1, 0, 0],
  flossIn: [-0.55, -0.9, 0.35, -0.55, -0.9, 0.35, -1, 0, 0],
  pump: [0.5, -0.75, 0.45, 0.1, 0.95, 0.5, -1, 0, 0],
  lap: [0.18, -1, 0.3, -0.62, -0.42, 0.8, 0, -1, 0.1],
};
const both = (arm, hand = 'soft') => ({ L: ARM[arm], R: ARM[arm], l: hand, r: hand });
const left = (arm, hand = 'soft') => ({ L: ARM[arm], l: hand });
const right = (arm, hand = 'soft') => ({ R: ARM[arm], r: hand });
const REST = { h: [0, 0], hr: [0, 0, 0], s: [0, 0, 0], n: [0, 0, 0], ...both('down'), fl: [0, 0, 0, 0], fr: [0, 0, 0, 0], turn: 0 };
/** Poses on the beat, the whole row `times` over. */
const beats = (step, poses, times = 1) => Array.from({ length: times }, () => poses).flat().map((p, i) => [i * step, p]);

// name: { keys: [[second, pose]...], end, bounce: [depth in %, seconds], snap: how abruptly poses are reached,
//   face: her face for it unless she is talking, hop: [from, to, height] of a leap, in seconds and figure heights }
export const MOVES = {
  wave: { end: 2.3, keys: [[0, { ...right('wave', 'open'), n: [0, 0, 8], h: [1, 0], s: [0, 0, -3] }], ...beats(0.24, [right('wave', 'open'), right('waveIn', 'open')], 4).map(([t, p]) => [t + 0.3, { ...p, n: [0, 0, 8], h: [1, 0], s: [0, 0, -3] }])] },
  'take hands': { end: 5, keys: [[0, { ...both('chest'), n: [6, 0, 0] }], [0.5, { ...both('reach', 'cup'), s: [8, 0, 0], n: [-4, 0, 6] }], [1.5, { ...both('reach', 'cup'), s: [8, 0, 3], n: [-4, 0, 9], h: [1.2, 0] }], [2.4, { ...both('reach', 'cup'), s: [8, 0, -3], n: [-4, 0, -9], h: [-1.2, 0] }], [3.3, { ...both('reach', 'cup'), s: [8, 0, 3], n: [-4, 0, 9], h: [1.2, 0] }], [4.3, { ...both('reach', 'cup'), s: [8, 0, 0], n: [-4, 0, 0] }]] },
  hug: { end: 3.2, keys: [[0, { ...both('wide', 'open'), s: [-4, 0, 0], n: [-5, 0, 0] }], [0.7, { ...both('wide', 'open'), s: [2, 0, 0], n: [-5, 0, 6] }], [1.3, { ...both('wrap', 'soft'), s: [10, 0, 0], n: [8, 0, 12] }], [2, { ...both('wrap', 'soft'), s: [10, 0, 4], n: [8, 0, 14] }], [2.7, { ...both('wrap', 'soft'), s: [10, 0, -4], n: [8, 0, 12] }]] },
  cheer: { end: 2.4, bounce: [3, 0.4], keys: [[0, { ...both('chest', 'fist'), h: [0, -3], s: [8, 0, 0], n: [8, 0, 0] }], [0.35, { ...both('high', 'open'), s: [-6, 0, 0], n: [-10, 0, 0] }], [0.8, { ...both('up', 'open'), s: [-5, 0, 4], n: [-8, 0, 5] }], [1.2, { ...both('high', 'open'), s: [-6, 0, -4], n: [-10, 0, -5] }], [1.6, { ...both('up', 'open'), s: [-5, 0, 4], n: [-8, 0, 5] }]] },
  clap: { end: 2.3, bounce: [0.8, 0.28], keys: beats(0.14, [{ ...both('clapOut', 'open'), n: [0, 0, 5] }, { ...both('clap', 'open'), n: [3, 0, 5] }], 7) },
  heart: { end: 3, keys: [[0, { ...both('chest'), h: [0, -1.5] }], [0.45, { ...both('heart', 'cup'), n: [0, 0, 8], s: [0, 0, 4], h: [1.5, 0] }], [1.3, { ...both('heart', 'cup'), n: [0, 0, -8], s: [0, 0, -4], h: [-1.5, 0] }], [2.2, { ...both('heart', 'cup'), n: [0, 0, 8], s: [0, 0, 4], h: [1.5, 0] }]] },
  peace: { end: 2.4, keys: [[0, { ...right('chest', 'peace') }], [0.35, { R: [0.55, -0.45, 0.6, -0.15, 1, 0.1, 0, 0, 1], r: 'peace', ...left('hip'), n: [0, 0, -12], h: [1.5, 0], hr: [0, 0, -3] }], [1.9, { R: [0.55, -0.45, 0.6, -0.1, 1, 0.1, 0, 0, 1], r: 'peace', ...left('hip'), n: [0, 0, -14], h: [1.5, 0], hr: [0, 0, -3] }]] },
  shrug: { end: 1.9, keys: [[0.15, { ...both('shrug', 'open'), h: [0, 0.3], n: [-3, 0, 12], s: [-3, 0, 0] }], [1.2, { ...both('shrug', 'open'), n: [-3, 0, 14], s: [-3, 0, 0] }]] },
  facepalm: { end: 4, snap: 1.5, face: 'sad', keys: [[0.1, { ...right('sky', 'open'), ...left('swing', 'open'), s: [-12, 0, 0], n: [-18, 0, 0] }], [0.75, { ...right('sky', 'open'), ...left('swing', 'open'), s: [-14, 0, 0], n: [-20, 0, 0] }], [1, { ...right('brow', 'open'), h: [0, -2.5], s: [14, 0, 0], n: [20, 0, 4] }], [1.8, { ...right('brow', 'open'), h: [0, -2.5], s: [14, 0, 0], n: [18, -12, 4] }], [2.2, { ...right('brow', 'open'), h: [0, -2.5], s: [14, 0, 0], n: [18, 12, 4] }], [2.6, { ...right('brow', 'open'), h: [0, -2.5], s: [14, 0, 0], n: [18, -10, 4] }], [3.3, { ...right('brow', 'open'), h: [0, -3], s: [16, 0, 0], n: [20, 0, 4] }]] },
  yawn: { end: 4.2, face: 'yawning', keys: [[0.5, { ...right('mouth', 'soft'), s: [-3, 0, 0], n: [-6, 0, 6] }], [1.3, { ...right('mouth', 'soft'), ...left('up', 'open'), s: [-9, 0, -5], n: [-16, 0, 8], h: [0, 0.8] }], [2.3, { ...right('mouth', 'soft'), ...left('up', 'open'), s: [-10, 0, -7], n: [-17, 0, 8], h: [0, 0.8] }], [3.1, { s: [7, 0, 4], n: [16, 0, 14], h: [0.8, -0.6] }], [3.8, { s: [7, 0, 4], n: [18, 0, 15], h: [0.8, -0.6] }]] },
  'victory jump': { end: 3, face: 'laughing', hop: [0.45, 0.95, 0.22], keys: [[0, { ...both('swing', 'fist'), h: [0, -8], s: [15, 0, 0], n: [-4, 0, 0] }], [0.35, { ...both('swing', 'fist'), h: [0, -8.5], s: [16, 0, 0], n: [-4, 0, 0] }], [0.55, { ...right('up', 'open'), ...left('hip', 'fist'), h: [0, 3], fl: [1, -9, 7, 35], fr: [0, 0, 3, 30], s: [-8, 0, 0], n: [-12, 0, 0] }], [0.8, { ...right('up', 'open'), ...left('hip', 'fist'), h: [0, 2], fl: [1, -10, 8, 35], fr: [0, 0, 3, 25], s: [-8, 0, 0], n: [-12, 0, 0] }], [1.02, { ...right('high', 'open'), ...left('swing', 'fist'), h: [0, -7], s: [10, 0, 0], n: [0, 0, 0] }], [1.45, { ...both('high', 'peace'), s: [-5, 0, 0], n: [-5, 0, 10], h: [1, 0] }], [2.5, { ...both('high', 'peace'), s: [-5, 0, 0], n: [-5, 0, 12], h: [1, 0] }]] },
  think: { end: 3, keys: [[0.1, { ...right('chin', 'point'), ...left('prop'), n: [-6, 10, 8], s: [0, 4, 0], h: [-1, 0] }], [1.3, { ...right('chin', 'point'), ...left('prop'), n: [-6, -8, -6], s: [0, -4, 0], h: [1, 0] }], [2.4, { ...right('chin', 'point'), ...left('prop'), n: [0, 0, 4] }]] },
  point: { end: 1.9, keys: [[0, { ...right('chest', 'point'), s: [0, -10, 0] }], [0.28, { ...right('front', 'point'), ...left('hip'), s: [5, 12, 0], n: [3, -8, 5], fr: [0, 3, 0] }], [1.4, { ...right('front', 'point'), ...left('hip'), s: [5, 12, 0], n: [3, -8, 7], fr: [0, 3, 0] }]] },
  giggle: { end: 2.1, face: 'laughing', bounce: [0.7, 0.22], keys: [[0, { ...right('mouth', 'soft'), n: [4, 0, 8], s: [4, 0, 0] }], [0.7, { ...right('mouth', 'soft'), n: [10, 0, 10], s: [9, 0, 0] }], [1.5, { ...right('mouth', 'soft'), n: [2, 0, 8], s: [3, 0, 0] }]] },
  'hands on hips': { end: 2.6, keys: [[0.2, { ...both('hip'), s: [-6, 0, 0], n: [-7, 0, 0] }], [1, { ...both('hip'), s: [-6, 0, 0], n: [-7, 0, 10], h: [-1.5, 0], hr: [0, 0, 3] }], [2.1, { ...both('hip'), s: [-6, 0, 0], n: [-7, 0, 8], h: [-1.5, 0], hr: [0, 0, 3] }]] },
  stomp: { end: 2, snap: 2.5, keys: [[0, { ...both('swing', 'fist'), h: [-1.5, 0], fr: [0, 1, 7], n: [-4, 0, 0] }], [0.25, { ...both('swing', 'fist'), h: [0, -1.5], s: [7, 0, 0], n: [6, 0, 0] }], [0.6, { ...both('swing', 'fist'), h: [-1.5, 0], fr: [0, 1, 7], n: [-4, 0, 0] }], [0.85, { ...both('swing', 'fist'), h: [0, -1.5], s: [7, 0, 0], n: [6, 0, 0] }], [1.5, { ...both('hip'), n: [-4, 24, 0], s: [-3, 8, 0] }]] },
  bow: { end: 2.3, keys: [[0, { ...both('down') }], [0.55, { L: [0.05, -1, 0.3, -0.35, -0.85, 0.4, 0, 0, -1], R: [0.05, -1, 0.3, -0.35, -0.85, 0.4, 0, 0, -1], hr: [24, 0, 0], s: [22, 0, 0], n: [14, 0, 0] }], [1.3, { L: [0.05, -1, 0.3, -0.35, -0.85, 0.4, 0, 0, -1], R: [0.05, -1, 0.3, -0.35, -0.85, 0.4, 0, 0, -1], hr: [24, 0, 0], s: [22, 0, 0], n: [14, 0, 0] }]] },
  jump: { end: 1.7, hop: [0.35, 0.8, 0.16], keys: [[0, { ...both('swing', 'fist'), h: [0, -7], s: [14, 0, 0], n: [-6, 0, 0] }], [0.27, { ...both('swing', 'fist'), h: [0, -7.5], s: [14, 0, 0], n: [-6, 0, 0] }], [0.45, { ...both('high', 'open'), h: [0, 2], fl: [1, -3, 5, 30], fr: [1, -3, 5, 30], s: [-6, 0, 0], n: [-6, 0, 0] }], [0.68, { ...both('high', 'open'), h: [0, 1], fl: [1, -2, 4, 25], fr: [1, -2, 4, 25], s: [-4, 0, 0], n: [-6, 0, 0] }], [0.86, { ...both('wide', 'open'), h: [0, -6], s: [10, 0, 0], n: [-2, 0, 0] }], [1.2, { n: [0, 0, 6] }]] },
  spin: { end: 2, keys: [[0, { ...both('wrap'), h: [0, -2.5], turn: -14, s: [0, -12, 0] }], [0.3, { ...both('wrap'), h: [0, -2.5], turn: -16, s: [0, -12, 0] }], [0.65, { ...both('chest'), turn: 120, h: [0, 0.5], fr: [0, 0, 3] }], [1, { ...both('wide', 'open'), turn: 360, fr: [0, 0, 0], h: [0, -1] }], [1.6, { ...both('wide', 'open'), turn: 360, n: [0, 0, 8], h: [1, 0] }]] },
  stretch: { end: 3.2, keys: [[0.2, { ...both('chest', 'fist'), s: [5, 0, 0], n: [6, 0, 0] }], [1, { ...both('up', 'open'), h: [0, 1], s: [-9, 0, 0], n: [-12, 0, 0] }], [1.9, { ...both('up', 'open'), h: [1, 1], s: [-9, 0, 8], n: [-10, 0, 8] }], [2.5, { ...both('swing'), n: [4, 0, 0] }]] },
  sway: { end: 4, keys: [[0.4, { h: [1.6, 0], hr: [0, 0, -3], s: [0, 6, 3], n: [0, 10, 6] }], [1.6, { h: [-1.6, 0], hr: [0, 0, 3], s: [0, -6, -3], n: [0, -12, -6] }], [2.9, { h: [1.2, 0], hr: [0, 0, -2], s: [0, 3, 2], n: [4, 4, 6] }]] },
  walk: { end: Infinity, keys: [] }, // see gait()
  // ---- strong feelings
  scold: { end: 3.6, face: 'scolding', keys: [[0.15, { ...right('wag', 'point'), ...left('hip'), s: [7, 0, 0], n: [4, 0, -5] }], ...[0.45, 0.7, 0.95, 1.2, 1.45, 1.7].map((t, i) => [t, { R: i % 2 ? [0.35, -0.75, 0.6, -0.35, 1, 0.45, 0, 0, 1] : [0.35, -0.75, 0.6, 0.25, 1, 0.45, 0, 0, 1], r: 'point', ...left('hip'), s: [8, 0, 0], n: [i % 2 ? 7 : 3, 0, -5] }]), [2.1, { ...both('hip'), s: [9, 0, 0], n: [6, 0, 0], fr: [0, 4, 0] }], [3.1, { ...both('hip'), s: [9, 0, 0], n: [4, 0, 8] }]] },
  tantrum: { end: 3, face: 'furious', bounce: [1.2, 0.2], keys: beats(0.2, [
    { L: ARM.pump, R: ARM.swing, l: 'fist', r: 'fist', fl: [0, 1, 5], h: [-1.2, 0], s: [8, 6, 0], n: [6, 0, 6] },
    { L: ARM.swing, R: ARM.pump, l: 'fist', r: 'fist', fr: [0, 1, 5], h: [1.2, 0], s: [8, -6, 0], n: [6, 0, -6] },
  ], 6).concat([[2.5, { ...both('swing', 'fist'), s: [10, 0, 0], n: [-6, 0, 0] }]]) },
  sulk: { end: 4, face: 'sulking', keys: [[0.3, { ...both('cross'), turn: 26, s: [-3, 6, 0], n: [-8, 24, 0], h: [1, 0] }], [1.9, { ...both('cross'), turn: 26, s: [-3, 6, 0], n: [-8, 24, 0], h: [1, 0] }], [2.3, { ...both('cross'), turn: 26, s: [-3, 6, 0], n: [0, -20, 0], h: [1, 0] }], [2.8, { ...both('cross'), turn: 26, s: [-3, 6, 0], n: [-10, 26, 4], h: [1, 0] }]] },
  cry: { end: 4.4, face: 'crying', bounce: [0.5, 0.32], keys: [[0.3, { ...both('eyes', 'fist'), s: [13, 0, 0], n: [18, 0, 0], h: [0, -1.5] }], ...beats(0.35, [{ ...both('eyes', 'fist'), s: [15, 0, 2], n: [21, 0, 4], h: [0, -1.8] }, { ...both('eyes', 'fist'), s: [11, 0, -2], n: [15, 0, -4], h: [0, -1.2] }], 5).map(([t, p]) => [t + 0.6, p])] },
  slump: { end: 3.6, face: 'sad', keys: [[0.5, { s: [-5, 0, 0], n: [-8, 0, 0], h: [0, 0.5] }], [1.3, { L: [0.05, -1, 0.35, 0, -1, 0.4, -1, 0, 0], R: [0.05, -1, 0.35, 0, -1, 0.4, -1, 0, 0], s: [22, 0, 0], n: [26, 0, 0], h: [0, -3] }], [3, { L: [0.05, -1, 0.35, 0, -1, 0.4, -1, 0, 0], R: [0.05, -1, 0.35, 0, -1, 0.4, -1, 0, 0], s: [24, 0, 3], n: [28, 0, 5], h: [0, -3.4] }]] },
  'happy hops': { end: 2.8, face: 'excited', bounce: [-3.2, 0.3], keys: beats(0.3, [
    { ...both('pump', 'fist'), fl: [0, -5, 6, 30], h: [-1, 0], s: [0, 0, 3], n: [-4, 0, 8] },
    { ...both('chest', 'fist'), fr: [0, -5, 6, 30], h: [1, 0], s: [0, 0, -3], n: [-4, 0, -8] },
  ], 4).concat([[2.5, { ...both('cheek'), n: [0, 0, 10] }]]) },
  nod: { end: 1.4, keys: [[0.15, { n: [14, 0, 0] }], [0.4, { n: [-4, 0, 0] }], [0.65, { n: [13, 0, 0] }], [0.95, { n: [0, 0, 0] }]] },
  'shake head': { end: 1.6, keys: [[0.15, { n: [3, 24, 0] }], [0.45, { n: [3, -24, 0] }], [0.75, { n: [3, 22, 0] }], [1.05, { n: [3, -14, 0] }]] },
  salute: { end: 2, face: 'determined', snap: 2, keys: [[0.1, { ...right('salute', 'open'), ...left('down'), s: [-4, 0, 0], n: [-3, 0, 0] }], [1.5, { ...right('salute', 'open'), s: [-4, 0, 0], n: [-3, 0, 0] }]] },
  // ---- a hand for you to slap with the mouse; see five() in main.js
  'high five': { end: 9, face: 'excited', keys: [[0.1, { ...right('five', 'open'), s: [3, 8, 0], n: [0, 0, -6] }], ...[1.2, 2.4, 3.6, 4.8, 6, 7.2, 8.4].map((t, i) => [t, { ...right('five', 'open'), ...(i > 2 ? left('hip') : {}), s: [3, 8, i % 2 ? 2 : -2], n: [0, 0, i % 2 ? -10 : 4], h: [i % 2 ? 1 : -1, 0] }])] },
  slap: { end: 2.2, face: 'laughing', snap: 2.5, keys: [[0, { R: [0.6, 0.1, 0.3, 0.25, 1, -0.3, 0, 0.3, 1], r: 'open', s: [-8, -8, 0], n: [-10, 0, 6], h: [-1.5, 0] }], [0.35, { ...both('pump', 'fist'), h: [0, -2], s: [6, 0, 0] }], [0.7, { ...both('high', 'open'), s: [-5, 0, 0], n: [-8, 0, 6] }], [1.5, { ...both('high', 'open'), s: [-5, 0, 4], n: [-8, 0, -6] }]] },
  // ---- dances
  idol: { end: 8.6, bounce: [1.6, 0.5], keys: beats(0.5, [
    { ...right('sky', 'point'), ...left('hip'), h: [2, 0], hr: [0, 0, -5], n: [-6, -14, -6], fl: [1, 0, 0] },
    { ...right('chest', 'fist'), ...left('hip'), h: [-2, 0], hr: [0, 0, 5], n: [4, 8, 6] },
    { ...left('sky', 'point'), ...right('hip'), h: [-2, 0], hr: [0, 0, 5], n: [-6, 14, 6], fr: [1, 0, 0] },
    { ...left('chest', 'fist'), ...right('hip'), h: [2, 0], hr: [0, 0, -5], n: [4, -8, -6] },
    { ...both('cheek', 'soft'), h: [2, -1], hr: [0, 0, -5], n: [0, 0, 14], fr: [0, -3, 5] },
    { ...both('cheek', 'soft'), h: [-2, -1], hr: [0, 0, 5], n: [0, 0, -14], fl: [0, -3, 5] },
    { ...both('clap', 'open'), h: [0, -2], n: [4, 0, 0] },
    { ...both('high', 'open'), h: [0, 0.5], s: [-6, 0, 0], n: [-10, 0, 0] },
  ], 2).concat([[8, { ...both('heart', 'cup'), h: [1.5, 0], n: [0, 0, 10] }]]) },
  disco: { end: 6.8, bounce: [1.4, 0.45], keys: beats(0.45, [
    { ...right('sky', 'point'), ...left('hip'), h: [-2.4, 0], hr: [0, 0, 6], s: [0, -8, 5], n: [-10, -16, 0] },
    { ...right('low', 'point'), ...left('hip'), h: [2.4, -1.5], hr: [0, 0, -6], s: [6, 10, -5], n: [12, 14, 0] },
  ], 4).concat(beats(0.45, [
    { ...left('sky', 'point'), ...right('hip'), h: [2.4, 0], hr: [0, 0, -6], s: [0, 8, -5], n: [-10, 16, 0] },
    { ...left('low', 'point'), ...right('hip'), h: [-2.4, -1.5], hr: [0, 0, 6], s: [6, -10, 5], n: [12, -14, 0] },
  ], 3).map(([t, p]) => [t + 3.6, p])) },
  robot: { end: 6.4, snap: 6, keys: beats(0.5, [
    { L: ARM.square, R: ARM.squareDown, l: 'open', r: 'open', n: [0, 25, 0] },
    { L: ARM.squareDown, R: ARM.square, l: 'open', r: 'open', n: [0, -25, 0] },
    { ...both('square', 'open'), n: [0, 0, 0], h: [0, -3] },
    { ...both('front', 'open'), s: [0, 18, 0], n: [0, -18, 0], h: [0, -3] },
    { ...both('front', 'open'), s: [0, -18, 0], n: [0, 18, 0] },
    { L: ARM.reach, R: ARM.squareDown, l: 'open', r: 'open', n: [12, 0, 14] },
  ], 2) },
  floss: { end: 6.6, bounce: [0.8, 0.24], snap: 1.3, keys: beats(0.24, [
    { L: ARM.flossOut, R: ARM.flossIn, l: 'fist', r: 'fist', h: [-2.6, 0], hr: [0, 0, 6], n: [0, 0, 3] },
    { L: ARM.flossIn, R: ARM.flossOut, l: 'fist', r: 'fist', h: [2.6, 0], hr: [0, 0, -6], n: [0, 0, -3] },
    { L: [0.75, -0.8, -0.35, 0.75, -0.8, -0.35, -1, 0, 0], R: ARM.flossIn, l: 'fist', r: 'fist', h: [-2.6, 0], hr: [0, 0, 6], n: [0, 0, 3] },
    { L: ARM.flossIn, R: [0.75, -0.8, -0.35, 0.75, -0.8, -0.35, -1, 0, 0], l: 'fist', r: 'fist', h: [2.6, 0], hr: [0, 0, -6], n: [0, 0, -3] },
  ], 6).concat([[6, { ...both('hip'), n: [0, 0, 10] }]]) },
  twist: { end: 6.2, bounce: [2, 0.4], keys: beats(0.4, [
    { L: ARM.pump, R: ARM.chest, l: 'fist', r: 'fist', h: [0, -4], hr: [0, 22, 0], s: [4, -30, 0], n: [0, 14, 6], fl: [1, 0, 0, 10], fr: [1, 0, 0, 0] },
    { L: ARM.chest, R: ARM.pump, l: 'fist', r: 'fist', h: [0, -6], hr: [0, -22, 0], s: [4, 30, 0], n: [0, -14, -6], fl: [1, 0, 0, 0], fr: [1, 0, 0, 10] },
  ], 7) },
  shuffle: { end: 6, bounce: [1.8, 0.26], keys: beats(0.26, [
    { L: ARM.pump, R: ARM.swing, l: 'fist', r: 'fist', fl: [0, 6, 7, 10], fr: [0, -5, 0, 14], s: [6, 8, 0], n: [-4, 0, 4] },
    { L: ARM.swing, R: ARM.swing, l: 'fist', r: 'fist', fl: [0, 5, 0], fr: [0, -6, 0, 12], s: [6, 0, 0], h: [0, -2] },
    { L: ARM.swing, R: ARM.pump, l: 'fist', r: 'fist', fr: [0, 6, 7, 10], fl: [0, -5, 0, 14], s: [6, -8, 0], n: [-4, 0, -4] },
    { L: ARM.swing, R: ARM.swing, l: 'fist', r: 'fist', fr: [0, 5, 0], fl: [0, -6, 0, 12], s: [6, 0, 0], h: [0, -2] },
  ], 5).concat([[5.4, { ...right('sky', 'point'), ...left('hip'), n: [-8, -10, 0] }]]) },
  swing: { end: 7, bounce: [1.2, 0.5], keys: beats(0.5, [
    { ...both('high', 'open'), h: [2.4, 0], hr: [0, 0, -5], s: [0, 0, -9], n: [-4, 0, -10], fr: [2, 0, 0, 20] },
    { ...both('high', 'open'), h: [-2.4, 0], hr: [0, 0, 5], s: [0, 0, 9], n: [-4, 0, 10], fl: [2, 0, 0, 20] },
    { ...both('chest', 'soft'), h: [2, -2], hr: [0, 0, -5], s: [6, 0, 0], n: [6, 0, 8] },
    { ...both('wide', 'open'), h: [-2, 0], hr: [0, 0, 5], s: [-4, 0, 0], n: [-6, 0, -8] },
  ], 3).concat([[6, { ...both('wide', 'open'), turn: 180, h: [0, 0.5] }], [6.45, { ...both('hip'), turn: 360 }]]) },
  cute: { end: 7, bounce: [1.1, 0.42], keys: beats(0.42, [
    { ...both('cheek', 'fist'), h: [1.8, 0], hr: [0, 0, -4], n: [0, 0, 14] },
    { ...both('cheek', 'fist'), h: [-1.8, 0], hr: [0, 0, 4], n: [0, 0, -14] },
    { ...right('five', 'peace'), ...left('hip'), h: [1.5, 0], n: [0, 0, -12], fl: [0, -6, 6, 30] },
    { ...left('five', 'peace'), ...right('hip'), h: [-1.5, 0], n: [0, 0, 12], fr: [0, -6, 6, 30] },
    { ...both('heart', 'cup'), h: [1.5, 0], n: [0, 0, 8] },
    { ...both('heart', 'cup'), h: [-1.5, 0], n: [0, 0, -8] },
    { ...both('clap', 'open'), h: [0, -2] },
    { ...both('wide', 'open'), h: [0, 0.5], n: [-6, 0, 0] },
  ], 2) },
  leek: { end: 6.6, bounce: [1, 0.36], keys: beats(0.09, Array.from({ length: 4 }, (_, i) => {
    const a = (i * Math.PI) / 2; // the forearm goes round, as in the leek-spinning video
    return { R: [0.6, -0.55, 0.45, 0.1 + 0.42 * Math.cos(a), 0.9, 0.35 + 0.42 * Math.sin(a), 0, 0, 1], r: 'fist', ...left('hip') };
  }), 17).map(([t, p]) => { const w = Math.sin((t / 0.72) * Math.PI); return [t, { ...p, h: [1.8 * w, 0], hr: [0, 0, -4 * w], n: [0, 0, 8 * w] }]; }) },
};
const DANCES = ['idol', 'disco', 'robot', 'leek', 'floss', 'twist', 'shuffle', 'swing', 'cute'];
const IDLE = ['sway', 'stretch', 'think', 'sway', 'walk', 'high five'], NIGHT = ['yawn', 'yawn', 'stretch', 'sway'];
const any = (list) => list[Math.floor(Math.random() * list.length)];
/** The move meant by a word from her tag: "dance" is any of them. */
export const findMove = (word) => {
  const w = word.toLowerCase().replace(/[^a-z ]/g, ' ').trim();
  return w === 'dance' ? any(DANCES) : ['come here', 'sit', 'stand up'].includes(w) || Object.hasOwn(MOVES, w) ? w : null;
};
export const idleMove = (hour) => any(hour >= 23 || hour < 5 ? NIGHT : IDLE);

// ---- from a pose to bones ------------------------------------------------------------------------

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), DOWN = new Vector3(0, -1, 0);
const spun = (axis, degrees) => new Quaternion().setFromAxisAngle(axis, (degrees * Math.PI) / 180);
const euler = ([x, y, z], k = 1) => spun(Y, y * k).multiply(spun(X, x * k)).multiply(spun(Z, z * k));
const between = (a, b) => new Quaternion().setFromUnitVectors(a, b);

/** Upper arm, forearm and hand of an arm; `side` is 1 for her left. Half the turn of the palm is the forearm's. */
export function armBones(arm, side) {
  const [upper, fore, palm] = [0, 3, 6].map((i) => new Vector3(arm[i] * side, arm[i + 1], arm[i + 2]).normalize());
  const out = new Vector3(side, 0, 0);
  const u = between(out, upper);
  const f = between(out, fore.clone().applyQuaternion(u.clone().invert()));
  const is = DOWN.clone().applyQuaternion(u.clone().multiply(f));
  const want = palm.addScaledVector(fore, -palm.dot(fore)).normalize();
  const angle = Math.atan2(new Vector3().crossVectors(is, want).dot(fore), is.dot(want));
  const half = new Quaternion().setFromAxisAngle(out, angle / 2);
  return [u, f.multiply(half), half.clone()];
}

/** Thigh, shin and foot that put the ankle at `to`, with the sole level but for the raised heel (degrees). All in the space of the hips' parent. */
export function legBones({ joint, thigh, shin }, hips, turn, to, heel = 0) {
  const back = turn.clone().invert();
  const d = to.clone().sub(hips).applyQuaternion(back).sub(joint);
  const a = thigh.length(), b = shin.length(), c = Math.min(d.length(), (a + b) * 0.9999);
  const bend = (x, y, z) => Math.acos(Math.min(1, Math.max(-1, (x * x + y * y - z * z) / (2 * x * y))));
  const line = between(DOWN, d.normalize());
  const up = line.clone().multiply(new Quaternion().setFromAxisAngle(X, -bend(a, c, b))).multiply(between(thigh.clone().normalize(), DOWN));
  const low = line.multiply(new Quaternion().setFromAxisAngle(X, bend(b, c, a))).multiply(between(shin.clone().normalize(), DOWN));
  return [up, up.clone().invert().multiply(low), low.clone().invert().multiply(back).multiply(spun(X, heel))];
}

// On her feet for these, even if she was sitting.
const STANDING = new Set([...DANCES, 'walk', 'jump', 'victory jump', 'spin', 'bow', 'stomp', 'tantrum', 'happy hops', 'slump', 'sulk']);
const LAP = [armBones(ARM.lap, 1), armBones(ARM.lap, -1)];
const ASIDE = 42; // she sits turned to the side, knees together and hands in her lap: she wears a skirt

const ready = new Map();
/** The keys of a move with everything that can be worked out beforehand, and her normal stance at both ends. */
function prepare(name) {
  if (ready.has(name)) return ready.get(name);
  const keys = MOVES[name].keys.map(([t, p]) => {
    const q = { ...REST, ...p }, flat = ([x, z, y, heel = 0]) => [x, z, y, heel];
    return { t, ...q, L: armBones(q.L, 1), R: armBones(q.R, -1), hr: euler(q.hr), s: euler(q.s, 0.5), n: euler(q.n), l: HANDS[q.l], r: HANDS[q.r], fl: flat(q.fl), fr: flat(q.fr) };
  });
  ready.set(name, keys);
  return keys;
}
const mix = (a, b, k) => a.map((v, i) => (v.isQuaternion ? v.clone().slerp(b[i], k) : v + (b[i] - v) * k));
// Hips lead; the chest, the head and last the hands follow, so she doesn't move like a plank.
const LAG = { h: 0, hr: 0, fl: 0, fr: 0, turn: 0, s: 0.03, n: 0.06, L: 0.05, R: 0.04, l: 0.08, r: 0.08 };

const STRIDE = 27, STEP = 0.92, STANCE = 0.6; // % of her height, seconds for two steps, share of it a foot is down
/** How fast she walks, in her own heights a second: as fast as the foot on the ground goes back, or it would slide. */
export const PACE = (STRIDE / 100 / (STANCE * STEP)) * Math.sin((72 * Math.PI) / 180);
/** Walking to her left (1) or right (-1) at a time. */
export function gait(time, way) {
  const at = (time / STEP) % 1, swing = Math.sin(at * 2 * Math.PI);
  const foot = (p) => {
    if (p < STANCE) {
      const k = p / STANCE, off = Math.max(0, (k - 0.7) / 0.3); // the heel comes up before the foot leaves
      return [-1, STRIDE * (0.5 - k), off * off * 2.6, k < 0.15 ? -14 * (1 - k / 0.15) : off * off * 32];
    }
    const k = (p - STANCE) / (1 - STANCE), s = k * k * (3 - 2 * k);
    return [-1, STRIDE * (s - 0.5), 2.6 * (1 - k) + 4 * Math.sin(Math.PI * k), 32 - 46 * s];
  };
  const arm = (k) => [0.16, -1, -0.5 * k, 0.02, -1, 0.35 - 0.6 * k, -1, 0, 0];
  const front = Math.cos(at * 2 * Math.PI); // 1 when her left foot is in front
  return {
    h: [-0.9 * swing * -1, -1.7 - 0.7 * Math.cos(at * 4 * Math.PI)], hr: euler([2, -6 * front, 2 * swing]), s: euler([3, 9 * front, -2 * swing], 0.5), n: euler([0, way * -22 - 3 * front, 0]),
    L: armBones(arm(front), 1), R: armBones(arm(-front), -1), l: HANDS.soft, r: HANDS.soft,
    fl: foot(at), fr: foot((at + 0.5) % 1), turn: way * 72,
  };
}

/** The pose of a move at a time, every channel with its own delay. */
export function sample(name, time, way = 1) {
  if (name === 'walk') return gait(time, way);
  const keys = prepare(name), { snap = 1 } = MOVES[name], out = {};
  for (const channel in LAG) {
    const t = time - LAG[channel] / snap;
    let i = keys.findIndex((k) => k.t > t);
    if (i < 0) i = keys.length;
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(i, keys.length - 1)];
    let k = b.t > a.t ? Math.min(1, ((t - a.t) / (b.t - a.t)) * snap) : 0;
    k = k * k * (3 - 2 * k);
    const [v, w] = [a[channel], b[channel]];
    out[channel] = v.isQuaternion ? v.clone().slerp(w, k) : Array.isArray(v) ? mix(v, w, k) : v + (w - v) * k;
  }
  return out;
}

/** Plays moves on a figure, over whatever pose it has. */
export function mover(vrm) {
  const old = vrm.meta.metaVersion === '0', side = old ? -1 : 1; // VRM 0 faces the other way
  const bone = (name) => vrm.humanoid.getNormalizedBoneNode(name);
  const flip = (q) => (old ? q.set(-q.x, q.y, -q.z, q.w) : q);
  const place = (node) => new Vector3(node.position.x * side, node.position.y, node.position.z * side);
  const facing = vrm.scene.rotation.y;
  const hips = bone('hips'), stand = place(hips), tall = stand.y / 0.52;
  const legs = ['left', 'right'].map((s) => {
    const [joint, thigh, shin] = ['UpperLeg', 'LowerLeg', 'Foot'].map((n) => place(bone(s + n)));
    return { s, joint, thigh, shin, ankle: stand.clone().add(joint).add(thigh).add(shin) };
  });
  const fingers = ['left', 'right'].map((s, i) => ({
    way: i ? 1 : -1,
    chains: ['Index', 'Middle', 'Ring', 'Little'].map((f) => ['Proximal', 'Intermediate', 'Distal'].map((n) => bone(s + f + n))),
    thumb: ['Metacarpal', 'Proximal', 'Distal'].map((n) => bone(`${s}Thumb${n}`)),
  }));
  let name = null, start = 0, weight = 0, from = 0, stopping = false, way = 1;
  let sitting = false, seat = 0; // whether she should sit, and how far she does
  let last = null, before = null; // the latest pose, and the one the previous move was left in
  let seated = false; // in the last frame
  const smooth = (k) => k * k * (3 - 2 * k);
  /** Where an ankle is when she sits: thigh forward, shin hanging and swinging a little. */
  const dangle = ({ joint, thigh, shin }, now, i) => {
    const a = thigh.length(), b = shin.length(), swing = -0.12 + 0.2 * Math.sin(now * 1.7 + i * 2.1);
    const knee = new Vector3(-0.75 * joint.x, -0.04 * a, 0.97 * a);
    return stand.clone().add(joint).add(knee).add(new Vector3(0, -b * Math.cos(swing), b * Math.sin(swing)));
  };
  /** Her hands when she sits, and her chest and head turned back to you. */
  const hang = (sat) => {
    if (sat) ['left', 'right'].forEach((s, i) => LAP[i].forEach((q, j) => bone(s + ['UpperArm', 'LowerArm', 'Hand'][j]).quaternion.slerp(flip(q.clone()), sat)));
    for (const [name, part] of [['spine', 0.3], ['head', 0.45]]) bone(name).quaternion.premultiply(spun(Y, -ASIDE * part * sat));
  };
  /** Just sitting, or getting up, without a move. */
  const settle = (now, sat) => {
    hang(sat);
    hips.position.set(stand.x * side, stand.y, stand.z * side);
    hips.quaternion.identity();
    vrm.scene.rotation.y = facing + (ASIDE * sat * Math.PI) / 180;
    legs.forEach((leg, i) => legBones(leg, stand, new Quaternion(), leg.ankle.clone().lerp(dangle(leg, now, i), sat), 14 * sat)
      .forEach((q, j) => bone(leg.s + ['UpperLeg', 'LowerLeg', 'Foot'][j]).quaternion.copy(flip(q))));
  };
  const lean = (node, q, w) => node?.quaternion.multiply(flip(new Quaternion().slerp(q, w)));
  return {
    get name() { return stopping ? null : name; },
    /** Her real height, without hair, in the units of the scene. */
    tall,
    sit(yes) { sitting = yes; },
    /** The height, in the scene, of what carries her: her soles, or what she sits on. */
    get line() { return smooth(seat) * this.seatLine; },
    /** The same height when she sits. */
    seatLine: stand.y + legs[0].joint.y - 0.05 * tall,
    /** How much of her walk is there yet, 0 to 1. */
    get walking() { return name === 'walk' && !stopping ? weight : 0; },
    /** How high she is off the ground now, in her own heights. */
    hop(now) {
      const [a, b, high] = MOVES[name]?.hop ?? [0, 0, 0], k = (now - start - a) / (b - a || 1);
      return !stopping && k > 0 && k < 1 ? 4 * high * k * (1 - k) : 0;
    },
    /** `side`: for walking, 1 to your right and -1 to your left. */
    play(move, now, side = 1) {
      before = name && last ? { ...last, turn: last.turn > 180 ? last.turn - 360 : last.turn } : null;
      name = move; start = now; from = weight; stopping = false; way = side;
    },
    stop() { stopping = true; },
    /** After the normal pose has been set. */
    update(now, dt) {
      const up = !sitting || (!!name && !stopping && STANDING.has(name));
      seat = Math.min(1, Math.max(0, seat + (up ? -dt : dt) / 0.45));
      const sat = smooth(seat);
      if (!name) {
        if (sat || seated) settle(now, sat);
        seated = sat > 0;
        return;
      }
      seated = sat > 0;
      const t = now - start, { end, bounce } = MOVES[name];
      if (t > end) stopping = true;
      weight = stopping ? Math.max(0, weight - dt / 0.35) : Math.min(1, Math.max(weight, from + t / 0.25));
      const w = weight * weight * (3 - 2 * weight);
      if (!weight) name = null;
      let p = sample(name ?? 'sway', t, way);
      if (before) { // from one move into the next without a jump
        const k = Math.min(1, t / 0.3), s = k * k * (3 - 2 * k), next = {};
        for (const c in p) next[c] = p[c].isQuaternion ? before[c].clone().slerp(p[c], s) : Array.isArray(p[c]) ? mix(before[c], p[c], s) : before[c] + (p[c] - before[c]) * s;
        if (k === 1) before = null;
        p = next;
      }
      last = p;
      const dip = bounce ? bounce[0] * Math.sin((Math.PI * t) / bounce[1]) ** 2 : 0;
      const at = stand.clone().add(new Vector3(p.h[0], p.h[1] - dip, 0).multiplyScalar((tall / 100) * w * (1 - sat)));
      const tilt = new Quaternion().slerp(p.hr, w * (1 - sat));
      hang(sat);
      hips.position.set(at.x * side, at.y, at.z * side);
      hips.quaternion.copy(flip(tilt.clone()));
      // A full turn ends where it began, so only what is missing to it has to be undone.
      vrm.scene.rotation.y = facing + (((p.turn > 180 ? p.turn - 360 : p.turn) * Math.PI) / 180) * (p.turn > 180 && !stopping ? 1 : w);
      vrm.scene.rotation.y += (ASIDE * sat * Math.PI) / 180;
      lean(bone('spine'), p.s, w);
      bone('chest')?.quaternion.identity(); // nothing else sets it
      lean(bone('chest'), p.s, w);
      lean(bone('head'), p.n, w);
      legs.forEach((leg, i) => {
        const foot = i ? p.fr : p.fl;
        const to = leg.ankle.clone().add(new Vector3(foot[0] * (i ? -1 : 1), foot[2], foot[1]).multiplyScalar((tall / 100) * w));
        if (sat) to.lerp(dangle(leg, now, i), sat);
        legBones(leg, at, tilt, to, foot[3] * w * (1 - sat) + 14 * sat).forEach((q, j) => bone(leg.s + ['UpperLeg', 'LowerLeg', 'Foot'][j]).quaternion.copy(flip(q)));
      });
      for (const [s, bones, curl, i] of [['left', p.L, p.l, 0], ['right', p.R, p.r, 1]]) {
        bones.forEach((q, j) => bone(s + ['UpperArm', 'LowerArm', 'Hand'][j]).quaternion.slerp(flip(q.clone()), w));
        const { way, chains, thumb } = fingers[i];
        chains.forEach((chain, f) => chain.forEach((b) => b?.quaternion.copy(flip(spun(Z, way * 80 * curl[f] * w)))));
        thumb.forEach((b, j) => b?.quaternion.copy(flip(spun(Y, way * [20, 35, 45][j] * curl[4] * w))));
      }
      if (!name) vrm.scene.rotation.y = facing + (ASIDE * sat * Math.PI) / 180;
    },
  };
}
