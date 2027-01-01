import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { brief, cite, entries, parse, recalled, search } from './memory.js';
import { face, living, mimic } from './faces.js';
import { findMove, idleMove, MOVES, mover, PACE } from './moves.js';
import { place } from './place.js';
import { around, diary, ledge } from './watch.js';
import { isEcho, speakable, splitHeard, spokenWords, takeSentences, turnTaker, wav } from './talk.js';

const FPS = 30; // enough for a small figure that is always on screen
const tauri = window.__TAURI__; // absent in a plain browser tab
const call = (name, args) => tauri.core.invoke(name, args);
const $ = (id) => document.getElementById(id);
const win = tauri?.window.getCurrentWindow();

// WebView2 ignores a page's wish for the low-power GPU, so tauri.conf.json forces it (--force_low_power_gpu):
// on a laptop with two GPUs the NVIDIA card's memory stays free for the AI model.
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
renderer.setClearColor(0, 0);
document.body.append(renderer.domElement);
const gl = renderer.getContext();

const scene = new THREE.Scene();
const sun = new THREE.DirectionalLight(0xffffff, Math.PI * 0.8);
sun.position.set(1, 2, 3);
scene.add(sun, new THREE.AmbientLight(0xffffff, Math.PI * 0.35));
const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 50);
const gaze = new THREE.Object3D(); // what the eyes follow
scene.add(gaze);

let vrm = null;
let height = 1.6;
let small = 1; // how much of her window she fills: less when you made her small or a window leaves little room
let own = Number(localStorage.getItem('size')) || 1; // what you chose with the mouse wheel
let blinkAt = 2;
const cursor = { x: innerWidth / 2, y: innerHeight / 3 }; // CSS pixels from the window's top left; can be outside it
const stats = { fps: 0, drawMs: 0, gpu: '', solid: false, ready: false, state: 'idle', lips: 0 };
window.miku = stats;
const info = gl.getExtension('WEBGL_debug_renderer_info');
stats.gpu = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);

function fit() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  // the whole figure, standing at the bottom, with room for the speech bubble above the head
  const tall = (height * 1.35) / small;
  camera.position.set(0, tall / 2 - height * 0.03, tall / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  camera.updateProjectionMatrix();
  // the speech bubble goes just above her head, however small she is
  document.documentElement.style.setProperty('--head', `${Math.round(((height * 1.04) / tall) * innerHeight)}px`);
}
addEventListener('resize', fit);
fit();

async function load(bytes) {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(bytes, '');
  const next = gltf.userData.vrm;
  if (!next) throw new Error('not a VRM file');
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(next);
  next.scene.traverse((o) => { o.frustumCulled = false; });
  height = new THREE.Box3().setFromObject(next.scene).max.y;
  next.lookAt.target = gaze;
  scene.add(next.scene);
  vrm = next;
  mime = mimic(gltf);
  body = mover(next);
  fit();
  stats.ready = true;
  stats.name = next.meta.name ?? next.meta.title;
}

// Your own avatar.vrm from ~/.miku-desktop, else the sample that comes with the app.
async function loadAvatar() {
  const own = win ? await call('own_avatar') : null;
  if (own?.byteLength) {
    try { return await load(own); } catch (e) { stats.error = String(e); console.error(e); }
  }
  await load(await (await fetch('/avatar.vrm')).arrayBuffer());
}

