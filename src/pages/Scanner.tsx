import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Upload, RotateCw, ScanLine, Wand2, FileText, Cloud, Cpu, Crop, X } from 'lucide-react';
import { Card, PageHeader, Note, Modal, Tabs } from '../components/ui';
import { ProductForm, EMPTY_VALUES, type LabelValues, type ProductDraft } from '../components/ProductForm';
import { PortionForm } from '../components/FoodPicker';
import { CLOUD_KEY_STORAGE, scanLabel, rotatedPreview, makeThumbnail, type OcrResult, type CropBox, type ScanLang } from '../lib/ocr';
import { type FieldKey, type LabelBasis, type ParsedLabel } from '../lib/ocrParse';
import { todayISO } from '../lib/format';
import type { Product } from '../lib/types';

const VALUE_KEYS: (keyof LabelValues & FieldKey)[] = ['kcal', 'protein', 'carbs', 'fat', 'satFat', 'fiber', 'sugar', 'sodium'];
const REQUIRED: (keyof LabelValues)[] = ['kcal', 'protein', 'carbs', 'fat'];

function buildDraft(parsed: ParsedLabel, ocr: OcrResult, column: number, name: { ar: string; en: string; brand: string }, thumb?: string) {
  const values: LabelValues = { ...EMPTY_VALUES };
  const flags: Partial<Record<keyof LabelValues, 'missing' | 'uncertain'>> & { name?: 'missing' } = { name: 'missing' };
  for (const k of VALUE_KEYS) {
    const f = parsed.fields[k];
    if (!f) { if (REQUIRED.includes(k)) flags[k] = 'missing'; continue; }
    const v = f.candidates[column] ?? (column > 0 ? null : f.candidates[0]);
    if (v == null) { if (REQUIRED.includes(k)) flags[k] = 'missing'; continue; }
    values[k] = k === 'kcal' || k === 'sodium' ? Math.round(v) : v;
    const lowConf = f.confidence != null && f.confidence < 75;
    const ambiguous = f.candidates.length > 1 && parsed.basisHints.length < 2;
    if (lowConf || ambiguous || f.derived || ocr.confidence < 60) flags[k] = 'uncertain';
  }
  // No explicit basis on the label but a serving size was found (typical US label) → values are per serving.
  let basis: LabelBasis = parsed.basisHints[column] ?? (parsed.basisHints.find((b) => b !== 'serving') || parsed.basisHints[0] || (parsed.servingSize ? 'serving' : '100g'));
  if (column > 0 && !parsed.basisHints[column]) basis = 'serving';
  const servingUnit: 'g' | 'ml' = basis === '100ml' ? 'ml' : parsed.servingSize?.unit ?? 'g';
  const draft: ProductDraft = {
    nameAr: name.ar, nameEn: name.en, brand: name.brand, category: '', basis, servingUnit, servingSize: parsed.servingSize?.value ?? null, servingLabel: '',
    values, ingredients: '', notes: `أُدخل عبر ماسح الملصق الغذائي (${ocr.engine === 'cloud' ? 'خدمة سحابية' : 'محلي'}) وراجعه المستخدم.`, image: thumb, barcode: '', source: 'ocr',
  };
  return { draft, flags, basisKnown: parsed.basisHints.length > 0 };
}

