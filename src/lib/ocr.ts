import { createWorker, PSM, type Worker } from 'tesseract.js';
import { parseLabel, scoreParse, mergeParses, isComplete, isNutrientLine, flagDisagreements, type ParsedLabel } from './ocrParse';

/**
 * Local, in-browser OCR using Tesseract.js (WebAssembly). The worker, WASM core
 * and Arabic + English language models are self-hosted under /ocr (copied from
 * node_modules at build time), so images never leave the device.
 *
 * Optional: Google Cloud Vision, only if the user enters their own API key in
 * Settings. Then the image IS sent to Google — the UI says so explicitly.
 */

const BASE = import.meta.env.BASE_URL;
type Progress = (p: { status: string; progress: number }) => void;
let progressCb: Progress | null = null;

/** Label language: Arabic + English models together, or one model only (more accurate for single-language labels). */
export type OcrLang = 'ara+eng' | 'eng' | 'ara';
const workers = new Map<OcrLang, Promise<Worker>>();

const STATUS_AR: Record<string, string> = {
  'loading tesseract core': 'جارٍ تحميل محرك التعرف الضوئي',
  'initializing tesseract': 'جارٍ تهيئة المحرك',
  'loading language traineddata': 'جارٍ تحميل نماذج اللغة',
  'loading language traineddata (from cache)': 'جارٍ تحميل نماذج اللغة من الذاكرة',
  'initializing api': 'جارٍ تجهيز المحرك',
  'recognizing text': 'جارٍ قراءة النص',
};

function getWorker(lang: OcrLang = 'ara+eng') {
  let w = workers.get(lang);
  if (!w) {
    w = createWorker(lang.split('+'), 1, {
      workerPath: `${BASE}ocr/worker.min.js`,
      corePath: `${BASE}ocr/core`,
      langPath: `${BASE}ocr/lang`,
      gzip: true,
      logger: (m: any) => progressCb?.({ status: STATUS_AR[m.status] || m.status, progress: m.progress ?? 0 }),
    }).then(async (wk) => {
      await wk.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1', user_defined_dpi: '300' } as any);
      return wk;
    }).catch((e) => { workers.delete(lang); throw e; });
    workers.set(lang, w);
  }
  return w;
}

/** Crop rectangle as fractions (0–1) of the rotated image. */
export interface CropBox { x: number; y: number; w: number; h: number }
export type PreprocessMode = 'gray' | 'adaptive' | 'otsu';
export interface PreprocessOptions { rotate: 0 | 90 | 180 | 270; crop?: CropBox | null; mode?: PreprocessMode; invert?: boolean | 'auto'; threshold?: boolean }

