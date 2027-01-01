// Whisper on this PC, in its own thread. The model (about 77 MB) is downloaded once.
import { env, pipeline } from '@huggingface/transformers';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = { mjs, wasm };

let model = null;
onmessage = async ({ data: { id, samples } }) => {
  const parts = new Map();
  const began = Date.now();
  const progress = (p) => {
    if (p.status !== 'progress' || !p.total) return;
    parts.set(p.file, [p.loaded, p.total]);
    const sum = (i) => [...parts.values()].reduce((a, v) => a + v[i], 0);
    // From the saved copy this is over in a moment: only a real download is worth mentioning.
    if (sum(1) > 5e6 && Date.now() - began > 2500) postMessage({ id, percent: Math.floor((sum(0) / sum(1)) * 100) });
  };
  try {
    model ??= pipeline('automatic-speech-recognition', 'onnx-community/whisper-base', { dtype: 'q8', device: 'wasm', progress_callback: progress });
    const { text } = await (await model)(samples, { task: 'transcribe' });
    postMessage({ id, text: text.trim() });
  } catch (e) {
    model = null;
    postMessage({ id, error: String(e) });
  }
};
