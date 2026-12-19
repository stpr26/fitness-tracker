import { useMemo } from 'react';
import { useRange } from './db';
import { dayExpenditure, energyModel, bodyComposition, computeTargets, linearTrend, movingAverage, resolveDay, sumNutrients, targetForDate } from './calc';
import { addDays, daysBetween } from './format';
import type { AppModel } from './model';

export interface DayRow {
  date: string;
  logged: boolean;
  kcal: number; protein: number; carbs: number; fat: number;
  target: number; targetProtein: number; targetCarbs: number; targetFat: number;
  expenditure: number | null;
  balance: number | null;
  weight: number | null; bodyFat: number | null; fatMass: number | null;
  weightMA: number | null;
  tape: Partial<Record<'waistCm' | 'hipCm' | 'neckCm' | 'chestCm' | 'armCm' | 'thighCm', number | null>>;
  workouts: number;
  plannedTraining: boolean;
  expenditureSource: string | null;
}

export function useDailySeries(model: AppModel, from: string, to: string) {
  const foods = useRange('foods', from, to);
  const energy = useRange('energy', from, to);
  const workouts = useRange('workouts', from, to);
  const choices = useRange('daychoice', from, to);
  return useMemo(() => {
    if (!foods || !energy || !workouts || !choices) return null;
    const n = daysBetween(from, to) + 1;
    const rows: DayRow[] = [];
    const meas = model.measurements;
    let lastBf: number | null = null;
    for (let i = 0; i < n; i++) {
      const date = addDays(from, i);
      const dayFoods = foods.filter((f) => f.date === date);
      const t = sumNutrients(dayFoods.map((f) => f.nutrients));
      const m = meas.find((x) => x.date === date);
      // body model for that day: weight at or before date
      const prior = [...meas].reverse().find((x) => x.date <= date) ?? meas[0];
      const bfPrior = [...meas].reverse().find((x) => x.date <= date && x.bodyFat != null)?.bodyFat ?? model.latestBf;
      if (m?.bodyFat != null) lastBf = m.bodyFat;
      let target = 0, tp = 0, tc = 0, tf = 0, expenditure: number | null = null, src: string | null = null, plannedTraining = false;
      if (prior) {
        const comp = bodyComposition(model.profile, { weightKg: prior.weightKg, bodyFat: bfPrior });
        const em = energyModel(model.profile, comp, model.plan);
        const choice = choices.find((c) => c.date === date)?.choice;
        const tg = targetForDate(computeTargets(model.profile, comp, em), em, date, choice);
        target = tg.kcal; tp = tg.protein; tc = tg.carbs; tf = tg.fat; plannedTraining = tg.isTraining;
        const ex = dayExpenditure(model.profile, em, energy.find((e) => e.date === date), workouts.filter((w) => w.date === date), resolveDay(em, date, choice).plannedKcal);
        expenditure = ex.expenditure; src = ex.sourceLabel;
      }
      const logged = dayFoods.length > 0;
      rows.push({
        date, logged, kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat,
        target, targetProtein: tp, targetCarbs: tc, targetFat: tf,
        expenditure, balance: logged && expenditure != null ? t.kcal - expenditure : null,
        weight: m?.weightKg ?? null, bodyFat: m?.bodyFat ?? null, fatMass: m?.bodyFat != null ? (m.weightKg * m.bodyFat) / 100 : null,
        weightMA: null, tape: m ? { waistCm: m.waistCm, hipCm: m.hipCm, neckCm: m.neckCm, chestCm: m.chestCm, armCm: m.armCm, thighCm: m.thighCm } : {}, workouts: workouts.filter((w) => w.date === date).length, plannedTraining, expenditureSource: src,
      });
    }
    void lastBf;
    // 7-day moving average of weight (uses only days with a weigh-in)
    const ma = movingAverage(rows, 'weight', 7);
    rows.forEach((r, i) => { r.weightMA = rows.slice(Math.max(0, i - 6), i + 1).some((x) => x.weight != null) ? ma[i] : null; });
    return rows;
  }, [foods, energy, workouts, choices, model, from, to]);
}

/** Weekly weight change from linear regression on weigh-ins (kg/week). */
export function weightTrendPerWeek(model: AppModel, days = 21) {
  const meas = model.measurements;
  if (meas.length < 2) return null;
  const last = meas[meas.length - 1].date;
  const from = addDays(last, -days);
  const pts = meas.filter((m) => m.date >= from).map((m) => ({ x: daysBetween(from, m.date), y: m.weightKg }));
  if (pts.length < 3) return null;
  const t = linearTrend(pts);
  return t ? t.slope * 7 : null;
}
