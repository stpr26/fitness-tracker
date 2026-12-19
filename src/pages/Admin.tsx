import { useEffect, useMemo, useState } from 'react';
import { Users, Database, RefreshCw, Search, Trash2, Plus, Pencil, Download, ShieldCheck, CopyPlus, Globe2, FileUp } from 'lucide-react';
import { FoodImport } from '../components/FoodImport';
import { Card, PageHeader, Stat, Tabs, Empty, Note, Modal, toast } from '../components/ui';
import { ProductForm, draftFromProduct } from '../components/ProductForm';
import { NutrientLine, searchProducts } from '../components/FoodPicker';
import { getClient, subscribeAuth, type AuthState } from '../lib/sync';
import { deleteCatalogItem, refreshCatalog, saveCatalogItem, saveCatalogItems, useCatalog } from '../lib/catalog';
import { useCollection, uid } from '../lib/db';
import { referenceProducts, CATEGORIES } from '../lib/reference';
import { download } from '../lib/backup';
import { fmt, productName } from '../lib/format';
import type { Product } from '../lib/types';

interface AdminUser { id: string; email: string; created_at: string; last_sign_in_at: string | null; email_confirmed: boolean; name: string | null; records: number; last_activity: string | null; is_admin: boolean }
type Stats = Record<'users' | 'new_7d' | 'new_30d' | 'active_7d' | 'active_30d' | 'food_entries_7d' | 'workouts_7d' | 'measurements' | 'user_products' | 'catalog_items', number>;

const dt = new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' });
const when = (s: string | null) => (s ? dt.format(new Date(s)) : '—');
const ago = (s: string | null) => {
  if (!s) return '—';
  const d = Math.floor((Date.now() - new Date(s).getTime()) / 86400000);
  return d <= 0 ? 'اليوم' : d === 1 ? 'أمس' : `منذ ${fmt(d)} ${d <= 10 ? 'أيام' : 'يومًا'}`;
};

export function useAuthState() {
  const [a, setA] = useState<AuthState | null>(null);
  useEffect(() => subscribeAuth(setA), []);
  return a;
}

export default function AdminPage() {
  const auth = useAuthState();
  const [tab, setTab] = useState<'users' | 'catalog'>('users');
  if (!auth) return null;
  if (!auth.isAdmin) {
    return (
      <div>
        <PageHeader title="لوحة المدير" />
        <Empty>هذه الصفحة متاحة لمدير التطبيق فقط.</Empty>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <PageHeader title="لوحة المدير" subtitle="ملخص المستخدمين وإدارة قاعدة بيانات الوجبات والأطعمة المشتركة." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'users', label: 'المستخدمون' }, { value: 'catalog', label: 'قاعدة بيانات الموقع (الوجبات والأطعمة)' }]} />
      {tab === 'users' ? <UsersTab myId={auth.user?.id} /> : <CatalogTab />}
    </div>
  );
}

/* ------------------------------------------------------------------ users */

