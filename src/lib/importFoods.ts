import { normalizeSearch, toNumber } from './format';
import { validateNutrition } from './ocrParse';
import type { Product } from './types';

/**
 * Import of a food database file (CSV / TSV / Excel / JSON) into the shared catalog.
 * Columns are auto-mapped from Arabic/English header names, including the
 * Open Food Facts export format; the admin can adjust every mapping.
 */

export type TargetField =
  | 'nameAr' | 'nameEn' | 'brand' | 'category' | 'barcode'
  | 'kcal' | 'kj' | 'protein' | 'carbs' | 'fat' | 'satFat' | 'fiber' | 'sugar' | 'sodium' | 'salt'
  | 'servingSize' | 'servingLabel' | 'ingredients';

export const TARGETS: { key: TargetField; label: string; required?: boolean; synonyms: string[] }[] = [
  { key: 'nameAr', label: 'الاسم بالعربية', synonyms: ['product_name_ar', 'name_ar', 'arabic name', 'arabic_name', 'الاسم بالعربيه', 'الاسم بالعربية', 'الاسم العربي', 'اسم الصنف', 'الاسم', 'الصنف', 'الطعام', 'اسم الطعام', 'المادة الغذائية', 'اسم المنتج'] },
  { key: 'nameEn', label: 'الاسم بالإنجليزية', synonyms: ['product_name_en', 'name_en', 'english name', 'product_name', 'food name', 'food', 'name', 'description', 'الاسم بالانجليزية', 'الاسم بالإنجليزية', 'الاسم الانجليزي'] },
  { key: 'brand', label: 'العلامة التجارية', synonyms: ['brands', 'brand', 'العلامه التجاريه', 'العلامة التجارية', 'الماركة', 'الشركة'] },
  { key: 'category', label: 'الفئة', synonyms: ['main_category_ar', 'categories_ar', 'category', 'food group', 'food_group', 'group', 'الفئة', 'الفئه', 'المجموعة', 'المجموعه', 'categories'] },
  { key: 'barcode', label: 'الباركود', synonyms: ['code', 'barcode', 'ean', 'gtin', 'الباركود'] },
  { key: 'kcal', label: 'الطاقة (سعرة)', required: true, synonyms: ['energy-kcal_100g', 'energy_kcal_100g', 'energy-kcal', 'energy_kcal', 'kcal', 'calories', 'calorie', 'energy (kcal)', 'energy kcal', 'الطاقة', 'الطاقه', 'السعرات', 'السعرات الحرارية', 'سعرات', 'الطاقة (سعرة)', 'الطاقة كيلو سعر'] },
  { key: 'kj', label: 'الطاقة (كيلوجول)', synonyms: ['energy-kj_100g', 'energy_kj_100g', 'energy-kj', 'energy_kj', 'kj', 'energy (kj)', 'energy_100g', 'كيلوجول', 'الطاقة كيلوجول'] },
  { key: 'protein', label: 'البروتين (غ)', required: true, synonyms: ['proteins_100g', 'protein_100g', 'proteins', 'protein', 'protein (g)', 'البروتين', 'بروتين'] },
  { key: 'carbs', label: 'الكربوهيدرات (غ)', required: true, synonyms: ['carbohydrates_100g', 'carbohydrate_100g', 'carbohydrates', 'carbohydrate', 'carbs', 'total carbohydrate', 'carbohydrate, by difference', 'الكربوهيدرات', 'كربوهيدرات', 'النشويات', 'الكربوهيدرات الكلية'] },
  { key: 'fat', label: 'الدهون (غ)', required: true, synonyms: ['fat_100g', 'fat', 'total fat', 'total lipid', 'total lipid (fat)', 'lipids', 'الدهون', 'الدهون الكلية', 'دهون', 'إجمالي الدهون'] },
  { key: 'satFat', label: 'الدهون المشبعة (غ)', synonyms: ['saturated-fat_100g', 'saturated_fat_100g', 'saturated fat', 'saturated-fat', 'fatty acids, total saturated', 'الدهون المشبعة', 'دهون مشبعة'] },
  { key: 'fiber', label: 'الألياف (غ)', synonyms: ['fiber_100g', 'fibre_100g', 'fiber', 'fibre', 'dietary fiber', 'fiber, total dietary', 'الألياف', 'الالياف', 'ألياف'] },
  { key: 'sugar', label: 'السكريات (غ)', synonyms: ['sugars_100g', 'sugar_100g', 'sugars', 'sugar', 'total sugars', 'sugars, total', 'السكريات', 'السكر', 'سكريات'] },
  { key: 'sodium', label: 'الصوديوم', synonyms: ['sodium_100g', 'sodium', 'sodium, na', 'sodium (mg)', 'الصوديوم', 'صوديوم'] },
  { key: 'salt', label: 'الملح (غ)', synonyms: ['salt_100g', 'salt', 'الملح', 'ملح'] },
  { key: 'servingSize', label: 'حجم الحصة (غ أو مل)', synonyms: ['serving_quantity', 'serving size (g)', 'serving_g', 'portion_g', 'حجم الحصة', 'وزن الحصة', 'الحصة (غ)'] },
  { key: 'servingLabel', label: 'وصف الحصة', synonyms: ['serving_size', 'serving', 'portion', 'وصف الحصة', 'الحصة'] },
  { key: 'ingredients', label: 'المكونات', synonyms: ['ingredients_text_ar', 'ingredients_text', 'ingredients', 'المكونات'] },
];

