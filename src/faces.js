// Her faces. Models made in VRoid Studio, like most VRMs, have separate shapes for brows, eyes and mouth
// (Fcl_...), which allow far more than the five standard expressions. Other models get the nearest of those.

// name: { like: [standard expression, strength], voice: [pitch, rate], eyes and mouth: shapes, above 1 to read at her size,
// away: how far she looks aside }
export const FACES = {
  happy: { like: ['happy', 0.6], voice: [12, 6], eyes: { BRW_Fun: 1, EYE_Fun: 0.8 }, mouth: { MTH_Fun: 1.3, MTH_Large: 0.5 } },
  excited: { like: ['happy', 0.9], voice: [22, 12], eyes: { BRW_Joy: 1, EYE_Spread: 0.6 }, mouth: { MTH_Joy: 1, MTH_Large: 0.5 } },
  laughing: { like: ['happy', 1], voice: [18, 10], eyes: { BRW_Joy: 1, EYE_Joy: 1 }, mouth: { MTH_Joy: 1.1, MTH_Large: 0.7, HA_Fung1_Up: 1 } },
  grin: { like: ['happy', 0.7], voice: [8, 4], eyes: { BRW_Fun: 1, EYE_Fun: 1 }, mouth: { MTH_E: 1.3, MTH_Large: 1.1, MTH_Fun: 1.1 } },
  teasing: { like: ['happy', 0.35], voice: [6, 2], eyes: { BRW_Angry: 0.6, EYE_Fun: 1 }, mouth: { MTH_Joy: 0.45, MTH_Large: 0.6, HA_Fung1_Up: 1 } },
  smug: { like: ['relaxed', 0.7], voice: [-2, -4], eyes: { BRW_Angry: 0.5, EYE_Close: 0.4, EYE_Fun: 0.4 }, mouth: { MTH_Fun: 1.6, MTH_Large: 1.1, MTH_Up: 0.6 } },
  mischievous: { like: ['happy', 0.5], voice: [0, -2], eyes: { BRW_Angry: 1, EYE_Fun: 1, EYE_Close: 0.2 }, mouth: { MTH_E: 0.9, MTH_Large: 1, MTH_Fun: 1, HA_Fung1_Up: 1 } },
  proud: { like: ['happy', 0.6], voice: [4, -4], eyes: { BRW_Joy: 0.8, EYE_Joy: 1 }, mouth: { MTH_Fun: 1.3, MTH_Up: 0.6 } },
  shy: { like: ['relaxed', 0.6], voice: [8, -12], eyes: { BRW_Sorrow: 1, EYE_Close: 0.3 }, mouth: { MTH_Small: 0.5, MTH_Fun: 0.8 }, away: 0.9 },
  dreamy: { like: ['relaxed', 0.9], voice: [-2, -12], eyes: { BRW_Fun: 1, EYE_Close: 0.45 }, mouth: { MTH_Fun: 1 }, away: -0.6 },
  curious: { like: ['surprised', 0.3], voice: [10, 0], eyes: { BRW_Surprised: 0.9, EYE_Spread: 0.5 }, mouth: { MTH_U: 0.5, MTH_Small: 0.4 } },
  thinking: { like: ['neutral', 0], voice: [-2, -6], eyes: { BRW_Angry: 0.4, EYE_Close: 0.15 }, mouth: { MTH_Small: 0.5, MTH_Up: 0.4 }, away: 0.7 },
  confused: { like: ['surprised', 0.3], voice: [8, -6], eyes: { BRW_Sorrow: 1.2, EYE_Surprised: 0.5 }, mouth: { MTH_A: 0.35, MTH_Small: 0.3 } },
  bored: { like: ['relaxed', 0.5], voice: [-12, -14], eyes: { EYE_Close: 0.45 }, mouth: { MTH_Angry: 0.7, MTH_Large: 0.3 }, away: -0.8 },
  unimpressed: { like: ['relaxed', 0.4], voice: [-10, -8], eyes: { BRW_Angry: 0.3, EYE_Close: 0.5 }, mouth: { MTH_Large: 0.5, MTH_Angry: 0.5 } },
  wink: { like: ['happy', 0.5], voice: [12, 4], eyes: { BRW_Fun: 1, EYE_Joy_L: 1 }, mouth: { MTH_Joy: 0.7, MTH_Large: 0.4 } },
  pout: { like: ['angry', 0.4], voice: [6, -4], eyes: { BRW_Angry: 1.2, EYE_Angry: 0.5 }, mouth: { MTH_Angry: 1, MTH_U: 0.5 } },
  offended: { like: ['angry', 0.55], voice: [10, 8], eyes: { BRW_Angry: 1.4, EYE_Angry: 1 }, mouth: { MTH_Surprised: 0.5, MTH_Angry: 1 } },
  furious: { like: ['angry', 1], voice: [8, 12], eyes: { BRW_Angry: 1.8, EYE_Angry: 1.3 }, mouth: { MTH_E: 1, MTH_Angry: 1, MTH_Large: 0.8 } },
  scolding: { like: ['angry', 0.6], voice: [4, 4], eyes: { BRW_Angry: 1.6, EYE_Angry: 0.9, EYE_Close: 0.1 }, mouth: { MTH_A: 0.7, MTH_Angry: 1 } },
  stern: { like: ['angry', 0.4], voice: [-10, -6], eyes: { BRW_Angry: 1.3, EYE_Close: 0.35 }, mouth: { MTH_Angry: 1, MTH_Large: 0.3 } },
  sulking: { like: ['angry', 0.3], voice: [4, -10], eyes: { BRW_Angry: 0.9, EYE_Close: 0.9 }, mouth: { MTH_Angry: 1.2, MTH_U: 0.3 } },
  surprised: { like: ['surprised', 0.6], voice: [20, 6], eyes: { BRW_Surprised: 1.3, EYE_Surprised: 1, EYE_Spread: 0.8 }, mouth: { MTH_Surprised: 1 } },
  shocked: { like: ['surprised', 1], voice: [26, 10], eyes: { BRW_Surprised: 1.6, EYE_Surprised: 1, EYE_Spread: 1.2 }, mouth: { MTH_A: 1.2, MTH_Large: 0.6 } },
  scared: { like: ['sad', 0.7], voice: [20, 12], eyes: { BRW_Sorrow: 1.6, EYE_Spread: 1, EYE_Surprised: 0.8 }, mouth: { MTH_E: 0.9, MTH_Sorrow: 0.6 } },
  nervous: { like: ['sad', 0.4], voice: [12, 6], eyes: { BRW_Sorrow: 1.3 }, mouth: { MTH_E: 1, MTH_Large: 0.8 }, away: 0.5 },
  disgusted: { like: ['angry', 0.4], voice: [-6, -4], eyes: { BRW_Angry: 0.9, EYE_Close: 0.4, EYE_Sorrow: 0.5 }, mouth: { MTH_Angry: 1.2, MTH_E: 0.5 } },
  sad: { like: ['sad', 0.55], voice: [-14, -14], eyes: { BRW_Sorrow: 1.4, EYE_Sorrow: 1 }, mouth: { MTH_Sorrow: 0.5, MTH_Angry: 0.6 } },
  crying: { like: ['sad', 1], voice: [-4, -14], eyes: { BRW_Sorrow: 1.8, EYE_Close: 0.85 }, mouth: { MTH_Sorrow: 1, MTH_A: 0.6 } },
  relieved: { like: ['relaxed', 0.9], voice: [-4, -8], eyes: { BRW_Sorrow: 0.7, EYE_Joy: 1 }, mouth: { MTH_Fun: 1, MTH_A: 0.2 } },
  determined: { like: ['angry', 0.3], voice: [0, 4], eyes: { BRW_Angry: 1.3 }, mouth: { MTH_Fun: 0.8, MTH_Large: 0.3 } },
  gentle: { like: ['relaxed', 0.6], voice: [-8, -10], eyes: { BRW_Sorrow: 0.5, EYE_Fun: 0.4 }, mouth: { MTH_Fun: 0.9 } },
  sleepy: { like: ['relaxed', 0.8], voice: [-12, -16], eyes: { BRW_Sorrow: 1, EYE_Close: 0.6 }, mouth: { MTH_Small: 0.3 } },
  yawning: { like: ['oh', 0.9], voice: [-12, -16], eyes: { BRW_Sorrow: 1.2, EYE_Close: 1 }, mouth: { MTH_Surprised: 1.4, MTH_A: 1 } },
};
/**
 * Feelings move. tilt: how the head hangs, [down, aside] in degrees. beat: [times a second, degrees down, degrees
 * aside], a laugh that shakes her, a sob, a tremble. The mouth goes along with it.
 */
