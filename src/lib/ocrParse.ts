import { normalizeDigits } from './format';

/**
 * Pure parser that turns raw OCR text of a nutrition-facts label (Arabic and/or
 * English) into structured candidate values. It never invents values: a field
 * that is not found stays null and is flagged as missing in the review form.
 */

export type FieldKey = 'kcal' | 'protein' | 'carbs' | 'fat' | 'satFat' | 'transFat' | 'sugar' | 'addedSugar' | 'fiber' | 'sodium' | 'cholesterol';
export type LabelBasis = '100g' | '100ml' | 'serving';

export interface FieldResult {
  candidates: number[]; // values per detected column, in line order (percent daily values removed)
  line: string; // source line (for transparency)
  confidence: number | null; // OCR confidence of that line (0–100) when available
  derived?: string; // e.g. "converted from kJ" / "calculated from salt"
}

export interface ParsedLabel {
  fields: Partial<Record<FieldKey, FieldResult>>;
  basisHints: LabelBasis[]; // in column order when determinable
  servingSize: { value: number; unit: 'g' | 'ml' } | null;
  columns: number;
  textSuggestions: string[]; // lines that may be product / brand name
  normalizedText: string;
}

export const FIELD_LABELS: Record<FieldKey, string> = {
  kcal: 'الطاقة (سعرة حرارية)',
  protein: 'البروتين (غ)',
  carbs: 'الكربوهيدرات (غ)',
  fat: 'الدهون الكلية (غ)',
  satFat: 'الدهون المشبعة (غ)',
  transFat: 'الدهون المتحولة (غ)',
  sugar: 'السكريات (غ)',
  addedSugar: 'السكريات المضافة (غ)',
  fiber: 'الألياف الغذائية (غ)',
  sodium: 'الصوديوم (ملغ)',
  cholesterol: 'الكوليسترول (ملغ)',
};

// Order matters: more specific patterns first.
const PATTERNS: { key: FieldKey | 'salt'; re: RegExp; exclude?: RegExp }[] = [
  { key: 'satFat', re: /saturat|satur|مشبع/i, exclude: /unsatur|غير\s*مشبع|غيرمشبع/i },
  { key: 'transFat', re: /\btrans\b|متحول/i },
  { key: 'addedSugar', re: /added\s*sugar|incl\.?\s*added|سكر(?:يات)?\s*مضاف|مضاف(?:ة)?\s*من\s*السكر/i },
  { key: 'sugar', re: /sugar|سكر|سكريات/i, exclude: /sugar\s*alcohol|polyol|كحول/i },
  { key: 'fiber', re: /fib(?:er|re)|ألياف|الياف|اليف/i },
  { key: 'cholesterol', re: /cholest|كوليست|كولست/i },
  { key: 'salt', re: /\bsalt\b|ملح/i },
  { key: 'sodium', re: /sodium|صوديوم|الصوديوم/i },
  { key: 'protein', re: /prot[eé]in|بروتين|البروتين/i },
  { key: 'carbs', re: /carbo|carb\b|كربوهيدر|كاربوهيدر|نشويات/i },
  { key: 'fat', re: /\bfat\b|fats|lipid|دهون|الدهون|دهن/i, exclude: /saturat|\btrans\b|mono|poly|مشبع|متحول|أحادي|احادي|متعدد/i },
  { key: 'kcal', re: /energy|calor|kcal|\bkj\b|طاقة|الطاقة|سعر|حرارية/i },
];

/** True when a text line looks like a nutrient row (name of a nutrient). */
export function isNutrientLine(line: string) {
  return PATTERNS.some((p) => p.re.test(line) && !(p.exclude && p.exclude.test(line)));
}

const SERVING_RE = /serving\s*size|portion|حجم\s*الحصة|الحصة|حصة|حجم\s*الحصه|الحصه/i;
const PER100G_RE = /(?:per|لكل|كل|ل)\s*100\s*(?:g|gm|gr|grams?|غ|جم|جرام|غرام|غم)(?![a-z])|100\s*(?:g|gm|gr|غ|جم|جرام|غرام|غم)(?![a-z])|(?:per|لكل)\s*100(?![\d.]|\s*(?:ml|مل))/i;
const PER100ML_RE = /(?:per|لكل|كل|ل)?\s*100\s*(?:ml|مل|ملل|مليلتر|ملليلتر)/i;
const PERSERVING_RE = /per\s*serving|per\s*portion|per\s*bar|لكل\s*حص|للحص|حصة\s*واحدة|لكل\s*قطعة|لكل\s*لوح/i;

