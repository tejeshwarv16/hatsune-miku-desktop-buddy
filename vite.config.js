import { defineConfig } from 'vite';

export default defineConfig({
  worker: { format: 'es' },
  // As in tauri.conf.json: only an isolated page may use several cores, which makes Whisper twice as fast.
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } },
  // Only the CPU version of the speech engine is used; the default one is twice the size.
  resolve: { alias: { 'onnxruntime-web/webgpu': 'onnxruntime-web/wasm' } },
});
