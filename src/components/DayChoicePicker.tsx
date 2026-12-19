import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Dumbbell, Moon } from 'lucide-react';
import { putItem, removeItem, useItem, useRange } from '../lib/db';
import { resolveDay, type DayChoiceValue } from '../lib/calc';
import { addDays, todayISO } from '../lib/format';
import { cycleDayLabel } from '../lib/types';
import type { AppModel } from '../lib/model';

/** The training-day choice stored for one date (undefined = automatic). */
export function useDayChoice(date: string): DayChoiceValue {
  const rec = useItem('daychoice', date);
  return rec ? rec.choice : undefined;
}

/** Map date → choice for a range. */
export function useDayChoices(from: string, to: string): Map<string, DayChoiceValue> | undefined {
  const list = useRange('daychoice', from, to);
  return useMemo(() => (list ? new Map(list.map((c) => [c.date, c.choice])) : undefined), [list]);
}

/**
 * "ماذا ستتمرن اليوم؟" — the user picks the cycle day (or a rest day) for a date.
 * Targets, deficit and expenditure for that date follow the choice. Picking a
 * training day for today also re-aligns the cycle so the next days continue from it.
 */
export function DayChoicePicker({ date, model, compact }: { date: string; model: AppModel; compact?: boolean }) {
  const choice = useDayChoice(date);
  const em = model.em;
  if (!em) return null;
  const auto = resolveDay(em, date);
  const current = resolveDay(em, date, choice);
  const planFor = (i: number) => model.plan.find((d) => d.dayOfWeek === i);
  const dayText = (i: number) => {
    const d = planFor(i);
    return `${cycleDayLabel(i)}${d && !d.isRest ? (d.name ? ` — ${d.name}` : ' — تدريب') : ' — راحة'}`;
  };
  const value = choice === undefined || choice === null ? 'auto' : String(choice);

  const onChange = async (v: string) => {
    if (v === 'auto') { await removeItem('daychoice', date); return; }
    const c: number | 'rest' = v === 'rest' ? 'rest' : Number(v);
    await putItem('daychoice', { id: date, date, choice: c });
    if (typeof c === 'number' && date === todayISO()) {
      const start = addDays(date, -c);
      if (start !== em.cycleStart) await putItem('profile', { ...model.profile, cycleStart: start });
    }
  };

  return (
    <div className={compact ? '' : 'rounded-xl border border-slate-200 p-3 dark:border-slate-800'}>
      <label className="block">
        <span className="label flex items-center gap-1.5">{current.isTraining ? <Dumbbell size={14} className="text-brand-600" /> : <Moon size={14} className="text-slate-400" />}تمرين {date === todayISO() ? 'اليوم' : 'هذا اليوم'}</span>
        <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="auto">تلقائي حسب الدورة: {auto.index != null ? dayText(auto.index) : 'راحة'}</option>
          {Array.from({ length: em.cycleDays }, (_, i) => <option key={i} value={i}>{dayText(i)}</option>)}
          <option value="rest">يوم راحة (لن أتمرن)</option>
        </select>
      </label>
      {!compact && (
        <p className="mt-1.5 text-xs muted">
          {model.profile.tdeeMethod === 'factor' && !model.targets?.manual
            ? <>طريقة الحساب الحالية تعطي هدفًا ثابتًا لكل الأيام. لتختلف السعرات بين أيام التدريب والراحة، اختر «نشاط الحياة اليومية + جدول التمارين» في <Link to="/targets" className="font-semibold underline">الاحتياجات اليومية</Link>.</>
            : 'السعرات المستهدفة والعجز الحراري لهذا اليوم تُحسب حسب اختيارك.'}
        </p>
      )}
    </div>
  );
}