const NUM_UNIT_RE = /(\d+(?:\.\d+)?)\s*(kcal|kj|cal|mg|mcg|µg|g|gm|gr|ml|%|ملغ|مغ|مجم|ملجم|ملغم|ميكروغرام|غم|غ|جم|جرام|غرام|مل|ك\s*\.?\s*سعر|سعر[ةه]?|كيلو\s*سعر|كيلو\s*جول|كج|ك\.ج)?/gi;

export function normalizeOcrText(raw: string) {
  let t = normalizeDigits(raw);
  t = t.replace(/٫/g, '.').replace(/٬/g, ',').replace(/،/g, ',');
  t = t.replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2'); // decimal comma: 3,5 g → 3.5 g
  t = t.replace(/(\d)\s*[.·]\s*(\d)/g, '$1.$2'); // stray spaces around decimal point
  t = t.replace(/(\d):(\d)(?!\d)/g, '$1.$2'); // "0:7" — decimal point misread as colon
  t = t.replace(/(?<=\d)[oO](?=\d|\s*g)/g, '0').replace(/(?<=\s)[oO](?=\.\d)/g, '0');
  t = t.replace(/(?<=^|\s)[lI](?=[\d.]*\s*(?:g|mg|غ)\b)/gm, '1'); // "lg" / "I.5g" → 1g / 1.5g
  t = t.replace(/[|]/g, ' ');
  t = t.replace(/[£€$](?=\d)/g, '').replace(/(?<=\d)[£€]/g, ''); // Arabic "غ" is often misread as "£"
  t = t.replace(/[<>≤]\s*(?=\d)/g, ''); // "<0.5 g" → 0.5
  return t;
}

/** Removes unit-only parentheticals like "(غ)", "(mg)" and OCR artefacts like ")8(" so they are not read as values. */
export function stripUnitParens(line: string) {
  return line
    .replace(/[()]\s*\d\s*[()]/g, ' ') // "(8)" / ")8(" — a misread unit letter
    .replace(/\(([^()]*)\)/g, (m, inner) => (/\d/.test(inner) ? m : ' '))
    .replace(/\)([^()]*)\(/g, (m, inner) => (/\d/.test(inner) ? m : ' '));
}

interface Num { value: number; unit: string; raw: string }
function extractNumbers(line: string): Num[] {
  const out: Num[] = [];
  NUM_UNIT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NUM_UNIT_RE.exec(line))) {
    const unitRaw = (m[2] || '').toLowerCase().replace(/\s|\./g, '');
    let unit = unitRaw;
    if (/^(ملغ|مغ|مجم|ملجم|ملغم|mg)$/.test(unitRaw)) unit = 'mg';
    else if (/^(mcg|µg|ميكروغرام)$/.test(unitRaw)) unit = 'mcg';
    else if (/^(g|gm|gr|غم|غ|جم|جرام|غرام)$/.test(unitRaw)) unit = 'g';
    else if (/^(ml|مل)$/.test(unitRaw)) unit = 'ml';
    else if (/^(kcal|cal|كسعر|سعر|سعرة|سعره|كيلوسعر)$/.test(unitRaw)) unit = 'kcal';
    else if (/^(kj|كيلوجول|كج|كج)$/.test(unitRaw)) unit = 'kj';
    out.push({ value: parseFloat(m[1]), unit, raw: m[1] });
  }
  return out;
}

const ARABIC_RE = /[\u0600-\u06FF]/;

/**
 * @param lineIsRtl tells whether a line's words come right-to-left (from OCR word positions).
 * Values of every line are put in visual left-to-right order, so columns line up
 * the same way in Arabic, English and bilingual tables.
 */
