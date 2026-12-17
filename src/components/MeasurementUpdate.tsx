import { useMemo, useState } from 'react';
import { RefreshCcw, Ruler, Sparkles, X } from 'lucide-react';
import { Card, Field, NumInput, Note, toast } from './ui';
import { putItem, uid } from '../lib/db';
import { bodyComposition, computeTargets, energyModel, navyBodyFat, type BodyComp, type Targets } from '../lib/calc';
import { daysBetween, fmt, fmtDate, fmtSigned, todayISO } from '../lib/format';
import { TAPE_FIELDS, type Measurement } from '../lib/types';
import type { AppModel } from '../lib/model';

type Snapshot = { comp: BodyComp; targets: Targets; bmr: number; maintenance: number; waist: number | null; date: string } | null;

interface Analysis {
  before: Snapshot;
  after: NonNullable<Snapshot>;
  prevDate: string | null;
  backdated: boolean;
  weightChange: number | null;
  days: number | null;
}

function snapshot(model: AppModel, m: Pick<Measurement, 'weightKg' | 'bodyFat' | 'date' | 'waistCm'>, fallbackBf: number | null): NonNullable<Snapshot> {
  const comp = bodyComposition(model.profile, { weightKg: m.weightKg, bodyFat: m.bodyFat ?? fallbackBf });
  const em = energyModel(model.profile, comp, model.plan);
  const targets = computeTargets(model.profile, comp, em);
  return { comp, targets, bmr: em.bmr, maintenance: targets.maintenance.avg, waist: m.waistCm ?? null, date: m.date };
}

/**
 * "تحديث القياسات": records a new measurement (keeping history), then re-runs
 * body composition and daily targets and shows what changed.
 */