const LIVE = {
  happy: { tilt: [-2, 5], beat: [0.6, 0, 3] }, excited: { tilt: [-5, 0], beat: [2.6, 3, 3] }, laughing: { tilt: [-6, 4], beat: [4.5, 3.5, 0] },
  grin: { tilt: [0, 6] }, teasing: { tilt: [2, -8] }, smug: { tilt: [-8, -5] }, mischievous: { tilt: [6, -6], beat: [3.5, 1.2, 0] },
  proud: { tilt: [-10, 0] }, shy: { tilt: [9, 7], beat: [0.5, 1, 2] }, dreamy: { tilt: [-5, 9], beat: [0.25, 1, 3] }, curious: { tilt: [3, 12] },
  confused: { tilt: [0, 14] }, bored: { tilt: [6, 11], beat: [0.2, 3, 0] }, unimpressed: { tilt: [-3, -5] }, pout: { tilt: [5, 5] },
  offended: { tilt: [-6, 0], beat: [5, 0.8, 0.8] }, furious: { tilt: [7, 0], beat: [11, 1, 1.4] }, scolding: { tilt: [3, 0], beat: [3, 3.5, 0] },
  stern: { tilt: [5, 0] }, sulking: { tilt: [-6, 8] }, shocked: { tilt: [-7, 0], beat: [9, 0.5, 0.7] }, scared: { tilt: [6, 0], beat: [12, 0.7, 1.3] },
  nervous: { tilt: [4, 5], beat: [5, 0.5, 0.9] }, disgusted: { tilt: [-6, -9] }, sad: { tilt: [13, 5], beat: [0.3, 2, 0] },
  crying: { tilt: [17, 3], beat: [2.4, 3, 1] }, relieved: { tilt: [6, 6] }, determined: { tilt: [3, 0] }, sleepy: { tilt: [11, 9], beat: [0.22, 5, 1] },
};
/** How she holds her head at a time: [down, aside] in degrees, and how far the beat is, -1 to 1. */
export function living(name, t) {
  const { tilt: [down, over] = [0, 0], beat: [often, nods, rocks] = [0, 0, 0] } = LIVE[name] ?? {};
  const wave = Math.sin(t * often * 2 * Math.PI);
  return [down + wave * nods, over + Math.sin(t * often * Math.PI) * rocks, often ? wave : 0];
}
const MILD = { like: ['relaxed', 0.3], voice: [0, 0], eyes: { BRW_Fun: 0.2 }, mouth: { MTH_Fun: 0.5 } };
export const face = (name) => (Object.hasOwn(FACES, name ?? '') ? FACES[name] : MILD);

