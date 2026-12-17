import { useEffect, useState } from 'react';
import { Download, Upload, Cloud, LogIn, LogOut, RefreshCw, Trash2, HardDrive, ScanLine, Sun, Moon } from 'lucide-react';
import { Card, PageHeader, Field, Note, toast } from '../components/ui';
import { useTheme } from '../components/Layout';
import { exportFoodCSV, exportJSON, exportMeasurementsCSV, importJSON } from '../lib/backup';
import { db, requestPersistentStorage } from '../lib/db';
import { getSupabaseConfig, saveSupabaseConfig, signIn, signOut, signUp, subscribeSync, syncNow, type SyncState } from '../lib/sync';
import { CLOUD_KEY_STORAGE } from '../lib/ocr';
import { fmt } from '../lib/format';

export default function SettingsPage() {
  const [dark, setDark] = useTheme();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [count, setCount] = useState(0);
  const [lastBackup, setLastBackup] = useState(localStorage.getItem('lastBackup'));

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
    navigator.storage?.estimate?.().then((e) => setUsage({ used: e.usage || 0, quota: e.quota || 0 })).catch(() => {});
    db.records.filter((r) => !r.deleted).count().then(setCount);
  }, []);

  const backup = async () => { await exportJSON(); const d = new Date().toISOString(); localStorage.setItem('lastBackup', d); setLastBackup(d); };
  const restore = async (file: File | undefined, mode: 'merge' | 'replace') => {
    if (!file) return;
    if (mode === 'replace' && !confirm('سيُستبدل كل ما هو محفوظ حاليًا بمحتوى النسخة الاحتياطية. هل تريد المتابعة؟')) return;
    try { const n = await importJSON(file, mode); toast(`استُعيد ${n} سجلًا`); } catch (e: any) { alert(e.message); }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="الإعدادات والنسخ الاحتياطي" />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="المظهر">
          <div className="flex gap-2">
            <button className={!dark ? 'btn-primary' : 'btn-secondary'} onClick={() => setDark(false)}><Sun size={16} />فاتح</button>
            <button className={dark ? 'btn-primary' : 'btn-secondary'} onClick={() => setDark(true)}><Moon size={16} />داكن</button>
          </div>
          <p className="mt-3 text-xs muted">الواجهة باللغة العربية افتراضيًا ومصممة من اليمين إلى اليسار.</p>
        </Card>

        <Card title="التخزين على هذا الجهاز" icon={<HardDrive size={18} />}>
          <ul className="space-y-1 text-sm">
            <li>عدد السجلات المحفوظة: <span className="ltr-num font-bold">{fmt(count)}</span></li>
            {usage && <li>المساحة المستخدمة: <span className="ltr-num">{fmt(usage.used / 1048576, 1)}</span> ميغابايت</li>}
            <li>التخزين الدائم: {persisted ? <span className="font-semibold text-emerald-600">مُفعَّل</span> : <span className="font-semibold text-amber-600">غير مؤكد</span>}
              {!persisted && <button className="btn-ghost btn-sm ms-2" onClick={async () => setPersisted(await requestPersistentStorage())}>طلب التفعيل</button>}
            </li>
            <li>آخر نسخة احتياطية: {lastBackup ? new Date(lastBackup).toLocaleString('ar-u-nu-latn') : <span className="text-amber-600">لم تُنشأ بعد</span>}</li>
          </ul>
          <p className="mt-2 text-xs muted">البيانات محفوظة في IndexedDB داخل هذا المتصفح، وتبقى عند تحديث الموقع أو إعادة نشره. لكنها تُفقد إذا مسحت بيانات المتصفح أو استخدمت التصفح الخاص، ولا تنتقل تلقائيًا بين الأجهزة إلا بتفعيل المزامنة السحابية.</p>
        </Card>

        <Card title="النسخ الاحتياطي والاستعادة">
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={backup}><Download size={16} />نسخة احتياطية كاملة (JSON)</button>
            <button className="btn-secondary" onClick={exportFoodCSV}><Download size={16} />سجل الوجبات (CSV)</button>
            <button className="btn-secondary" onClick={exportMeasurementsCSV}><Download size={16} />القياسات (CSV)</button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <label className="btn-secondary cursor-pointer"><Upload size={16} />استعادة مع الدمج<input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { restore(e.target.files?.[0], 'merge'); e.target.value = ''; }} /></label>
            <label className="btn-danger cursor-pointer border border-rose-200 dark:border-rose-900"><Upload size={16} />استعادة مع الاستبدال<input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { restore(e.target.files?.[0], 'replace'); e.target.value = ''; }} /></label>
          </div>
          <p className="mt-3 text-xs muted">«الدمج» يضيف السجلات ويحدّث المتطابق منها دون حذف أي شيء. «الاستبدال» يحذف البيانات الحالية ويضع مكانها محتوى الملف. ملفات CSV تُفتح في Excel مع دعم العربية.</p>
        </Card>

        <SyncCard />
        <OcrCard />

        <Card title="منطقة الخطر">
          <button className="btn-danger border border-rose-200 dark:border-rose-900" onClick={async () => {
            if (!confirm('سيُحذف كل شيء محفوظ على هذا الجهاز نهائيًا. هل أنشأت نسخة احتياطية؟')) return;
            if (prompt('اكتب «حذف» للتأكيد') !== 'حذف') return;
            await db.records.clear();
            Object.keys(localStorage).filter((k) => k.startsWith('sync.lastPull')).forEach((k) => localStorage.removeItem(k));
            toast('حُذفت البيانات المحلية');
          }}><Trash2 size={16} />حذف جميع البيانات المحلية</button>
          <p className="mt-2 text-xs muted">يحذف البيانات من هذا المتصفح فقط؛ لا يحذف البيانات من قاعدة Supabase. عند تسجيل الدخول مجددًا ستُستعاد من السحابة.</p>
        </Card>
      </div>
    </div>
  );
}