function UsersTab({ myId }: { myId?: string }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const c = getClient(); if (!c) return;
    setBusy(true); setError(null);
    try {
      const [s, u] = await Promise.all([c.rpc('admin_stats'), c.rpc('admin_users')]);
      if (s.error) throw s.error;
      if (u.error) throw u.error;
      setStats(s.data as Stats); setUsers(u.data as AdminUser[]);
    } catch (e: any) {
      setError(/admin_|function|does not exist/i.test(e?.message || '') ? 'دوال المدير غير موجودة في قاعدة البيانات. نفّذ ملف 002_admin_and_catalog.sql في Supabase.' : e?.message || String(e));
    } finally { setBusy(false); }
  };
  useEffect(() => { load(); }, []);

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (users || []).filter((u) => !n || u.email?.toLowerCase().includes(n) || (u.name || '').toLowerCase().includes(n));
  }, [users, q]);

  const del = async (u: AdminUser) => {
    if (!confirm(`حذف حساب ${u.email} نهائيًا مع كل بياناته؟ لا يمكن التراجع عن ذلك.`)) return;
    if (prompt('للتأكيد اكتب البريد الإلكتروني للمستخدم:')?.trim().toLowerCase() !== u.email.toLowerCase()) return toast('لم يُحذف: البريد غير مطابق');
    const { error: err } = await getClient()!.rpc('admin_delete_user', { target: u.id });
    if (err) return toast(err.message);
    toast('تم حذف الحساب');
    load();
  };

  const exportCsv = () => {
    const rows = [['البريد الإلكتروني', 'الاسم', 'تاريخ التسجيل', 'آخر دخول', 'البريد مؤكد', 'عدد السجلات', 'آخر نشاط', 'مدير']];
    for (const u of users || []) rows.push([u.email, u.name ?? '', u.created_at, u.last_sign_in_at ?? '', u.email_confirmed ? 'نعم' : 'لا', String(u.records), u.last_activity ?? '', u.is_admin ? 'نعم' : 'لا']);
    download('users.csv', '\uFEFF' + rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n'), 'text/csv;charset=utf-8');
  };

  if (error) return <Note tone="warn">{error}</Note>;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        <Stat label="إجمالي المستخدمين" value={stats ? fmt(stats.users) : '…'} />
        <Stat label="مستخدمون جدد (7 أيام)" value={stats ? fmt(stats.new_7d) : '…'} hint={stats ? `${fmt(stats.new_30d)} خلال 30 يومًا` : undefined} />
        <Stat label="نشطون (7 أيام)" value={stats ? fmt(stats.active_7d) : '…'} hint={stats ? `${fmt(stats.active_30d)} خلال 30 يومًا` : undefined} />
        <Stat label="وجبات مسجلة (7 أيام)" value={stats ? fmt(stats.food_entries_7d) : '…'} />
        <Stat label="تمارين مسجلة (7 أيام)" value={stats ? fmt(stats.workouts_7d) : '…'} />
        <Stat label="قياسات الجسم (الإجمالي)" value={stats ? fmt(stats.measurements) : '…'} />
        <Stat label="أصناف أضافها المستخدمون" value={stats ? fmt(stats.user_products) : '…'} />
        <Stat label="أصناف قاعدة الموقع" value={stats ? fmt(stats.catalog_items) : '…'} />
      </div>

      <Card title="قاعدة بيانات المستخدمين" icon={<Users size={18} />} actions={<>
        <button className="btn-secondary btn-sm" onClick={exportCsv} disabled={!users?.length}><Download size={14} />تصدير CSV</button>
        <button className="btn-secondary btn-sm" onClick={load} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} />تحديث</button>
      </>}>
        <div className="relative mb-3">
          <Search size={16} className="pointer-events-none absolute inset-y-0 start-3 my-auto muted" />
          <input className="input ps-9" placeholder="ابحث بالبريد أو الاسم…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {!users ? <p className="text-sm muted">جارٍ التحميل…</p> : !list.length ? <Empty>لا يوجد مستخدمون مطابقون.</Empty> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>الاسم</th><th>البريد الإلكتروني</th><th>تاريخ التسجيل</th><th>آخر دخول</th><th>آخر نشاط</th><th>السجلات</th><th></th></tr></thead>
              <tbody>
                {list.map((u) => (
                  <tr key={u.id}>
                    <td className="font-semibold">{u.name || <span className="muted">—</span>}{u.is_admin && <span className="chip ms-1 !bg-brand-50 !text-brand-700"><ShieldCheck size={11} />مدير</span>}</td>
                    <td><span dir="ltr">{u.email}</span>{!u.email_confirmed && <span className="chip ms-1 !py-0 text-[10px]" title="لم يؤكد بريده">غير مؤكد</span>}</td>
                    <td className="whitespace-nowrap">{when(u.created_at)}</td>
                    <td className="whitespace-nowrap">{ago(u.last_sign_in_at)}</td>
                    <td className="whitespace-nowrap">{ago(u.last_activity)}</td>
                    <td className="ltr-num">{fmt(u.records)}</td>
                    <td>{u.id !== myId && !u.is_admin && <button className="btn-danger !p-1.5" title="حذف الحساب" onClick={() => del(u)}><Trash2 size={15} /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs muted">كلمات المرور لا تظهر لأحد، فهي محفوظة مشفّرة. الاسم هو ما كتبه المستخدم في ملفه الشخصي. حذف الحساب يحذف كل بياناته نهائيًا.</p>
      </Card>

      <Card title="إضافة مدير آخر">
        <p className="mb-2 text-sm">لجعل مستخدم آخر مديرًا، نفّذ هذا الأمر في Supabase ← SQL Editor بعد تغيير البريد:</p>
        <pre className="overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950" dir="ltr">{`insert into public.admins (user_id)
select id from auth.users where email = 'name@example.com'
on conflict do nothing;`}</pre>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ catalog */

function CatalogTab() {
  const catalog = useCatalog();
  const myProducts = useCollection('products');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [copying, setCopying] = useState(false);
  const [importing, setImporting] = useState(false);
  const list = useMemo(() => searchProducts(catalog || [], q).filter((p) => !cat || p.category === cat).sort((a, b) => productName(a).localeCompare(productName(b), 'ar')), [catalog, q, cat]);

  useEffect(() => { refreshCatalog(); }, []);

  const importRefs = async () => {
    const existing = new Set((catalog || []).map((c) => c.id));
    const refs = referenceProducts().filter((r) => !existing.has(r.id));
    if (!refs.length) return toast('الأصناف المرجعية موجودة مسبقًا في قاعدة الموقع');
    try { await saveCatalogItems(refs); toast(`أُضيف ${refs.length} صنفًا إلى قاعدة الموقع`); } catch (e: any) { toast(e.message); }
  };
  const remove = async (p: Product) => {
    if (!confirm(`حذف «${productName(p)}» من قاعدة الموقع لكل المستخدمين؟ النسخ التي عدّلها المستخدمون لأنفسهم تبقى لديهم.`)) return;
    try { await deleteCatalogItem(p.id); toast('تم الحذف'); } catch (e: any) { toast(e.message); }
  };

  return (
    <div className="space-y-4">
      <Note>
        الأصناف هنا تظهر لكل المستخدمين في البحث وقاعدة المنتجات وسجل الوجبات. إن عدّل مستخدم صنفًا، تُحفظ نسخة خاصة به فقط، ولا يتغير الأصل.
        يمكنك إضافة وجبات كاملة (مثل «شاورما دجاج — سندويشة») بإدخال قيم الحصة الواحدة واختيار «حصة واحدة».
      </Note>
      <Card title={`قاعدة بيانات الموقع (${fmt(catalog?.length ?? 0)} صنفًا)`} icon={<Database size={18} />} actions={<>
        <button className="btn-secondary btn-sm" onClick={() => setImporting(true)}><FileUp size={14} />رفع ملف قاعدة بيانات</button>
        <button className="btn-secondary btn-sm" onClick={importRefs}><Download size={14} />استيراد الأطعمة العامة المرجعية</button>
        <button className="btn-secondary btn-sm" onClick={() => setCopying(true)}><CopyPlus size={14} />نسخ من منتجاتي</button>
        <button className="btn-primary btn-sm" onClick={() => setEditing('new')}><Plus size={14} />صنف أو وجبة جديدة</button>
      </>}>
        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={16} className="pointer-events-none absolute inset-y-0 start-3 my-auto muted" />
            <input className="input ps-9" placeholder="بحث…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input !w-auto" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">كل الفئات</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        {!catalog ? null : !list.length ? <Empty>لا توجد أصناف بعد. أضف صنفًا جديدًا، أو استورد الأطعمة العامة المرجعية.</Empty> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                {p.image ? <img src={p.image} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <div className="h-10 w-10 rounded-lg bg-slate-100 dark:bg-slate-800" />}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{productName(p)} {p.brand && <span className="text-xs font-normal muted">· {p.brand}</span>} {p.category && <span className="chip !py-0 text-[10px]">{p.category}</span>}</div>
                  <div className="text-xs muted">لكل 100 {p.basis === 'ml' ? 'مل' : 'غ'}{p.servingSize ? ` · الحصة ${p.servingSize} ${p.basis === 'ml' ? 'مل' : 'غ'}${p.servingLabel ? ` (${p.servingLabel})` : ''}` : ''}</div>
                  <NutrientLine n={p.per100} />
                </div>
                <button className="btn-ghost btn-sm" onClick={() => setEditing(p)}><Pencil size={14} />تعديل</button>
                <button className="btn-danger !p-1.5" onClick={() => remove(p)} aria-label="حذف"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {importing && <FoodImport existing={catalog || []} onClose={() => setImporting(false)} />}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'صنف جديد في قاعدة الموقع' : 'تعديل صنف في قاعدة الموقع'} wide>
        {editing && (
          <>
            <div className="mb-3 flex items-center gap-2 text-sm text-brand-700 dark:text-brand-300"><Globe2 size={16} />سيظهر هذا الصنف لكل المستخدمين.</div>
            <ProductForm key={editing === 'new' ? 'new' : editing.id}
              initial={{ ...draftFromProduct(editing === 'new' ? undefined : editing), fromCatalog: false, id: editing === 'new' ? `cat-${uid()}` : editing.id }}
              submitLabel="حفظ في قاعدة الموقع" onSubmit={saveCatalogItem} onSaved={() => setEditing(null)} />
          </>
        )}
      </Modal>

      <Modal open={copying} onClose={() => setCopying(false)} title="نسخ أصناف من منتجاتي إلى قاعدة الموقع">
        <CopyFromMine mine={(myProducts || []).filter((p) => !p.fromCatalog && !p.hidden)} onDone={() => setCopying(false)} />
      </Modal>
    </div>
  );
}

function CopyFromMine({ mine, onDone }: { mine: Product[]; onDone: () => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  if (!mine.length) return <Empty>لا توجد منتجات خاصة بك لنسخها.</Empty>;
  const go = async () => {
    setBusy(true);
    try {
      await saveCatalogItems(mine.filter((p) => sel.has(p.id)).map((p) => ({ ...p, id: `cat-${uid()}`, favorite: undefined, createdAt: Date.now() })));
      toast(`نُسخ ${sel.size} صنفًا إلى قاعدة الموقع`);
      onDone();
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
        {mine.map((p) => (
          <li key={p.id}>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
              <input type="checkbox" className="accent-brand-600" checked={sel.has(p.id)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(p.id) : n.delete(p.id); setSel(n); }} />
              <span className="font-semibold">{productName(p)}</span>{p.brand && <span className="text-xs muted">· {p.brand}</span>}
            </label>
          </li>
        ))}
      </ul>
      <div className="flex justify-end"><button className="btn-primary" disabled={!sel.size || busy} onClick={go}><CopyPlus size={16} />نسخ {sel.size ? `(${sel.size})` : ''}</button></div>
    </div>
  );
}
