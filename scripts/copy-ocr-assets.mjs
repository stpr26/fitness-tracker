// Copies Tesseract.js worker, WASM core and Arabic/English language data into
// public/ocr so OCR runs fully self-hosted (no third-party CDN at runtime).
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nm = (p) => resolve(root, 'node_modules', p);
const out = resolve(root, 'public/ocr');
mkdirSync(resolve(out, 'core'), { recursive: true });
mkdirSync(resolve(out, 'lang'), { recursive: true });

const files = [
  [nm('tesseract.js/dist/worker.min.js'), resolve(out, 'worker.min.js')],
  [nm('tesseract.js-core/tesseract-core-lstm.wasm.js'), resolve(out, 'core/tesseract-core-lstm.wasm.js')],
  [nm('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'), resolve(out, 'core/tesseract-core-simd-lstm.wasm.js')],
  [nm('@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz'), resolve(out, 'lang/ara.traineddata.gz')],
  [nm('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), resolve(out, 'lang/eng.traineddata.gz')],
];
for (const [src, dst] of files) {
  if (!existsSync(src)) { console.warn('[ocr-assets] missing', src); continue; }
  cpSync(src, dst);
}
console.log('[ocr-assets] OCR assets ready in public/ocr');