/** Where each Fcl_ shape is: name to [weights of a mesh, place in them]. VRM 0 files keep the names where three.js doesn't look. */
function shapes(gltf) {
  const found = new Map();
  gltf.scene.traverse((o) => {
    if (!o.morphTargetInfluences) return;
    const at = gltf.parser.associations.get(o);
    const mesh = gltf.parser.json.meshes[at?.meshes];
    const names = mesh?.extras?.targetNames ?? mesh?.primitives[at.primitives ?? 0]?.extras?.targetNames ?? [];
    names.forEach((n, i) => {
      const name = /Fcl_(.+)$/.exec(n)?.[1];
      if (name) found.set(name, [...(found.get(name) ?? []), [o.morphTargetInfluences, i]]);
    });
  });
  return found;
}

const SHARED = /^(MTH_[AIUEO]|EYE_Close.*)$/; // the VRM's own blinking and lip movement set these too

/** Moves her face towards one of FACES, a little every frame. */
export function mimic(gltf) {
  const found = shapes(gltf), manager = gltf.userData.vrm.expressionManager;
  const own = ['BRW_Fun', 'EYE_Fun', 'MTH_Fun'].every((n) => found.has(n));
  const now = {};
  return {
    own,
    /** `strength` 0 to 1, `talk` how much her mouth is busy. Returns how far her eyes are closed by the face. */
    update(name, strength, talk, dt, beat = 0) {
      const f = face(name), want = own ? { ...f.eyes } : { [f.like[0]]: f.like[1] };
      if (own) for (const k in f.mouth) want[k] = f.mouth[k] * (1 - 0.65 * talk) * (1 + 0.22 * beat);
      const ease = 1 - Math.exp(-dt * 9);
      for (const k of new Set([...Object.keys(now), ...Object.keys(want)])) {
        now[k] = (now[k] ?? 0) + ((want[k] ?? 0) * strength - (now[k] ?? 0)) * ease;
        if (!own) manager?.setValue(k, now[k]);
      }
      return Math.min(1, Math.max(now.EYE_Joy ?? 0, now.EYE_Joy_L ?? 0, now.EYE_Close ?? 0));
    },
    /** After the VRM has set its expressions. */
    apply() {
      if (own) for (const k in now) found.get(k)?.forEach(([weights, i]) => { weights[i] = SHARED.test(k) ? Math.max(weights[i], now[k]) : now[k]; });
    },
  };
}