const bone = (name) => vrm.humanoid.getNormalizedBoneNode(name);
const headYaw = { x: 0, y: 0 };
const mood = { listening: 0, thinking: 0, speaking: 0 }; // each eases between 0 and 1
let lips = 0, aside = 0, lively = 0;
const hold = { x: 0, z: 0 }; // how her feeling makes her hold her head, in degrees
let feeling = null; // one of FACES, from her latest reply
let felt = 0; // since when
let mime = null, body = null; // her face and her moves
let clock = 0; // seconds, as pose() sees them
let idleAt = 25; // when she next does something by herself
let measure = async () => {}; // finds `room`
let press = null, dragging = false; // the mouse on her: a click so far, or a drag
let trip = null; // where she is walking: { x, then }
let spot = null, room = null; // where her window is, without her leaps, and the part of the screen she can use
let placed = '', sending = false; // the last place she was moved to, and whether that is still under way
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function feel(name) {
  if (name !== feeling) felt = clock;
  feeling = name;
}
/** Plays a move by name; "dance" is any dance. */
function move(word) {
  const name = findMove(word ?? '');
  if (!name || !body) return;
  trip = null;
  dragging = false;
  if (name === 'walk') stroll();
  else if (name === 'come here') walkTo(besideMouse());
  else if (name === 'high five') five();
  else if (name === 'sit') sit();
  else if (name === 'stand up') stand();
  else body.play(name, clock);
}
window.miku.move = move;
window.miku.feel = feel;
function pose(t, dt) {
  clock = t;
  const down = vrm.meta.metaVersion === '0' ? 1 : -1; // VRM 0 models face the other way
  const breath = Math.sin(t * 1.7);
  bone('leftUpperArm').rotation.z = down * (1.25 + breath * 0.015);
  bone('rightUpperArm').rotation.z = -down * (1.25 + breath * 0.015);
  bone('spine').rotation.set(breath * 0.012, Math.sin(t * 0.5) * 0.03, Math.sin(t * 0.8) * 0.012);

  // eyes and head follow the mouse, wherever it is on the desktop
  const nx = THREE.MathUtils.clamp((cursor.x / innerWidth - 0.5) / 2, -1, 1);
  const ny = THREE.MathUtils.clamp((cursor.y / innerHeight - 0.15) / 2, -1, 1);
  gaze.position.set(nx * 3, height * 0.92 - ny * 2, 3);
  const ease = 1 - Math.exp(-dt * 5);
  headYaw.y += (nx * 0.5 - headYaw.y) * ease;
  headYaw.x += (ny * 0.3 - headYaw.x) * ease;
  for (const k in mood) mood[k] += ((stats.state === k ? 1 : 0) - mood[k]) * ease;
  const nod = mood.speaking * Math.sin(t * 3.1) * 0.05;
  // listening: head tilted towards you; thinking: a look up and away
  bone('head').rotation.set(-down * (headYaw.x * (1 - mood.thinking) - mood.thinking * 0.18 + nod), headYaw.y * (1 - mood.thinking) + mood.thinking * 0.3, mood.listening * 0.14 + mood.speaking * Math.sin(t * 1.3) * 0.05);
  gaze.position.x += mood.thinking * 2;
  gaze.position.y += mood.thinking * 1.2;
  aside += (((stats.state === 'idle' ? 0 : face(feeling).away) ?? 0) - aside) * ease;
  gaze.position.x += aside * 3;
  bone('head').rotation.y += aside * 0.3;
  bone('leftLowerArm').rotation.y = -mood.speaking * (0.5 + Math.sin(t * 2.3) * 0.12);
  bone('rightLowerArm').rotation.y = mood.speaking * (0.5 + Math.sin(t * 2.3 + 1.4) * 0.12);

  if (stats.state !== 'idle' || body.name || !$('bar').hidden || calm.matches) idleAt = t + 20 + Math.random() * 25;
  else if (t > idleAt) move(idleMove(new Date().getHours()));
  body.update(t, dt);
  fiving();
  travel(dt);

  const mouth = vrm.expressionManager;
  lips += (loudness() - lips) * (1 - Math.exp(-dt * 28));
  stats.lips = lips;
  // ponytail: loudness opens the mouth and a slow wave varies its shape; real vowels need phoneme timing.
  const shape = 0.5 + 0.5 * Math.sin(t * 7.3);
  mouth?.setValue('aa', lips * (0.45 + 0.4 * shape));
  mouth?.setValue('oh', lips * 0.35 * (1 - shape));
  mouth?.setValue('ih', lips * 0.2 * shape);
  // full while she says it or moves, and half while she waits for what you say to it
  const strength = body.name ? 1 : { speaking: 1, listening: 0.5, thinking: 0.3 }[stats.state] ?? 0;
  let look = feeling === 'wink' && t > felt + 1.6 ? 'happy' : feeling; // nobody winks for a whole sentence
  if (stats.state === 'idle' && body.name) look = MOVES[body.name].face ?? look;
  const [nods, over, beat] = living(look, t);
  lively += (strength - lively) * ease;
  for (const [axis, deg] of [['x', -down * nods], ['z', over]]) hold[axis] += (deg * strength - hold[axis]) * (1 - Math.exp(-dt * 14));
  bone('head').rotateX((hold.x * Math.PI) / 180);
  bone('head').rotateZ((hold.z * Math.PI) / 180);
  const closed = mime.update(look, strength, Math.min(1, lips * 2), dt, beat * lively);
  stats.face = look;
  stats.doing = body.name;

  if (t > blinkAt + 0.16) blinkAt = t + 1.5 + Math.random() * 4;
  mouth?.setValue('blink', (t > blinkAt ? Math.sin(((t - blinkAt) / 0.16) * Math.PI) : 0) * (1 - closed));
}

// ---- a high five: she holds up her hand and you slap it with the mouse ----------------------------

let hand = 0; // since when she holds it up
function five() {
  body.play('high five', clock);
  hand = clock;
  if (stats.state === 'idle') say(any(['High five!', 'Up here! High five!', 'Come on, slap my hand!']));
}
const palm = new THREE.Vector3();
function fiving() {
  if (!hand) return;
  if (body.name !== 'high five') {
    const waited = clock - hand > 7;
    hand = 0;
    if (!waited) return; // something else came up
    feel('pout');
    body.play('sulk', clock);
    if (stats.state === 'idle') say(any(['Wow. Left hanging. By my own best friend.', 'Hello? My hand is right here!', 'Fine. I\'ll high five myself.']), 'pout');
    return;
  }
  if (clock - hand < 0.45) return;
  // the middle of her palm, a little past the wrist, as a place in the window
  bone('rightHand'); vrm.humanoid.getRawBoneNode('rightMiddleProximal')?.getWorldPosition(palm) ?? vrm.humanoid.getRawBoneNode('rightHand').getWorldPosition(palm);
  palm.project(camera);
  const x = ((palm.x + 1) / 2) * innerWidth, y = ((1 - palm.y) / 2) * innerHeight;
  stats.palm = [x, y];
  if (Math.hypot(cursor.x - x, cursor.y - y) > 20 + 26 * small) return;
  hand = 0;
  clapSound();
  feel('laughing');
  body.play('slap', clock);
  if (stats.state === 'idle') say(any(['Yeah! Nailed it!', 'Woo! That\'s how we do it!', 'Ow! Nice one!', 'Best team ever!']), 'laughing');
}
/** A short line of her own, without asking her brain. */
function say(text, mien = 'excited') {
  feel(mien);
  show(text, 3500);
  const mine = turn, [pitch, rate] = face(mien).voice;
  call('speak', { text, pitch, rate }).then(async (bytes) => { if (mine === turn && stats.state === 'idle') { await play(bytes, mine); if (mine === turn) rest(); } }).catch(console.error);
}
const any = (list) => list[Math.floor(Math.random() * list.length)];
function clapSound() {
  const n = ctx.sampleRate * 0.09, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), src = ctx.createBufferSource(), gain = ctx.createGain();
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.12));
  gain.gain.value = 0.35;
  src.buffer = b;
  src.connect(gain).connect(ctx.destination);
  ctx.resume().then(() => src.start());
}

