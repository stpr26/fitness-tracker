import { useMemo, useState } from 'react';
import { FileUp, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Modal, Note, Field, toast } from './ui';
import { NutrientLine } from './FoodPicker';
import { autoMap, convertRow, guessOptions, parseFoodFile, TARGETS, TEMPLATE_CSV, type ImportOptions, type ParsedTable, type TargetField } from '../lib/importFoods';
import { saveCatalogItems } from '../lib/catalog';
import { download } from '../lib/backup';
import { CATEGORIES } from '../lib/reference';
import { fmt, productName } from '../lib/format';
import type { Product } from '../lib/types';

type Mode = 'add' | 'update';

export function FoodImport({ existing, onClose }: { existing: Product[]; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [table, setTable] = useState<ParsedTable | null>(null);
  const [map, setMap] = useState<Partial<Record<TargetField, number>>>({});
  const [opt, setOpt] = useState<ImportOptions>({ basis: '100g', sodiumUnit: 'mg', defaultCategory: '', defaultBrand: '', sourceNote: '' });
  const [arabicOnly, setArabicOnly] = useState(false);
  const [mode, setMode] = useState<Mode>('add');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>('');
  const [err, setErr] = useState('');

  const load = async (f: File) => {
    setErr(''); setFile(f); setTable(null);
    if (f.size > 60 * 1024 * 1024) { setErr('الملف كبير جدًا (أكثر من 60 ميغابايت). قسّمه أو صدّر جزءًا منه فقط، مثل منتجات بلد واحد.'); return; }
    try {
      setBusy(true);
      const t = await parseFoodFile(f);
      if (!t.headers.length || !t.rows.length) throw new Error('لم أجد صفوفًا في الملف. تأكد أن السطر الأول يحتوي أسماء الأعمدة.');
      const m = autoMap(t.headers);
      setTable(t); setMap(m);
      setOpt((o) => ({ ...o, ...guessOptions(t.headers, m), sourceNote: o.sourceNote || `مستورد من ${f.name}` }));
    } catch (e: any) {
      setErr(e?.message || 'تعذرت قراءة الملف');
    } finally { setBusy(false); }
  };

  const existingIds = useMemo(() => new Set(existing.map((p) => p.id)), [existing]);
  const existingNames = useMemo(() => new Set(existing.map((p) => key(p))), [existing]);

  const result = useMemo(() => {
    if (!table) return null;
    const ok: Product[] = [], bad: { row: number; name: string; errors: string[] }[] = [];
    let dupInFile = 0, exists = 0, warned = 0, noArabic = 0;
    const seen = new Set<string>();
    table.rows.forEach((cells, i) => {
      const r = convertRow(cells, map, opt, i + 2);
      if (!r.product) { bad.push({ row: r.row, name: cells[map.nameAr ?? map.nameEn ?? 0] || '', errors: r.errors }); return; }
      if (arabicOnly && !r.product.nameAr) { noArabic++; return; }
      if (seen.has(r.product.id)) { dupInFile++; return; }
      seen.add(r.product.id);
      const isExisting = existingIds.has(r.product.id) || existingNames.has(key(r.product));
      if (isExisting) { exists++; if (mode === 'add') return; }
      if (r.warnings.length) warned++;
      ok.push(r.product);
    });
    return { ok, bad, dupInFile, exists, warned, noArabic };
  }, [table, map, opt, arabicOnly, mode, existingIds, existingNames]);

  const missingRequired = TARGETS.filter((t) => t.required && map[t.key] == null && !(t.key === 'kcal' && map.kj != null));
  const noName = map.nameAr == null && map.nameEn == null;

  const run = async () => {
    if (!result?.ok.length) return;
    setBusy(true);
    try {
      const list = result.ok;
      for (let i = 0; i < list.length; i += 1000) {
        setProgress(`جارٍ الرفع… ${fmt(Math.min(i + 1000, list.length))} من ${fmt(list.length)}`);
        await saveCatalogItems(list.slice(i, i + 1000));
      }
      toast(`أُضيف ${fmt(list.length)} صنفًا إلى قاعدة الموقع`);
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'تعذر الرفع'); setProgress('');
    } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={busy ? () => {} : onClose} title="رفع ملف قاعدة بيانات أغذية" wide>
      <div className="space-y-4">
        {!table && (
          <>
            <Note>
              يقبل الملف بصيغ: <b>Excel (.xlsx)</b> و<b>CSV</b> و<b>TSV</b> (مثل ملفات Open Food Facts) و<b>JSON</b> (ومنها نسخة احتياطية من هذا التطبيق).
              يجب أن يكون السطر الأول أسماء الأعمدة، وكل سطر بعده صنفًا واحدًا. سيتعرّف التطبيق على الأعمدة تلقائيًا بالعربية أو الإنجليزية، ويمكنك تصحيحها قبل الرفع.
            </Note>
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-brand-500 dark:border-slate-700">
              <FileUp size={32} className="text-brand-600" />
              <span className="font-semibold">{busy ? 'جارٍ قراءة الملف…' : 'اختر الملف'}</span>
              <span className="text-xs muted">xlsx · csv · tsv · txt · json</span>
              <input type="file" className="hidden" accept=".xlsx,.xlsm,.csv,.tsv,.txt,.json,text/csv,application/json" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
            </label>
            <button className="btn-ghost btn-sm" onClick={() => download('قالب-قاعدة-الأغذية.csv', TEMPLATE_CSV, 'text/csv;charset=utf-8')}><Download size={14} />تنزيل قالب جاهز (CSV يفتح في Excel)</button>
          </>
        )}

        {err && <Note tone="warn">{err}</Note>}

        {table && result && (
          <>
            <div className="text-sm"><b>{file?.name}</b> <span className="muted">· {table.format} · {fmt(table.rows.length)} سطرًا · {fmt(table.headers.length)} عمودًا</span>
              <button className="btn-ghost btn-sm ms-2" onClick={() => { setTable(null); setFile(null); }} disabled={busy}>ملف آخر</button></div>

            <details open className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <summary className="cursor-pointer font-semibold">١) مطابقة الأعمدة</summary>
              <p className="my-2 text-xs muted">اختر لكل حقل العمود المقابل له في ملفك. الحقول المعلَّمة بـ * مطلوبة.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {TARGETS.map((t) => (
                  <label key={t.key} className="flex items-center gap-2 text-sm">
                    <span className="w-36 shrink-0">{t.label}{t.required && <span className="text-red-600"> *</span>}</span>
                    <select className="input !py-1.5" value={map[t.key] ?? ''} onChange={(e) => setMap((m) => ({ ...m, [t.key]: e.target.value === '' ? undefined : Number(e.target.value) }))}>
                      <option value="">— لا يوجد —</option>
                      {table.headers.map((h, i) => <option key={i} value={i}>{h || `عمود ${i + 1}`}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </details>

            <details open className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <summary className="cursor-pointer font-semibold">٢) إعدادات القيم</summary>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <Field label="القيم الغذائية في الملف هي">
                  <select className="input" value={opt.basis} onChange={(e) => setOpt({ ...opt, basis: e.target.value as ImportOptions['basis'] })}>
                    <option value="100g">لكل 100 غرام</option>
                    <option value="100ml">لكل 100 مل (مشروبات)</option>
                    <option value="serving">لكل حصة (يلزم عمود حجم الحصة)</option>
                  </select>
                </Field>
                <Field label="وحدة عمود الصوديوم">
                  <select className="input" value={opt.sodiumUnit} onChange={(e) => setOpt({ ...opt, sodiumUnit: e.target.value as 'mg' | 'g' })}>
                    <option value="mg">ملّيغرام (ملغ)</option>
                    <option value="g">غرام (مثل Open Food Facts)</option>
                  </select>
                </Field>
                <Field label="فئة افتراضية (للأصناف بلا فئة)">
                  <select className="input" value={opt.defaultCategory} onChange={(e) => setOpt({ ...opt, defaultCategory: e.target.value })}>
                    <option value="">بدون</option>
                    {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="ملاحظة المصدر (تظهر في كل صنف)">
                  <input className="input" value={opt.sourceNote} onChange={(e) => setOpt({ ...opt, sourceNote: e.target.value })} placeholder="مثال: Open Food Facts — ODbL" />
                </Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={arabicOnly} onChange={(e) => setArabicOnly(e.target.checked)} />استورد فقط الأصناف التي لها اسم عربي</label>
                <label className="flex items-center gap-2 text-sm">
                  الأصناف الموجودة مسبقًا:
                  <select className="input !w-auto !py-1.5" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
                    <option value="add">تُتخطّى</option>
                    <option value="update">تُحدَّث بقيم الملف</option>
                  </select>
                </label>
              </div>
            </details>

            {(noName || missingRequired.length > 0) && (
              <Note tone="warn">
                {noName && 'اختر عمود الاسم (العربي أو الإنجليزي). '}
                {missingRequired.length > 0 && `أعمدة مطلوبة غير محددة: ${missingRequired.map((t) => t.label).join('، ')}.`}
              </Note>
            )}

            <div className="grid gap-2 sm:grid-cols-4">
              <Summary tone="good" label="جاهز للرفع" value={result.ok.length} />
              <Summary tone="bad" label="مرفوض (أخطاء)" value={result.bad.length} />
              <Summary label={mode === 'add' ? 'موجود مسبقًا (يُتخطّى)' : 'موجود (سيُحدَّث)'} value={result.exists} />
              <Summary label="مكرر داخل الملف" value={result.dupInFile} />
            </div>
            {arabicOnly && result.noArabic > 0 && <p className="text-xs muted">تم تجاهل {fmt(result.noArabic)} صنفًا بلا اسم عربي.</p>}

            {result.ok.length > 0 && (
              <div>
                <div className="mb-1 flex items-center gap-1 text-sm font-semibold"><CheckCircle2 size={16} className="text-brand-600" />معاينة (أول 8 أصناف، القيم لكل 100)</div>
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3 dark:divide-slate-800 dark:border-slate-800">
                  {result.ok.slice(0, 8).map((p) => (
                    <li key={p.id} className="py-2">
                      <div className="text-sm font-semibold">{productName(p)} {p.brand && <span className="text-xs font-normal muted">· {p.brand}</span>} {p.category && <span className="chip !py-0 text-[10px]">{p.category}</span>}</div>
                      <NutrientLine n={p.per100} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.bad.length > 0 && (
              <details className="rounded-xl border border-amber-300 p-3 dark:border-amber-700">
                <summary className="cursor-pointer text-sm font-semibold"><AlertTriangle size={15} className="me-1 inline text-amber-600" />أسطر مرفوضة ({fmt(result.bad.length)}) — اضغط للعرض</summary>
                <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs">
                  {result.bad.slice(0, 200).map((b) => <li key={b.row}>السطر {b.row}{b.name ? ` («${b.name}»)` : ''}: {b.errors.join('، ')}</li>)}
                </ul>
              </details>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button className="btn-primary" disabled={busy || !result.ok.length || noName || missingRequired.length > 0} onClick={run}>
                <FileUp size={16} />رفع {fmt(result.ok.length)} صنفًا إلى قاعدة الموقع
              </button>
              {progress && <span className="text-sm muted">{progress}</span>}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function key(p: Product) { return `${(p.nameAr || '').trim()}|${(p.nameEn || '').trim().toLowerCase()}|${(p.brand || '').trim().toLowerCase()}`; }

function Summary({ label, value, tone }: { label: string; value: number; tone?: 'good' | 'bad' }) {
  const c = tone === 'good' ? 'text-brand-700 dark:text-brand-300' : tone === 'bad' && value ? 'text-red-600' : '';
  return <div className="rounded-xl bg-slate-50 p-3 text-center dark:bg-slate-800/60"><div className={`text-xl font-bold ${c}`}>{fmt(value)}</div><div className="text-xs muted">{label}</div></div>;
}