export function parseLabel(raw: string, lineConfidence?: (line: string) => number | null, lineIsRtl?: (line: string) => boolean | null): ParsedLabel {
  const text = normalizeOcrText(raw);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fields: ParsedLabel['fields'] = {};
  let servingSize: ParsedLabel['servingSize'] = null;
  let columns = 0;
  const textSuggestions: string[] = [];
  let seenNutrient = false;
  const gAlternatives = new Map<FieldKey, (number | null)[]>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const conf = lineConfidence ? lineConfidence(lines[i]) : null;
    const rtl = lineIsRtl?.(lines[i]) ?? ARABIC_RE.test(line);

    // Serving size
    if (!servingSize && SERVING_RE.test(line) && !/per\s*serving|servings\s*per|عدد\s*الحصص/i.test(line)) {
      const nums = extractNumbers(line).filter((n) => n.unit === 'g' || n.unit === 'ml');
      const inParens = line.match(/\((\d+(?:\.\d+)?)\s*(g|gm|ml|غ|جم|جرام|غرام|مل)\)/i);
      if (inParens) servingSize = { value: parseFloat(inParens[1]), unit: /ml|مل/i.test(inParens[2]) ? 'ml' : 'g' };
      else if (nums.length) servingSize = { value: nums[0].value, unit: nums[0].unit === 'ml' ? 'ml' : 'g' };
      else {
        // unit lost by OCR (e.g. "غ" misread) — accept a bare number, unit inferred from the line
        const bare = extractNumbers(stripUnitParens(line)).filter((n) => !n.unit);
        if (bare.length === 1) servingSize = { value: bare[0].value, unit: /ml|مل/i.test(line) ? 'ml' : 'g' };
      }
      if (!servingSize) {
        // number may be on the next line
        const next = lines[i + 1] ? extractNumbers(lines[i + 1]).filter((n) => n.unit === 'g' || n.unit === 'ml') : [];
        if (next.length) servingSize = { value: next[0].value, unit: next[0].unit === 'ml' ? 'ml' : 'g' };
      }
    }

    const pat = PATTERNS.find((p) => p.re.test(line) && !(p.exclude && p.exclude.test(line)));
    if (!pat) {
      if (!seenNutrient && !/\d/.test(line) && line.replace(/[^\p{L}]/gu, '').length >= 3 && textSuggestions.length < 8 && !/nutrition|facts|حقائق|معلومات|القيم|الغذائية|ingredients|المكونات/i.test(line)) textSuggestions.push(line);
      continue;
    }
    seenNutrient = true;
    let nums = dropBorderOnes(line, extractNumbers(stripUnitParens(line)));
    // Numbers sometimes land on the following line in OCR output.
    if (!nums.filter((n) => n.unit !== '%').length && lines[i + 1] && !PATTERNS.some((p) => p.re.test(lines[i + 1]))) nums = extractNumbers(stripUnitParens(lines[i + 1]));
    // Energy values often wrap above the word "kcal"/"Energy": "1975 kJ / 472" ⏎ "Energy kcal".
    if (pat.key === 'kcal' && !nums.filter((n) => n.unit !== '%').length && lines[i - 1] && /kj|kcal|سعر|\d\s*\/\s*\d/i.test(lines[i - 1]) && !isNutrientLine(lines[i - 1])) nums = extractNumbers(stripUnitParens(lines[i - 1]));
    nums = nums.filter((n) => n.unit !== '%' && n.unit !== 'mcg');
    if (!nums.length) continue;

    let key = pat.key;
    let candidates: number[] = [];
    let derived: string | undefined;

    if (key === 'kcal') {
      if (fields.kcal) continue; // first energy line wins
      const kcal = nums.filter((n) => n.unit === 'kcal').map((n) => n.value);
      const kj = nums.filter((n) => n.unit === 'kj').map((n) => n.value);
      const plain = nums.filter((n) => !n.unit || n.unit === 'g').map((n) => n.value);
      if (kcal.length) candidates = kcal;
      else if (plain.length) {
        // EU style "1250 kJ / 299" (kJ then kcal) — keep the smaller of each ~4.184 ratio pair
        const seq = nums.filter((n) => n.unit !== 'kcal').map((n) => n.value);
        const pairs: number[] = [];
        for (let j = 0; j < seq.length - 1; j++) {
          const r = Math.max(seq[j], seq[j + 1]) / Math.max(0.001, Math.min(seq[j], seq[j + 1]));
          if (r > 3.9 && r < 4.4) { pairs.push(Math.min(seq[j], seq[j + 1])); j++; }
        }
        candidates = pairs.length ? pairs : /kj|كيلو\s*جول/i.test(line) && !/kcal|سعر/i.test(line) ? plain.map((v) => v / 4.184) : plain;
        if (!pairs.length && /kj|كيلو\s*جول/i.test(line) && !/kcal|سعر/i.test(line)) derived = 'حُوِّلت من الكيلوجول (÷ 4.184)';
      } else if (kj.length) { candidates = kj.map((v) => v / 4.184); derived = 'حُوِّلت من الكيلوجول (÷ 4.184)'; }
    } else if (key === 'salt') {
      if (fields.sodium) continue;
      candidates = nums.filter((n) => n.unit === 'g' || !n.unit).map((n) => n.value * 400);
      key = 'sodium';
      derived = 'محسوب من الملح: الصوديوم (ملغ) = الملح (غ) × 400';
    } else if (key === 'sodium' || key === 'cholesterol') {
      candidates = nums.map((n) => (n.unit === 'g' ? n.value * 1000 : n.value));
    } else {
      let grams = nums.filter((n) => n.unit !== 'kcal' && n.unit !== 'kj' && n.unit !== 'mg');
      if (!grams.length) grams = nums.map((n) => (n.unit === 'mg' ? { ...n, value: n.value / 1000 } : n));
      // A "g" right after a number is often read as "9": "10g" → "109". Grams of a nutrient can't exceed 100.
      candidates = grams.map((n) => {
        const fixed = gFixed(n);
        // "3.59" with no unit: labels print grams with one decimal, so the last 9 is the "g".
        if (fixed != null && (n.value > 100 || /^\d+\.\d9$/.test(n.raw))) { derived = 'صُحِّحت تلقائيًا: يبدو أن الحرف g قُرئ رقم 9'; return fixed; }
        return n.value;
      });
      const alts = grams.map(gFixed);
      if (alts.some((a) => a != null)) gAlternatives.set(key as FieldKey, alts);
    }
    if (!candidates.length) continue;
    if (fields[key as FieldKey] && key !== 'sodium') continue; // keep first occurrence
    if (rtl && candidates.length > 1) {
      candidates = candidates.slice().reverse();
      const alts = gAlternatives.get(key as FieldKey);
      if (alts) gAlternatives.set(key as FieldKey, alts.slice().reverse());
    }
    fields[key as FieldKey] = { candidates: candidates.map((v) => Math.round(v * 100) / 100), line, confidence: conf, derived };
    columns = Math.max(columns, candidates.length);
  }

  repairWithEnergy(fields, gAlternatives);
  repairWithLimits(fields, gAlternatives);

  // Basis hints: which column is per 100 g/ml and which is per serving
  const basisHints: LabelBasis[] = [];
  const header = lines.find((l) => (PER100G_RE.test(l) || PER100ML_RE.test(l)) && PERSERVING_RE.test(l));
  if (header) {
    const i100 = header.search(/100(?![\d.])/);
    const iServ = header.search(PERSERVING_RE);
    const is100ml = PER100ML_RE.test(header) && !PER100G_RE.test(header);
    const b100: LabelBasis = is100ml ? '100ml' : '100g';
    const hdrRtl = lineIsRtl?.(header) ?? ARABIC_RE.test(header);
    if (i100 >= 0 && iServ >= 0) basisHints.push(...((i100 < iServ) !== hdrRtl ? [b100, 'serving' as const] : ['serving' as const, b100]));
  } else {
    if (lines.some((l) => PER100ML_RE.test(l))) basisHints.push('100ml');
    else if (lines.some((l) => PER100G_RE.test(l))) basisHints.push('100g');
    if (lines.some((l) => PERSERVING_RE.test(l))) basisHints.push('serving');
  }

  return { fields, basisHints, servingSize, columns, textSuggestions, normalizedText: text };
}

