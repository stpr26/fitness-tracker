import { useEffect, useState } from 'react';
import { Save, Plus, Pencil, Trash2, Scale } from 'lucide-react';
import { Card, Field, NumInput, Select, PageHeader, Stat, Note, Modal, Empty, toast } from '../components/ui';
import { putItem, removeItem, uid } from '../lib/db';
import { useAppModel } from '../lib/model';
import { ACTIVITY_LEVELS, bmiCategory, bodyComposition } from '../lib/calc';
import { fmt, fmtDate, fmtSigned, todayISO } from '../lib/format';
import { TAPE_FIELDS, type Measurement, type Profile } from '../lib/types';
import { MeasurementUpdate } from '../components/MeasurementUpdate';

export function GoalRateFields({ draft, set }: { draft: Profile; set: (p: Partial<Profile>) => void }) {
  return (
    <>
      <Field label="الهدف">
        <Select value={draft.goal} onChange={(v) => set({ goal: v })} options={[{ value: 'loss', label: 'خسارة الدهون' }, { value: 'maintain', label: 'المحافظة على الوزن' }, { value: 'gain', label: 'بناء العضلات (زيادة الوزن)' }]} />
      </Field>
      {draft.goal !== 'maintain' && (
        <Field label={draft.goal === 'loss' ? 'معدل نزول الوزن المفضَّل' : 'معدل زيادة الوزن المفضَّل'} hint="يُوصى عادةً بـ 0.5–1% من وزن الجسم أسبوعيًا للنزول، و0.25–0.5% للزيادة.">
          <Select value={draft.rateKgPerWeek} onChange={(v) => set({ rateKgPerWeek: v })} options={(draft.goal === 'loss' ? [0.25, 0.5, 0.75, 1] : [0.1, 0.25, 0.35, 0.5]).map((v) => ({ value: v, label: `${v} كغ أسبوعيًا` }))} />
        </Field>
      )}
    </>
  );
}

