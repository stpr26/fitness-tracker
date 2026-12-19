import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Pencil, Copy, Trash2, Star, ScanLine, UtensilsCrossed, Download, Globe2, RotateCcw, EyeOff } from 'lucide-react';
import { Card, PageHeader, Modal, Empty, Note, toast } from '../components/ui';
import { ProductForm, draftFromProduct } from '../components/ProductForm';
import { PortionForm, searchProducts, NutrientLine } from '../components/FoodPicker';
import { putItem, putMany, uid } from '../lib/db';
import { cleanProduct, removeFromMyList, restoreOriginal, setFavorite, useHiddenCatalogItems, useProducts } from '../lib/catalog';
import { referenceProducts, CATEGORIES } from '../lib/reference';
import { productName, todayISO } from '../lib/format';
import type { Product } from '../lib/types';

export default function Products() {
  const products = useProducts();
  const hidden = useHiddenCatalogItems();
  const [showHidden, setShowHidden] = useState(false);
  const [source, setSource] = useState<'' | 'catalog' | 'own'>('');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [logging, setLogging] = useState<Product | null>(null);

  const list = useMemo(() => searchProducts(products || [], q).filter((p) => (!cat || p.category === cat) && (!source || (source === 'own' ? p.origin === 'own' : p.origin !== 'own'))).sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || b.createdAt - a.createdAt), [products, q, cat, source]);

  const duplicate = async (p: Product) => { await putItem('products', { ...cleanProduct(p), fromCatalog: undefined, hidden: undefined, source: 'manual', id: uid(), nameAr: p.nameAr ? `${p.nameAr} (نسخة)` : p.nameAr, nameEn: !p.nameAr && p.nameEn ? `${p.nameEn} (copy)` : p.nameEn, createdAt: Date.now() }); toast('أُنشئت نسخة من المنتج'); };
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
          <select className="input !w-auto" value={source} onChange={(e) => setSource(e.target.value as any)}>
            <option value="">كل الأصناف</option>
            <option value="catalog">قاعدة بيانات الموقع</option>
            <option value="own">أصنافي فقط</option>
          </select>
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
                      <button onClick={() => setFavorite(p, !p.favorite)} aria-label="مفضلة" className="shrink-0 p-0.5"><Star size={16} className={p.favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} /></button>
                    </div>
                    {p.nameAr && p.nameEn && <div className="truncate text-xs muted" dir="ltr" style={{ textAlign: 'right' }}>{p.nameEn}</div>}
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {p.brand && <span className="chip">{p.brand}</span>}
                      {p.category && <span className="chip">{p.category}</span>}
                      {p.origin === 'catalog' && <span className="chip !bg-brand-50 !text-brand-700 dark:!bg-brand-900/30 dark:!text-brand-300"><Globe2 size={11} />من قاعدة الموقع</span>}
                      {p.origin === 'catalog-edited' && <span className="chip !bg-amber-50 !text-amber-700 dark:!bg-amber-950 dark:!text-amber-300"><Globe2 size={11} />نسختي المعدّلة</span>}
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
                  {p.origin === 'catalog-edited' && <button className="btn-ghost btn-sm" title="حذف تعديلاتك والعودة إلى نسخة الموقع" onClick={() => confirm('حذف تعديلاتك على هذا الصنف والعودة إلى النسخة الأصلية من قاعدة الموقع؟') && restoreOriginal(p.id)}><RotateCcw size={14} />استعادة الأصل</button>}
                  {p.origin === 'own'
                    ? <button className="btn-danger btn-sm" onClick={() => confirm(`حذف «${productName(p)}»؟ لن تتأثر الإدخالات المسجلة سابقًا.`) && removeFromMyList(p)}><Trash2 size={14} /></button>
                    : <button className="btn-danger btn-sm" title="إخفاء من قائمتي فقط" onClick={() => confirm(`إخفاء «${productName(p)}» من قائمتك؟ يبقى في قاعدة الموقع لبقية المستخدمين، ويمكنك إظهاره لاحقًا.`) && removeFromMyList(p)}><EyeOff size={14} /></button>}
                </div>
              </div>
            ))}
          </div>
        )}
        {products && products.length > 0 && !list.length && <Empty>لا توجد نتائج مطابقة.</Empty>}
        {!!hidden?.length && (
          <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button className="btn-ghost btn-sm" onClick={() => setShowHidden(!showHidden)}><EyeOff size={14} />الأصناف المخفية ({hidden.length})</button>
            {showHidden && (
              <ul className="mt-2 space-y-1">
                {hidden.map((h) => (
                  <li key={h.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/50">
                    <span>{productName(h)}</span>
                    <button className="btn-secondary btn-sm" onClick={() => restoreOriginal(h.id)}><RotateCcw size={13} />إظهار</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'منتج جديد' : 'تعديل المنتج'} wide>
        {editing && editing !== 'new' && editing.origin !== 'own' && <div className="mb-3"><Note>هذا الصنف من قاعدة بيانات الموقع. تعديلاتك تُحفظ نسخةً خاصة بك فقط، ولا تتغير النسخة الأصلية لبقية المستخدمين. يمكنك لاحقًا الضغط على «استعادة الأصل».</Note></div>}
        {editing && <ProductForm key={editing === 'new' ? 'new' : editing.id} initial={draftFromProduct(editing === 'new' ? undefined : editing)} onSaved={() => setEditing(null)} onSaveAndLog={(p) => { setEditing(null); setLogging(p); }} />}
      </Modal>
      <Modal open={!!logging} onClose={() => setLogging(null)} title="تسجيل كمية مستهلكة">
        {logging && <PortionForm product={logging} date={todayISO()} meal="other" onDone={() => setLogging(null)} />}
      </Modal>
    </div>
  );
}