export interface ValidationIssue { level: 'error' | 'warning'; message: string }

export function validateNutrition(v: { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; satFat?: number | null; sugar?: number | null; fiber?: number | null }, basis: LabelBasis, servingSize: number | null): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const req: [keyof typeof v, string][] = [['kcal', 'الطاقة'], ['protein', 'البروتين'], ['carbs', 'الكربوهيدرات'], ['fat', 'الدهون']];
  for (const [k, label] of req) {
    if (v[k] == null) issues.push({ level: 'error', message: `قيمة ${label} مفقودة. أدخلها من الملصق، ولا تُقدِّرها.` });
    else if ((v[k] as number) < 0) issues.push({ level: 'error', message: `قيمة ${label} لا يمكن أن تكون سالبة.` });
  }
  if (basis === 'serving' && !(servingSize && servingSize > 0)) issues.push({ level: 'error', message: 'القيم مُدخلة لكل حصة؛ يلزم إدخال حجم الحصة بالغرام أو المليلتر لتحويلها إلى قيم لكل 100.' });
  const amount = basis === 'serving' ? servingSize || 100 : 100;
  const grams = (v.protein ?? 0) + (v.carbs ?? 0) + (v.fat ?? 0);
  if (grams > amount * 1.02) issues.push({ level: 'error', message: `مجموع البروتين والكربوهيدرات والدهون (${grams.toFixed(1)} غ) أكبر من كمية المرجع (${amount} غ). يُرجَّح وجود خطأ في القراءة.` });
  if (v.satFat != null && v.fat != null && v.satFat > v.fat + 0.05) issues.push({ level: 'error', message: 'الدهون المشبعة أكبر من الدهون الكلية، وهذا غير ممكن.' });
  if (v.sugar != null && v.carbs != null && v.sugar > v.carbs + 0.5) issues.push({ level: 'warning', message: 'السكريات أكبر من الكربوهيدرات الكلية؛ تحقّق من القيمتين.' });
  if (v.kcal != null && v.protein != null && v.carbs != null && v.fat != null) {
    const est = v.protein * 4 + v.carbs * 4 + v.fat * 9 + (v.fiber ?? 0) * 2;
    const diff = Math.abs(est - v.kcal);
    if (diff > Math.max(25, v.kcal * 0.2)) issues.push({ level: 'warning', message: `الطاقة المذكورة (${v.kcal.toFixed(0)}) تختلف عن المحسوبة من المغذيات الكبرى (≈ ${est.toFixed(0)}). قد يكون ذلك بسبب كحولات سكرية أو تقريب في الملصق، أو خطأ في القراءة.` });
  }
  return issues;
}