/** Draws the image rotated (and optionally cropped) onto a canvas. */
export async function renderRotated(src: Blob | string, rotate: number, crop?: CropBox | null, targetLong?: number) {
  const img = await loadImage(src);
  const rot = rotate % 180 !== 0;
  const rw = rot ? img.naturalHeight : img.naturalWidth, rh = rot ? img.naturalWidth : img.naturalHeight;
  const cb = crop && crop.w > 0.02 && crop.h > 0.02 ? crop : { x: 0, y: 0, w: 1, h: 1 };
  const cw = rw * cb.w, ch = rh * cb.h;
  let scale = 1;
  if (targetLong) {
    const longest = Math.max(cw, ch);
    // Tesseract reads best with ~25–40 px tall text: small crops are enlarged (up to 3×), huge photos reduced.
    scale = Math.min(3, targetLong / longest);
  }
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(cw * scale)); c.height = Math.max(1, Math.round(ch * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(scale, scale);
  ctx.translate(-rw * cb.x, -rh * cb.y);
  ctx.translate(rw / 2, rh / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return c;
}

/** Rotated preview (data URL) for the crop tool. */
export async function rotatedPreview(src: Blob | string, rotate: number) {
  const c = await renderRotated(src, rotate, null, 1400);
  return c.toDataURL('image/jpeg', 0.85);
}

/**
 * Prepares the photo for OCR:
 *  - rotate + crop to the nutrition table, scale so text is a good size
 *  - grayscale and illumination correction (removes shadows / glare gradients)
 *  - 'adaptive': local (Bradley) binarization; 'otsu': global; 'gray': corrected grayscale
 *  - automatic inversion for light text on a dark background
 */
export async function preprocessImage(src: Blob | string, opts: PreprocessOptions): Promise<string> {
  return (await prepareImage(src, opts)).url;
}

async function prepareImage(src: Blob | string, opts: PreprocessOptions): Promise<{ url: string; width: number; height: number }> {
  const mode: PreprocessMode = opts.mode ?? (opts.threshold ? 'otsu' : 'gray');
  const c = await renderRotated(src, opts.rotate, opts.crop, 2200);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const W = c.width, H = c.height;
  const data = ctx.getImageData(0, 0, W, H);
  const px = data.data;
  const n = W * H;
  const gray = new Float32Array(n);
  for (let i = 0, j = 0; j < n; i += 4, j++) gray[j] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];

  // Light text on a dark background? → invert so the text is dark.
  let invert = opts.invert === true;
  if (opts.invert === 'auto' || opts.invert === undefined) {
    const hist = new Uint32Array(256);
    for (let j = 0; j < n; j++) hist[gray[j] | 0]++;
    // Text is the minority of pixels: if bright pixels are the minority, the text is light → invert.
    invert = isLightMinority(hist, otsuHist(hist, n), n);
    lastAutoInvert = invert;
  } else lastAutoInvert = invert;
  if (invert) for (let j = 0; j < n; j++) gray[j] = 255 - gray[j];

  // Integral image for fast local means.
  const integral = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) { row += gray[y * W + x]; integral[(y + 1) * (W + 1) + x + 1] = integral[y * (W + 1) + x + 1] + row; }
  }
  const localMean = (x: number, y: number, r: number) => {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1);
    const s = integral[y1 * (W + 1) + x1] - integral[y0 * (W + 1) + x1] - integral[y1 * (W + 1) + x0] + integral[y0 * (W + 1) + x0];
    return s / ((x1 - x0) * (y1 - y0));
  };

  const out = new Uint8ClampedArray(n);
  if (mode === 'adaptive') {
    const r = Math.max(8, Math.round(Math.min(W, H) / 24));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const j = y * W + x;
      out[j] = gray[j] < localMean(x, y, r) * 0.85 ? 0 : 255;
    }
  } else {
    // Divide by a wide local mean (≈ background) to flatten shadows and glare, then stretch contrast.
    const r = Math.max(16, Math.round(Math.min(W, H) / 10));
    const step = 4;
    const gw = Math.ceil(W / step), gh = Math.ceil(H / step);
    const bgGrid = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) bgGrid[gy * gw + gx] = localMean(Math.min(W - 1, gx * step), Math.min(H - 1, gy * step), r);
    const flat = new Float32Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const bg = Math.max(1, bgGrid[Math.min(gh - 1, (y / step) | 0) * gw + Math.min(gw - 1, (x / step) | 0)]);
      flat[y * W + x] = Math.min(1.25, gray[y * W + x] / bg);
    }
    // Contrast stretch between the 1st and 99th percentiles.
    const h2 = new Uint32Array(256);
    for (let j = 0; j < n; j++) h2[Math.min(255, (flat[j] * 204) | 0)]++;
    let lo = 0, hi = 255, acc = 0;
    for (let k = 0; k < 256; k++) { acc += h2[k]; if (acc >= n * 0.01) { lo = k; break; } }
    acc = 0;
    for (let k = 255; k >= 0; k--) { acc += h2[k]; if (acc >= n * 0.01) { hi = k; break; } }
    const range = Math.max(1, hi - lo);
    for (let j = 0; j < n; j++) out[j] = ((flat[j] * 204 - lo) * 255) / range;
    if (mode === 'otsu') {
      const t = otsu(out);
      for (let j = 0; j < n; j++) out[j] = out[j] > t ? 255 : 0;
    }
  }
  for (let i = 0, j = 0; j < n; i += 4, j++) { px[i] = px[i + 1] = px[i + 2] = out[j]; px[i + 3] = 255; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.putImageData(data, 0, 0);
  return { url: c.toDataURL('image/png'), width: W, height: H };
}

let lastAutoInvert = false;

function isLightMinority(hist: Uint32Array, t: number, n: number) {
  let bright = 0; for (let k = t + 1; k < 256; k++) bright += hist[k];
  return bright < n * 0.35;
}