export default function Scanner() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [processed, setProcessed] = useState<string | null>(null);
  const [rotate, setRotate] = useState<0 | 90 | 180 | 270>(0);
  const [crop, setCrop] = useState<CropBox | null>(null);
  const [cropMode, setCropMode] = useState(false);
  const [lang, setLang] = useState<ScanLang>(() => (localStorage.getItem('ocr.lang') as ScanLang) || 'auto');
  const [attemptInfo, setAttemptInfo] = useState<string>('');
  const [engine, setEngine] = useState<'local' | 'cloud'>('local');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ status: string; progress: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocr, setOcr] = useState<OcrResult | null>(null);
  const [parsed, setParsed] = useState<ParsedLabel | null>(null);
  const [thumb, setThumb] = useState<string | undefined>();
  const [column, setColumn] = useState(0);
  const [name, setName] = useState({ ar: '', en: '', brand: '' });
  const [scanId, setScanId] = useState(0);
  const [logProduct, setLogProduct] = useState<Product | null>(null);
  const [manual, setManual] = useState(false);
  const hasCloud = !!localStorage.getItem(CLOUD_KEY_STORAGE);

  const choose = (f?: File) => {
    if (!f) return;
    setFile(f); setPreview(null); setProcessed(null); setOcr(null); setParsed(null); setError(null); setRotate(0); setManual(false); setCrop(null); setCropMode(false);
  };

  // Rotated preview: the crop rectangle is drawn on exactly what will be read.
  useEffect(() => {
    if (!file) return;
    let live = true;
    rotatedPreview(file, rotate).then((u) => live && setPreview(u)).catch(() => live && setPreview(URL.createObjectURL(file)));
    return () => { live = false; };
  }, [file, rotate]);
  useEffect(() => { localStorage.setItem('ocr.lang', lang); }, [lang]);

  const scan = async () => {
    if (!file) return;
    setBusy(true); setError(null); setProgress({ status: 'جارٍ تجهيز الصورة', progress: 0 });
    try {
      setThumb(await makeThumbnail(file));
      const r = await scanLabel(file, { rotate, crop, lang, engine }, setProgress);
      const p = r.parsed;
      setProcessed(r.best.image);
      setAttemptInfo(r.attempts.length > 1 ? `قُرئت الصورة ${r.attempts.length} مرات بمعالجات مختلفة واختيرت الأدق (${r.best.label})` : '');
      // Start on the per-100 column when there are several: that is what the database stores.
      const col100 = p.basisHints.findIndex((b) => b !== 'serving');
      setOcr(r.best.ocr); setParsed(p); setColumn(p.columns > 1 && col100 > 0 ? col100 : 0); setName({ ar: '', en: '', brand: '' }); setScanId((x) => x + 1);
      if (!Object.keys(p.fields).length) setError(crop ? 'لم يُتعرَّف على أي قيمة غذائية. جرّب صورة أوضح من مسافة أقرب، أو أدخل القيم يدويًا من الأسفل.' : 'لم يُتعرَّف على أي قيمة غذائية. استخدم «تحديد جدول القيم» وارسم مستطيلًا حول الجدول فقط ثم أعد القراءة، أو التقط صورة أقرب.');
      else if (p.fields.kcal == null || p.fields.protein == null || p.fields.carbs == null || p.fields.fat == null) setError(`بعض القيم الأساسية لم تُقرأ.${crop ? '' : ' جرّب «تحديد جدول القيم» ثم أعد القراءة.'} الأرقام العربية المشرقية (٠١٢٣) أصعب في القراءة المحلية؛ أكمل الناقص يدويًا.`);
    } catch (e: any) {
      setError(`تعذّرت القراءة: ${e?.message || e}`);
    } finally { setBusy(false); setProgress(null); }
  };

  const built = useMemo(() => (parsed && ocr ? buildDraft(parsed, ocr, column, name, thumb) : null), [parsed, ocr, column, name, thumb]);
  const pickSuggestion = (s: string) => {
    const isLatin = /^[\x00-\x7F\s]+$/.test(s);
    setName((n) => (isLatin ? (n.en ? { ...n, brand: n.brand || s } : { ...n, en: s }) : n.ar ? { ...n, brand: n.brand || s } : { ...n, ar: s }));
    setScanId((x) => x + 1);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="ماسح الملصق الغذائي" subtitle="صوِّر جدول القيم الغذائية على عبوة المنتج، ثم راجع القيم المستخرجة وصحّحها قبل الحفظ." />

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title="1. صورة الملصق" className="lg:col-span-2">
          <div className="flex flex-wrap gap-2">
            <label className="btn-primary cursor-pointer"><Camera size={16} />التقاط صورة<input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => choose(e.target.files?.[0])} /></label>
            <label className="btn-secondary cursor-pointer"><Upload size={16} />رفع صورة<input type="file" accept="image/*" className="hidden" onChange={(e) => choose(e.target.files?.[0])} /></label>
          </div>

          {file && (
            <div className="mt-4 space-y-3">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                {processed && !busy && !cropMode ? (
                  <img src={processed} alt="الصورة بعد المعالجة" className="mx-auto max-h-80 object-contain" />
                ) : (
                  <CropArea src={preview} crop={crop} active={cropMode} onChange={(c) => { setCrop(c); setProcessed(null); }} />
                )}
              </div>
              {cropMode && <p className="text-xs text-brand-700 dark:text-brand-300">اسحب بإصبعك أو بالفأرة لرسم مستطيل حول جدول القيم الغذائية فقط (دون اسم المنتج والصور).</p>}
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn-secondary btn-sm" onClick={() => { setRotate(((rotate + 90) % 360) as any); setProcessed(null); setCrop(null); }}><RotateCw size={14} />تدوير</button>
                <button className={cropMode ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => { setCropMode(!cropMode); setProcessed(null); }}><Crop size={14} />{cropMode ? 'تم التحديد' : 'تحديد جدول القيم'}</button>
                {crop && <button className="btn-ghost btn-sm" onClick={() => { setCrop(null); setProcessed(null); }}><X size={14} />إلغاء التحديد</button>}
              </div>
              <label className="flex items-center gap-2 text-sm">
                لغة الملصق:
                <select className="input !w-auto !py-1.5" value={lang} onChange={(e) => setLang(e.target.value as ScanLang)}>
                  <option value="auto">تلقائي</option>
                  <option value="ara+eng">عربي وإنجليزي</option>
                  <option value="eng">إنجليزي فقط</option>
                  <option value="ara">عربي فقط</option>
                </select>
              </label>
              <div>
                <Tabs value={engine} onChange={setEngine} tabs={[{ value: 'local', label: 'محلي في المتصفح' }, ...(hasCloud ? [{ value: 'cloud' as const, label: 'خدمة سحابية' }] : [])]} />
                {engine === 'local' ? (
                  <p className="flex gap-1.5 text-xs muted"><Cpu size={14} className="shrink-0" />تتم القراءة على جهازك بالكامل ولا تُرسل الصورة إلى أي خادم. أول استخدام يحمّل نماذج اللغة (≈ 5 ميغابايت) ثم تُخزَّن.</p>
                ) : (
                  <p className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-300"><Cloud size={14} className="shrink-0" />ستُرسل الصورة إلى Google Cloud Vision باستخدام مفتاحك. قد تترتب رسوم حسب خطتك.</p>
                )}
              </div>
              <button className="btn-primary w-full" onClick={() => { setCropMode(false); scan(); }} disabled={busy}><ScanLine size={16} />{busy ? 'جارٍ القراءة…' : 'قراءة الملصق'}</button>
              {progress && (
                <div>
                  <div className="mb-1 text-xs muted">{progress.status}</div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full bg-brand-500 transition-all" style={{ width: `${Math.round(progress.progress * 100)}%` }} /></div>
                </div>
              )}
            </div>
          )}
          {!file && (
            <div className="mt-4 space-y-2 text-xs muted">
              <p className="font-semibold">نصائح لأفضل نتيجة:</p>
              <ul className="list-disc space-y-1 ps-5">
                <li>صوِّر جدول القيم الغذائية مستويًا ومن الأمام مباشرةً، ثم استخدم «تحديد جدول القيم» لرسم مستطيل حوله؛ هذا أكثر ما يحسّن الدقة.</li>
                <li>إضاءة جيدة دون انعكاس أو ظل على الأرقام.</li>
                <li>اجعل النص يملأ معظم الصورة، وتجنّب طيّات العبوة.</li>
                <li>إن كان الملصق ثنائي اللغة، يكفي أن يظهر الجزء الإنجليزي أو العربي بوضوح. الأرقام الإنجليزية (123) تُقرأ أدق من المشرقية (١٢٣).</li>
                <li>الإضاءة الضعيفة والظلال والملصقات ذات الخلفية الداكنة تُعالَج تلقائيًا، لكن الصورة الواضحة تبقى الأفضل.</li>
              </ul>
            </div>
          )}
          <button className="btn-ghost btn-sm mt-3" onClick={() => { setManual(true); setParsed(null); setOcr(null); setScanId((x) => x + 1); }}><FileText size={14} />الإدخال اليدوي دون مسح</button>
        </Card>

        <Card title="2. مراجعة القيم وتصحيحها" className="lg:col-span-3">
          {error && <div className="mb-3"><Note tone="warn">{error}</Note></div>}
          {!built && !manual && <p className="text-sm muted">بعد قراءة الملصق ستظهر القيم المستخرجة هنا للمراجعة. لن يُحفظ أي شيء دون موافقتك.</p>}

          {built && parsed && ocr && (
            <div className="mb-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="chip">دقة القراءة الإجمالية: <span className="ltr-num">{Math.round(ocr.confidence)}%</span></span>
                <span className="chip">حقول مكتشفة: <span className="ltr-num">{Object.keys(parsed.fields).length}</span></span>
                {attemptInfo && <span className="chip">{attemptInfo}</span>}
                {parsed.servingSize && <span className="chip">حجم الحصة: <span className="ltr-num">{parsed.servingSize.value}</span> {parsed.servingSize.unit === 'ml' ? 'مل' : 'غ'}</span>}
              </div>
              {parsed.columns > 1 && (
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                  <div className="mb-2 text-sm font-semibold">وُجد أكثر من عمود من الأرقام. اختر العمود الذي تريد اعتماده:</div>
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: Math.min(parsed.columns, 3) }, (_, i) => (
                      <button key={i} className={column === i ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => { setColumn(i); setScanId((x) => x + 1); }}>
                        العمود {i + 1}{parsed.basisHints[i] ? ` (${parsed.basisHints[i] === 'serving' ? 'لكل حصة' : parsed.basisHints[i] === '100ml' ? 'لكل 100 مل' : 'لكل 100 غ'})` : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!built.basisKnown && <Note tone="warn">لم يُحدَّد من الصورة هل القيم لكل 100 غ أو 100 مل أو لكل حصة. اختر الأساس الصحيح من الحقل «القيم الغذائية مذكورة لكل».</Note>}
              {parsed.textSuggestions.length > 0 && (
                <div>
                  <div className="mb-1 text-xs font-semibold muted">نصوص مقروءة قد تكون اسم المنتج أو العلامة التجارية (اضغط للاستخدام):</div>
                  <div className="flex flex-wrap gap-1.5">{parsed.textSuggestions.map((s) => <button key={s} className="chip hover:bg-brand-100" onClick={() => pickSuggestion(s)}><Wand2 size={11} />{s}</button>)}</div>
                </div>
              )}
              <details className="text-xs">
                <summary className="cursor-pointer font-semibold muted">عرض النص المقروء كاملًا</summary>
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 font-sans dark:bg-slate-950" dir="auto">{ocr.text}</pre>
                <div className="mt-2 space-y-0.5">{Object.entries(parsed.fields).map(([k, f]) => f && <div key={k} className="muted">• {k}: «{f.line}»{f.derived ? ` — ${f.derived}` : ''}</div>)}</div>
              </details>
            </div>
          )}

          {(built || manual) && (
            <ProductForm key={scanId} initial={built?.draft ?? { nameAr: '', nameEn: '', brand: '', category: '', basis: '100g', servingUnit: 'g', servingSize: null, servingLabel: '', values: { ...EMPTY_VALUES }, ingredients: '', notes: '', barcode: '', image: thumb, source: 'manual' }}
              flags={built?.flags} submitLabel="حفظ في قاعدة البيانات الدائمة"
              onSaved={() => { setParsed(null); setOcr(null); setManual(false); setFile(null); setPreview(null); }}
              onSaveAndLog={(p) => { setLogProduct(p); setParsed(null); setOcr(null); setManual(false); setFile(null); setPreview(null); }} />
          )}
          {built && <p className="mt-3 text-xs muted">الحقول المعلَّمة <strong className="text-rose-600">مفقودة</strong> لم تُعثر عليها في الصورة، و<strong className="text-amber-600">غير مؤكدة</strong> قُرئت بثقة منخفضة أو من عمود غير محدد. لن تُملأ أي قيمة بالتخمين.</p>}
        </Card>
      </div>

      <Modal open={!!logProduct} onClose={() => setLogProduct(null)} title="تسجيل كمية مستهلكة">
        {logProduct && <PortionForm product={logProduct} date={todayISO()} meal="snacks" onDone={() => setLogProduct(null)} />}
      </Modal>
    </div>
  );
}

