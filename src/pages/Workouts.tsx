import { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Copy, Calculator, Moon, Dumbbell, CheckCircle2 } from 'lucide-react';
import { Card, PageHeader, Tabs, Modal, Field, NumInput, Select, Empty, Note, toast } from '../components/ui';
import { useDayChoices } from '../components/DayChoicePicker';
import { putItem, removeItem, uid, useCollection } from '../lib/db';
import { useAppModel } from '../lib/model';
import { CARDIO_TYPES, cardioMet, cycleIndex, cycleLength, cycleStartOf, netExerciseKcal, plannedDayKcal } from '../lib/calc';
import { addDays, fmt, fmtDate, todayISO, weekStart } from '../lib/format';
import { MAX_CYCLE_DAYS, cycleDayLabel, daysWord, type WorkoutDay, type WorkoutLog, type ExerciseLog } from '../lib/types';

const MUSCLES = ['الصدر', 'الظهر', 'الأكتاف', 'العضلة ذات الرأسين', 'العضلة ثلاثية الرؤوس', 'الساعدان', 'عضلات البطن', 'الأرداف', 'الفخذ الأمامي', 'الفخذ الخلفي', 'السمانة', 'الجسم كاملًا', 'كارديو'];

const emptyDay = (dow: number): WorkoutDay => ({ id: `d${dow}`, dayOfWeek: dow, isRest: true, name: '', muscleGroups: [], exercises: [], cardio: [], resistanceMin: 0, estimatedKcal: null });

export default function Workouts() {
  const [tab, setTab] = useState<'plan' | 'log'>('plan');
  return (
    <div className="space-y-5">
      <PageHeader title="التمارين" subtitle="جدول الدورة المخطط منفصل عن سجل التمارين المنجزة فعليًا." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'plan', label: 'جدول الدورة (المخطط)' }, { value: 'log', label: 'سجل التمارين (المنجز فعليًا)' }]} />
      {tab === 'plan' ? <PlanTab /> : <LogTab />}
    </div>
  );
}