export interface ParsedTable { headers: string[]; rows: string[][]; format: string }

/** Reads CSV/TSV/TXT, XLSX or JSON into a header row + string rows. */
export async function parseFoodFile(file: File): Promise<ParsedTable> {
  const name = file.name.toLowerCase();
  if (/\.(xlsx|xlsm)$/.test(name)) {
    const { readSheet } = await import('read-excel-file/browser');
    const data = (await readSheet(file)) as unknown[][];
    const headerIdx = data.findIndex((r) => r.filter((c) => c != null && String(c).trim()).length >= 2);
    const headers = (data[headerIdx] || []).map((c) => String(c ?? '').trim());
    const rows = data.slice(headerIdx + 1).map((r) => headers.map((_, i) => (r[i] == null ? '' : String(r[i]))));
    return { headers, rows: rows.filter((r) => r.some((c) => c.trim())), format: 'Excel' };
  }
  if (/\.xls$/.test(name)) throw new Error('صيغة Excel القديمة (.xls) غير مدعومة. احفظ الملف بصيغة .xlsx أو CSV ثم أعد المحاولة.');
  const text = await file.text();
  if (/\.json$/.test(name) || /^\s*[[{]/.test(text)) {
    let json = JSON.parse(text);
    if (json?.format === 'fitness-tracker-ar-backup') json = json.collections?.products ?? [];
    if (!Array.isArray(json)) json = json.products ?? json.items ?? json.foods ?? [];
    const objs = (json as any[]).map((o) => flatten(o));
    const headers = [...new Set(objs.flatMap((o) => Object.keys(o)))];
    return { headers, rows: objs.map((o) => headers.map((h) => (o[h] == null ? '' : String(o[h])))), format: 'JSON' };
  }
  const Papa = (await import('papaparse')).default;
  const res = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: true, delimiter: '' });
  const data = res.data as string[][];
  const headers = (data[0] || []).map((h) => h.trim());
  return { headers, rows: data.slice(1), format: data[0]?.length && text.slice(0, 2000).includes('\t') ? 'TSV' : 'CSV' };
}

