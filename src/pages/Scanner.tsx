import { useMemo, useState } from 'react';
import { Camera, Upload, RotateCw, ScanLine, Wand2, FileText, Cloud, Cpu } from 'lucide-react';
import { Card, PageHeader, Note, Modal, Tabs } from '../components/ui';
import { ProductForm, EMPTY_VALUES, type LabelValues, type ProductDraft } from '../components/ProductForm';
import { PortionForm } from '../components/FoodPicker';
import { CLOUD_KEY_STORAGE, preprocessImage, runCloudOcr, runLocalOcr, makeThumbnail, type OcrResult } from '../lib/ocr';
import { parseLabel, type FieldKey, type LabelBasis, type ParsedLabel } from '../lib/ocrParse';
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
  const [threshold, setThreshold] = useState(false);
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
    setFile(f); setPreview(URL.createObjectURL(f)); setProcessed(null); setOcr(null); setParsed(null); setError(null); setRotate(0); setManual(false);
  };

  const scan = async () => {
    if (!file) return;
    setBusy(true); setError(null); setProgress({ status: 'جارٍ تجهيز الصورة', progress: 0 });
    try {
      const img = await preprocessImage(file, { rotate, threshold, invert: false });
      setProcessed(img);
      setThumb(await makeThumbnail(file));
      const res = engine === 'cloud' ? await runCloudOcr(img) : await runLocalOcr(img, setProgress);
      const p = parseLabel(res.text, res.lineConfidence);
      setOcr(res); setParsed(p); setColumn(0); setName({ ar: '', en: '', brand: '' }); setScanId((x) => x + 1);
      if (!Object.keys(p.fields).length) setError('لم يُتعرَّف على أي قيمة غذائية. جرّب صورة أوضح وأقرب للملصق، أو فعِّل «تحسين التباين»، أو أدخل القيم يدويًا من الأسفل.');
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

          {preview && (
            <div className="mt-4 space-y-3">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                <img src={processed && !busy ? processed : preview} alt="صورة الملصق" className="mx-auto max-h-80 object-contain" style={!processed ? { transform: `rotate(${rotate}deg)` } : undefined} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn-secondary btn-sm" onClick={() => { setRotate(((rotate + 90) % 360) as any); setProcessed(null); }}><RotateCw size={14} />تدوير</button>
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-brand-600" checked={threshold} onChange={(e) => { setThreshold(e.target.checked); setProcessed(null); }} />تحسين التباين (أبيض وأسود)</label>
              </div>
              <div>
                <Tabs value={engine} onChange={setEngine} tabs={[{ value: 'local', label: 'محلي في المتصفح' }, ...(hasCloud ? [{ value: 'cloud' as const, label: 'خدمة سحابية' }] : [])]} />
                {engine === 'local' ? (
                  <p className="flex gap-1.5 text-xs muted"><Cpu size={14} className="shrink-0" />تتم القراءة على جهازك بالكامل ولا تُرسل الصورة إلى أي خادم. أول استخدام يحمّل نماذج اللغة (≈ 5 ميغابايت) ثم تُخزَّن.</p>
                ) : (
                  <p className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-300"><Cloud size={14} className="shrink-0" />ستُرسل الصورة إلى Google Cloud Vision باستخدام مفتاحك. قد تترتب رسوم حسب خطتك.</p>
                )}
              </div>
              <button className="btn-primary w-full" onClick={scan} disabled={busy}><ScanLine size={16} />{busy ? 'جارٍ القراءة…' : 'قراءة الملصق'}</button>
              {progress && (
                <div>
                  <div className="mb-1 text-xs muted">{progress.status}</div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full bg-brand-500 transition-all" style={{ width: `${Math.round(progress.progress * 100)}%` }} /></div>
                </div>
              )}
            </div>
          )}
          {!preview && (
            <div className="mt-4 space-y-2 text-xs muted">
              <p className="font-semibold">نصائح لأفضل نتيجة:</p>
              <ul className="list-disc space-y-1 ps-5">
                <li>صوِّر جدول القيم الغذائية فقط، مستويًا ومن الأمام مباشرةً.</li>
                <li>إضاءة جيدة دون انعكاس أو ظل على الأرقام.</li>
                <li>اجعل النص يملأ معظم الصورة، وتجنّب طيّات العبوة.</li>
                <li>إن كان الملصق ثنائي اللغة، يكفي أن يظهر الجزء الإنجليزي أو العربي بوضوح.</li>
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