// ---- walking and leaping over the screen: the window moves with her steps --------------------------

const px = () => (innerHeight / (height * 1.35)) * small * devicePixelRatio; // screen pixels for one unit of the scene
/** How far below the top of her window a height in the scene is, in screen pixels. */
const below = (y) => innerHeight * devicePixelRatio - (y + (height * 0.03) / small) * px();

/** Walks until the window's left edge is at x; then() runs when she is there, not if something else came up. */
function walkTo(x, then) {
  if (!win || !spot) return;
  measure().then(() => {
    const [from, until] = free ? [room.x, room.x + room.width - room.wide] : ends(edge);
    const to = Math.min(until, Math.max(from, x));
    if (Math.abs(to - spot.x) < 30) return void then?.();
    trip = { x: to, then };
    body.play('walk', clock, Math.sign(to - spot.x));
  }).catch(console.error);
}
/** The place next to the mouse, on the side she is on already. */
function besideMouse() {
  const wide = innerWidth * devicePixelRatio, mouse = spot ? spot.x + cursor.x * devicePixelRatio : 0;
  return mouse - wide / 2 + Math.sign((spot?.x ?? 0) + wide / 2 - mouse || 1) * wide * 0.5;
}
function stroll() {
  if (!spot) return;
  const home = spot.x, far = (260 + Math.random() * 420) * devicePixelRatio;
  const way = room && home - room.x < far ? 1 : room && room.x + room.width - room.wide - home < far ? -1 : Math.random() < 0.5 ? 1 : -1;
  walkTo(home + way * far, () => { body.play(Math.random() < 0.5 ? 'jump' : 'wave', clock); setTimeout(() => stats.state === 'idle' && !press && walkTo(home), 2600); });
}
function travel(dt) {
  if (!spot) return;
  if (trip) {
    const left = trip.x - spot.x, step = PACE * body.tall * px() * body.walking * dt;
    spot.x += Math.sign(left) * Math.min(Math.abs(left), step);
    if (Math.abs(left) <= step + 1) {
      const { then } = trip;
      trip = null;
      body.stop();
      then?.();
    }
  }
  if (!free && edge && !dragging) ride(dt);
  const to = `${Math.round(spot.x)},${Math.round(Math.max((room?.y ?? -1e9) - (free ? 0 : innerHeight), spot.y - body.hop(clock) * body.tall * px()))}`;
  if (to === placed || sending) return; // one at a time, or an older place could arrive last
  placed = to;
  sending = true;
  const [x, y] = to.split(',').map(Number);
  win.setPosition(new tauri.dpi.PhysicalPosition(x, y)).catch(console.error).finally(() => { sending = false; });
}

/** Bigger or smaller, by the wheel over her. Above her full size her window has to grow as well. */
const BASE = { width: 430, height: 720 };
let extent = { ...BASE }, growing = false; // the size her window was given last
async function resize(to) {
  own = Math.min(1.45, Math.max(0.3, to));
  localStorage.setItem('size', String(own));
  if (free) { small = Math.min(1, own); fit(); }
  if (!win || !spot || growing) return;
  growing = true;
  try {
    for (;;) { // the wheel may have turned on meanwhile
      const k = Math.max(1, own), want = { width: Math.round(BASE.width * k), height: Math.round(BASE.height * k) };
      if (want.width === extent.width) break;
      await win.setSize(new tauri.dpi.LogicalSize(want.width, want.height));
      spot.x -= ((want.width - extent.width) * devicePixelRatio) / 2; // from the middle
      if (free) spot.y -= (want.height - extent.height) * devicePixelRatio; // and from her feet
      extent = want;
    }
    await measure();
  } finally { growing = false; }
}
renderer.domElement.addEventListener('wheel', (e) => { e.preventDefault(); resize(own * Math.exp(-e.deltaY * 0.0009)).catch(console.error); }, { passive: false });

// ---- sitting on the window you use, or on the taskbar when that has no room above it ---------------

