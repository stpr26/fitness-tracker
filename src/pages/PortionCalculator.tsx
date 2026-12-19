import { useState } from 'react';
import { Plus, RotateCcw, Database } from 'lucide-react';
import { Card, PageHeader, Field, NumInput, Select, Note, Modal, toast } from '../components/ui';
import { putItem, uid } from '../lib/db';
import { useProducts } from '../lib/catalog';
import { fmt, productName, todayISO } from '../lib/format';
import { searchProducts } from '../components/FoodPicker';
import { MEALS, type MealType } from '../lib/types';

type V = { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; satFat: number | null; fiber: number | null; sugar: number | null; sodium: number | null };
const EMPTY: V = { kcal: null, protein: null, carbs: null, fat: null, satFat: null, fiber: null, sugar: null, sodium: null };
const ROWS: { key: keyof V; label: string; unit: string; digits: number }[] = [
  { key: 'kcal', label: 'السعرات الحرارية', unit: 'سعرة', digits: 1 },
  { key: 'protein', label: 'البروتين', unit: 'غ', digits: 2 },
  { key: 'carbs', label: 'الكربوهيدرات', unit: 'غ', digits: 2 },
  { key: 'fat', label: 'الدهون', unit: 'غ', digits: 2 },
  { key: 'satFat', label: 'الدهون المشبعة', unit: 'غ', digits: 2 },
  { key: 'fiber', label: 'الألياف', unit: 'غ', digits: 2 },
  { key: 'sugar', label: 'السكريات', unit: 'غ', digits: 2 },
  { key: 'sodium', label: 'الصوديوم', unit: 'ملغ', digits: 0 },
];