function otsu(g: Uint8ClampedArray) {
  const hist = new Uint32Array(256);
  for (let j = 0; j < g.length; j++) hist[g[j]]++;
  return otsuHist(hist, g.length);
}

function otsuHist(hist: Uint32Array, total: number) {
  let sum = 0; for (let k = 0; k < 256; k++) sum += k * hist[k];
  let sumB = 0, wB = 0, best = 0, t = 127;
  for (let k = 0; k < 256; k++) {
    wB += hist[k]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += k * hist[k];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; t = k; }
  }
  return t;
}

export interface OcrLine { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }
export interface OcrResult { text: string; confidence: number; lines?: OcrLine[]; lineConfidence: (line: string) => number | null; lineIsRtl?: (line: string) => boolean | null; engine: 'local' | 'cloud' }

export async function runLocalOcr(image: string, onProgress?: Progress, lang: OcrLang = 'ara+eng', psm: PSM = PSM.SINGLE_BLOCK): Promise<OcrResult> {
  progressCb = onProgress ?? null;
  const worker = await getWorker(lang);
  await worker.setParameters({ tessedit_pageseg_mode: psm } as any);
  const { data } = await worker.recognize(image);
  progressCb = null;
  // Rebuild each line from its word boxes, in a fixed order: right-to-left when the
  // line has Arabic (logical Arabic order, keeps "3.2 غ" together), left-to-right otherwise.
  // Tesseract's own word order varies between images, which scrambled table columns.
  const lines: { text: string; confidence: number; rtl: boolean; bbox: OcrLine['bbox'] }[] = (data.lines || []).map((l: any) => {
    const ws = (l.words || []).filter((w: any) => String(w.text).trim());
    const rtl = ws.some((w: any) => /[\u0600-\u06FF]/.test(w.text));
    const cx = (w: any) => (w.bbox.x0 + w.bbox.x1) / 2;
    const sorted = ws.slice().sort((a: any, b: any) => (rtl ? cx(b) - cx(a) : cx(a) - cx(b)));
    return { text: (sorted.length ? sorted.map((w: any) => String(w.text).trim()).join(' ') : String(l.text)).trim(), confidence: l.confidence, rtl, bbox: l.bbox };
  });
  const text = lines.length ? lines.map((l) => l.text).join('\n') : data.text;
  const lineConfidence = (line: string) => {
    const hit = lines.find((l) => l.text && (l.text.includes(line) || line.includes(l.text)));
    return hit ? hit.confidence : null;
  };
  const lineIsRtl = (line: string) => {
    const hit = lines.find((l) => l.text && (l.text === line || l.text.includes(line) || line.includes(l.text)));
    return hit ? hit.rtl : null;
  };
  return { text, confidence: data.confidence, lineConfidence, lineIsRtl, lines, engine: 'local' };
}

export type ScanLang = 'auto' | OcrLang;
export interface ScanOptions { rotate: 0 | 90 | 180 | 270; crop?: CropBox | null; lang: ScanLang; engine: 'local' | 'cloud'; thorough?: boolean }
export interface ScanAttempt { label: string; ocr: OcrResult; parsed: ParsedLabel; score: number; image: string }
export interface ScanResult { best: ScanAttempt; parsed: ParsedLabel; attempts: ScanAttempt[] }

/**
 * Reads a label with several image treatments and keeps the best reading
 * (most nutrition fields found, energy consistent with the macros, higher
 * OCR confidence). Missing fields are filled from the other attempts and
 * marked "uncertain" by the review form. Stops early once a reading is complete.
 */