let free = localStorage.getItem('free') === 'yes'; // you put her somewhere yourself: she stays and stands there
let edge = null, on = null; // what she sits on, and the window that is, if any
let leap = null; // from one edge to another
let wanted = 0; // since when another window has been in front
/** The places of her window's left side at which she is on the edge. */
const ends = ({ left, right }) => { const w = innerWidth * devicePixelRatio; return [left - w * 0.28, Math.max(left - w * 0.28, right - w * 0.72)]; };
function ride(dt) {
  const aim = (leap ? leap.to.small : edge.small) * Math.min(1, own);
  if (Math.abs(aim - small) > 0.002) {
    small += (aim - small) * (1 - Math.exp(-dt * 7));
    fit();
  }
  let y = edge.y;
  if (leap) {
    const k = Math.min(1, Math.max(0, (clock - leap.at - 0.35) / 0.5));
    y = leap.y + (leap.to.y - leap.y) * k - 4 * k * (1 - k) * 90 * devicePixelRatio;
    spot.x = leap.x + (leap.toX - leap.x) * k;
    if (k === 1) { edge = leap.to; leap = null; }
  }
  spot.y = y - below(body.line);
  document.documentElement.style.setProperty('--drop', `${Math.max(0, Math.min(150, ((room?.y ?? 0) - spot.y) / devicePixelRatio))}px`);
}
function jumpTo(next) {
  const [from, until] = ends(next);
  trip = null;
  leap = { x: spot.x, y: edge.y, to: next, toX: Math.min(until, Math.max(from, spot.x)), at: clock };
  body.play('jump', clock);
}
/** Looks where the windows are, several times a second. */
async function follow() {
  if (!body || free || dragging || leap) return;
  const front = await call('window_in_front'), now = clock;
  await measure();
  const need = (height * 1.02 - body.seatLine) * (innerHeight / (height * 1.35)) * Math.min(1, own) * devicePixelRatio; // from her seat to the top of her head
  if (front && front.id !== on) {
    wanted ||= now;
    if (!edge || now - wanted > 1.5) { on = front.id; wanted = 0; } // not for a window that only flashes up
  } else wanted = 0;
  const next = ledge(on === null ? null : await call('window_place', { id: on }), room, need);
  if (free || dragging || leap) return;
  if (!edge) {
    edge = next;
    small = next.small * Math.min(1, own);
    fit();
    const [from, until] = ends(next);
    spot.x = Math.min(until, Math.max(from, spot.x));
    body.sit(true);
  } else if (edge.window && next.window && edge.id === on) { // it moved and takes her along
    spot.x += next.left - edge.left;
    if (trip) trip.x += next.left - edge.left;
    const [from, until] = ends(next);
    spot.x = Math.min(until, Math.max(from, spot.x));
    edge = next;
  } else if (next.window || edge.window) {
    if (stats.state === 'idle' || stats.state === 'listening') jumpTo(next); // not in the middle of a sentence
  } else edge = next;
  edge.id ??= on;
  if (leap) leap.to.id = on;
}
function sit() {
  free = false;
  localStorage.setItem('free', 'no');
  if (spot && body) { edge ??= { y: spot.y + below(0), left: -1e5, right: 1e5, small, window: true }; body.sit(true); }
}
function stand() {
  free = true;
  localStorage.setItem('free', 'yes');
  edge = leap = on = null;
  small = Math.min(1, own);
  fit();
  document.documentElement.style.setProperty('--drop', '0px');
  body?.sit(false);
}
/** You let go of her: near the top of a window or the taskbar she sits down there, elsewhere she stands. */
async function dropped() {
  await measure();
  const near = (y) => Math.abs(spot.y + below(0.45 * body.tall) - y) < 110 * devicePixelRatio;
  const place = on === null ? null : await call('window_place', { id: on });
  if ((place && !place.full && near(place.top)) || near(room.y + room.height)) { sit(); edge = null; } else stand();
}

// Clicks go through the window except on the character itself. Reading back the one pixel
// under the mouse is exact (hair and skirt included) and far cheaper than a raycast on a skinned mesh.
const pixel = new Uint8Array(4);
let passing = null;
function hitTest() {
  const inside = cursor.x >= 0 && cursor.y >= 0 && cursor.x < innerWidth && cursor.y < innerHeight;
  if (inside) {
    const k = renderer.domElement.width / innerWidth;
    gl.readPixels(Math.floor(cursor.x * k), Math.floor((innerHeight - cursor.y) * k), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  }
  const ui = inside && document.elementFromPoint(cursor.x, cursor.y)?.closest('#bubble,#bar,#setup,#ask');
  stats.solid = inside && (pixel[3] > 20 || !!ui);
  if (win && passing !== !stats.solid) {
    passing = !stats.solid;
    win.setIgnoreCursorEvents(passing).catch(console.error);
  }
}

const timer = new THREE.Timer();
let due = 0, frames = 0, since = performance.now(), spent = 0;
renderer.setAnimationLoop((now) => {
  if (now < due) return;
  due = Math.max(due + 1000 / FPS, now); // keeps the average at FPS on any refresh rate
  const start = performance.now();
  timer.update(now);
  const dt = Math.min(timer.getDelta(), 0.1);
  if (vrm) {
    pose(timer.getElapsed(), dt);
    vrm.update(dt);
    mime.apply();
  }
  renderer.render(scene, camera);
  hitTest();
  spent += performance.now() - start;
  frames += 1;
  if (now - since >= 1000) {
    stats.fps = (frames * 1000) / (now - since);
    stats.drawMs = spent / frames;
    frames = 0; spent = 0; since = now;
  }
});

if (win) {
  const { availableMonitors, primaryMonitor, cursorPosition } = tauri.window;
  const area = (m) => ({ ...pick(m.workArea.position), ...m.workArea.size });
  const pick = ({ x, y }) => ({ x, y });
  let at = { x: 0, y: 0 };
  let saving = 0;
  measure = async () => {
    const size = await win.outerSize(), all = (await availableMonitors()).map(area), mid = spot.x + size.width / 2;
    room = { ...(all.find((m) => mid >= m.x && mid < m.x + m.width && spot.y + size.height / 2 >= m.y && spot.y < m.y + m.height) ?? all[0]), wide: size.width };
  };
  await win.onMoved(({ payload }) => {
    at = pick(payload);
    if (!dragging) return; // her own steps
    spot = { ...at };
    placed = `${at.x},${at.y}`;
    clearTimeout(saving);
    saving = setTimeout(() => localStorage.setItem('at', JSON.stringify(at)), 300);
  });
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('at')); } catch { /* damaged: use the corner */ }
  const screens = await availableMonitors();
  const first = place(saved, await win.outerSize(), screens.map(area), area((await primaryMonitor()) ?? screens[0]));
  await win.setPosition(new tauri.dpi.PhysicalPosition(first.x, first.y));
  at = pick(await win.innerPosition());
  spot = { ...at };
  placed = `${at.x},${at.y}`;
  await win.show();
  setTimeout(() => stats.state === 'idle' && move('wave'), 1500);

  // A window that lets clicks through gets no mouse events, so ask Windows where the mouse is.
  (async function track() {
    try {
      const p = await cursorPosition();
      cursor.x = (p.x - at.x) / devicePixelRatio;
      cursor.y = (p.y - at.y) / devicePixelRatio;
    } catch (e) { console.error(e); }
    setTimeout(track, 40);
  })();
} else {
  addEventListener('pointermove', (e) => { cursor.x = e.clientX; cursor.y = e.clientY; });
}
addEventListener('contextmenu', (e) => e.preventDefault());

// ---- conversation ----------------------------------------------------------------------------