export default function ProfilePage() {
  const model = useAppModel();
  const [draft, setDraft] = useState<Profile>(model.profile);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState<Measurement | null>(null);

  useEffect(() => { if (!dirty) setDraft(model.profile); }, [model.profile, dirty]);
  const set = (p: Partial<Profile>) => { setDraft((d) => ({ ...d, ...p })); setDirty(true); };

  const save = async () => {
    if (!draft.age || !draft.heightCm) return toast('أدخل العمر والطول');
    await putItem('profile', draft);
    setDirty(false);
    toast('تم حفظ الملف الشخصي');
  };

  const latest = model.latest;
  const comp = latest ? bodyComposition(draft, { weightKg: latest.weightKg, bodyFat: latest.bodyFat ?? model.latestBf }) : null;

  return (
    <div className="space-y-5">
      <PageHeader title="الملف الشخصي والقياسات" subtitle="بياناتك الأساسية وسجل قياسات الجسم. تُحفظ القياسات السابقة كاملةً لمتابعة التقدم." />

      {!model.hasProfile && !model.loading && <Note>ابدأ بإدخال بياناتك الأساسية واحفظها، ثم أدخل أول قياس للوزن ونسبة الدهون في «تحديث القياسات». بعدها ستُحسب احتياجاتك اليومية تلقائيًا.</Note>}

      {model.hasProfile && <div id="update"><MeasurementUpdate model={model} /></div>}

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title="البيانات الأساسية" className="lg:col-span-3" actions={<button className="btn-primary" onClick={save} disabled={!dirty && model.hasProfile}><Save size={16} />حفظ</button>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="الاسم (اختياري)"><input className="input" value={draft.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="الجنس">
              <Select value={draft.sex} onChange={(v) => set({ sex: v })} options={[{ value: 'male', label: 'ذكر' }, { value: 'female', label: 'أنثى' }]} />
            </Field>
            <Field label="العمر"><NumInput value={draft.age} onChange={(v) => set({ age: v ?? 0 })} suffix="سنة" /></Field>
            <Field label="الطول"><NumInput value={draft.heightCm} onChange={(v) => set({ heightCm: v ?? 0 })} suffix="سم" /></Field>
            <Field label="نسبة الدهون المستهدفة"><NumInput value={draft.targetBodyFat} onChange={(v) => set({ targetBodyFat: v ?? 0 })} suffix="%" /></Field>
            <Field label="مستوى النشاط">
              <Select value={draft.activityFactor} onChange={(v) => set({ activityFactor: v })} options={ACTIVITY_LEVELS} />
            </Field>
            <GoalRateFields draft={draft} set={set} />
            <Field label="ملاحظات شخصية" className="sm:col-span-2"><textarea className="input min-h-[70px]" value={draft.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
          </div>
          <p className="mt-3 text-xs muted">إعدادات حساب السعرات المتقدمة (طريقة حساب الإنفاق، البروتين، الدهون) موجودة في صفحة «الاحتياجات اليومية».</p>
        </Card>

        <Card title="تكوين الجسم الحالي" className="lg:col-span-2">
          {!comp || !latest ? <Empty>أضف قياسًا للوزن لعرض الحسابات.</Empty> : (
            <div className="space-y-3">
              <div className="text-xs muted">حسب آخر قياس بتاريخ {fmtDate(latest.date)}{latest.bodyFat == null && model.latestBf != null ? ' (مع آخر نسبة دهون مسجلة)' : ''}</div>
              <div className="grid grid-cols-2 gap-2.5">
                <Stat label="الوزن الحالي" value={fmt(comp.weight, 1)} unit="كغ" />
                <Stat label="مؤشر كتلة الجسم (BMI)" value={fmt(comp.bmi, 1)} hint={bmiCategory(comp.bmi)} />
                <Stat label="نسبة الدهون في الجسم" value={comp.bodyFat != null ? fmt(comp.bodyFat, 1) : '—'} unit="%" />
                <Stat label="الكتلة الدهنية" value={comp.fatMass != null ? fmt(comp.fatMass, 1) : '—'} unit="كغ" />
                <Stat label="الكتلة الخالية من الدهون" value={fmt(comp.ffm, 1)} unit="كغ" hint={comp.ffmFromBodyFat ? 'الوزن − الكتلة الدهنية' : 'تقدير بمعادلة بوير'} />
                <Stat label="كتلة الجسم الصافية LBM (بوير)" value={fmt(comp.lbmBoer, 1)} unit="كغ" hint="تقدير مستقل من الطول والوزن" />
                <Stat label="الوزن المستهدف التقديري" value={comp.targetWeight != null ? fmt(comp.targetWeight, 1) : '—'} unit="كغ" hint={`عند ${fmt(draft.targetBodyFat, 1)}% دهون`} />
                <Stat label={comp.massToChange != null && comp.massToChange > 0 ? 'الكتلة المطلوب اكتسابها' : 'الدهون المطلوب خسارتها'} value={comp.massToChange != null ? fmtSigned(comp.massToChange, 1) : '—'} unit="كغ" />
              </div>
              {comp.weeksToGoal != null && draft.goal !== 'maintain' && (
                <div className="rounded-xl bg-brand-50 p-3 text-sm dark:bg-brand-900/20">
                  المدة التقديرية للوصول إلى الهدف بمعدل <span className="ltr-num font-bold">{draft.rateKgPerWeek}</span> كغ أسبوعيًا: نحو <span className="ltr-num font-bold">{fmt(Math.ceil(comp.weeksToGoal))}</span> أسبوعًا (≈ <span className="ltr-num">{fmt(comp.weeksToGoal / 4.35, 0)}</span> شهرًا).
                </div>
              )}
              <Note>الوزن المستهدف تقدير يفترض بقاء الكتلة الخالية من الدهون ثابتة. في الواقع قد تفقد أو تكتسب جزءًا منها، وتختلف دقة قياس نسبة الدهون كثيرًا بين الأجهزة والطرق (الميزان الذكي، المقياس، DEXA)، لذا قد يختلف التغير الفعلي عن هذا التقدير.</Note>
            </div>
          )}
        </Card>
      </div>

      {!model.hasProfile && !model.loading && <div id="update"><MeasurementUpdate model={model} /></div>}

      <MeasurementsSection measurements={model.measurements} onEdit={setEditing} />
      <MeasurementModal open={!!editing} initial={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function MeasurementsSection({ measurements, onEdit }: { measurements: Measurement[]; onEdit: (m: Measurement) => void }) {
  const list = [...measurements].reverse();
  return (
    <Card title="سجل القياسات" icon={<Scale size={18} />} actions={<button className="btn-secondary" onClick={() => onEdit({ id: '', date: todayISO(), weightKg: measurements[measurements.length - 1]?.weightKg ?? 0 })}><Plus size={16} />إضافة قياس سابق</button>}>
      {!list.length ? <Empty>لا توجد قياسات بعد. أضف أول قياس للوزن.</Empty> : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>التاريخ</th><th>الوزن (كغ)</th><th>نسبة الدهون (%)</th><th>الكتلة الدهنية (كغ)</th><th>محيط الخصر (سم)</th><th>قياسات أخرى (سم)</th><th>التغير</th><th>ملاحظات</th><th></th></tr></thead>
            <tbody>
              {list.map((m, i) => {
                const prev = list[i + 1];
                const diff = prev ? m.weightKg - prev.weightKg : null;
                return (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap">{fmtDate(m.date)}</td>
                    <td className="ltr-num font-semibold">{fmt(m.weightKg, 1)}</td>
                    <td className="ltr-num">{m.bodyFat != null ? fmt(m.bodyFat, 1) : '—'}</td>
                    <td className="ltr-num">{m.bodyFat != null ? fmt((m.weightKg * m.bodyFat) / 100, 1) : '—'}</td>
                    <td className="ltr-num">{m.waistCm != null ? fmt(m.waistCm, 1) : '—'}</td>
                    <td className="whitespace-nowrap text-xs muted">{TAPE_FIELDS.filter((t) => t.key !== 'waistCm' && m[t.key] != null).map((t) => `${t.label.replace('محيط ', '')} ${fmt(m[t.key], 1)}`).join('، ') || '—'}</td>
                    <td className={`ltr-num ${diff == null ? '' : diff < 0 ? 'text-emerald-600' : diff > 0 ? 'text-amber-600' : ''}`}>{diff == null ? '—' : fmtSigned(diff, 1)}</td>
                    <td className="max-w-[200px] truncate text-xs muted">{m.notes}</td>
                    <td className="whitespace-nowrap">
                      <button className="btn-ghost !p-1.5" onClick={() => onEdit(m)} aria-label="تعديل"><Pencil size={15} /></button>
                      <button className="btn-danger !p-1.5" onClick={() => confirm('حذف هذا القياس؟') && removeItem('measurements', m.id)} aria-label="حذف"><Trash2 size={15} /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function MeasurementModal({ open, initial, onClose }: { open: boolean; initial: Measurement | null; onClose: () => void }) {
  const [m, setM] = useState<Measurement | null>(initial);
  useEffect(() => setM(initial), [initial]);
  if (!m) return null;
  const save = async () => {
    if (!m.weightKg || m.weightKg < 20 || m.weightKg > 400) return toast('أدخل وزنًا صحيحًا بالكيلوغرام');
    if (m.bodyFat != null && (m.bodyFat < 2 || m.bodyFat > 70)) return toast('نسبة الدهون يجب أن تكون بين 2% و70%');
    await putItem('measurements', { ...m, id: m.id || uid() });
    toast('تم حفظ القياس');
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={m.id ? 'تعديل القياس' : 'إضافة قياس سابق'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="التاريخ"><input type="date" className="input" value={m.date} onChange={(e) => setM({ ...m, date: e.target.value })} /></Field>
        <Field label="الوزن الحالي"><NumInput value={m.weightKg || null} onChange={(v) => setM({ ...m, weightKg: v ?? 0 })} suffix="كغ" autoFocus /></Field>
        <Field label="نسبة الدهون في الجسم (اختياري)"><NumInput value={m.bodyFat} onChange={(v) => setM({ ...m, bodyFat: v })} suffix="%" /></Field>
        {TAPE_FIELDS.map((t) => <Field key={t.key} label={`${t.label} (اختياري)`}><NumInput value={m[t.key]} onChange={(v) => setM({ ...m, [t.key]: v })} suffix="سم" /></Field>)}
        <Field label="ملاحظات" className="sm:col-span-2"><input className="input" value={m.notes ?? ''} onChange={(e) => setM({ ...m, notes: e.target.value })} placeholder="مثال: قياس صباحي بعد الاستيقاظ" /></Field>
      </div>
      <p className="mt-3 text-xs muted">للحصول على قراءات قابلة للمقارنة: قِس وزنك في الصباح بعد دخول الحمام وقبل الأكل، وبالجهاز نفسه.</p>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>إلغاء</button>
        <button className="btn-primary" onClick={save}><Save size={16} />حفظ</button>
      </div>
    </Modal>
  );
}
