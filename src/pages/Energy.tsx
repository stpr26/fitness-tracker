import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, Download } from 'lucide-react';
import { Card, PageHeader, Field, NumInput, Note, Stat, Empty, toast } from '../components/ui';
import { DateBar, useSelectedDate } from './FoodLog';
import { putItem, removeItem, useItem, useRange } from '../lib/db';
import { useAppModel } from '../lib/model';
import { dayExpenditure, resolveDay, sumNutrients, targetForDate } from '../lib/calc';
import { DayChoicePicker, useDayChoice } from '../components/DayChoicePicker';
import { interpretDay, interpretWeek } from '../lib/insights';
import { useDailySeries, weightTrendPerWeek } from '../lib/series';
import { addDays, fmt, fmtDate, fmtShort, fmtSigned } from '../lib/format';
import type { EnergyDay } from '../lib/types';

export default function Energy() {
  const [date, setDate] = useSelectedDate();
  const model = useAppModel();
  const rec = useItem('energy', date);
  const foods = useRange('foods', date, date);
  const logs = useRange('workouts', date, date);
  const [e, setE] = useState<EnergyDay>({ id: date, date });
  useEffect(() => { setE(rec ?? { id: date, date }); }, [rec, date]);
  const series = useDailySeries(model, addDays(date, -6), date);
  const dayChoice = useDayChoice(date);

  if (!model.em || !model.targets) {
    return <div><PageHeader title="الطاقة والتوازن الحراري" /><Empty>أكمل <Link to="/profile" className="font-bold text-brand-600 underline">الملف الشخصي</Link> وأضف قياسًا للوزن أولًا.</Empty></div>;
  }

  const day = resolveDay(model.em, date, dayChoice);
  const ex = dayExpenditure(model.profile, model.em, e, logs || [], day.plannedKcal);
  const intake = sumNutrients((foods || []).map((f) => f.nutrients)).kcal;
  const target = targetForDate(model.targets, model.em, date, dayChoice);
  const balance = intake - ex.expenditure;
  const logged = (foods?.length ?? 0) > 0;
  const fromLogs = (logs || []).reduce((s, l) => ({ r: s.r + (l.resistanceKcal || 0), c: s.c + (l.cardioKcal || 0) }), { r: 0, c: 0 });

  const save = async () => {
    const empty = e.resistanceKcal == null && e.cardioKcal == null && e.otherKcal == null && !e.manualTdee && !e.notes;
    if (empty) { if (rec) await removeItem('energy', date); } else await putItem('energy', { ...e, id: date, date });
    toast('تم حفظ بيانات الطاقة');
  };

  return (
    <div className="space-y-5">
      <PageHeader title="الطاقة والتوازن الحراري" subtitle={fmtDate(date)} actions={<DateBar date={date} setDate={setDate} />} />

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title="إدخال الإنفاق" className="lg:col-span-2" actions={<button className="btn-primary btn-sm" onClick={save}><Save size={14} />حفظ</button>}>
          <div className="space-y-3">
            <DayChoicePicker date={date} model={model} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="سعرات تمارين المقاومة"><NumInput value={e.resistanceKcal} onChange={(v) => setE({ ...e, resistanceKcal: v })} suffix="سعرة" /></Field>
              <Field label="سعرات الكارديو"><NumInput value={e.cardioKcal} onChange={(v) => setE({ ...e, cardioKcal: v })} suffix="سعرة" /></Field>
              <Field label="سعرات تمارين أخرى"><NumInput value={e.otherKcal} onChange={(v) => setE({ ...e, otherKcal: v })} suffix="سعرة" /></Field>
            </div>
            {(fromLogs.r > 0 || fromLogs.c > 0) && (
              <button className="btn-secondary btn-sm" onClick={() => setE({ ...e, resistanceKcal: fromLogs.r || null, cardioKcal: fromLogs.c || null })}><Download size={14} />استيراد من سجل التمارين (<span className="ltr-num">{fmt(fromLogs.r + fromLogs.c)}</span> سعرة)</button>
            )}
            <Field label="إجمالي الإنفاق اليومي (يدويًا، اختياري)" hint="مثلًا من ساعة ذكية. عند إدخاله يُعتمد كما هو ولا تُضاف إليه سعرات التمارين لأنه يشملها.">
              <NumInput value={e.manualTdee} onChange={(v) => setE({ ...e, manualTdee: v })} suffix="سعرة" />
            </Field>
            <Field label="ملاحظات"><input className="input" value={e.notes ?? ''} onChange={(ev) => setE({ ...e, notes: ev.target.value })} /></Field>
          </div>
        </Card>

        <div className="space-y-5 lg:col-span-3">
          <Card title="مقارنة اليوم">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <Stat label="السعرات المستهلكة" value={fmt(intake)} unit="سعرة" />
              <Stat label="الإنفاق التقديري" value={fmt(ex.expenditure, -1)} unit="سعرة" hint={ex.sourceLabel} />
              <Stat label="سعرات المحافظة (من الحساب)" value={fmt(target.isTraining ? model.targets.maintenance.training : model.targets.maintenance.rest)} unit="سعرة" />
              <Stat label="السعرات المستهدفة" value={fmt(target.kcal)} unit="سعرة" />
              <Stat label="التمارين المسجلة" value={fmt(ex.exerciseRecorded)} unit="سعرة" hint={ex.exerciseAdded ? 'مُضافة إلى الإنفاق' : 'للاطلاع فقط (غير مضافة)'} />
              <Stat label={balance < 0 ? 'العجز الحراري التقديري' : 'الفائض الحراري التقديري'} value={logged ? fmtSigned(Math.round(balance / 10) * 10) : '—'} unit="سعرة" tone={!logged ? undefined : (model.profile.goal === 'loss' ? balance < 0 : model.profile.goal === 'gain' ? balance > 0 : Math.abs(balance) < 250) ? 'good' : 'warn'} />
            </div>
            <div className="mt-4 space-y-2">
              <Note>{ex.explanation}</Note>
              <div className="rounded-xl bg-slate-50 p-3 text-sm leading-relaxed dark:bg-slate-800/50">
                <div className="mb-1 font-bold">قراءة اليوم</div>
                {interpretDay({ goal: model.profile.goal, intake, target: target.kcal, expenditure: ex.expenditure, logged }).map((t) => <p key={t}>• {t}</p>)}
              </div>
            </div>
          </Card>

          <Card title="آخر 7 أيام">
            {series && (
              <>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>اليوم</th><th>المتناول</th><th>الهدف</th><th>الإنفاق التقديري</th><th>العجز/الفائض</th></tr></thead>
                    <tbody>{series.map((r) => (
                      <tr key={r.date}>
                        <td className="whitespace-nowrap">{fmtShort(r.date)}{r.plannedTraining ? <span className="chip ms-1 !py-0 text-[10px]">تدريب</span> : null}</td>
                        <td className="ltr-num">{r.logged ? fmt(r.kcal) : '—'}</td>
                        <td className="ltr-num">{fmt(r.target)}</td>
                        <td className="ltr-num">{fmt(r.expenditure, -1)}</td>
                        <td className={`ltr-num font-semibold ${r.balance == null ? '' : r.balance < 0 ? 'text-emerald-600' : 'text-amber-600'}`}>{r.balance == null ? '—' : fmtSigned(Math.round(r.balance / 10) * 10)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm leading-relaxed dark:bg-slate-800/50">
                  <div className="mb-1 font-bold">القراءة الأسبوعية</div>
                  {interpretWeek({ goal: model.profile.goal, days: series.map((r) => ({ intake: r.kcal, target: r.target, expenditure: r.expenditure ?? 0, logged: r.logged })), weightChangePerWeek: weightTrendPerWeek(model) }).map((t) => <p key={t}>• {t}</p>)}
                </div>
              </>
            )}
          </Card>
          <Note tone="warn">تقديرات الساعات الذكية وأجهزة الرياضة لسعرات التمارين قد تخطئ بنسبة 20–40% أو أكثر، ومعادلات الأيض بنحو ±10%. استخدم هذه الأرقام لمتابعة الاتجاه لا كقيم دقيقة، ولا حاجة إلى «حرق» سعرات إضافية لتعويض وجبة؛ المهم أن يتسق المتوسط الأسبوعي مع هدفك.</Note>
        </div>
      </div>
    </div>
  );
}