// A press that moves drags her; one that doesn't opens the chat.
renderer.domElement.addEventListener('pointerdown', (e) => { if (e.button === 0) press = { x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', (e) => {
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) {
    press = null;
    trip = null;
    leap = null;
    body?.stop();
    dragging = true;
    win?.startDragging();
  }
});
addEventListener('pointermove', (e) => { if (!e.buttons) letGo(); });
function letGo() {
  if (!dragging) return;
  dragging = false;
  dropped().catch(console.error);
}
addEventListener('pointerup', (e) => {
  letGo();
  if (press && e.target === renderer.domElement) $('bar').hidden && $('setup').hidden ? openBar() : closeAll();
  press = null;
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });

function openBar() {
  $('setup').hidden = true;
  $('bar').hidden = false;
  $('say').focus();
  call('wake').catch(console.error); // her brain gets ready while you find your words
}
// The red microphone button is the sign that she is listening, so a call ends when it goes.
function closeAll() {
  hangUp();
  $('bar').hidden = $('setup').hidden = true;
}

let hiding = 0;
function show(text, forMs = 0) {
  clearTimeout(hiding);
  $('bubble').textContent = text;
  $('bubble').hidden = !text;
  $('bubble').scrollTop = $('bubble').scrollHeight;
  if (forMs) hiding = setTimeout(() => { $('bubble').hidden = true; }, forMs);
}

const ctx = new AudioContext();
const out = ctx.createAnalyser();
out.fftSize = 1024;
out.connect(ctx.destination);
const echo = ctx.createDelay(0.05); // the cyber sheen on her voice
echo.delayTime.value = 0.011;
const sheen = ctx.createGain();
sheen.gain.value = 0;
echo.connect(sheen).connect(out);
let size = 1;
const wave = new Float32Array(out.fftSize);
let playing = null;
function rms(node) {
  node.getFloatTimeDomainData(wave);
  return Math.sqrt(wave.reduce((a, v) => a + v * v, 0) / wave.length);
}
function loudness() { return playing ? Math.min(1, Math.max(0, rms(out) - 0.015) * 6) : 0; }

let turn = 0; // a new question makes everything of the old one stop
const history = [];
let current = null; // the exchange under way: { text, reply }, the reply with its tag
let saying = ''; // her latest reply
function remember() {
  if (current?.reply) {
    const { text, reply, looked } = current;
    history.push({ role: 'user', text: text || '(something spoken)' }, { role: 'model', text: reply });
    if (text && !staged(text)) keep(text, reply, looked);
  }
  current = null;
}
let writing = Promise.resolve(); // one after the other, so the files keep their order
function keep(text, whole, looked) {
  const { feel, reply, notes } = splitHeard(whole);
  for (const e of entries(new Date(), { text, feel, said: reply, notes, looked })) writing = writing.then(() => call('memory_add', e)).catch(console.error);
}
function hush() {
  remember(); // cut short or not, it was said
  turn += 1;
  answerAsk?.(false);
  playing?.stop();
  playing = null;
  trip = null;
  body?.stop();
  return turn;
}

async function play(bytes, mine) {
  const buffer = await ctx.decodeAudioData(bytes);
  if (mine !== turn) return;
  await ctx.resume();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = size;
  src.connect(out);
  src.connect(echo);
  playing = src;
  unanswered = null;
  stats.state = 'speaking';
  if (calling) listen();
  await new Promise((done) => { src.onended = done; src.start(); });
  if (playing === src) playing = null;
}

/** A stage direction of ours, not something the user said. */
const staged = (text) => text.startsWith('(The user ');
const memories = () => call('memory').then(parse).catch((e) => { console.error(e); return []; });

