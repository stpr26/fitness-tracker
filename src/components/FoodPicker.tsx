import { useMemo, useState, useEffect } from 'react';
import { Search, Star, Plus, Zap, BookmarkCheck, Trash2 } from 'lucide-react';
import { Modal, Field, NumInput, Select, Tabs, Empty, toast } from './ui';
import { putItem, putMany, removeItem, uid, useCollection } from '../lib/db';
import { useProducts } from '../lib/catalog';
import { scaleNutrients, sumNutrients } from '../lib/calc';
import { fmt, normalizeSearch, productName } from '../lib/format';
import { MEALS, type FoodEntry, type MealType, type Nutrients, type Product } from '../lib/types';

export type PortionUnit = 'g' | 'ml' | 'serving';

export function gramsFor(product: Product, amount: number, unit: PortionUnit) {
  return unit === 'serving' ? amount * (product.servingSize || 0) : amount;
}

export function entryFromProduct(product: Product, amount: number, unit: PortionUnit, date: string, meal: MealType): FoodEntry {
  const grams = gramsFor(product, amount, unit);
  return {
    id: uid(), date, meal, productId: product.id, name: productName(product), brand: product.brand,
    amount, unit, grams, nutrients: scaleNutrients(product.per100, grams), createdAt: Date.now(),
  };
}

export function NutrientLine({ n, className = '' }: { n: Nutrients; className?: string }) {
  return (
    <div className={`flex flex-wrap gap-x-3 gap-y-0.5 text-xs muted ${className}`}>
      <span><span className="ltr-num font-bold text-slate-700 dark:text-slate-200">{fmt(n.kcal)}</span> سعرة</span>
      <span>بروتين <span className="ltr-num">{fmt(n.protein, 1)}</span> غ</span>
      <span>كربوهيدرات <span className="ltr-num">{fmt(n.carbs, 1)}</span> غ</span>
      <span>دهون <span className="ltr-num">{fmt(n.fat, 1)}</span> غ</span>
    </div>
  );
}