export default function PortionCalculator() {
  const [v, setV] = useState<V>(EMPTY);
  const [refAmount, setRefAmount] = useState<number | null>(100);
  const [unit, setUnit] = useState<'g' | 'ml'>('g');
  const [consumedMode, setConsumedMode] = useState<'amount' | 'servings'>('amount');
  const [consumed, setConsumed] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [productId, setProductId] = useState<string | undefined>();
  const [meal, setMeal] = useState<MealType>('snacks');
  const [date, setDate] = useState(todayISO());
  const [picker, setPicker] = useState(false);

  const consumedAmount = consumed == null ? null : consumedMode === 'servings' ? consumed * (refAmount || 0) : consumed;
  const factor = consumedAmount != null && refAmount ? consumedAmount / refAmount : null;
  const result = (k: keyof V) => (v[k] != null && factor != null ? (v[k] as number) * factor : null);
  const u = unit === 'ml' ? 'مل' : 'غ';

  const addToLog = async () => {
    if (factor == null || v.kcal == null) return toast('أدخل السعرات والكمية المستهلكة');
    await putItem('foods', {
      id: uid(), date, meal, productId, name: name || 'كمية محسوبة', amount: consumedAmount as number, unit, grams: consumedAmount as number, createdAt: Date.now(),
      nutrients: { kcal: result('kcal')!, protein: result('protein') ?? 0, carbs: result('carbs') ?? 0, fat: result('fat') ?? 0, satFat: result('satFat'), fiber: result('fiber'), sugar: result('sugar'), sodium: result('sodium') },
    });
    toast('أُضيفت الكمية إلى سجل الوجبات');
  };

  return (
    <div className="space-y-5">
      <PageHeader title="حاسبة القيم الغذائية للكمية المستهلكة" subtitle="القيمة المستهلكة = القيمة لكل 100 غ × الوزن المستهلك ÷ 100" actions={<button className="btn-secondary" onClick={() => setPicker(true)}><Database size={16} />تعبئة من منتج محفوظ</button>} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="القيم المذكورة على الملصق" actions={<button className="btn-ghost btn-sm" onClick={() => { setV(EMPTY); setConsumed(null); setName(''); setProductId(undefined); setRefAmount(100); }}><RotateCcw size={14} />مسح</button>}>
          <div className="mb-3 grid grid-cols-2 gap-3">
            <Field label="القيم مذكورة لكل" hint="100 عادةً، أو حجم الحصة إن كانت القيم لكل حصة.">
              <NumInput value={refAmount} onChange={setRefAmount} />
            </Field>
            <Field label="الوحدة"><Select value={unit} onChange={setUnit} options={[{ value: 'g', label: 'غرام' }, { value: 'ml', label: 'مليلتر' }]} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {ROWS.map((r) => (
              <Field key={r.key} label={<>{r.label}{r.key === 'kcal' || r.key === 'protein' || r.key === 'carbs' || r.key === 'fat' ? '' : ' (اختياري)'}</>}>
                <NumInput value={v[r.key]} onChange={(x) => setV({ ...v, [r.key]: x })} suffix={r.unit} />
              </Field>
            ))}
          </div>
        </Card>

        <Card title="الكمية المستهلكة والنتيجة">
          <div className="mb-4 grid grid-cols-2 gap-3">
            <Field label="طريقة إدخال الكمية">
              <Select value={consumedMode} onChange={setConsumedMode} options={[{ value: 'amount', label: unit === 'ml' ? 'بالمليلتر' : 'بالغرام' }, { value: 'servings', label: `عدد الحصص (الحصة = ${refAmount ?? '—'} ${u})` }]} />
            </Field>
            <Field label={consumedMode === 'servings' ? 'عدد الحصص' : 'الكمية المستهلكة'}>
              <NumInput value={consumed} onChange={setConsumed} suffix={consumedMode === 'servings' ? 'حصة' : u} autoFocus />
            </Field>
          </div>

          <div className="overflow-hidden rounded-2xl border border-brand-200 dark:border-brand-900">
            <div className="bg-brand-50 px-4 py-2 text-sm font-bold text-brand-800 dark:bg-brand-900/30 dark:text-brand-200">
              القيم في <span className="ltr-num">{consumedAmount != null ? fmt(consumedAmount, 2) : '—'}</span> {u}
            </div>
            <table className="table">
              <tbody>
                {ROWS.map((r) => {
                  const res = result(r.key);
                  if (v[r.key] == null && r.key !== 'kcal' && r.key !== 'protein' && r.key !== 'carbs' && r.key !== 'fat') return null;
                  return (
                    <tr key={r.key}>
                      <td className="font-semibold">{r.label}</td>
                      <td className="text-xl font-extrabold"><span className="ltr-num">{res != null ? fmt(res, r.digits) : '—'}</span> <span className="text-xs font-semibold muted">{r.unit}</span></td>
                      <td className="text-xs muted">{v[r.key] != null && consumedAmount != null && refAmount ? <span className="ltr-num" dir="ltr">{fmt(v[r.key], 2)} × {fmt(consumedAmount, 2)} ÷ {fmt(refAmount, 2)}</span> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-800">
            <div className="text-sm font-bold">إضافة إلى سجل الوجبات</div>
            <Field label="اسم الصنف"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: لبنة" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الوجبة"><Select value={meal} onChange={setMeal} options={MEALS.map((m) => ({ value: m.key, label: m.label }))} /></Field>
              <Field label="التاريخ"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            </div>
            <button className="btn-primary w-full" onClick={addToLog} disabled={factor == null || v.kcal == null}><Plus size={16} />إضافة إلى السجل</button>
          </div>
        </Card>
      </div>
      <Note>الحاسبة لا تحفظ المنتج في قاعدة البيانات. لحفظه للاستخدام المتكرر، أضفه من «قاعدة بيانات المنتجات» أو «ماسح الملصق الغذائي».</Note>

      <ProductPicker open={picker} onClose={() => setPicker(false)} onPick={(p) => {
        setV({ kcal: p.per100.kcal, protein: p.per100.protein, carbs: p.per100.carbs, fat: p.per100.fat, satFat: p.per100.satFat ?? null, fiber: p.per100.fiber ?? null, sugar: p.per100.sugar ?? null, sodium: p.per100.sodium ?? null });
        setRefAmount(100); setUnit(p.basis); setName(productName(p)); setProductId(p.id); setPicker(false);
      }} />
    </div>
  );
}

function ProductPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (p: any) => void }) {
  const products = useProducts();
  const [q, setQ] = useState('');
  const list = searchProducts(products || [], q).slice(0, 50);
  return (
    <Modal open={open} onClose={onClose} title="اختيار منتج">
      <input className="input mb-3" placeholder="بحث…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
        {list.map((p) => <li key={p.id}><button className="w-full px-2 py-2 text-start hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => onPick(p)}><div className="font-semibold">{productName(p)}</div><div className="text-xs muted">{p.brand}</div></button></li>)}
        {!list.length && <li className="p-4 text-center text-sm muted">لا توجد منتجات.</li>}
      </ul>
    </Modal>
  );
}