/** One exchange: `text`, or `audio` (base64 WAV) for a brain that hears; `over` is what she was saying when you cut in. */
async function ask(text, audio = null, over = '', picture = false) {
  ears?.cancel();
  if (!staged(text)) workSince = Date.now(); // talking to her is a break too
  const mine = hush();
  current = { text, reply: '' };
  stats.state = 'thinking';
  show('…');
  if (calling) listen();
  let queue = Promise.resolve(), silent = false, said = text, next = '', seen = null, searched = false;
  const speak = (sentence) => {
    const line = speakable(sentence), [pitch, rate] = face(feeling).voice;
    if (!/[\p{L}\p{N}]/u.test(line)) return;
    const made = call('speak', { text: line, pitch, rate }).catch((e) => { console.error(e); silent = true; });
    queue = queue.then(async () => {
      const bytes = await made;
      if (mine !== turn) return;
      move(next);
      next = '';
      if (bytes) await play(bytes, mine).catch(console.error);
    });
  };
  /** Her whole answer to this, spoken as it comes. */
  const think = async (lines, known, text, audio, { looked = false, look = false } = {}) => {
    let full = '', spoken = '', moved = false;
    const channel = new tauri.core.Channel();
    const grow = (more) => {
      if (mine !== turn) return;
      full += more;
      const { heard, face: mien, move: act, recall, look: peek, reply } = splitHeard(full);
      if (heard && !said) heardYou(said = heard);
      if (heard || reply || recall || peek) unanswered = null; // she has it all; a sound now is no second half
      if (recall || peek || !reply) return;
      current = { text: said, reply: full, looked };
      saying = reply;
      feel(mien);
      show(reply);
      if (!moved) next = act; // with her first words
      moved = true;
      const { sentences, rest } = takeSentences(reply.slice(spoken.length));
      if (sentences.length) spoken = reply.slice(0, reply.length - rest.length);
      sentences.forEach(speak);
    };
    channel.onmessage = grow;
    // The whole reply comes back too: the last pieces on the channel can arrive after it.
    const answered = await call('chat', { ask: { history: lines, memory: known, text, audio, look, around: staged(said) ? '' : around(seen) }, onText: channel });
    channel.onmessage = () => {};
    if (mine !== turn) return null;
    const whole = answered.text;
    searched ||= answered.searched;
    grow(whole.slice(full.length));
    const answer = splitHeard(whole);
    if (!answer.recall && !answer.look) speak(answer.reply.slice(spoken.length));
    return { ...answer, whole };
  };
  try {
    seen = await call('window_in_front').catch(() => null);
    const all = await memories(), known = brief(all, new Date()), lines = history.slice(-12);
    if (mine !== turn) return;
    let answer = await think(lines, known, text, audio, { look: picture }), sources = [];
    if (!answer) return;
    if (answer.recall) {
      show('Hmm, let me remember…');
      const found = search(all, answer.recall);
      lines.push({ role: 'user', text: said || '(something spoken)' }, { role: 'model', text: answer.whole });
      answer = await think(lines, known, recalled(found, answer.recall, new Date()), null, { looked: true });
      if (!answer) return;
      sources = [...new Set(answer.from)].map((n) => found[n - 1]).filter(Boolean).slice(0, 2);
      if (!answer.reply) throw new Error('Hm, I had it a second ago. Ask me again?');
    }
    if (answer.look && !picture) {
      show('Let me see…');
      lines.push({ role: 'user', text: said || '(something spoken)' }, { role: 'model', text: answer.whole });
      picture = true;
      answer = await think(lines, known, `(This is the window in front now. Answer what they said: "${said}")`, null, { look: true });
      if (!answer) return;
    }
    const { reply } = answer;
    if (!reply) return nothing(); // a recording without words
    if (audio) quiet = 0;
    if (isEcho(said, over)) canInterrupt = false;
    remember();
    stats.last = { heard: said, reply, sources: sources.map(cite) };
    const shown = [reply, ...stats.last.sources].join('\n');
    show(shown);
    // Only what you asked for yourself, never for her own remarks.
    const done = staged(text) ? '' : await doAll(answer.todo, seen, picture || searched);
    if (done) { speak(done); show(done); }
    await queue;
    if (mine !== turn) return;
    if (calling && answer.todo.some(({ verb }) => ['play', 'resume', 'youtube'].includes(verb))) hangUp(); // she would hear the music as you
    show(done ? done : silent ? `${shown} (My voice needs the internet, so I'm typing!)` : shown, sources.length ? 12000 : 5000);
  } catch (e) {
    if (mine !== turn) return;
    stats.error = String(e);
    current = null;
    hangUp();
    show(e.message ?? String(e), 12000);
  }
  if (mine === turn) rest();
}
window.miku.ask = ask;

let answerAsk = null;
/** Asks you before she changes something. Only your click counts, and no click is a no. */
function permit(question, detail = '') {
  answerAsk?.(false);
  $('ask').hidden = false;
  $('question').textContent = question;
  $('detail').textContent = detail;
  return new Promise((done) => {
    const late = setTimeout(() => answerAsk?.(false), 45000);
    answerAsk = (yes) => { clearTimeout(late); answerAsk = null; $('ask').hidden = true; done(yes); };
  });
}
$('yes').addEventListener('click', () => answerAsk?.(true));
$('no').addEventListener('click', () => answerAsk?.(false));

/** What is asked before a deed; nothing for the harmless ones. `wary`: her words may come from a web page or a picture. */
function question(verb, about, app, wary) {
  const where = app || 'that window';
  if (verb === 'type') return [`May I type this into ${where}?`, about.replaceAll('\\n', '\n')];
  if (verb === 'press') return [`May I press “${about}” in ${where}?`, ''];
  if (verb === 'keys') return [`May I use “${about}” in ${where}?`, ''];
  const words = { website: 'open the website', open: 'open', file: 'open your file', search: 'search for', youtube: 'search YouTube for', play: 'play' };
  return wary ? [`May I ${words[verb] ?? verb} ${about}?`.replace(' ?', '?'), ''] : null;
}
/** Does what she promised, one after the other. Returns what there is to say about it: a problem, or the song that plays. */
async function doAll(todo, front, wary) {
  let said = '', at = front;
  const mine = turn;
  for (const { verb, about } of todo.slice(0, 6)) {
    try {
      const ask = question(verb, about, at?.app, wary);
      if (ask && !(await permit(...ask))) return 'Okay, I left it alone.';
      if (mine !== turn) return said;
      const song = await call('act', { verb, about, window: at?.id ?? null });
      if (song) said = `Now playing: ${song}`;
      if (['open', 'file', 'website'].includes(verb) && todo.length > 1) { // what comes next is meant for the new window
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 400));
          const now = await call('window_in_front');
          if (now && now.id !== at?.id) { at = now; break; }
        }
        await new Promise((r) => setTimeout(r, 900));
      }
    } catch (e) { return String(e); }
  }
  return said;
}

/** What she understood, so you can see when her ears got it wrong. */
function heardYou(words) {
  stats.heard = words;
  $('say').placeholder = `I heard: ${words}`;
}

// ---- understanding speech on this PC, for brains that only read --------------------------------

let worker = null, resting = 0, asked = 0;
function transcribe(samples, progress) {
  clearTimeout(resting);
  worker ??= new Worker(new URL('./ears.js', import.meta.url), { type: 'module' });
  const id = ++asked;
  return new Promise((resolve, reject) => {
    const done = (f, v) => {
      worker?.removeEventListener('message', hear);
      clearTimeout(resting);
      resting = setTimeout(() => { worker?.terminate(); worker = null; }, 90000); // it holds a lot of memory
      f(v);
    };
    const hear = ({ data }) => {
      if (data.id !== id) return;
      if (data.percent !== undefined) progress(data.percent);
      else if (data.error) done(reject, new Error(data.error));
      else done(resolve, data.text);
    };
    worker.addEventListener('message', hear);
    worker.addEventListener('error', (e) => { worker = null; done(reject, new Error(e.message)); }, { once: true });
    worker.postMessage({ id, samples }, [samples.buffer]);
  });
}

