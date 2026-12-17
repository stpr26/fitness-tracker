import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Pencil, Copy, Trash2, Star, ScanLine, UtensilsCrossed, Download } from 'lucide-react';
import { Card, PageHeader, Modal, Empty, Note, toast } from '../components/ui';
import { ProductForm, draftFromProduct } from '../components/ProductForm';
import { PortionForm, searchProducts, NutrientLine } from '../components/FoodPicker';
import { putItem, putMany, removeItem, uid, useCollection } from '../lib/db';
import { referenceProducts, CATEGORIES } from '../lib/reference';
import { productName, todayISO } from '../lib/format';
import type { Product } from '../lib/types';

export default function Products() {
  const products = useCollection('products');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [logging, setLogging] = useState<Product | null>(null);

  const list = useMemo(() => searchProducts(products || [], q).filter((p) => !cat || p.category === cat).sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || b.createdAt - a.createdAt), [products, q, cat]);

  const duplicate = async (p: Product) => { await putItem('products', { ...p, id: uid(), nameAr: p.nameAr ? `${p.nameAr} (نسخة)` : p.nameAr, nameEn: !p.nameAr && p.nameEn ? `${p.nameEn} (copy)` : p.nameEn, createdAt: Date.now() }); toast('أُنشئت نسخة من المنتج'); };
  const importRefs = async () => {
    const existing = new Set((products || []).map((p) => p.id));
    const refs = referenceProducts().filter((r) => !existing.has(r.id));
    if (!refs.length) return toast('الأصناف المرجعية موجودة مسبقًا');
    await putMany('products', refs);
    toast(`أُضيف ${refs.length} صنفًا مرجعيًا عامًا`);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="قاعدة بيانات المنتجات الغذائية" subtitle="منتجاتك وأطعمتك المحفوظة. القيم مخزنة لكل 100 غ أو 100 مل." actions={<>
        <Link to="/scanner" className="btn-secondary"><ScanLine size={16} />مسح ملصق</Link>
        <button className="btn-primary" onClick={() => setEditing('new')}><Plus size={16} />منتج جديد</button>
      </>} />

      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={16} className="pointer-events-none absolute inset-y-0 start-3 my-auto muted" />
            <input className="input ps-9" placeholder="ابحث بالعربية أو الإنجليزية أو العلامة التجارية أو الباركود…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input !w-auto" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">كل الفئات</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>

        {products && !products.length && (
          <div className="space-y-3">
            <Empty>قاعدة البيانات فارغة. أضف منتجاتك من ملصقاتها الفعلية، أو امسح الملصق بالكاميرا.</Empty>
            <Note>
              يمكنك أيضًا استيراد قائمة صغيرة اختيارية من <strong>الأطعمة العامة</strong> (أرز، دجاج، بيض، خبز، فواكه…) بقيم تقريبية من قاعدة USDA. لا تتضمن أي منتج لعلامة تجارية؛ أدخل منتجات المراعي وكاله وغيرها من ملصقاتها مباشرةً.
              <div className="mt-2"><button className="btn-secondary btn-sm" onClick={importRefs}><Download size={14} />استيراد الأطعمة العامة المرجعية</button></div>
            </Note>
          </div>
        )}

        {list.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((p) => (
              <div key={p.id} className="flex flex-col rounded-2xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex gap-3">
                  {p.image ? <img src={p.image} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" /> : <div className="h-14 w-14 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-800" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1">
                      <div className="font-bold leading-snug">{productName(p)}</div>
                      <button onClick={() => putItem('products', { ...p, favorite: !p.favorite })} aria-label="مفضلة" className="shrink-0 p-0.5"><Star size={16} className={p.favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} /></button>
                    </div>
                    {p.nameAr && p.nameEn && <div className="truncate text-xs muted" dir="ltr" style={{ textAlign: 'right' }}>{p.nameEn}</div>}
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {p.brand && <span className="chip">{p.brand}</span>}
                      {p.category && <span className="chip">{p.category}</span>}
                      {p.source === 'reference' && <span className="chip !bg-sky-50 !text-sky-700 dark:!bg-sky-950 dark:!text-sky-300">مرجعي تقريبي</span>}
                      {p.source === 'ocr' && <span className="chip !bg-violet-50 !text-violet-700 dark:!bg-violet-950 dark:!text-violet-300">من الماسح</span>}
                    </div>
                  </div>
                </div>
                <div className="mt-2 text-xs muted">لكل 100 {p.basis === 'ml' ? 'مل' : 'غ'}{p.servingSize ? ` · الحصة ${p.servingSize} ${p.basis === 'ml' ? 'مل' : 'غ'}` : ''}</div>
                <NutrientLine n={p.per100} />
                <div className="mt-auto flex flex-wrap gap-1 pt-2">
                  <button className="btn-primary btn-sm" onClick={() => setLogging(p)}><UtensilsCrossed size={14} />تسجيل</button>
                  <button className="btn-ghost btn-sm" onClick={() => setEditing(p)}><Pencil size={14} />تعديل</button>
                  <button className="btn-ghost btn-sm" onClick={() => duplicate(p)}><Copy size={14} />تكرار</button>
                  <button className="btn-danger btn-sm" onClick={() => confirm(`حذف «${productName(p)}»؟ لن تتأثر الإدخالات المسجلة سابقًا.`) && removeItem('products', p.id)}><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
        {products && products.length > 0 && !list.length && <Empty>لا توجد نتائج مطابقة.</Empty>}
      </Card>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'منتج جديد' : 'تعديل المنتج'} wide>
        {editing && <ProductForm key={editing === 'new' ? 'new' : editing.id} initial={draftFromProduct(editing === 'new' ? undefined : editing)} onSaved={() => setEditing(null)} onSaveAndLog={(p) => { setEditing(null); setLogging(p); }} />}
      </Modal>
      <Modal open={!!logging} onClose={() => setLogging(null)} title="تسجيل كمية مستهلكة">
        {logging && <PortionForm product={logging} date={todayISO()} meal="other" onDone={() => setLogging(null)} />}
      </Modal>
    </div>
  );
}