/** A table border at the start/end of a line is often read as "1": drop it when the line has other values. */
function dropBorderOnes(line: string, nums: Num[]): Num[] {
  if (nums.length < 2) return nums;
  const t = line.trim();
  const out = nums.slice();
  const isBorder = (n: Num) => n.raw === '1' && !n.unit;
  if (isBorder(out[out.length - 1]) && /(?:^|\s)1\s*[^\d\s]{0,3}$/.test(t) && out.slice(0, -1).some((n) => n.unit || n.raw.includes('.'))) out.pop();
  if (out.length > 1 && isBorder(out[0]) && /^[^\d\s]{0,3}\s*1(?:\s|$)/.test(t) && out.slice(1).some((n) => n.unit || n.raw.includes('.'))) out.shift();
  return out;
}

/** "109" → 10 when the trailing 9 is probably a misread "g" (no unit was read after the number). */
function gFixed(n: Num): number | null {
  if (n.unit || !/^\d+(?:\.\d+)?9$/.test(n.raw) || n.raw.length < 2) return null;
  const v = parseFloat(n.raw.slice(0, -1));
  return Number.isFinite(v) ? v : null;
}

const MACRO_KEYS: FieldKey[] = ['protein', 'carbs', 'fat'];

/** A part can't exceed its whole (sugar ≤ carbs, saturated ≤ fat…): use the "g read as 9" fix when it resolves that. */
function repairWithLimits(fields: ParsedLabel['fields'], alts: Map<FieldKey, (number | null)[]>) {
  const rules: [FieldKey, FieldKey][] = [['sugar', 'carbs'], ['addedSugar', 'sugar'], ['fiber', 'carbs'], ['satFat', 'fat'], ['transFat', 'fat']];
  for (const [part, whole] of rules) {
    const p = fields[part], w = fields[whole];
    if (!p || !w) continue;
    p.candidates.forEach((v, col) => {
      const lim = w.candidates[col];
      if (lim == null || v <= lim + 0.05) return;
      const alt = alts.get(part)?.[col];
      if (alt != null && alt <= lim + 0.05) { p.candidates[col] = alt; p.derived = 'صُحِّحت تلقائيًا: يبدو أن الحرف g قُرئ رقم 9'; }
    });
  }
}

/** Energy computed from the macros vs the stated energy, as a relative error (null if not computable). */
export function energyMismatch(f: ParsedLabel['fields'], col = 0): number | null {
  const k = f.kcal?.candidates[col], p = f.protein?.candidates[col], c = f.carbs?.candidates[col], fat = f.fat?.candidates[col];
  if (k == null || p == null || c == null || fat == null) return null;
  const est = p * 4 + c * 4 + fat * 9 + (f.fiber?.candidates[col] ?? 0) * 2;
  return Math.abs(est - k) / Math.max(k, 40);
}

