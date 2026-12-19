import { useState } from 'react';
import { Save, Camera, Barcode, AlertCircle, HelpCircle, UtensilsCrossed } from 'lucide-react';
import { Field, NumInput, Select, Note, toast } from './ui';
import { putItem, uid } from '../lib/db';
import { validateNutrition, type LabelBasis } from '../lib/ocrParse';
import { barcodeSupported, detectBarcode, makeThumbnail } from '../lib/ocr';
import { CATEGORIES } from '../lib/reference';
import type { Product } from '../lib/types';

export type LabelValues = { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; satFat: number | null; fiber: number | null; sugar: number | null; sodium: number | null };
export const EMPTY_VALUES: LabelValues = { kcal: null, protein: null, carbs: null, fat: null, satFat: null, fiber: null, sugar: null, sodium: null };

export interface ProductDraft {
  id?: string;
  nameAr: string;
  nameEn: string;
  brand: string;
  category: string;
  basis: LabelBasis; // how the entered values are expressed
  servingUnit: 'g' | 'ml'; // unit of servingSize (and of product when basis = serving)
  servingSize: number | null;
  servingLabel: string;
  values: LabelValues;
  ingredients: string;
  notes: string;
  image?: string;
  barcode: string;
  favorite?: boolean;
  fromCatalog?: boolean; // saving creates/updates the user's private copy of a shared item
  source?: Product['source'];
  createdAt?: number;
}

export const draftFromProduct = (p?: Product): ProductDraft => p ? {
  id: p.id, nameAr: p.nameAr ?? '', nameEn: p.nameEn ?? '', brand: p.brand ?? '', category: p.category ?? '', basis: p.basis === 'ml' ? '100ml' : '100g', servingUnit: p.basis,
  servingSize: p.servingSize ?? null, servingLabel: p.servingLabel ?? '', ingredients: p.ingredients ?? '', notes: p.notes ?? '', image: p.image, barcode: p.barcode ?? '', favorite: p.favorite, fromCatalog: p.fromCatalog || p.origin === 'catalog' || p.origin === 'catalog-edited', source: p.source, createdAt: p.createdAt,
  values: { kcal: p.per100.kcal, protein: p.per100.protein, carbs: p.per100.carbs, fat: p.per100.fat, satFat: p.per100.satFat ?? null, fiber: p.per100.fiber ?? null, sugar: p.per100.sugar ?? null, sodium: p.per100.sodium ?? null },
} : { nameAr: '', nameEn: '', brand: '', category: '', basis: '100g', servingUnit: 'g', servingSize: null, servingLabel: '', values: { ...EMPTY_VALUES }, ingredients: '', notes: '', barcode: '' };

export function productFromDraft(d: ProductDraft): Product {
  const unit: 'g' | 'ml' = d.basis === '100ml' ? 'ml' : d.basis === '100g' ? 'g' : d.servingUnit;
  const f = d.basis === 'serving' ? 100 / (d.servingSize as number) : 1;
  const conv = (v: number | null) => (v == null ? null : Math.round(v * f * 100) / 100);
  const v = d.values;
  return {
    id: d.id || uid(), nameAr: d.nameAr.trim() || undefined, nameEn: d.nameEn.trim() || undefined, brand: d.brand.trim(), category: d.category, basis: unit,
    servingSize: d.servingSize, servingLabel: d.servingLabel, ingredients: d.ingredients, notes: d.notes, image: d.image, barcode: d.barcode.trim(), favorite: d.favorite,
    per100: { kcal: conv(v.kcal) as number, protein: conv(v.protein) as number, carbs: conv(v.carbs) as number, fat: conv(v.fat) as number, satFat: conv(v.satFat), fiber: conv(v.fiber), sugar: conv(v.sugar), sodium: conv(v.sodium) },
    source: d.source ?? 'manual', createdAt: d.createdAt ?? Date.now(),
    ...(d.fromCatalog ? { fromCatalog: true } : {}),
  };
}

const VALUE_FIELDS: { key: keyof LabelValues; label: string; unit: string; required?: boolean }[] = [
  { key: 'kcal', label: 'الطاقة', unit: 'سعرة', required: true },
  { key: 'protein', label: 'البروتين', unit: 'غ', required: true },
  { key: 'carbs', label: 'الكربوهيدرات', unit: 'غ', required: true },
  { key: 'fat', label: 'الدهون الكلية', unit: 'غ', required: true },
  { key: 'satFat', label: 'الدهون المشبعة', unit: 'غ' },
  { key: 'fiber', label: 'الألياف', unit: 'غ' },
  { key: 'sugar', label: 'السكريات', unit: 'غ' },
  { key: 'sodium', label: 'الصوديوم', unit: 'ملغ' },
];