function SyncCard() {
  const cfg = getSupabaseConfig();
  const [url, setUrl] = useState(cfg.url);
  const [key, setKey] = useState(cfg.key);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [s, setS] = useState<SyncState>({ status: 'off' });
  const [busy, setBusy] = useState(false);
  useEffect(() => subscribeSync(setS), []);

  const saveCfg = () => {
    try { saveSupabaseConfig(url, key); toast('تم حفظ الإعدادات؛ سيُعاد تحميل الصفحة'); setTimeout(() => location.reload(), 800); } catch (e: any) { alert(e.message); }
  };
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } catch (e: any) { alert(e.message); } finally { setBusy(false); } };

  return (
    <Card title="المزامنة السحابية (Supabase) — اختيارية" icon={<Cloud size={18} />}>
      <div className="space-y-3">
        <Field label="عنوان المشروع (Project URL)"><input className="input" dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" /></Field>
        <Field label="المفتاح العام (anon / publishable key)" hint="هذا المفتاح مخصص للاستخدام في المتصفح، وبياناتك محمية بسياسات أمان الصفوف (RLS). لا تستخدم مفتاح service_role أبدًا.">
          <input className="input" dir="ltr" value={key} onChange={(e) => setKey(e.target.value)} />
        </Field>
        <button className="btn-secondary btn-sm" onClick={saveCfg}>حفظ إعدادات الاتصال</button>
        {cfg.fromEnv && <p className="text-xs muted">الإعدادات الحالية مأخوذة من متغيرات البيئة وقت البناء.</p>}

        {s.status !== 'off' && (
          <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            {s.status === 'signedOut' ? (
              <div className="space-y-2">
                <div className="text-sm font-semibold">تسجيل الدخول لتفعيل المزامنة</div>
                <input className="input" dir="ltr" type="email" placeholder="email@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                <input className="input" dir="ltr" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
                <div className="flex gap-2">
                  <button className="btn-primary btn-sm" disabled={busy} onClick={() => run(() => signIn(email, password))}><LogIn size={14} />دخول</button>
                  <button className="btn-secondary btn-sm" disabled={busy} onClick={() => run(async () => { const needConfirm = await signUp(email, password); toast(needConfirm ? 'تحقّق من بريدك لتأكيد الحساب' : 'أُنشئ الحساب'); })}>إنشاء حساب</button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-sm">
                <div>الحساب: <span dir="ltr" className="font-semibold">{s.email}</span></div>
                <div>الحالة: {s.status === 'syncing' ? 'جارٍ المزامنة…' : s.status === 'error' ? <span className="text-rose-600">{s.message}</span> : <span className="text-emerald-600">متزامن</span>}{s.lastSync ? <span className="text-xs muted"> · آخر مزامنة {new Date(s.lastSync).toLocaleTimeString('ar-u-nu-latn')}</span> : null}</div>
                <div className="flex gap-2">
                  <button className="btn-secondary btn-sm" onClick={() => syncNow()}><RefreshCw size={14} />مزامنة الآن</button>
                  <button className="btn-ghost btn-sm" onClick={() => signOut()}><LogOut size={14} />خروج</button>
                </div>
              </div>
            )}
          </div>
        )}
        <Note>عند تفعيل المزامنة تُرفع جميع بياناتك المحلية إلى قاعدة بياناتك الخاصة وتُنزَّل منها، فتبقى محفوظة حتى لو مسحت المتصفح، وتتوفر على أجهزتك الأخرى. راجع الدليل التقني لإنشاء المشروع وتنفيذ ملف SQL.</Note>
      </div>
    </Card>
  );
}

function OcrCard() {
  const [key, setKey] = useState(localStorage.getItem(CLOUD_KEY_STORAGE) || '');
  return (
    <Card title="ماسح الملصق: خدمة سحابية اختيارية" icon={<ScanLine size={18} />}>
      <p className="mb-3 text-sm">يعمل الماسح افتراضيًا محليًا ومجانًا داخل المتصفح (Tesseract). إن كانت دقته غير كافية لبعض العبوات العربية، يمكنك تفعيل Google Cloud Vision بمفتاحك الخاص.</p>
      <Field label="مفتاح Google Cloud Vision API (اختياري)"><input className="input" dir="ltr" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" /></Field>
      <div className="mt-2 flex gap-2">
        <button className="btn-secondary btn-sm" onClick={() => { key ? localStorage.setItem(CLOUD_KEY_STORAGE, key.trim()) : localStorage.removeItem(CLOUD_KEY_STORAGE); toast('تم الحفظ'); }}>حفظ</button>
        {key && <button className="btn-ghost btn-sm" onClick={() => { localStorage.removeItem(CLOUD_KEY_STORAGE); setKey(''); }}>إزالة المفتاح</button>}
      </div>
      <div className="mt-3"><Note tone="warn">عند استخدام الخدمة السحابية تُرسل صورة الملصق إلى Google. أول 1000 صورة شهريًا مجانية عادةً ثم تُحتسب رسوم وفق تسعير Google. يُحفظ المفتاح في هذا المتصفح فقط ولا يُرفع إلى GitHub أو Supabase؛ قيِّد المفتاح في Google Cloud على Vision API وعلى نطاق موقعك.</Note></div>
    </Card>
  );
}