// ---- a call: you talk, she answers, and she listens again until you hang up ---------------------

const QUIET = '(The user has gone quiet. Say one short line to draw them out again, about what you were discussing and in keeping with how they last felt.)';
const HEARS = ['antigravity', 'gemini']; // these get your voice itself, with the feeling in it
let calling = false;
let line = null; // the open microphone
let ears = null; // the recording under way
let quiet = 0; // how often in a row nothing came
let unanswered = null; // the sound of what you said, until she starts to answer it
let canInterrupt = true; // until she turns out to hear herself

async function talk() {
  if (calling) return hangUp();
  ears?.cancel();
  hush();
  calling = true;
  call('others_quiet', { yes: true }).catch(console.error); // or she takes your music for you
  quiet = 0;
  openBar();
  $('mic').classList.add('on');
  $('mic').setAttribute('aria-pressed', 'true');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { hangUp(); return show('I can’t hear you: Windows or this app is blocking the microphone.', 8000); }
  if (!calling || line) return stream.getTracks().forEach((t) => t.stop()); // hung up meanwhile
  await ctx.resume();
  const mic = ctx.createMediaStreamSource(stream);
  const meter = ctx.createAnalyser();
  meter.fftSize = 1024;
  mic.connect(meter);
  line = { stream, mic, meter };
  show('I’m listening…');
  rest();
  // Get Whisper ready while you say your first words.
  if (!HEARS.includes(stats.brain)) transcribe(new Float32Array(16000), (percent) => calling && show(`Learning to listen… ${percent}% (only this once)`)).catch(console.error);
}

function hangUp() {
  if (!calling) return;
  calling = false;
  call('others_quiet', { yes: false }).catch(console.error);
  unanswered = null;
  ears?.cancel();
  hush();
  line?.mic.disconnect();
  line?.stream.getTracks().forEach((t) => t.stop());
  line = null;
  stats.state = 'idle';
  show('');
  $('mic').classList.remove('on');
  $('mic').setAttribute('aria-pressed', 'false');
  $('say').placeholder = 'Say something…';
}

/** After her turn: yours in a call, nobody's otherwise. */
function rest() {
  stats.state = calling ? 'listening' : 'idle';
  if (calling) listen();
}

// Goes on while she thinks: if you were only catching your breath, both halves become one question.
// And while she speaks, so you can talk over her. What came before your words is cut off.
function listen() {
  if (!line || ears) return;
  const chunks = [];
  const rec = new MediaRecorder(line.stream);
  rec.ondataavailable = (e) => chunks.push(e.data);
  let began = performance.now();
  rec.onstart = () => { began = performance.now(); };
  const hear = turnTaker(began);
  let over = ''; // what she was saying when you cut in
  let before = null; // the first half of what you are saying
  const end = (then) => {
    clearInterval(watch);
    ears = null;
    rec.onstop = then ?? null;
    rec.stop();
  };
  const watch = setInterval(() => {
    const now = performance.now(), hers = stats.state === 'speaking';
    const { event, from } = hear(hers && !canInterrupt ? 0 : rms(line.meter), now, hers);
    if (event === 'start' && (hers || (unanswered && stats.state === 'thinking'))) {
      if (hers) over = saying; else before = unanswered;
      hush();
      stats.state = 'listening';
    } else if (event === 'done') {
      stats.wait = (now - began) / 1000;
      end(() => understand(chunks, (now - from) / 1000 + 0.8, over, before));
      stats.state = 'thinking';
      show('…');
    } else if (event === 'quiet' && stats.state === 'listening') {
      end();
      nothing(QUIET);
    }
  }, 80);
  ears = { cancel: () => end() };
  rec.start();
}

/** Nothing was said. She pokes you about it twice, then hangs up so the microphone isn't left on. */
function nothing(poke) {
  unanswered = null;
  quiet += 1;
  if (quiet > 2) { hangUp(); return show('Fine, ignore me! Press the microphone when you miss me.', 8000); }
  if (poke) return ask(poke);
  show('');
  rest();
}

/** `length`: how many seconds at the end are yours. Counted from the end, because a busy PC loses bits of a long recording. */
async function understand(chunks, length, over, before) {
  const mine = turn;
  try {
    const raw = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer());
    const from = Math.max(0, raw.duration - length);
    stats.recorded = raw.duration;
    const small = new OfflineAudioContext(1, Math.ceil((raw.duration - from) * 16000), 16000);
    const src = small.createBufferSource();
    src.buffer = raw;
    src.connect(small.destination);
    src.start(0, from);
    let samples = (await small.startRendering()).getChannelData(0);
    if (mine !== turn) return;
    if (before) {
      const both = new Float32Array(before.length + samples.length);
      both.set(before);
      both.set(samples, before.length);
      samples = both;
    }
    unanswered = samples.slice();
    if (HEARS.includes(stats.brain)) {
      const bytes = wav(samples, 16000);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return ask('', btoa(bin), over);
    }
    const heard = spokenWords(await transcribe(samples, () => {}));
    if (mine !== turn) return;
    if (heard) heardYou(heard);
    if (isEcho(heard, over)) { canInterrupt = false; return rest(); }
    if (!heard) return nothing();
    quiet = 0;
    ask(heard);
  } catch (e) {
    if (mine !== turn) return;
    console.error(e);
    stats.error = String(e);
    hangUp();
    show('I couldn’t get my ears working. I need the internet once to learn to listen.', 8000);
  }
}

// ---- getting your attention when you have worked for too long ------------------------------------