export function ProductForm({ initial, flags, onSaved, onSaveAndLog, submitLabel = 'حفظ في قاعدة البيانات', onSubmit }: {
  initial: ProductDraft;
  flags?: Partial<Record<keyof LabelValues, 'missing' | 'uncertain'>> & { name?: 'missing' };
  onSaved?: (p: Product) => void;
  onSaveAndLog?: (p: Product) => void;
  submitLabel?: string;
  /** Custom persistence (e.g. admin saving to the shared catalog). Default: the user's own products. */
  onSubmit?: (p: Product) => Promise<void>;
}) {
  const [d, setD] = useState<ProductDraft>(initial);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const set = (p: Partial<ProductDraft>) => setD((x) => ({ ...x, ...p }));
  const setV = (k: keyof LabelValues, v: number | null) => { setD((x) => ({ ...x, values: { ...x.values, [k]: v } })); setTouched((t) => new Set(t).add(k)); };
  const issues = validateNutrition(d.values, d.basis, d.servingSize);
  const errors = issues.filter((i) => i.level === 'error');
  const nameMissing = !d.nameAr.trim() && !d.nameEn.trim();

  const save = async (andLog: boolean) => {
    if (nameMissing) return toast('أدخل اسم المنتج بالعربية أو الإنجليزية');
    if (errors.length) return toast('صحّح الأخطاء الموضحة قبل الحفظ');
    const p = productFromDraft(d);
    try {
      if (onSubmit) await onSubmit(p);
      else await putItem('products', p);
    } catch (e: any) { return toast(e?.message || 'تعذّر الحفظ'); }
    toast(onSubmit ? 'تم الحفظ' : d.fromCatalog ? 'تم حفظ نسختك الخاصة من هذا الصنف' : 'تم حفظ المنتج في قاعدة البيانات');
    if (andLog) onSaveAndLog?.(p); else onSaved?.(p);
  };

  const onImage = async (file?: File) => {
    if (!file) return;
    set({ image: await makeThumbnail(file) });
    if (barcodeSupported() && !d.barcode) {
      const code = await detectBarcode(file).catch(() => null);
      if (code) { set({ barcode: code }); toast('تم التعرف على الباركود من الصورة'); }
    }
  };
  const onBarcodeImage = async (file?: File) => {
    if (!file) return;
    const code = await detectBarcode(file).catch(() => null);
    if (code) { set({ barcode: code }); toast('تم التعرف على الباركود'); } else toast('لم يُعثر على باركود في الصورة');
  };

  const unitLabel = d.basis === '100ml' ? '100 مل' : d.basis === '100g' ? '100 غ' : 'الحصة';

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={<>اسم المنتج بالعربية {flags?.name && nameMissing && <FlagBadge kind="missing" />}</>}><input className="input" value={d.nameAr} onChange={(e) => set({ nameAr: e.target.value })} placeholder="مثال: لبنة قليلة الدسم" /></Field>
        <Field label="اسم المنتج بالإنجليزية"><input className="input" dir="ltr" value={d.nameEn} onChange={(e) => set({ nameEn: e.target.value })} placeholder="e.g. Low-fat Labneh" /></Field>
        <Field label="العلامة التجارية"><input className="input" value={d.brand} onChange={(e) => set({ brand: e.target.value })} placeholder="مثال: Almarai / المراعي" /></Field>
        <Field label="الفئة">
          <select className="input" value={d.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">— اختر —</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
      </div>

      <div className="rounded-2xl border border-slate-200 p-3 dark:border-slate-800">
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          <Field label="القيم الغذائية مذكورة لكل">
            <Select value={d.basis} onChange={(v) => set({ basis: v, servingUnit: v === '100ml' ? 'ml' : v === '100g' ? 'g' : d.servingUnit })} options={[{ value: '100g', label: '100 غرام' }, { value: '100ml', label: '100 مليلتر' }, { value: 'serving', label: 'حصة واحدة' }]} />
          </Field>
          <Field label={`حجم الحصة${d.basis === 'serving' ? ' (مطلوب)' : ' (اختياري)'}`}>
            <div className="flex gap-2">
              <NumInput value={d.servingSize} onChange={(v) => set({ servingSize: v })} />
              <select className="input !w-24" value={d.servingUnit} onChange={(e) => set({ servingUnit: e.target.value as 'g' | 'ml' })} disabled={d.basis !== 'serving'}>
                <option value="g">غ</option><option value="ml">مل</option>
              </select>
            </div>
          </Field>
          <Field label="وصف الحصة (اختياري)"><input className="input" value={d.servingLabel} onChange={(e) => set({ servingLabel: e.target.value })} placeholder="مثال: لوح واحد، علبة" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {VALUE_FIELDS.map((f) => {
            const flag = flags?.[f.key];
            const showFlag = flag && !touched.has(f.key);
            return (
              <Field key={f.key} label={<span className="flex items-center gap-1">{f.label}{f.required && <span className="text-rose-500">*</span>}{showFlag && <FlagBadge kind={flag} />}</span>}>
                <div className={showFlag ? (flag === 'missing' ? 'rounded-xl ring-2 ring-rose-300 dark:ring-rose-800' : 'rounded-xl ring-2 ring-amber-300 dark:ring-amber-700') : ''}>
                  <NumInput value={d.values[f.key]} onChange={(v) => setV(f.key, v)} suffix={f.unit} />
                </div>
              </Field>
            );
          })}
        </div>
        <p className="mt-2 text-xs muted">أدخل القيم كما هي مكتوبة على الملصق لكل {unitLabel}. {d.basis === 'serving' && 'ستُحوَّل تلقائيًا إلى قيم لكل 100 عند الحفظ.'} لا تُقدِّر أي قيمة غير مذكورة؛ اترك الحقول الاختيارية فارغة.</p>
      </div>

      {issues.length > 0 && (
        <div className="space-y-1.5">
          {issues.map((i) => <Note key={i.message} tone={i.level === 'error' ? 'warn' : 'info'}>{i.message}</Note>)}
        </div>
      )}

      <details className="rounded-2xl border border-slate-200 p-3 dark:border-slate-800">
        <summary className="cursor-pointer text-sm font-semibold">معلومات إضافية (المكونات، الصورة، الباركود، الملاحظات)</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="المكونات" className="sm:col-span-2"><textarea className="input min-h-[60px]" value={d.ingredients} onChange={(e) => set({ ingredients: e.target.value })} /></Field>
          <Field label="الباركود">
            <div className="flex gap-2">
              <input className="input" dir="ltr" value={d.barcode} onChange={(e) => set({ barcode: e.target.value })} inputMode="numeric" />
              {barcodeSupported() && (
                <label className="btn-secondary shrink-0 cursor-pointer" title="قراءة الباركود من صورة"><Barcode size={16} /><input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onBarcodeImage(e.target.files?.[0])} /></label>
              )}
            </div>
          </Field>
          <Field label="صورة المنتج">
            <div className="flex items-center gap-2">
              {d.image && <img src={d.image} alt="" className="h-12 w-12 rounded-lg object-cover" />}
              <label className="btn-secondary cursor-pointer"><Camera size={16} />{d.image ? 'تغيير' : 'إضافة صورة'}<input type="file" accept="image/*" className="hidden" onChange={(e) => onImage(e.target.files?.[0])} /></label>
              {d.image && <button className="btn-ghost btn-sm" onClick={() => set({ image: undefined })}>إزالة</button>}
            </div>
          </Field>
          <Field label="ملاحظات" className="sm:col-span-2"><input className="input" value={d.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
      </details>

      <div className="flex flex-wrap justify-end gap-2">
        {onSaveAndLog && <button className="btn-secondary" onClick={() => save(true)}><UtensilsCrossed size={16} />حفظ وتسجيل كمية مستهلكة</button>}
        <button className="btn-primary" onClick={() => save(false)}><Save size={16} />{submitLabel}</button>
      </div>
    </div>
  );
}

export function FlagBadge({ kind }: { kind: 'missing' | 'uncertain' }) {
  return kind === 'missing'
    ? <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-1.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300"><AlertCircle size={10} />مفقودة</span>
    : <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950 dark:text-amber-300"><HelpCircle size={10} />غير مؤكدة</span>;
}
