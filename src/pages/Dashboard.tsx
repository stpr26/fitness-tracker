import { useState } from 'react';
import { Link } from 'react-router-dom';
import { UtensilsCrossed, ScanLine, Scale, Dumbbell, Moon, CheckCircle2, ArrowLeft, LifeBuoy } from 'lucide-react';
import { Card, PageHeader, Stat, Progress, Note } from '../components/ui';
import { useAppModel } from '../lib/model';
import { useRange } from '../lib/db';
import { dayExpenditure, resolveDay, sumNutrients, targetForDate } from '../lib/calc';
import { DayChoicePicker, useDayChoice } from '../components/DayChoicePicker';
import { GettingStarted, useGettingStartedProgress } from './Help';
import { interpretDay, interpretWeek } from '../lib/insights';
import { useDailySeries, weightTrendPerWeek } from '../lib/series';
import { addDays, daysBetween, fmt, fmtDate, fmtSigned, todayISO } from '../lib/format';
import { cycleDayLabel, daysWord } from '../lib/types';

export default function Dashboard() {
  const model = useAppModel();
  const today = todayISO();
  const foods = useRange('foods', today, today);
  const energy = useRange('energy', today, today);
  const logs = useRange('workouts', today, today);
  const week = useDailySeries(model, addDays(today, -6), today);
  const dayChoice = useDayChoice(today);
  const startDone = useGettingStartedProgress();
  const [startHidden, setStartHidden] = useState(() => localStorage.getItem('help.startHidden') === '1');
  const showStart = !startHidden && startDone.some((d) => !d);
  const hideStart = () => { localStorage.setItem('help.startHidden', '1'); setStartHidden(true); };

  if (model.loading) return null;

  if (!model.hasProfile || !model.latest) {
    return (
      <div className="space-y-5">
        <PageHeader title="أهلًا بك 👋" subtitle="لنبدأ بإعداد ملفك الشخصي." />
        <Card title="خطوات البداية">
          <GettingStarted />
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/profile" className="btn-primary">ابدأ الآن</Link>
            <Link to="/help" className="btn-secondary"><LifeBuoy size={16} />دليل الاستخدام</Link>
          </div>
        </Card>
        <Note>كل صفحة فيها زر «كيف أستخدم هذه الصفحة؟» في أعلاها يشرح خطواتها.</Note>
      </div>
    );
  }

  const { comp, em, targets, profile } = model;
  const day = resolveDay(em!, today, dayChoice);
  const t = targetForDate(targets!, em!, today, dayChoice);
  const tot = sumNutrients((foods || []).map((f) => f.nutrients));
  const ex = dayExpenditure(profile, em!, energy?.[0], logs || [], day.plannedKcal);
  const logged = (foods?.length ?? 0) > 0;
  const balance = tot.kcal - ex.expenditure;
  const dow = day.index;
  const planned = dow != null ? model.plan.find((d) => d.dayOfWeek === dow) : undefined;
  const isTraining = day.isTraining;
  const done = (logs?.length ?? 0) > 0;

  return (
    <div className="space-y-5">
      <PageHeader title={`لوحة التحكم${profile.name ? ` — ${profile.name}` : ''}`} subtitle={fmtDate(today)} actions={<>
        <Link to="/food" className="btn-primary"><UtensilsCrossed size={16} />تسجيل وجبة</Link>
        <Link to="/scanner" className="btn-secondary"><ScanLine size={16} />مسح ملصق</Link>
        <Link to="/profile" className="btn-secondary"><Scale size={16} />تحديث القياسات</Link>
      </>} />

      {daysBetween(model.latest.date, today) >= 7 && (
        <Note>مرّ {fmt(daysBetween(model.latest.date, today))} يومًا على آخر قياس. <Link to="/profile" className="font-bold underline">حدّث قياساتك</Link> ليُعاد حساب احتياجاتك بدقة.</Note>
      )}

      {showStart && (
        <Card title="أكمل خطوات البداية" actions={<button className="btn-ghost btn-sm" onClick={hideStart}>إخفاء</button>}>
          <GettingStarted compact />
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="الوزن الحالي" value={fmt(comp!.weight, 1)} unit="كغ" hint={`آخر قياس: ${fmtDate(model.latest.date)}`} />
        <Stat label="نسبة الدهون الحالية" value={comp!.bodyFat != null ? fmt(comp!.bodyFat, 1) : '—'} unit="%" />
        <Stat label="نسبة الدهون المستهدفة" value={fmt(profile.targetBodyFat, 1)} unit="%" />
        <Stat label="الوزن المستهدف التقديري" value={comp!.targetWeight != null ? fmt(comp!.targetWeight, 1) : '—'} unit="كغ" hint={comp!.massToChange != null ? `${fmtSigned(comp!.massToChange, 1)} كغ` : 'يتطلب نسبة الدهون'} />
        <Stat label="السعرات اليومية المستهدفة" value={fmt(t.kcal)} unit="سعرة" hint={<>{targets!.separateDays ? (t.isTraining ? 'يوم تدريب · ' : 'يوم راحة · ') : ''}{targets!.manual ? 'حددتها بنفسك · ' : ''}<Link to="/targets" className="font-semibold underline">تعديل</Link></>} />
        <Stat label="السعرات المستهلكة اليوم" value={fmt(tot.kcal)} unit="سعرة" />
        <Stat label="السعرات المتبقية" value={fmt(t.kcal - tot.kcal)} unit="سعرة" tone={t.kcal - tot.kcal < -100 ? 'warn' : undefined} />
        <Stat label={balance < 0 ? 'العجز الحراري التقديري' : 'الفائض الحراري التقديري'} value={logged ? fmtSigned(Math.round(balance / 10) * 10) : '—'} unit="سعرة" hint={ex.sourceLabel} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="المغذيات الكبرى اليوم" className="lg:col-span-2">
          <div className="space-y-4">
            <Progress label="السعرات الحرارية" value={tot.kcal} target={t.kcal} unit="سعرة" />
            <Progress label="البروتين المستهلك والمتبقي" value={tot.protein} target={t.protein} color="bg-sky-500" />
            <Progress label="الكربوهيدرات المستهلكة والمتبقية" value={tot.carbs} target={t.carbs} color="bg-violet-500" />
            <Progress label="الدهون المستهلكة والمتبقية" value={tot.fat} target={t.fat} color="bg-rose-400" />
          </div>
        </Card>
        <Card title="حالة التمرين">
          <div className="flex items-center gap-3">
            {isTraining ? <Dumbbell className="text-brand-600" /> : <Moon className="text-slate-400" />}
            <div>
              <div className="font-bold">{isTraining ? `يوم تدريب: ${planned?.name || 'جلسة'}` : 'يوم راحة'}</div>
              <div className="text-xs muted">{dow != null ? `${cycleDayLabel(dow)} من دورة مدتها ${daysWord(em!.cycleDays)}` : 'اخترت الراحة اليوم'}{isTraining && planned?.muscleGroups.length ? ` · ${planned.muscleGroups.join('، ')}` : ''}</div>
            </div>
          </div>
          <div className="mt-3"><DayChoicePicker date={today} model={model} /></div>
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
            {done ? <span className="flex items-center gap-1.5 font-semibold text-emerald-600"><CheckCircle2 size={16} />سُجِّل تمرين اليوم ({logs!.map((l) => l.name || 'تمرين').join('، ')})</span>
              : isTraining ? <span className="muted">لم يُسجَّل تمرين اليوم بعد.</span> : <span className="muted">استمتع بالراحة؛ التعافي جزء من التقدم.</span>}
          </div>
          <Link to="/workouts" className="btn-ghost btn-sm mt-3">إدارة التمارين <ArrowLeft size={14} /></Link>
        </Card>
      </div>

      <Card title="الملخص اليومي">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5 text-sm leading-relaxed">
            <div className="font-bold">اليوم</div>
            {interpretDay({ goal: profile.goal, intake: tot.kcal, target: t.kcal, expenditure: ex.expenditure, logged }).map((x) => <p key={x}>• {x}</p>)}
          </div>
          <div className="space-y-1.5 text-sm leading-relaxed">
            <div className="font-bold">آخر 7 أيام</div>
            {week && interpretWeek({ goal: profile.goal, days: week.map((r) => ({ intake: r.kcal, target: r.target, expenditure: r.expenditure ?? 0, logged: r.logged })), weightChangePerWeek: weightTrendPerWeek(model) }).map((x) => <p key={x}>• {x}</p>)}
          </div>
        </div>
        <div className="mt-4"><Note>وزن الجسم وقراءات نسبة الدهون وتقديرات الإنفاق تتذبذب من يوم لآخر لأسباب عديدة (الماء، الملح، النوم، دقة الأجهزة). الاتجاهات على مدى أسابيع أكثر دلالة من أي يوم منفرد.</Note></div>
      </Card>
    </div>
  );
}