let workSince = Date.now(), looked = Date.now();
/** Rust tells how long the keyboard and mouse have been still, and whether you are in something full-screen. */
const day = diary();
let spoke = Date.now(); // when she last said something
async function watchWork() {
  const front = await call('window_in_front');
  day.note(front, Date.now());
  const now = Date.now(), slept = now - looked > 120000;
  looked = now;
  const [still, busy] = await call('activity');
  if (slept || still > 180) workSince = now; // three minutes away is a break
  if (stats.state !== 'idle') spoke = now;
  if (busy || still > 60 || stats.state !== 'idle' || !$('bar').hidden || !$('setup').hidden) return; // not now, try again soon
  const { nudge: minutes = 0, remarks = 0, watch } = config?.settings ?? {};
  if (!minutes || now - workSince < minutes * 60000) {
    const about = remarks && watch !== 'nothing' && now - spoke > remarks * 60000 ? day.remark(now, watch === 'screen') : '';
    if (about) ask(about, null, '', watch === 'screen');
    return;
  }
  workSince = now - minutes * 30000; // still at it? Again after half the time
  nudge(minutes);
}
function nudge(minutes) {
  const home = spot?.x, hour = new Date().getHours(), late = hour >= 23 || hour < 5;
  const arrive = () => {
    body.play('victory jump', clock);
    setTimeout(async () => {
      if (stats.state !== 'idle') return;
      await ask(`(The user has been at the computer for about ${minutes} minutes without a break${late ? ' and it is late at night' : ''}. You just walked over to their mouse and jumped up and down to be noticed. Get their attention in one or two short cheeky sentences about exactly that, and talk them into ${late ? 'going to bed soon' : 'a short break, some water or a stretch'}. Use a move.)`);
      setTimeout(() => { if (stats.state === 'idle' && $('bar').hidden && home !== undefined) walkTo(home); }, 8000);
    }, 2600);
  };
  if (spot) walkTo(besideMouse(), arrive); else arrive();
}
window.miku.nudge = nudge;

// ---- controls ---------------------------------------------------------------------------------

let config = null;
async function refresh() {
  config = await call('status');
  stats.brain = config.settings.brain;
  size = Math.min(2, Math.max(0.5, config.size));
  sheen.gain.value = Math.min(1, Math.max(0, config.sheen));
}
async function settings() {
  hangUp();
  await refresh();
  $('bar').hidden = true;
  $('setup').hidden = false;
  $('problem').textContent = '';
  const s = config.settings;
  $('brain').value = s.brain;
  $('ourl').value = s.other_url;
  $('omodel').value = s.other_model;
  $('lmodel').value = s.local_model;
  $('nudge').value = String(s.nudge);
  $('watch').value = s.watch;
  $('savage').checked = s.savage;
  $('remarks').value = String(s.remarks);
  $('gkey').value = $('okey').value = '';
  $('gkey').placeholder = config.gemini_key ? 'Saved. Paste a new one to replace it' : 'Paste your key';
  $('okey').placeholder = config.other_key ? 'Saved. Paste a new one to replace it' : 'Paste your key';
  panel();
  $('brain').focus();
}
function panel() {
  for (const d of document.querySelectorAll('[data-for]')) d.hidden = d.dataset.for !== $('brain').value;
  $('problem').textContent = '';
  if ($('brain').value === 'antigravity') antigravity();
}
async function antigravity() {
  $('agy').textContent = 'Looking for Antigravity…';
  const [installed, signedIn] = await call('antigravity_status');
  $('agy').textContent = !installed ? 'Its command-line tool isn’t installed yet.' : signedIn ? 'Installed and signed in. Ready!' : 'Installed, but not signed in yet.';
  $('agysetup').hidden = signedIn;
}
addEventListener('focus', () => { if (!$('setup').hidden && $('brain').value === 'antigravity') antigravity(); });
$('brain').addEventListener('change', panel);
$('agysetup').addEventListener('click', () => call('antigravity_set_up'));
$('memory').addEventListener('click', () => call('open_memory'));
$('getkey').addEventListener('click', () => call('open_key_page'));
$('bar').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('say').value.trim();
  $('say').value = '';
  quiet = 0;
  if (text) ask(text);
});
$('mic').addEventListener('click', talk);
$('gear').addEventListener('click', settings);
$('close').addEventListener('click', closeAll);
$('setup').addEventListener('submit', async (e) => {
  e.preventDefault();
  const brain = $('brain').value;
  const field = { gemini: 'gkey', other: 'okey' }[brain];
  const key = (field && $(field).value.trim()) || null;
  if (brain === 'gemini' && !key && !config.gemini_key) return void ($('problem').textContent = 'Paste a key first.');
  $('problem').textContent = 'Checking…';
  try {
    await call('save', { settings: { ...config.settings, nudge: +$('nudge').value, watch: $('watch').value, savage: $('savage').checked, remarks: +$('remarks').value, brain, other_url: $('ourl').value.trim(), other_model: $('omodel').value.trim(), local_model: $('lmodel').value.trim() || config.settings.local_model }, key });
    await refresh();
    openBar();
    show('Yay, my new brain is in!', 4000);
  } catch (err) { $('problem').textContent = String(err); }
});
if (win) {
  await tauri.event.listen('menu', ({ payload }) => (payload.startsWith('move:') ? move(payload.slice(5)) : ({ chat: openBar, talk, settings })[payload]?.()));
  await refresh();
  call('others_quiet', { yes: false }).catch(console.error); // should she have crashed during a call
  setInterval(() => watchWork().catch(console.error), 20000);
  resize(own).catch(console.error);
  (async function sitting() {
    await follow().catch(console.error);
    setTimeout(sitting, edge?.window ? 60 : 300);
  })();
}

loadAvatar().catch((e) => { stats.error = String(e); console.error(e); });