/** Searches Arabic and English names, brand, category and barcode; best matches (whole-word / prefix) first. */
export function searchProducts(products: Product[], q: string) {
  const nq = normalizeSearch(q);
  if (!nq) return products;
  const terms = nq.split(' ');
  const scored: { p: Product; score: number }[] = [];
  for (const p of products) {
    const hay = normalizeSearch(`${p.nameAr ?? ''} ${p.nameEn ?? ''} ${p.brand ?? ''} ${p.category ?? ''} ${p.barcode ?? ''}`);
    if (!terms.every((t) => hay.includes(t))) continue;
    const words = hay.split(/[\s()\-،,/]+/);
    let score = 0;
    for (const t of terms) {
      if (words.some((w) => w === t || w === 'ال' + t)) score += 3;
      else if (words.some((w) => w.startsWith(t) || w.startsWith('ال' + t))) score += 2;
    }
    if (normalizeSearch(p.nameAr ?? '').startsWith(nq) || normalizeSearch(p.nameEn ?? '').startsWith(nq)) score += 2;
    scored.push({ p, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.p);
}

/** Portion selector for one product, with live nutrient preview. */
export function PortionForm({ product, date, meal: initialMeal, onDone, submitLabel = 'إضافة إلى السجل' }: { product: Product; date: string; meal: MealType; onDone: () => void; submitLabel?: string }) {
  const unitOpts: { value: PortionUnit; label: string }[] = [{ value: product.basis, label: product.basis === 'ml' ? 'مليلتر' : 'غرام' }];
  if (product.servingSize) unitOpts.push({ value: 'serving', label: `حصة (${product.servingLabel ? product.servingLabel + ' = ' : ''}${product.servingSize} ${product.basis === 'ml' ? 'مل' : 'غ'})` });
  const [unit, setUnit] = useState<PortionUnit>(product.servingSize ? 'serving' : product.basis);
  const [amount, setAmount] = useState<number | null>(product.servingSize ? 1 : 100);
  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [d, setD] = useState(date);
  const grams = amount ? gramsFor(product, amount, unit) : 0;
  const n = scaleNutrients(product.per100, grams);
  const add = async () => {
    if (!amount || amount <= 0) return toast('أدخل كمية صحيحة');
    await putItem('foods', entryFromProduct(product, amount, unit, d, meal));
    toast('أُضيف إلى سجل الوجبات');
    onDone();
  };
  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
        <div className="font-bold">{productName(product)}</div>
        {product.brand && <div className="text-xs muted">{product.brand}</div>}
        <div className="mt-1 text-xs muted">لكل 100 {product.basis === 'ml' ? 'مل' : 'غ'}:</div>
        <NutrientLine n={product.per100} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="الكمية"><NumInput value={amount} onChange={setAmount} autoFocus /></Field>
        <Field label="الوحدة"><Select value={unit} onChange={(v) => { setUnit(v); setAmount(v === 'serving' ? 1 : product.servingSize || 100); }} options={unitOpts} /></Field>
        <Field label="الوجبة"><Select value={meal} onChange={setMeal} options={MEALS.map((m) => ({ value: m.key, label: m.label }))} /></Field>
        <Field label="التاريخ"><input type="date" className="input" value={d} onChange={(e) => setD(e.target.value)} /></Field>
      </div>
      <div className="rounded-xl border border-brand-200 bg-brand-50 p-3 dark:border-brand-900 dark:bg-brand-900/20">
        <div className="mb-1 text-xs font-semibold">القيم للكمية المستهلكة (<span className="ltr-num">{fmt(grams, 1)}</span> {product.basis === 'ml' ? 'مل' : 'غ'}):</div>
        <NutrientLine n={n} />
      </div>
      <div className="flex justify-end"><button className="btn-primary" onClick={add}><Plus size={16} />{submitLabel}</button></div>
    </div>
  );
}

function QuickAdd({ date, meal: m0, onDone }: { date: string; meal: MealType; onDone: () => void }) {
  const [name, setName] = useState('');
  const [meal, setMeal] = useState<MealType>(m0);
  const [n, setN] = useState<{ kcal: number | null; protein: number | null; carbs: number | null; fat: number | null }>({ kcal: null, protein: null, carbs: null, fat: null });
  const add = async () => {
    if (n.kcal == null) return toast('أدخل السعرات على الأقل');
    await putItem('foods', { id: uid(), date, meal, name: name || 'إضافة سريعة', amount: 1, unit: 'quick', grams: 0, createdAt: Date.now(), nutrients: { kcal: n.kcal, protein: n.protein ?? 0, carbs: n.carbs ?? 0, fat: n.fat ?? 0 } });
    toast('أُضيف إلى سجل الوجبات');
    onDone();
  };
  return (
    <div className="space-y-3">
      <p className="text-xs muted">للتسجيل السريع عندما تعرف القيم الإجمالية فقط (مثل وجبة مطعم مذكورة سعراتها). لا تُحفظ في قاعدة بيانات المنتجات.</p>
      <Field label="الاسم"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: وجبة مطعم" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="السعرات"><NumInput value={n.kcal} onChange={(v) => setN({ ...n, kcal: v })} suffix="سعرة" /></Field>
        <Field label="البروتين"><NumInput value={n.protein} onChange={(v) => setN({ ...n, protein: v })} suffix="غ" /></Field>
        <Field label="الكربوهيدرات"><NumInput value={n.carbs} onChange={(v) => setN({ ...n, carbs: v })} suffix="غ" /></Field>
        <Field label="الدهون"><NumInput value={n.fat} onChange={(v) => setN({ ...n, fat: v })} suffix="غ" /></Field>
        <Field label="الوجبة" className="col-span-2"><Select value={meal} onChange={setMeal} options={MEALS.map((x) => ({ value: x.key, label: x.label }))} /></Field>
      </div>
      <div className="flex justify-end"><button className="btn-primary" onClick={add}><Zap size={16} />إضافة سريعة</button></div>
    </div>
  );
}

function Templates({ date, meal, onDone }: { date: string; meal: MealType; onDone: () => void }) {
  const templates = useCollection('templates');
  if (!templates) return null;
  if (!templates.length) return <Empty>لا توجد وجبات محفوظة. من سجل الوجبات، اضغط «حفظ كوجبة جاهزة» بجانب أي وجبة لحفظها هنا.</Empty>;
  const apply = async (id: string) => {
    const t = templates.find((x) => x.id === id)!;
    await putMany('foods', t.items.map((it) => ({ ...it, id: uid(), date, meal, createdAt: Date.now() })));
    toast(`أُضيفت «${t.name}»`);
    onDone();
  };
  return (
    <div className="space-y-2">
      {templates.map((t) => (
        <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
          <div className="min-w-0">
            <div className="font-semibold">{t.name}</div>
            <div className="truncate text-xs muted">{t.items.map((i) => i.name).join('، ')}</div>
            <NutrientLine n={sumNutrients(t.items.map((i) => i.nutrients))} />
          </div>
          <div className="flex shrink-0 gap-1">
            <button className="btn-primary btn-sm" onClick={() => apply(t.id)}><Plus size={14} />إضافة</button>
            <button className="btn-danger btn-sm" onClick={() => confirm('حذف هذه الوجبة المحفوظة؟') && removeItem('templates', t.id)} aria-label="حذف"><Trash2 size={14} /></button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AddFoodModal({ open, onClose, date, meal }: { open: boolean; onClose: () => void; date: string; meal: MealType }) {
  const products = useProducts();
  const foods = useCollection('foods');
  const [tab, setTab] = useState<'search' | 'quick' | 'templates'>('search');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  useEffect(() => { if (open) { setSelected(null); setQ(''); setTab('search'); } }, [open]);

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    (foods || []).forEach((f) => f.productId && m.set(f.productId, (m.get(f.productId) || 0) + 1));
    return m;
  }, [foods]);

  const results = useMemo(() => {
    const list = searchProducts(products || [], q);
    if (q.trim()) return list.slice(0, 60); // already ranked by match quality
    return list.sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || (usage.get(b.id) || 0) - (usage.get(a.id) || 0) || productName(a).localeCompare(productName(b), 'ar')).slice(0, 60);
  }, [products, q, usage]);

  return (
    <Modal open={open} onClose={onClose} title={`إضافة إلى ${MEALS.find((m) => m.key === meal)?.label}`} wide>
      {selected ? (
        <div>
          <button className="btn-ghost btn-sm mb-2" onClick={() => setSelected(null)}>→ رجوع إلى البحث</button>
          <PortionForm product={selected} date={date} meal={meal} onDone={onClose} />
        </div>
      ) : (
        <>
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'search', label: 'المنتجات' }, { value: 'templates', label: 'الوجبات المحفوظة' }, { value: 'quick', label: 'إضافة سريعة' }]} />
          {tab === 'search' && (
            <div>
              <div className="relative mb-3">
                <Search size={16} className="pointer-events-none absolute inset-y-0 start-3 my-auto muted" />
                <input className="input ps-9" placeholder="ابحث بالاسم العربي أو الإنجليزي أو العلامة التجارية…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
              </div>
              {!products?.length ? <Empty>قاعدة بيانات المنتجات فارغة. أضف منتجًا من صفحة «قاعدة بيانات المنتجات» أو امسح ملصقًا غذائيًا، أو استخدم «إضافة سريعة».</Empty> : !results.length ? <Empty>لا توجد نتائج مطابقة.</Empty> : (
                <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                  {!q && <li className="pb-1 text-xs font-semibold muted">المفضلة والأكثر استخدامًا أولًا</li>}
                  {results.map((p) => (
                    <li key={p.id}>
                      <button className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => setSelected(p)}>
                        {p.image ? <img src={p.image} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" /> : <div className="h-10 w-10 shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800" />}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 font-semibold">{p.favorite && <Star size={13} className="fill-amber-400 text-amber-400" />}<span className="truncate">{productName(p)}</span></div>
                          <div className="truncate text-xs muted">{[p.brand, p.nameAr && p.nameEn ? p.nameEn : null].filter(Boolean).join(' · ')}</div>
                        </div>
                        <div className="shrink-0 text-xs muted"><span className="ltr-num font-bold">{fmt(p.per100.kcal)}</span> / 100{p.basis === 'ml' ? 'مل' : 'غ'}</div>
                        {(usage.get(p.id) || 0) > 2 && <BookmarkCheck size={14} className="shrink-0 text-brand-500" aria-label="مستخدم كثيرًا" />}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {tab === 'quick' && <QuickAdd date={date} meal={meal} onDone={onClose} />}
          {tab === 'templates' && <Templates date={date} meal={meal} onDone={onClose} />}
        </>
      )}
    </Modal>
  );
}