export async function scanLabel(src: Blob | string, opt: ScanOptions, onProgress?: Progress): Promise<ScanResult> {
  const attempts: ScanAttempt[] = [];
  type Step = { label: string; mode: PreprocessMode; psm: PSM; invert?: boolean; zoom?: boolean };
  const plan: Step[] = [
    { label: 'تصحيح الإضاءة', mode: 'gray', psm: PSM.SINGLE_BLOCK },
    { label: 'أبيض وأسود موضعي', mode: 'adaptive', psm: PSM.SINGLE_BLOCK },
    { label: 'تخطيط تلقائي', mode: 'gray', psm: PSM.AUTO },
  ];
  if (opt.engine === 'cloud') plan.length = 1;
  let lang: OcrLang = opt.lang === 'auto' ? 'ara+eng' : opt.lang;
  let crop = opt.crop ?? null;
  for (let i = 0; i < plan.length; i++) {
    const step = plan[i];
    const tag = plan.length > 1 ? `المحاولة ${i + 1} من ${plan.length} (${step.label}) — ` : '';
    onProgress?.({ status: `${tag}جارٍ تجهيز الصورة`, progress: 0 });
    const img = await prepareImage(src, { rotate: opt.rotate, crop, mode: step.mode, invert: step.invert ?? 'auto' });
    const ocr = opt.engine === 'cloud' ? await runCloudOcr(img.url)
      : await runLocalOcr(img.url, (p) => onProgress?.({ status: tag + p.status, progress: p.progress }), lang, step.psm);
    const parsed = parseLabel(ocr.text, ocr.lineConfidence, ocr.lineIsRtl);
    attempts.push({ label: step.label, ocr, parsed, score: scoreParse(parsed, ocr.confidence), image: img.url });
    if (i === 0 && opt.engine === 'local') {
      // Auto language: an English-only label reads better with the English model alone.
      if (opt.lang === 'auto' && latinShare(ocr.text) > 0.85) lang = 'eng';
      // Nothing useful read: the label may be light text on a dark background (or the reverse).
      if (parsed.fields.kcal == null && Object.keys(parsed.fields).length < 2) plan.splice(1, 0, { label: 'ألوان معكوسة', mode: 'gray', psm: PSM.SINGLE_BLOCK, invert: !lastAutoInvert });
      // The table is a small part of the photo: zoom in on it so the text is large enough.
      const zoom = !opt.crop && ocr.lines ? locateTable(ocr.lines, img.width, img.height) : null;
      if (zoom) {
        crop = composeCrop(crop, zoom);
        plan.splice(1, 0, { label: 'تكبير جدول القيم', mode: 'gray', psm: PSM.SINGLE_BLOCK, zoom: true });
      }
    }
    const best = pickBest(attempts);
    if (isComplete(best.parsed) && !opt.thorough) break;
  }
  const best = pickBest(attempts);
  const others = attempts.filter((a) => a !== best).sort((a, b) => b.score - a.score).map((a) => a.parsed);
  const parsed = mergeParses(best.parsed, others);
  flagDisagreements(parsed, others);
  return { best, parsed, attempts };
}

/**
 * Finds the nutrition table inside a wider photo from the lines that look like
 * nutrient rows; returns it as a crop box (fractions) when it is clearly smaller
 * than the whole image.
 */
export function locateTable(lines: OcrLine[], W: number, H: number): CropBox | null {
  const rows = lines.filter((l) => isNutrientLine(l.text) && l.bbox);
  if (rows.length < 2) return null;
  const hs = rows.map((l) => l.bbox.y1 - l.bbox.y0).sort((a, b) => a - b);
  const lh = hs[Math.floor(hs.length / 2)];
  let y0 = Math.min(...rows.map((l) => l.bbox.y0)) - lh * 3, y1 = Math.max(...rows.map((l) => l.bbox.y1)) + lh * 1.5;
  // Include every line in that band (columns of numbers can be separate lines).
  const band = lines.filter((l) => l.bbox && (l.bbox.y0 + l.bbox.y1) / 2 >= y0 && (l.bbox.y0 + l.bbox.y1) / 2 <= y1 && l.bbox.y1 - l.bbox.y0 < lh * 3);
  let x0 = Math.min(...band.map((l) => l.bbox.x0)) - lh, x1 = Math.max(...band.map((l) => l.bbox.x1)) + lh;
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
  const box = { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H };
  if (box.w <= 0.05 || box.h <= 0.05 || box.w * box.h > 0.6) return null;
  return box;
}

function composeCrop(base: CropBox | null, inner: CropBox): CropBox {
  const b = base ?? { x: 0, y: 0, w: 1, h: 1 };
  return { x: b.x + inner.x * b.w, y: b.y + inner.y * b.h, w: inner.w * b.w, h: inner.h * b.h };
}

function pickBest(a: ScanAttempt[]) { return a.reduce((x, y) => (y.score > x.score ? y : x)); }

function latinShare(text: string) {
  const latin = (text.match(/[A-Za-z]/g) || []).length, arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  return latin + arabic ? latin / (latin + arabic) : 0;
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
