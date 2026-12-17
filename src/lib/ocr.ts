import { createWorker, PSM, type Worker } from 'tesseract.js';

/**
 * Local, in-browser OCR using Tesseract.js (WebAssembly). The worker, WASM core
 * and Arabic + English language models are self-hosted under /ocr (copied from
 * node_modules at build time), so images never leave the device.
 *
 * Optional: Google Cloud Vision, only if the user enters their own API key in
 * Settings. Then the image IS sent to Google — the UI says so explicitly.
 */

const BASE = import.meta.env.BASE_URL;
let workerPromise: Promise<Worker> | null = null;
type Progress = (p: { status: string; progress: number }) => void;
let progressCb: Progress | null = null;

const STATUS_AR: Record<string, string> = {
  'loading tesseract core': 'جارٍ تحميل محرك التعرف الضوئي',
  'initializing tesseract': 'جارٍ تهيئة المحرك',
  'loading language traineddata': 'جارٍ تحميل نماذج اللغتين العربية والإنجليزية',
  'loading language traineddata (from cache)': 'جارٍ تحميل نماذج اللغة من الذاكرة',
  'initializing api': 'جارٍ تجهيز المحرك',
  'recognizing text': 'جارٍ قراءة النص',
};

function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker(['ara', 'eng'], 1, {
      workerPath: `${BASE}ocr/worker.min.js`,
      corePath: `${BASE}ocr/core`,
      langPath: `${BASE}ocr/lang`,
      gzip: true,
      logger: (m: any) => progressCb?.({ status: STATUS_AR[m.status] || m.status, progress: m.progress ?? 0 }),
    }).then(async (w) => {
      await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' } as any);
      return w;
    }).catch((e) => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

export interface PreprocessOptions { rotate: 0 | 90 | 180 | 270; threshold: boolean; invert: boolean }

/** Upscale, grayscale, stretch contrast and optionally binarize (Otsu). Returns a PNG data URL. */
export async function preprocessImage(src: Blob | string, opts: PreprocessOptions): Promise<string> {
  const img = await loadImage(src);
  const maxSide = 2400, minSide = 1400;
  let w = img.naturalWidth, h = img.naturalHeight;
  const longest = Math.max(w, h);
  const scale = longest > maxSide ? maxSide / longest : longest < minSide ? minSide / longest : 1;
  w = Math.round(w * scale); h = Math.round(h * scale);
  const rot = opts.rotate % 180 !== 0;
  const c = document.createElement('canvas');
  c.width = rot ? h : w; c.height = rot ? w : h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((opts.rotate * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const px = data.data;
  const gray = new Uint8ClampedArray(px.length / 4);
  let min = 255, max = 0;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    gray[j] = g; if (g < min) min = g; if (g > max) max = g;
  }
  const range = Math.max(1, max - min);
  for (let j = 0; j < gray.length; j++) gray[j] = ((gray[j] - min) * 255) / range;
  let t = -1;
  if (opts.threshold) {
    const hist = new Array(256).fill(0);
    for (let j = 0; j < gray.length; j++) hist[gray[j]]++;
    let sum = 0; for (let k = 0; k < 256; k++) sum += k * hist[k];
    let sumB = 0, wB = 0, best = 0;
    for (let k = 0; k < 256; k++) {
      wB += hist[k]; if (!wB) continue;
      const wF = gray.length - wB; if (!wF) break;
      sumB += k * hist[k];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) ** 2;
      if (between > best) { best = between; t = k; }
    }
  }
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    let g = gray[j];
    if (t >= 0) g = g > t ? 255 : 0;
    if (opts.invert) g = 255 - g;
    px[i] = px[i + 1] = px[i + 2] = g; px[i + 3] = 255;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.putImageData(data, 0, 0);
  return c.toDataURL('image/png');
}

export interface OcrResult { text: string; confidence: number; lineConfidence: (line: string) => number | null; engine: 'local' | 'cloud' }

export async function runLocalOcr(image: string, onProgress?: Progress): Promise<OcrResult> {
  progressCb = onProgress ?? null;
  const worker = await getWorker();
  const { data } = await worker.recognize(image);
  progressCb = null;
  // Rebuild each line from its words: Tesseract's own line text can glue
  // neighbouring table columns together in RTL lines ("65 110" → "65110").
  const lines: { text: string; confidence: number }[] = (data.lines || []).map((l: any) => ({
    text: (l.words?.length ? l.words.map((w: any) => String(w.text).trim()).filter(Boolean).join(' ') : String(l.text)).trim(),
    confidence: l.confidence,
  }));
  const text = lines.length ? lines.map((l) => l.text).join('\n') : data.text;
  const lineConfidence = (line: string) => {
    const hit = lines.find((l) => l.text && (l.text.includes(line) || line.includes(l.text)));
    return hit ? hit.confidence : null;
  };
  return { text, confidence: data.confidence, lineConfidence, engine: 'local' };
}

export const CLOUD_KEY_STORAGE = 'ocr.googleVisionKey';

export async function runCloudOcr(image: string): Promise<OcrResult> {
  const key = localStorage.getItem(CLOUD_KEY_STORAGE);
  if (!key) throw new Error('لم يُضبط مفتاح خدمة Google Cloud Vision في الإعدادات.');
  const base64 = image.split(',')[1];
  const res = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ image: { content: base64 }, features: [{ type: 'DOCUMENT_TEXT_DETECTION' }], imageContext: { languageHints: ['ar', 'en'] } }] }),
  });
  const json = await res.json();
  if (!res.ok || json.responses?.[0]?.error) throw new Error(json.error?.message || json.responses?.[0]?.error?.message || 'فشل الاتصال بالخدمة السحابية');
  const text: string = json.responses?.[0]?.fullTextAnnotation?.text || '';
  return { text, confidence: 90, lineConfidence: () => null, engine: 'cloud' };
}

export function loadImage(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذّر فتح الصورة'));
    img.src = typeof src === 'string' ? src : URL.createObjectURL(src);
  });
}

/** Small JPEG thumbnail for storing a product image in the database. */
export async function makeThumbnail(src: Blob | string, max = 360): Promise<string> {
  const img = await loadImage(src);
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

/** Barcode detection via the browser's BarcodeDetector API (Chrome/Edge on Android & desktop; not Safari/Firefox). */
export const barcodeSupported = () => typeof (window as any).BarcodeDetector !== 'undefined';
export async function detectBarcode(src: Blob | string): Promise<string | null> {
  if (!barcodeSupported()) return null;
  const img = await loadImage(src);
  const det = new (window as any).BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] });
  const found = await det.detect(img);
  return found?.[0]?.rawValue ?? null;
}