/** Shows the photo and lets the user drag a rectangle (stored as fractions of the image). */
function CropArea({ src, crop, active, onChange }: { src: string | null; crop: CropBox | null; active: boolean; onChange: (c: CropBox | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<CropBox | null>(null);
  if (!src) return <div className="flex h-40 items-center justify-center text-sm muted">جارٍ تجهيز الصورة…</div>;
  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const box = (a: { x: number; y: number }, b: { x: number; y: number }): CropBox => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  const shown = draft ?? crop;
  return (
    <div className="relative mx-auto w-fit select-none" ref={ref} style={{ touchAction: active ? 'none' : undefined }}
      onPointerDown={(e) => { if (!active) return; (e.target as Element).setPointerCapture?.(e.pointerId); start.current = pos(e); setDraft(box(start.current, start.current)); }}
      onPointerMove={(e) => { if (active && start.current) setDraft(box(start.current, pos(e))); }}
      onPointerUp={(e) => { if (!active || !start.current) return; const b = box(start.current, pos(e)); start.current = null; setDraft(null); onChange(b.w > 0.05 && b.h > 0.05 ? b : null); }}>
      <img src={src} alt="صورة الملصق" draggable={false} className={`block max-h-80 object-contain ${active ? 'cursor-crosshair' : ''}`} />
      {shown && (
        <div className="pointer-events-none absolute border-2 border-brand-500 bg-brand-500/10 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
          style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%`, width: `${shown.w * 100}%`, height: `${shown.h * 100}%` }} />
      )}
    </div>
  );
}