export function MeasurementUpdate({ model }: { model: AppModel }) {
  const last = model.latest;
  const blank = () => ({
    date: todayISO(),
    weightKg: last?.weightKg ?? null,
    bodyFat: null as number | null,
    waistCm: last?.waistCm ?? null, hipCm: last?.hipCm ?? null, neckCm: last?.neckCm ?? null,
    chestCm: last?.chestCm ?? null, armCm: last?.armCm ?? null, thighCm: last?.thighCm ?? null,
    notes: '',
  });
  const [f, setF] = useState(blank);
  const [showTape, setShowTape] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const set = (p: Partial<ReturnType<typeof blank>>) => setF((x) => ({ ...x, ...p }));

  const navy = useMemo(() => navyBodyFat(model.profile.sex, model.profile.heightCm, f.waistCm, f.neckCm, f.hipCm), [model.profile, f.waistCm, f.neckCm, f.hipCm]);

  const save = async () => {
    if (!f.weightKg || f.weightKg < 20 || f.weightKg > 400) return toast('أدخل وزنًا صحيحًا بالكيلوغرام');
    if (f.bodyFat != null && (f.bodyFat < 2 || f.bodyFat > 70)) return toast('نسبة الدهون يجب أن تكون بين 2% و70%');
    if (!model.profile.heightCm) return toast('أكمل البيانات الأساسية (الطول والعمر) أولًا');

    // State before this update (based on the latest measurement so far)
    const before: Snapshot = model.comp && model.targets && model.em && last
      ? { comp: model.comp, targets: model.targets, bmr: model.em.bmr, maintenance: model.targets.maintenance.avg, waist: last.waistCm ?? null, date: last.date }
      : null;

    // One measurement per date: updating the same day replaces it, other days are kept as history.
    const existing = model.measurements.find((m) => m.date === f.date);
    const rec: Measurement = {
      ...(existing ?? {}),
      id: existing?.id ?? uid(), date: f.date, weightKg: f.weightKg,
      bodyFat: f.bodyFat, waistCm: f.waistCm, hipCm: f.hipCm, neckCm: f.neckCm, chestCm: f.chestCm, armCm: f.armCm, thighCm: f.thighCm,
      notes: f.notes || existing?.notes,
    };
    await putItem('measurements', rec);

    const others = model.measurements.filter((m) => m.id !== rec.id);
    const backdated = !!last && f.date < last.date;
    const fallbackBf = [...others, rec].sort((a, b) => a.date.localeCompare(b.date)).reverse().find((m) => m.bodyFat != null)?.bodyFat ?? null;
    const prev = [...others].filter((m) => m.date < f.date).sort((a, b) => a.date.localeCompare(b.date)).pop() ?? null;
    const after = snapshot(model, rec, fallbackBf);
    setAnalysis({
      before, after, backdated,
      prevDate: prev?.date ?? null,
      weightChange: prev ? rec.weightKg - prev.weightKg : null,
      days: prev ? daysBetween(prev.date, rec.date) : null,
    });
    toast(existing ? 'تم تحديث قياس هذا اليوم' : 'تم حفظ القياس الجديد');
    setF({ ...blank(), weightKg: rec.weightKg, date: todayISO() });
  };

  return (
    <Card title="تحديث القياسات" icon={<RefreshCcw size={18} />}>
      <p className="mb-3 text-sm muted">أدخل قياساتك الجديدة. يُحفظ كل تحديث في السجل مع الاحتفاظ بالقياسات السابقة، ثم يُعاد حساب تكوين جسمك واحتياجاتك اليومية تلقائيًا.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="التاريخ"><input type="date" className="input" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <Field label="الوزن" hint={last ? `آخر وزن: ${fmt(last.weightKg, 1)} كغ (${fmtDate(last.date)})` : undefined}><NumInput value={f.weightKg} onChange={(v) => set({ weightKg: v })} suffix="كغ" /></Field>
        <Field label="نسبة الدهون (اختياري)" hint={model.latestBf != null ? `آخر قيمة: ${fmt(model.latestBf, 1)}%` : 'من الميزان الذكي أو جهاز القياس'}><NumInput value={f.bodyFat} onChange={(v) => set({ bodyFat: v })} suffix="%" /></Field>
      </div>

      <button type="button" className="btn-ghost btn-sm mt-3" onClick={() => setShowTape(!showTape)}><Ruler size={14} />{showTape ? 'إخفاء محيطات الجسم' : 'محيطات الجسم: الخصر والورك والرقبة وغيرها (اختياري)'}</button>
      {showTape && (
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {TAPE_FIELDS.map((t) => (
            <Field key={t.key} label={t.label}><NumInput value={f[t.key]} onChange={(v) => set({ [t.key]: v } as any)} suffix="سم" /></Field>
          ))}
          {navy != null && (
            <div className="col-span-2 flex flex-wrap items-center gap-2 rounded-xl bg-sky-50 p-3 text-sm dark:bg-sky-950/30 sm:col-span-3">
              <Sparkles size={16} className="text-sky-600" />
              <span>تقدير نسبة الدهون من المحيطات (طريقة البحرية الأمريكية): <b className="ltr-num">{fmt(navy, 1)}%</b></span>
              <button type="button" className="btn-secondary btn-sm" onClick={() => set({ bodyFat: Math.round(navy * 10) / 10 })}>استخدام هذه القيمة</button>
              <span className="w-full text-xs muted">تقدير تقريبي بهامش خطأ ±3–4%، يعتمد على {model.profile.sex === 'male' ? 'الخصر عند السرة والرقبة' : 'الخصر والورك والرقبة'} والطول.</span>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Field label="ملاحظة (اختياري)" className="min-w-[200px] flex-1"><input className="input" value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="مثال: قياس صباحي قبل الأكل" /></Field>
        <button className="btn-primary" onClick={save}><RefreshCcw size={16} />حفظ وتحديث الحسابات</button>
      </div>

      {analysis && <AnalysisPanel a={analysis} goal={model.profile.goal} rate={model.profile.rateKgPerWeek} onClose={() => setAnalysis(null)} />}
    </Card>
  );
}

function AnalysisPanel({ a, goal, rate, onClose }: { a: Analysis; goal: string; rate: number; onClose: () => void }) {
  const b = a.before, n = a.after;
  type Row = { label: string; before: number | null | undefined; after: number | null | undefined; unit: string; digits: number; good?: 'down' | 'up' };
  const rows: Row[] = [
    { label: 'الوزن', before: b?.comp.weight, after: n.comp.weight, unit: 'كغ', digits: 1, good: goal === 'gain' ? 'up' : goal === 'loss' ? 'down' : undefined },
    { label: 'نسبة الدهون', before: b?.comp.bodyFat, after: n.comp.bodyFat, unit: '%', digits: 1, good: 'down' },
    { label: 'الكتلة الدهنية', before: b?.comp.fatMass, after: n.comp.fatMass, unit: 'كغ', digits: 1, good: 'down' },
    { label: 'الكتلة الخالية من الدهون', before: b?.comp.ffm, after: n.comp.ffm, unit: 'كغ', digits: 1, good: 'up' },
    { label: 'مؤشر كتلة الجسم', before: b?.comp.bmi, after: n.comp.bmi, unit: '', digits: 1 },
    { label: 'محيط الخصر', before: b?.waist, after: n.waist, unit: 'سم', digits: 1, good: 'down' },
    { label: 'الوزن المستهدف التقديري', before: b?.comp.targetWeight, after: n.comp.targetWeight, unit: 'كغ', digits: 1 },
    { label: 'المتبقي للوصول إلى الهدف', before: b?.comp.massToChange != null ? Math.abs(b.comp.massToChange) : null, after: n.comp.massToChange != null ? Math.abs(n.comp.massToChange) : null, unit: 'كغ', digits: 1, good: 'down' },
    { label: 'المدة التقديرية للهدف', before: b?.comp.weeksToGoal, after: n.comp.weeksToGoal, unit: 'أسبوع', digits: 0, good: 'down' },
    { label: 'معدل الأيض الأساسي', before: b?.bmr, after: n.bmr, unit: 'سعرة', digits: 0 },
    { label: 'سعرات المحافظة', before: b?.maintenance, after: n.maintenance, unit: 'سعرة', digits: -1 },
    { label: 'السعرات اليومية المستهدفة', before: b?.targets.avg.kcal, after: n.targets.avg.kcal, unit: 'سعرة', digits: -1 },
    { label: 'البروتين', before: b?.targets.avg.protein, after: n.targets.avg.protein, unit: 'غ', digits: 0 },
    { label: 'الكربوهيدرات', before: b?.targets.avg.carbs, after: n.targets.avg.carbs, unit: 'غ', digits: 0 },
    { label: 'الدهون', before: b?.targets.avg.fat, after: n.targets.avg.fat, unit: 'غ', digits: 0 },
  ];
  const visible = rows.filter((r) => r.after != null || r.before != null);

  const lines: string[] = [];
  if (a.weightChange != null && a.days != null && a.days > 0) {
    const perWeek = (a.weightChange / a.days) * 7;
    lines.push(`الوزن ${a.weightChange < 0 ? 'نزل' : a.weightChange > 0 ? 'زاد' : 'لم يتغير'}${a.weightChange !== 0 ? ` ${fmt(Math.abs(a.weightChange), 1)} كغ` : ''} خلال ${fmt(a.days)} ${a.days === 1 ? 'يوم' : a.days === 2 ? 'يومين' : a.days <= 10 ? 'أيام' : 'يومًا'} منذ قياس ${fmtDate(a.prevDate!)}، أي نحو ${fmt(Math.abs(perWeek), 2)} كغ أسبوعيًا.`);
    if (goal !== 'maintain' && a.days >= 7) {
      const wanted = goal === 'loss' ? -rate : rate;
      if (Math.sign(perWeek) !== Math.sign(wanted) && Math.abs(perWeek) > 0.1) lines.push('التغير في عكس اتجاه هدفك. راقب المتوسط لأسبوعين قبل تعديل السعرات، فقد يكون السبب تذبذب الماء.');
      else if (Math.abs(perWeek) > Math.abs(wanted) * 1.5 && goal === 'loss') lines.push('النزول أسرع من المعدل المختار؛ إن استمر لأكثر من أسبوعين فقد تحتاج إلى رفع السعرات قليلًا للحفاظ على الكتلة العضلية.');
      else if (Math.abs(perWeek) < Math.abs(wanted) * 0.5) lines.push('التغير أبطأ من المعدل المختار. إن استمر كذلك لأسبوعين إلى ثلاثة، عدّل السعرات بمقدار 100–150 سعرة.');
      else lines.push('التغير قريب من المعدل الذي اخترته.');
    }
  } else if (a.days === 0 || !a.prevDate) {
    lines.push(b ? 'تم تحديث قياس هذا اليوم وإعادة الحسابات.' : 'هذا أول قياس؛ حُسبت احتياجاتك اليومية بناءً عليه.');
  }
  if (b && n.targets.avg.kcal !== b.targets.avg.kcal) lines.push(`تم تحديث هدفك اليومي تلقائيًا: من ${fmt(b.targets.avg.kcal)} إلى ${fmt(n.targets.avg.kcal)} سعرة، والبروتين إلى ${fmt(n.targets.avg.protein)} غ.`);
  if (a.backdated) lines.push('هذا القياس بتاريخ أقدم من آخر قياس؛ أُضيف إلى السجل والرسوم، بينما تبقى الحسابات الحالية مبنية على آخر قياس.');

  const changeCell = (r: Row) => {
    if (r.before == null || r.after == null) return <span className="muted">—</span>;
    const d = r.after - r.before;
    const step = r.digits < 0 ? 10 : 10 ** -r.digits;
    if (Math.abs(d) < step / 2) return <span className="muted">بلا تغيير</span>;
    const tone = !r.good ? '' : (r.good === 'down') === d < 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400';
    return <span className={`ltr-num font-semibold ${tone}`}>{fmtSigned(d, Math.max(0, r.digits))}</span>;
  };

  return (
    <div className="mt-5 rounded-2xl border border-brand-200 bg-brand-50/50 p-4 dark:border-brand-900 dark:bg-brand-900/10">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-bold"><Sparkles size={16} className="text-brand-600" />نتيجة التحديث</h3>
        <button className="btn-ghost !p-1.5" onClick={onClose} aria-label="إغلاق"><X size={16} /></button>
      </div>
      <div className="mb-3 space-y-1 text-sm leading-relaxed">{lines.map((l) => <p key={l}>• {l}</p>)}</div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>البند</th><th>قبل التحديث</th><th>بعد التحديث</th><th>التغير</th></tr></thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.label}>
                <td className="font-semibold">{r.label}</td>
                <td>{r.before != null ? <><span className="ltr-num">{fmt(r.before, r.digits)}</span> <span className="text-xs muted">{r.unit}</span></> : '—'}</td>
                <td className="font-bold">{r.after != null ? <><span className="ltr-num">{fmt(r.after, r.digits)}</span> <span className="text-xs font-normal muted">{r.unit}</span></> : '—'}</td>
                <td>{changeCell(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3"><Note>القياس الواحد يتأثر بالماء والملح والطعام؛ الحكم الأدق يكون على متوسط عدة قياسات. صفحة «التقدم والتقارير» تعرض المتوسط المتحرك وخط الاتجاه.</Note></div>
    </div>
  );
}