/** If energy and macros disagree, try the "g read as 9" alternatives and keep a fix that makes them agree. */
function repairWithEnergy(fields: ParsedLabel['fields'], alts: Map<FieldKey, (number | null)[]>) {
  const cols = Math.max(0, ...Object.values(fields).map((f) => f?.candidates.length ?? 0));
  for (let col = 0; col < cols; col++) {
    const before = energyMismatch(fields, col);
    if (before == null || before < 0.2) continue;
    let best: { key: FieldKey; value: number; err: number } | null = null;
    for (const key of MACRO_KEYS) {
      const alt = alts.get(key)?.[col];
      const f = fields[key];
      if (alt == null || !f || f.candidates[col] === alt) continue;
      const old = f.candidates[col];
      f.candidates[col] = alt;
      const err = energyMismatch(fields, col);
      f.candidates[col] = old;
      if (err != null && err < 0.12 && (!best || err < best.err)) best = { key, value: alt, err };
    }
    if (best) {
      const f = fields[best.key]!;
      f.candidates[col] = best.value;
      f.derived = 'صُحِّحت تلقائيًا: يبدو أن الحرف g قُرئ رقم 9 (تتطابق الطاقة مع المغذيات بعد التصحيح)';
    }
  }
}

const REQUIRED_KEYS: FieldKey[] = ['kcal', 'protein', 'carbs', 'fat'];

/** Quality score of a reading: fields found, energy/macro agreement, basis found, OCR confidence. */
export function scoreParse(p: ParsedLabel, ocrConfidence = 0): number {
  let s = 0;
  for (const [k, f] of Object.entries(p.fields) as [FieldKey, FieldResult][]) {
    if (!f || f.candidates[0] == null) continue;
    s += REQUIRED_KEYS.includes(k) ? 3 : 1;
  }
  const err = energyMismatch(p.fields);
  if (err != null) s += err < 0.12 ? 5 : err < 0.25 ? 2 : -3;
  const v = (k: FieldKey) => p.fields[k]?.candidates[0];
  if ((v('satFat') ?? 0) > (v('fat') ?? Infinity) + 0.05) s -= 2;
  if ((v('protein') ?? 0) + (v('carbs') ?? 0) + (v('fat') ?? 0) > 105 && !p.basisHints.includes('serving')) s -= 2;
  if (p.basisHints.length) s += 1;
  if (p.servingSize) s += 0.5;
  return s + Math.max(0, ocrConfidence) / 25;
}

/** A reading is complete when the four main values are found and agree with each other. */
export function isComplete(p: ParsedLabel) {
  if (!REQUIRED_KEYS.every((k) => p.fields[k]?.candidates[0] != null)) return false;
  const err = energyMismatch(p.fields);
  return err != null && err < 0.12;
}

/** Marks values of the best reading that other readings disagree with as uncertain (lower confidence). */
export function flagDisagreements(best: ParsedLabel, others: ParsedLabel[]) {
  for (const [k, f] of Object.entries(best.fields) as [FieldKey, FieldResult][]) {
    if (!f) continue;
    const v = f.candidates[0];
    const conflict = others.some((o) => {
      const ov = o.fields[k]?.candidates[0];
      return ov != null && v != null && Math.abs(ov - v) > Math.max(0.15, Math.abs(v) * 0.03);
    });
    if (conflict) { f.confidence = Math.min(f.confidence ?? 60, 60); f.derived = [f.derived, 'اختلفت قراءات الصورة لهذه القيمة — تحقّق منها'].filter(Boolean).join('؛ '); }
  }
}

/** Fills fields missing from the best reading with values from other readings (marked uncertain). */
export function mergeParses(best: ParsedLabel, others: ParsedLabel[]): ParsedLabel {
  const fields = { ...best.fields };
  for (const o of others) {
    for (const [k, f] of Object.entries(o.fields) as [FieldKey, FieldResult][]) {
      if (fields[k] || !f) continue;
      fields[k] = { ...f, confidence: Math.min(f.confidence ?? 50, 50), derived: [f.derived, 'من محاولة قراءة أخرى — تحقّق منها'].filter(Boolean).join('؛ ') };
    }
  }
  const pick = <T,>(get: (p: ParsedLabel) => T | null | undefined, empty: (v: T) => boolean) => {
    const own = get(best);
    if (own != null && !empty(own)) return own;
    for (const o of others) { const v = get(o); if (v != null && !empty(v)) return v; }
    return own ?? null;
  };
  const columns = Math.max(best.columns, ...Object.values(fields).map((f) => f?.candidates.length ?? 0));
  return {
    ...best, fields, columns,
    basisHints: pick((p) => p.basisHints, (v) => !v.length) as LabelBasis[],
    servingSize: pick((p) => p.servingSize, () => false),
    textSuggestions: best.textSuggestions.length ? best.textSuggestions : (others.find((o) => o.textSuggestions.length)?.textSuggestions ?? []),
  };
}