function flatten(o: any, prefix = '', out: Record<string, unknown> = {}) {
  for (const [k, v] of Object.entries(o ?? {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = Array.isArray(v) ? v.join(', ') : v;
  }
  return out;
}

const normHeader = (h: string) => normalizeSearch(h).replace(/[_\-]+/g, (m) => m[0]).replace(/\s+/g, ' ').trim();

/** Best column for each target field (exact synonym match first, then "contains"). */
export function autoMap(headers: string[]): Partial<Record<TargetField, number>> {
  const nh = headers.map(normHeader);
  const used = new Set<number>();
  const map: Partial<Record<TargetField, number>> = {};
  const pass = (exact: boolean) => {
    for (const t of TARGETS) {
      if (map[t.key] != null) continue;
      for (const syn of t.synonyms.map(normHeader)) {
        const i = nh.findIndex((h, idx) => !used.has(idx) && (exact ? h === syn : h.length > 2 && (h.startsWith(syn + ' ') || h.startsWith(syn + '(') || (syn.length > 4 && h.includes(syn)))));
        if (i >= 0) { map[t.key] = i; used.add(i); break; }
      }
    }
  };
  pass(true);
  pass(false);
  // Open Food Facts: "energy_100g" is kJ, never kcal
  if (map.kcal != null && /energy_100g$/i.test(headers[map.kcal])) { map.kj = map.kcal; delete map.kcal; }
  return map;
}

export interface ImportOptions {
  basis: '100g' | '100ml' | 'serving';
  sodiumUnit: 'mg' | 'g'; // unit of the sodium column
  defaultCategory: string;
  defaultBrand: string;
  sourceNote: string;
}

export function guessOptions(headers: string[], map: Partial<Record<TargetField, number>>): Partial<ImportOptions> {
  const sodiumHeader = map.sodium != null ? headers[map.sodium] : '';
  return { sodiumUnit: /_100g$|\(g\)|grams?/i.test(sodiumHeader) ? 'g' : 'mg' };
}

export interface RowResult { row: number; product: Product | null; errors: string[]; warnings: string[] }

/** Converts one row into a catalog product (values stored per 100 g/ml), with validation. */
export function convertRow(cells: string[], map: Partial<Record<TargetField, number>>, opt: ImportOptions, rowNumber: number): RowResult {
  const get = (k: TargetField) => (map[k] != null ? (cells[map[k] as number] ?? '').trim() : '');
  const num = (k: TargetField) => { const v = get(k); if (!v) return null; const n = toNumber(v.replace(/[<>~≈]/g, '').replace(/\s*(k?cal|kj|mg|g|غ|ملغ|جم)\s*$/i, '')); return n == null || n < 0 ? null : n; };
  const errors: string[] = [], warnings: string[] = [];
  const nameAr = get('nameAr'), nameEn = get('nameEn');
  if (!nameAr && !nameEn) errors.push('لا يوجد اسم');

  let kcal = num('kcal');
  if (kcal == null && num('kj') != null) { kcal = (num('kj') as number) / 4.184; warnings.push('الطاقة محوّلة من الكيلوجول'); }
  let sodium = num('sodium');
  if (sodium != null && opt.sodiumUnit === 'g') sodium *= 1000;
  if (sodium == null && num('salt') != null) { sodium = (num('salt') as number) * 400; warnings.push('الصوديوم محسوب من الملح'); }
  const servingSize = num('servingSize');
  const v = { kcal, protein: num('protein'), carbs: num('carbs'), fat: num('fat'), satFat: num('satFat'), fiber: num('fiber'), sugar: num('sugar') };
  for (const i of validateNutrition(v, opt.basis, servingSize)) (i.level === 'error' ? errors : warnings).push(i.message);
  if (errors.length) return { row: rowNumber, product: null, errors, warnings };

  const f = opt.basis === 'serving' ? 100 / (servingSize as number) : 1;
  const r = (x: number | null) => (x == null ? null : Math.round(x * f * 100) / 100);
  const barcode = get('barcode').replace(/\D/g, '');
  const product: Product = {
    id: barcode ? `bc-${barcode}` : `imp-${hashId(`${nameAr}|${nameEn}|${get('brand')}`)}`,
    nameAr: nameAr || undefined, nameEn: nameEn || undefined,
    brand: get('brand') || opt.defaultBrand || '',
    category: cleanCategory(get('category')) || opt.defaultCategory || '',
    basis: opt.basis === '100ml' ? 'ml' : 'g',
    servingSize: servingSize ?? null, servingLabel: get('servingLabel') || '',
    per100: { kcal: r(kcal) as number, protein: r(v.protein) as number, carbs: r(v.carbs) as number, fat: r(v.fat) as number, satFat: r(v.satFat), fiber: r(v.fiber), sugar: r(v.sugar), sodium: sodium == null ? null : Math.round(sodium * f) },
    ingredients: get('ingredients') || undefined,
    barcode: barcode || undefined,
    notes: opt.sourceNote || undefined,
    source: 'reference', createdAt: Date.now(),
  };
  return { row: rowNumber, product, errors, warnings };
}

function cleanCategory(c: string) {
  // Open Food Facts lists "en:dairies, en:yogurts" → keep the first readable item
  const first = c.split(',')[0]?.trim() ?? '';
  return first.replace(/^[a-z]{2}:/i, '').replace(/-/g, ' ');
}

/** Stable id from the product identity, so re-importing the same file updates instead of duplicating. */
function hashId(s: string) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}

/** Header row + example rows for the downloadable template (values: USDA FoodData Central, approximate). */
export const TEMPLATE_CSV = '\uFEFF' + [
  'الاسم بالعربية,الاسم بالإنجليزية,العلامة التجارية,الفئة,الطاقة,البروتين,الكربوهيدرات,الدهون,الدهون المشبعة,الألياف,السكريات,الصوديوم,حجم الحصة,وصف الحصة,الباركود',
  'أرز أبيض مطبوخ,"White rice, cooked",,حبوب ونشويات,130,2.7,28.2,0.3,0.1,0.4,0.1,1,150,كوب تقريبًا,',
  'صدر دجاج مشوي بدون جلد,"Chicken breast, roasted",,لحوم ودواجن,165,31,0,3.6,1,0,0,74,120,قطعة متوسطة,',
].join('\n');