function MuscleChips({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {MUSCLES.map((m) => {
        const on = value.includes(m);
        return <button key={m} type="button" onClick={() => onChange(on ? value.filter((x) => x !== m) : [...value, m])} className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${on ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'}`}>{m}</button>;
      })}
    </div>
  );
}

function PlanTab() {
  const model = useAppModel();
  const [editing, setEditing] = useState<WorkoutDay | null>(null);
  const n = cycleLength(model.profile);
  const start = cycleStartOf(model.profile);
  const today = todayISO();
  const todayIdx = cycleIndex(start, n, today);
  const days = Array.from({ length: n }, (_, i) => model.plan.find((d) => d.dayOfWeek === i) ?? emptyDay(i));
  const weight = model.latest?.weightKg ?? 70;
  const training = days.filter((d) => !d.isRest).length;

  const saveCycle = async (cycleDays: number, todayIndex: number) => {
    // "اليوم الأول" is the date that makes today fall on the chosen cycle day.
    await putItem('profile', { ...model.profile, cycleDays, cycleStart: addDays(today, -todayIndex) });
    toast('تم حفظ إعدادات الدورة');
  };

  return (
    <>
      <Card title="دورة التمارين" className="mb-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="عدد أيام الدورة" hint="بعد آخر يوم تعود الدورة إلى اليوم الأول تلقائيًا.">
            <Select value={n} onChange={(v) => saveCycle(v, Math.min(todayIdx, v - 1))} options={Array.from({ length: MAX_CYCLE_DAYS }, (_, i) => ({ value: i + 1, label: daysWord(i + 1) }))} />
          </Field>
          <Field label="اليوم الحالي في الدورة" hint="اختر أي يوم من الدورة هو اليوم، فتُحسب الأيام التالية تلقائيًا.">
            <Select value={todayIdx} onChange={(v) => saveCycle(n, v)} options={Array.from({ length: n }, (_, i) => ({ value: i, label: cycleDayLabel(i) }))} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="chip">أيام التدريب: <span className="ltr-num">{training}</span></span>
          <span className="chip">أيام الراحة: <span className="ltr-num">{n - training}</span></span>
          <span className="chip !bg-brand-50 !text-brand-700 dark:!bg-brand-900/30 dark:!text-brand-300">اليوم الحالي: {cycleDayLabel(todayIdx)}</span>
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {days.map((d) => (
          <div key={d.dayOfWeek} className={`card !p-4 ${d.isRest ? 'opacity-80' : ''} ${d.dayOfWeek === todayIdx ? 'ring-2 ring-brand-400' : ''}`}>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">{d.isRest ? <Moon size={16} className="text-slate-400" /> : <Dumbbell size={16} className="text-brand-600" />}{cycleDayLabel(d.dayOfWeek)}{d.dayOfWeek === todayIdx && <span className="chip !py-0 text-[10px]">اليوم</span>}</div>
              <button className="btn-ghost btn-sm" onClick={() => setEditing({ ...d })}><Pencil size={14} />تعديل</button>
            </div>
            {d.isRest ? <p className="text-sm muted">يوم راحة</p> : (
              <div className="space-y-1.5 text-sm">
                <div className="font-semibold">{d.name || 'جلسة تدريب'}</div>
                {d.muscleGroups.length > 0 && <div className="flex flex-wrap gap-1">{d.muscleGroups.map((m) => <span key={m} className="chip">{m}</span>)}</div>}
                {d.exercises.length > 0 && <ul className="list-disc ps-5 text-xs muted">{d.exercises.map((e, i) => <li key={i}>{e.name}{e.sets ? ` — ${e.sets} × ${e.reps || '?'}` : ''}{e.weightKg ? ` @ ${e.weightKg} كغ` : ''}</li>)}</ul>}
                {d.cardio.length > 0 && <div className="text-xs muted">كارديو: {d.cardio.map((c) => `${c.type} ${c.durationMin} د`).join('، ')}</div>}
                <div className="text-xs muted">المدة: <span className="ltr-num">{d.resistanceMin}</span> دقيقة مقاومة · سعرات تقديرية صافية ≈ <span className="ltr-num">{fmt(plannedDayKcal(d, model.profile, weight), -1)}</span></div>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4"><Note>يُستخدم هذا الجدول لتقدير الإنفاق في طريقة «نشاط الحياة اليومية + جدول التمارين» ولتحديد أهداف أيام التدريب والراحة. سعرات تمارين المقاومة تختلف كثيرًا بين الأشخاص حسب الشدة وفترات الراحة والكتلة العضلية؛ التقدير هنا مبني على قيم MET العامة (صافي فوق معدل الراحة)، ويمكنك إدخال رقمك الخاص بدلًا منه.</Note></div>
      {editing && <PlanModal day={editing} onClose={() => setEditing(null)} weight={weight} />}
    </>
  );
}

function PlanModal({ day, onClose, weight }: { day: WorkoutDay; onClose: () => void; weight: number }) {
  const model = useAppModel();
  const [d, setD] = useState<WorkoutDay>(day);
  const set = (p: Partial<WorkoutDay>) => setD((x) => ({ ...x, ...p }));
  const save = async () => { await putItem('plan', d); toast('تم حفظ الجدول'); onClose(); };
  return (
    <Modal open onClose={onClose} title={`جدول ${cycleDayLabel(d.dayOfWeek)}`} wide>
      <div className="space-y-4">
        <div className="flex gap-2">
          <button className={!d.isRest ? 'btn-primary' : 'btn-secondary'} onClick={() => set({ isRest: false })}><Dumbbell size={16} />يوم تدريب</button>
          <button className={d.isRest ? 'btn-primary' : 'btn-secondary'} onClick={() => set({ isRest: true })}><Moon size={16} />يوم راحة</button>
        </div>
        {!d.isRest && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="اسم الجلسة"><input className="input" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="مثال: الجزء العلوي – دفع" /></Field>
              <Field label="مدة تمارين المقاومة"><NumInput value={d.resistanceMin} onChange={(v) => set({ resistanceMin: v ?? 0 })} suffix="دقيقة" /></Field>
            </div>
            <Field label="المجموعات العضلية"><MuscleChips value={d.muscleGroups} onChange={(v) => set({ muscleGroups: v })} /></Field>
            <div>
              <div className="label">التمارين</div>
              <div className="space-y-2">
                {d.exercises.map((e, i) => (
                  <div key={i} className="grid grid-cols-12 gap-2">
                    <input className="input col-span-12 sm:col-span-5" value={e.name} placeholder="اسم التمرين" onChange={(ev) => set({ exercises: d.exercises.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)) })} />
                    <div className="col-span-3 sm:col-span-2"><NumInput value={e.sets} onChange={(v) => set({ exercises: d.exercises.map((x, j) => (j === i ? { ...x, sets: v } : x)) })} placeholder="مجموعات" /></div>
                    <input className="input col-span-3 sm:col-span-2" dir="ltr" value={e.reps ?? ''} placeholder="تكرار" onChange={(ev) => set({ exercises: d.exercises.map((x, j) => (j === i ? { ...x, reps: ev.target.value } : x)) })} />
                    <div className="col-span-4 sm:col-span-2"><NumInput value={e.weightKg} onChange={(v) => set({ exercises: d.exercises.map((x, j) => (j === i ? { ...x, weightKg: v } : x)) })} suffix="كغ" /></div>
                    <button className="btn-danger col-span-2 sm:col-span-1" onClick={() => set({ exercises: d.exercises.filter((_, j) => j !== i) })} aria-label="حذف"><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
              <button className="btn-secondary btn-sm mt-2" onClick={() => set({ exercises: [...d.exercises, { name: '', sets: 3, reps: '8-12', weightKg: null }] })}><Plus size={14} />إضافة تمرين</button>
            </div>
            <div>
              <div className="label">الكارديو</div>
              <div className="space-y-2">
                {d.cardio.map((c, i) => (
                  <div key={i} className="grid grid-cols-12 gap-2">
                    <div className="col-span-12 sm:col-span-5"><Select value={c.type} onChange={(v) => set({ cardio: d.cardio.map((x, j) => (j === i ? { ...x, type: v } : x)) })} options={CARDIO_TYPES.map((t) => ({ value: t.value, label: t.value }))} /></div>
                    <div className="col-span-5 sm:col-span-3"><NumInput value={c.durationMin} onChange={(v) => set({ cardio: d.cardio.map((x, j) => (j === i ? { ...x, durationMin: v ?? 0 } : x)) })} suffix="دقيقة" /></div>
                    <div className="col-span-5 sm:col-span-3"><NumInput value={c.kcal} onChange={(v) => set({ cardio: d.cardio.map((x, j) => (j === i ? { ...x, kcal: v } : x)) })} placeholder={`≈ ${Math.round(netExerciseKcal(cardioMet(c.type), weight, c.durationMin))}`} suffix="سعرة" /></div>
                    <button className="btn-danger col-span-2 sm:col-span-1" onClick={() => set({ cardio: d.cardio.filter((_, j) => j !== i) })} aria-label="حذف"><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
              <button className="btn-secondary btn-sm mt-2" onClick={() => set({ cardio: [...d.cardio, { type: 'مشي سريع', durationMin: 20 }] })}><Plus size={14} />إضافة كارديو</button>
            </div>
            <Field label="سعرات الجلسة المقدَّرة (اختياري)" hint={`اتركه فارغًا لاستخدام التقدير الآلي ≈ ${fmt(plannedDayKcal({ ...d, estimatedKcal: null }, model.profile, weight), -1)} سعرة صافية.`}>
              <NumInput value={d.estimatedKcal} onChange={(v) => set({ estimatedKcal: v })} suffix="سعرة" />
            </Field>
          </>
        )}
        <div className="flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>إلغاء</button><button className="btn-primary" onClick={save}>حفظ</button></div>
      </div>
    </Modal>
  );
}

function LogTab() {
  const model = useAppModel();
  const logs = useCollection('workouts');
  const [editing, setEditing] = useState<WorkoutLog | null>(null);
  const today = todayISO();
  const sorted = useMemo(() => [...(logs || [])].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt), [logs]);
  const ws = weekStart(today);
  const thisWeek = sorted.filter((l) => l.date >= ws && l.date <= addDays(ws, 6));
  const cStart = cycleStartOf(model.profile), cLen = cycleLength(model.profile);
  const choices = useDayChoices(addDays(today, -120), addDays(today, 60));
  // The user's choice for a date wins over the automatic cycle position.
  const dayIndexFor = (date: string): number | null => {
    const c = choices?.get(date);
    if (c === 'rest') return null;
    if (typeof c === 'number' && c < cLen) return c;
    return cycleIndex(cStart, cLen, date);
  };
  const isPlannedTraining = (date: string) => { const i = dayIndexFor(date); const d = i == null ? undefined : model.plan.find((x) => x.dayOfWeek === i); return !!d && !d.isRest; };
  const plannedThisWeek = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter(isPlannedTraining).length;

  const newLog = (date = today): WorkoutLog => {
    const i = dayIndexFor(date);
    const plan = i == null ? undefined : model.plan.find((d) => d.dayOfWeek === i);
    return {
      id: '', date, cardioType: 'مشي سريع', name: plan && !plan.isRest ? plan.name : '', muscleGroups: plan?.muscleGroups ?? [], resistanceMin: plan?.resistanceMin ?? 0, cardioMin: 0, createdAt: Date.now(),
      exercises: (plan?.exercises ?? []).map((e) => ({ name: e.name, sets: Array.from({ length: e.sets || 3 }, () => ({ reps: null, weightKg: e.weightKg ?? null })) })),
    };
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="chip"><CheckCircle2 size={13} />هذا الأسبوع: <span className="ltr-num">{new Set(thisWeek.map((l) => l.date)).size}</span> من <span className="ltr-num">{plannedThisWeek}</span> أيام مخططة</span>
        </div>
        <button className="btn-primary" onClick={() => setEditing(newLog())}><Plus size={16} />تسجيل تمرين</button>
      </div>
      {!sorted.length ? <Empty>لم تسجل أي تمرين بعد.</Empty> : (
        <div className="space-y-3">
          {sorted.slice(0, 60).map((l) => (
            <Card key={l.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-bold">{l.name || 'تمرين'} <span className="text-xs font-normal muted">· {fmtDate(l.date)} · {(() => { const i = dayIndexFor(l.date); return i == null ? 'يوم راحة' : cycleDayLabel(i); })()}</span></div>
                  {l.muscleGroups.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{l.muscleGroups.map((m) => <span key={m} className="chip">{m}</span>)}</div>}
                </div>
                <div className="flex">
                  <button className="btn-ghost !p-1.5" onClick={() => setEditing(l)} aria-label="تعديل"><Pencil size={15} /></button>
                  <button className="btn-ghost !p-1.5" onClick={() => setEditing({ ...l, id: '', date: today, createdAt: Date.now() })} aria-label="تكرار"><Copy size={15} /></button>
                  <button className="btn-danger !p-1.5" onClick={() => confirm('حذف هذا التمرين؟') && removeItem('workouts', l.id)} aria-label="حذف"><Trash2 size={15} /></button>
                </div>
              </div>
              {l.exercises.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs">
                  {l.exercises.map((e, i) => <li key={i}><span className="font-semibold">{e.name}</span>: <span className="muted" dir="ltr">{e.sets.map((s) => `${s.reps ?? '-'}×${s.weightKg ?? '-'}kg`).join('  ')}</span></li>)}
                </ul>
              )}
              <div className="mt-2 flex flex-wrap gap-3 text-xs muted">
                {l.resistanceMin > 0 && <span>مقاومة <span className="ltr-num">{l.resistanceMin}</span> د</span>}
                {l.cardioMin > 0 && <span>{l.cardioType || 'كارديو'} <span className="ltr-num">{l.cardioMin}</span> د</span>}
                {(l.resistanceKcal || l.cardioKcal) ? <span>سعرات مسجلة ≈ <span className="ltr-num">{fmt((l.resistanceKcal || 0) + (l.cardioKcal || 0))}</span></span> : null}
                {l.notes && <span>· {l.notes}</span>}
              </div>
            </Card>
          ))}
        </div>
      )}
      {editing && <LogModal log={editing} onClose={() => setEditing(null)} weight={model.latest?.weightKg ?? 70} met={model.profile.resistanceMet} onDateChange={(dt) => setEditing({ ...newLog(dt), id: editing.id })} />}
    </>
  );
}

function LogModal({ log, onClose, weight, met, onDateChange }: { log: WorkoutLog; onClose: () => void; weight: number; met: number; onDateChange: (d: string) => void }) {
  const [l, setL] = useState<WorkoutLog>(log);
  useEffect(() => setL(log), [log]);
  const set = (p: Partial<WorkoutLog>) => setL((x) => ({ ...x, ...p }));
  const setEx = (i: number, e: ExerciseLog) => set({ exercises: l.exercises.map((x, j) => (j === i ? e : x)) });
  const estimate = () => set({
    resistanceKcal: l.resistanceMin ? Math.round(netExerciseKcal(met, weight, l.resistanceMin) / 5) * 5 : l.resistanceKcal,
    cardioKcal: l.cardioMin ? Math.round(netExerciseKcal(cardioMet(l.cardioType || 'مشي سريع'), weight, l.cardioMin) / 5) * 5 : l.cardioKcal,
  });
  const save = async () => { await putItem('workouts', { ...l, id: l.id || uid(), exercises: l.exercises.filter((e) => e.name.trim()) }); toast('تم حفظ التمرين'); onClose(); };

  return (
    <Modal open onClose={onClose} title={log.id ? 'تعديل التمرين' : 'تسجيل تمرين منجز'} wide>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="التاريخ" hint={!log.id ? 'تغيير التاريخ يملأ التمارين من يوم الدورة المقابل له.' : undefined}><input type="date" className="input" value={l.date} onChange={(e) => (log.id ? set({ date: e.target.value }) : onDateChange(e.target.value))} /></Field>
          <Field label="اسم الجلسة"><input className="input" value={l.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="مدة المقاومة"><NumInput value={l.resistanceMin} onChange={(v) => set({ resistanceMin: v ?? 0 })} suffix="دقيقة" /></Field>
        </div>
        <Field label="المجموعات العضلية"><MuscleChips value={l.muscleGroups} onChange={(v) => set({ muscleGroups: v })} /></Field>
        <div>
          <div className="label">التمارين والمجموعات (التكرارات × الوزن)</div>
          <div className="space-y-3">
            {l.exercises.map((e, i) => (
              <div key={i} className="rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="mb-2 flex gap-2">
                  <input className="input" value={e.name} placeholder="اسم التمرين" onChange={(ev) => setEx(i, { ...e, name: ev.target.value })} />
                  <button className="btn-danger" onClick={() => set({ exercises: l.exercises.filter((_, j) => j !== i) })} aria-label="حذف"><Trash2 size={15} /></button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {e.sets.map((s, k) => (
                    <div key={k} className="flex items-center gap-1">
                      <span className="w-5 text-xs muted">{k + 1}</span>
                      <NumInput value={s.reps} onChange={(v) => setEx(i, { ...e, sets: e.sets.map((x, m) => (m === k ? { ...x, reps: v } : x)) })} placeholder="تكرار" />
                      <NumInput value={s.weightKg} onChange={(v) => setEx(i, { ...e, sets: e.sets.map((x, m) => (m === k ? { ...x, weightKg: v } : x)) })} placeholder="كغ" />
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex gap-1">
                  <button className="btn-ghost btn-sm" onClick={() => setEx(i, { ...e, sets: [...e.sets, { ...(e.sets[e.sets.length - 1] ?? { reps: null, weightKg: null }) }] })}><Plus size={13} />مجموعة</button>
                  {e.sets.length > 1 && <button className="btn-ghost btn-sm" onClick={() => setEx(i, { ...e, sets: e.sets.slice(0, -1) })}>إزالة آخر مجموعة</button>}
                </div>
              </div>
            ))}
          </div>
          <button className="btn-secondary btn-sm mt-2" onClick={() => set({ exercises: [...l.exercises, { name: '', sets: [{ reps: null, weightKg: null }, { reps: null, weightKg: null }, { reps: null, weightKg: null }] }] })}><Plus size={14} />إضافة تمرين</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="نوع الكارديو"><Select value={l.cardioType || 'مشي سريع'} onChange={(v) => set({ cardioType: v })} options={CARDIO_TYPES.map((t) => ({ value: t.value, label: t.value }))} /></Field>
          <Field label="مدة الكارديو"><NumInput value={l.cardioMin} onChange={(v) => set({ cardioMin: v ?? 0 })} suffix="دقيقة" /></Field>
          <Field label="سعرات المقاومة (تقديرية)"><NumInput value={l.resistanceKcal} onChange={(v) => set({ resistanceKcal: v })} suffix="سعرة" /></Field>
          <Field label="سعرات الكارديو (تقديرية)"><NumInput value={l.cardioKcal} onChange={(v) => set({ cardioKcal: v })} suffix="سعرة" /></Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-secondary btn-sm" onClick={estimate}><Calculator size={14} />تقدير السعرات من المدة (MET)</button>
          <span className="text-xs muted">تقدير صافٍ فوق معدل الراحة؛ أدخل رقم ساعتك الذكية بدلًا منه إن شئت، مع العلم أن كليهما تقريبي.</span>
        </div>
        <Field label="ملاحظات"><input className="input" value={l.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>إلغاء</button><button className="btn-primary" onClick={save}>حفظ</button></div>
      </div>
    </Modal>
  );
}
