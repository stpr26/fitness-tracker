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

interface Num { value: number; unit: string }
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
    out.push({ value: parseFloat(m[1]), unit });
  }
  return out;
}

export function parseLabel(raw: string, lineConfidence?: (line: string) => number | null): ParsedLabel {
  const text = normalizeOcrText(raw);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fields: ParsedLabel['fields'] = {};
  let servingSize: ParsedLabel['servingSize'] = null;
  let columns = 0;
  const textSuggestions: string[] = [];
  let seenNutrient = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const conf = lineConfidence ? lineConfidence(lines[i]) : null;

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
    let nums = extractNumbers(stripUnitParens(line));
    // Numbers sometimes land on the following line in OCR output.
    if (!nums.filter((n) => n.unit !== '%').length && lines[i + 1] && !PATTERNS.some((p) => p.re.test(lines[i + 1]))) nums = extractNumbers(stripUnitParens(lines[i + 1]));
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
        // EU style "1250 / 299" (kJ then kcal) — keep the smaller of ~4.184 ratio pairs
        const pairs: number[] = [];
        for (let j = 0; j < plain.length - 1; j++) {
          const r = plain[j] / plain[j + 1];
          if (r > 3.9 && r < 4.4) { pairs.push(plain[j + 1]); j++; }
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
      candidates = nums.filter((n) => n.unit !== 'kcal' && n.unit !== 'kj' && n.unit !== 'mg').map((n) => n.value);
      if (!candidates.length) candidates = nums.map((n) => (n.unit === 'mg' ? n.value / 1000 : n.value));
    }
    if (!candidates.length) continue;
    if (fields[key as FieldKey] && key !== 'sodium') continue; // keep first occurrence
    fields[key as FieldKey] = { candidates: candidates.map((v) => Math.round(v * 100) / 100), line, confidence: conf, derived };
    columns = Math.max(columns, candidates.length);
  }

  // Basis hints: which column is per 100 g/ml and which is per serving
  const basisHints: LabelBasis[] = [];
  const header = lines.find((l) => (PER100G_RE.test(l) || PER100ML_RE.test(l)) && PERSERVING_RE.test(l));
  if (header) {
    const i100 = header.search(/100(?![\d.])/);
    const iServ = header.search(PERSERVING_RE);
    const is100ml = PER100ML_RE.test(header) && !PER100G_RE.test(header);
    const b100: LabelBasis = is100ml ? '100ml' : '100g';
    if (i100 >= 0 && iServ >= 0) basisHints.push(...(i100 < iServ ? [b100, 'serving' as const] : ['serving' as const, b100]));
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
