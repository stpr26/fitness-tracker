import type { EnergyDay, Measurement, Nutrients, Profile, WorkoutDay, WorkoutLog } from './types';

export const KCAL_PER_KG_FAT_TISSUE = 7700; // common approximation (body tissue, not pure fat)

export const ACTIVITY_LEVELS = [
  { value: 1.2, label: 'خامل (عمل مكتبي، دون تمارين تُذكر)' },
  { value: 1.375, label: 'نشاط خفيف (تمارين 1–3 أيام أسبوعيًا)' },
  { value: 1.55, label: 'نشاط متوسط (تمارين 3–5 أيام أسبوعيًا)' },
  { value: 1.725, label: 'نشاط مرتفع (تمارين 6–7 أيام أسبوعيًا)' },
  { value: 1.9, label: 'نشاط مرتفع جدًا (عمل بدني شاق أو تدريب مرتين يوميًا)' },
];

export const LIFESTYLE_LEVELS = [
  { value: 1.2, label: 'خامل جدًا (جلوس معظم اليوم، أقل من 5000 خطوة)' },
  { value: 1.3, label: 'خامل نسبيًا (عمل مكتبي مع بعض الحركة)' },
  { value: 1.4, label: 'نشِط في الحياة اليومية (مشي متكرر، 8000–10000 خطوة)' },
  { value: 1.5, label: 'عمل يتطلب الوقوف والحركة معظم اليوم' },
];

export const CARDIO_TYPES: { value: string; met: number }[] = [
  { value: 'مشي', met: 3.5 },
  { value: 'مشي سريع', met: 5 },
  { value: 'هرولة', met: 7 },
  { value: 'جري', met: 9.8 },
  { value: 'دراجة ثابتة', met: 6.8 },
  { value: 'جهاز الإليبتيكال', met: 5 },
  { value: 'جهاز التجديف', met: 7 },
  { value: 'سباحة', met: 7 },
  { value: 'تدريب متقطع عالي الشدة (HIIT)', met: 8 },
  { value: 'أخرى', met: 6 },
];

export const round = (n: number, step = 1) => Math.round(n / step) * step;

/** A Saturday, used as "اليوم الأول" until the user picks a start date (keeps a 7-day cycle aligned with Sat–Fri weeks). */
export const CYCLE_EPOCH = '2026-01-03';
export const cycleLength = (p: Pick<Profile, 'cycleDays'>) => Math.min(14, Math.max(1, Math.round(p.cycleDays || 7)));
export const cycleStartOf = (p: Pick<Profile, 'cycleStart'>) => (p.cycleStart && /^\d{4}-\d{2}-\d{2}$/.test(p.cycleStart) ? p.cycleStart : CYCLE_EPOCH);
/** 0-based position of `date` in the training cycle. */
export function cycleIndex(start: string, n: number, date: string) {
  const d = Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / 86400000);
  return ((d % n) + n) % n;
}
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function bmi(weightKg: number, heightCm: number) {
  const h = heightCm / 100;
  return weightKg / (h * h);
}

export function bmiCategory(v: number) {
  if (v < 18.5) return 'نقص في الوزن';
  if (v < 25) return 'وزن طبيعي';
  if (v < 30) return 'زيادة في الوزن';
  return 'سمنة';
}

/** Boer (1984) lean body mass estimate from height/weight only — independent of body-fat %. */
export function lbmBoer(weightKg: number, heightCm: number, sex: Profile['sex']) {
  return sex === 'male' ? 0.407 * weightKg + 0.267 * heightCm - 19.2 : 0.252 * weightKg + 0.473 * heightCm - 48.3;
}

/**
 * U.S. Navy circumference method (Hodgdon & Beckett), metric form. Returns body-fat %
 * or null when the needed measurements are missing/invalid. Typical error ≈ ±3–4 %.
 * Men: waist + neck. Women: waist + hip + neck.
 */
export function navyBodyFat(sex: Profile['sex'], heightCm: number, waistCm?: number | null, neckCm?: number | null, hipCm?: number | null): number | null {
  if (!heightCm || !waistCm || !neckCm) return null;
  let bf: number;
  if (sex === 'male') {
    if (waistCm - neckCm <= 0) return null;
    bf = 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450;
  } else {
    if (!hipCm || waistCm + hipCm - neckCm <= 0) return null;
    bf = 495 / (1.29579 - 0.35004 * Math.log10(waistCm + hipCm - neckCm) + 0.221 * Math.log10(heightCm)) - 450;
  }
  return bf > 2 && bf < 70 ? bf : null;
}

export interface BodyComp {
  weight: number;
  bodyFat: number | null;
  bmi: number;
  fatMass: number | null;
  ffm: number; // fat-free mass (from BF% when available, else Boer estimate)
  ffmFromBodyFat: boolean;
  lbmBoer: number;
  targetWeight: number | null;
  massToChange: number | null; // negative = lose
  weeksToGoal: number | null;
}

export function bodyComposition(p: Profile, m: Pick<Measurement, 'weightKg' | 'bodyFat'>, rateKgPerWeek = p.rateKgPerWeek): BodyComp {
  const w = m.weightKg;
  const bf = m.bodyFat ?? null;
  const boer = lbmBoer(w, p.heightCm, p.sex);
  const fatMass = bf != null ? (w * bf) / 100 : null;
  const ffm = bf != null ? w - (fatMass as number) : boer;
  let targetWeight: number | null = null;
  let massToChange: number | null = null;
  let weeks: number | null = null;
  if (bf != null && p.targetBodyFat > 0 && p.targetBodyFat < 70) {
    targetWeight = ffm / (1 - p.targetBodyFat / 100);
    massToChange = targetWeight - w;
    weeks = rateKgPerWeek > 0 ? Math.abs(massToChange) / rateKgPerWeek : null;
  }
  return { weight: w, bodyFat: bf, bmi: bmi(w, p.heightCm), fatMass, ffm, ffmFromBodyFat: bf != null, lbmBoer: boer, targetWeight, massToChange, weeksToGoal: weeks };
}

export function bmrMifflin(weightKg: number, heightCm: number, age: number, sex: Profile['sex']) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}
export function bmrKatch(ffmKg: number) {
  return 370 + 21.6 * ffmKg;
}

/** Net calories of exercise (above resting), using METs: (MET − 1) × kg × hours. */
export function netExerciseKcal(met: number, weightKg: number, minutes: number) {
  return Math.max(0, (met - 1) * weightKg * (minutes / 60));
}

export function cardioMet(type: string) {
  return CARDIO_TYPES.find((c) => c.value === type)?.met ?? 6;
}

export function plannedDayKcal(day: WorkoutDay, p: Profile, weightKg: number) {
  if (day.isRest) return 0;
  if (day.estimatedKcal != null && day.estimatedKcal > 0) return day.estimatedKcal;
  const res = netExerciseKcal(p.resistanceMet, weightKg, day.resistanceMin || 0);
  const cardio = day.cardio.reduce((s, c) => s + (c.kcal != null && c.kcal > 0 ? c.kcal : netExerciseKcal(cardioMet(c.type), weightKg, c.durationMin || 0)), 0);
  return res + cardio;
}

export interface EnergyModel {
  bmr: number;
  bmrMifflin: number;
  bmrKatch: number | null;
  bmrUsed: string;
  method: Profile['tdeeMethod'];
  restDayTdee: number;
  trainingDayTdee: number; // average over planned training days
  weeklyAvgTdee: number;
  trainingDaysPerWeek: number; // training days per cycle
  cycleDays: number;
  cycleStart: string;
  perDay: { dayOfWeek: number; isTraining: boolean; tdee: number; exerciseKcal: number }[]; // one entry per cycle day
}

export function energyModel(p: Profile, comp: BodyComp, plan: WorkoutDay[]): EnergyModel {
  const mif = bmrMifflin(comp.weight, p.heightCm, p.age, p.sex);
  const katch = comp.ffmFromBodyFat ? bmrKatch(comp.ffm) : null;
  let bmr = mif;
  let bmrUsed = 'معادلة ميفلين–سانت جيور';
  if (p.bmrMethod === 'katch' && katch != null) { bmr = katch; bmrUsed = 'معادلة كاتش–مكاردل (تعتمد على الكتلة الخالية من الدهون)'; }
  if (p.bmrMethod === 'average' && katch != null) { bmr = (mif + katch) / 2; bmrUsed = 'متوسط معادلتي ميفلين–سانت جيور وكاتش–مكاردل'; }

  const n = cycleLength(p);
  const perDay = Array.from({ length: n }, (_, dow) => {
    const d = plan.find((x) => x.dayOfWeek === dow);
    const isTraining = !!d && !d.isRest;
    if (p.tdeeMethod === 'factor') return { dayOfWeek: dow, isTraining, tdee: bmr * p.activityFactor, exerciseKcal: 0 };
    const ex = d ? plannedDayKcal(d, p, comp.weight) : 0;
    return { dayOfWeek: dow, isTraining, tdee: bmr * p.lifestyleFactor + ex, exerciseKcal: ex };
  });
  const training = perDay.filter((d) => d.isTraining);
  const rest = perDay.filter((d) => !d.isTraining);
  const avg = perDay.reduce((s, d) => s + d.tdee, 0) / n;
  const restDayTdee = p.tdeeMethod === 'factor' ? bmr * p.activityFactor : bmr * p.lifestyleFactor;
  const trainingDayTdee = training.length ? training.reduce((s, d) => s + d.tdee, 0) / training.length : restDayTdee;
  void rest;
  return { bmr, bmrMifflin: mif, bmrKatch: katch, bmrUsed, method: p.tdeeMethod, restDayTdee, trainingDayTdee, weeklyAvgTdee: avg, trainingDaysPerWeek: training.length, cycleDays: n, cycleStart: cycleStartOf(p), perDay };
}

export interface MacroTargets {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber: number;
}

export interface Targets {
  dailyAdjust: number; // negative = deficit
  maintenance: { rest: number; training: number; avg: number };
  rest: MacroTargets;
  training: MacroTargets;
  avg: MacroTargets;
  separateDays: boolean;
  perDay: (MacroTargets | null)[]; // target for each cycle day (null = rest day)
  manual: boolean; // user set the calorie target themselves
  warnings: string[];
}

export function dailyAdjustment(p: Profile) {
  if (p.manualAdjustKcal != null && !Number.isNaN(p.manualAdjustKcal)) return p.manualAdjustKcal;
  const perDay = (p.rateKgPerWeek * KCAL_PER_KG_FAT_TISSUE) / 7;
  if (p.goal === 'loss') return -perDay;
  if (p.goal === 'gain') return perDay;
  return 0;
}

function macrosFor(kcal: number, p: Profile, comp: BodyComp): MacroTargets {
  const protein = p.proteinPerKgFfm * comp.ffm;
  const fatMin = 0.6 * comp.weight;
  const fat = Math.max((kcal * p.fatPercent) / 100 / 9, fatMin);
  const carbs = Math.max(0, (kcal - protein * 4 - fat * 9) / 4);
  return { kcal: round(kcal, 10), protein: round(protein, 5), fat: round(fat, 5), carbs: round(carbs, 5), fiber: round((kcal / 1000) * 14, 1) };
}

export function computeTargets(p: Profile, comp: BodyComp, em: EnergyModel): Targets {
  const warnings: string[] = [];
  const manualRest = p.manualTargetKcal != null && p.manualTargetKcal > 0 ? p.manualTargetKcal : null;
  const manualTraining = manualRest != null && p.manualTargetTrainingKcal != null && p.manualTargetTrainingKcal > 0 ? p.manualTargetTrainingKcal : manualRest;
  const adj = dailyAdjustment(p);
  let separateDays = p.tdeeMethod === 'split' && em.trainingDaysPerWeek > 0 && em.trainingDaysPerWeek < em.cycleDays;
  let rest: MacroTargets, training: MacroTargets, avg: MacroTargets, perDay: (MacroTargets | null)[];
  if (manualRest != null) {
    // User-chosen calories; macros are re-derived from them (protein first, then fat, carbs = remainder).
    const trainKcal = manualTraining as number;
    separateDays = em.trainingDaysPerWeek > 0 && em.trainingDaysPerWeek < em.cycleDays && trainKcal !== manualRest;
    rest = macrosFor(manualRest, p, comp);
    training = macrosFor(trainKcal, p, comp);
    const avgKcal = (manualRest * (em.cycleDays - em.trainingDaysPerWeek) + trainKcal * em.trainingDaysPerWeek) / em.cycleDays;
    avg = macrosFor(separateDays ? avgKcal : manualRest, p, comp);
    perDay = em.perDay.map((d) => (d.isTraining ? training : null));
  } else {
    rest = macrosFor(em.restDayTdee + adj, p, comp);
    training = macrosFor(em.trainingDayTdee + adj, p, comp);
    avg = macrosFor(em.weeklyAvgTdee + adj, p, comp);
    // Each training day gets its own target from that day's planned session.
    perDay = em.perDay.map((d) => (d.isTraining ? (p.tdeeMethod === 'split' ? macrosFor(d.tdee + adj, p, comp) : training) : null));
  }
  const effAdj = manualRest != null ? avg.kcal - em.weeklyAvgTdee : adj;

  if (rest.kcal < em.bmr) warnings.push('السعرات المستهدفة أقل من معدل الأيض الأساسي المقدَّر. العجز الكبير قد يصعّب الحفاظ على الكتلة العضلية والأداء؛ يُفضَّل استشارة مختص.');
  if (effAdj < 0 && Math.abs(effAdj) > em.weeklyAvgTdee * 0.25) warnings.push('العجز الحراري يتجاوز 25% من الإنفاق اليومي المقدَّر، وهو عجز كبير يصعب الالتزام به عادةً.');
  if (manualRest == null && p.goal === 'loss' && p.rateKgPerWeek > comp.weight * 0.01) warnings.push('معدل النزول المختار يتجاوز 1% من وزن الجسم أسبوعيًا، وهو أسرع مما يُنصح به عادةً للحفاظ على الكتلة العضلية.');
  if (manualRest == null && p.goal === 'gain' && p.rateKgPerWeek > 0.5) warnings.push('معدل الزيادة المختار مرتفع؛ الزيادة السريعة غالبًا تعني نسبة أكبر من الدهون.');
  if (manualRest != null && p.goal === 'loss' && effAdj >= 0) warnings.push('السعرات التي حددتها لا تحقق عجزًا حراريًا حسب الإنفاق المقدَّر، فلن تتوافق مع هدف خسارة الدهون.');
  if (manualRest != null && p.goal === 'gain' && effAdj <= 0) warnings.push('السعرات التي حددتها لا تحقق فائضًا حراريًا حسب الإنفاق المقدَّر، فقد لا تدعم هدف بناء العضلات.');
  if (avg.carbs < 50) warnings.push('الكربوهيدرات المتبقية بعد البروتين والدهون منخفضة جدًا؛ راجع نسبة الدهون أو مقدار العجز.');
  if (!comp.ffmFromBodyFat) warnings.push('لم تُدخل نسبة الدهون؛ قُدِّرت الكتلة الخالية من الدهون بمعادلة بوير، وتعتمد كمية البروتين على هذا التقدير.');
  return {
    dailyAdjust: effAdj,
    maintenance: { rest: round(em.restDayTdee, 10), training: round(em.trainingDayTdee, 10), avg: round(em.weeklyAvgTdee, 10) },
    rest, training, avg, separateDays, perDay, manual: manualRest != null, warnings,
  };
}

export type DayChoiceValue = number | 'rest' | null | undefined;
export interface ResolvedDay { index: number | null; isTraining: boolean; chosen: boolean; plannedKcal: number }

/** Which cycle day a date is: the user's explicit choice for that date, otherwise the automatic cycle position. */
export function resolveDay(em: EnergyModel, date: string, choice?: DayChoiceValue): ResolvedDay {
  if (choice === 'rest') return { index: null, isTraining: false, chosen: true, plannedKcal: 0 };
  if (typeof choice === 'number' && choice >= 0 && choice < em.cycleDays) {
    const d = em.perDay[choice];
    return { index: choice, isTraining: !!d?.isTraining, chosen: true, plannedKcal: d?.isTraining ? d.exerciseKcal : 0 };
  }
  const idx = cycleIndex(em.cycleStart, em.cycleDays, date);
  const d = em.perDay[idx];
  return { index: idx, isTraining: !!d?.isTraining, chosen: false, plannedKcal: d?.isTraining ? d.exerciseKcal : 0 };
}

/** Target for a specific date: uses the day the user chose for that date, else the automatic cycle day. */
export function targetForDate(t: Targets, em: EnergyModel, date: string, choice?: DayChoiceValue): MacroTargets & { isTraining: boolean; dayIndex: number | null; chosen: boolean } {
  const r = resolveDay(em, date, choice);
  const base = { isTraining: r.isTraining, dayIndex: r.index, chosen: r.chosen };
  if (!t.separateDays) return { ...t.avg, ...base };
  if (!r.isTraining) return { ...t.rest, ...base };
  return { ...((r.index != null && t.perDay[r.index]) || t.training), ...base };
}

export function scaleNutrients(per100: Nutrients, amount: number): Nutrients {
  const f = amount / 100;
  const s = (v: number | null | undefined) => (v == null ? null : v * f);
  return {
    kcal: per100.kcal * f,
    protein: per100.protein * f,
    carbs: per100.carbs * f,
    fat: per100.fat * f,
    satFat: s(per100.satFat),
    fiber: s(per100.fiber),
    sugar: s(per100.sugar),
    sodium: s(per100.sodium),
  };
}

export function sumNutrients(list: Nutrients[]): Required<{ [K in keyof Nutrients]: number }> {
  const z = { kcal: 0, protein: 0, carbs: 0, fat: 0, satFat: 0, fiber: 0, sugar: 0, sodium: 0 };
  for (const n of list) {
    z.kcal += n.kcal || 0; z.protein += n.protein || 0; z.carbs += n.carbs || 0; z.fat += n.fat || 0;
    z.satFat += n.satFat || 0; z.fiber += n.fiber || 0; z.sugar += n.sugar || 0; z.sodium += n.sodium || 0;
  }
  return z;
}

export interface DayExpenditure {
  source: 'manual' | 'factor' | 'split';
  sourceLabel: string;
  expenditure: number;
  baseline: number; // BMR × factor
  exerciseRecorded: number;
  exerciseAdded: number;
  explanation: string;
}

/**
 * Estimated expenditure for one day, avoiding double counting:
 *  1) Manual total (wearable) → used as-is; recorded exercise is NOT added.
 *  2) Activity-factor method → factor already includes typical exercise; recorded exercise NOT added.
 *  3) Split method → lifestyle baseline + exercise actually recorded that day.
 */
export function dayExpenditure(p: Profile, em: EnergyModel, energy: EnergyDay | undefined, logs: WorkoutLog[], plannedKcal = 0): DayExpenditure {
  const fromEnergy = (energy?.resistanceKcal ?? 0) + (energy?.cardioKcal ?? 0) + (energy?.otherKcal ?? 0);
  const fromLogs = logs.reduce((s, l) => s + (l.resistanceKcal ?? 0) + (l.cardioKcal ?? 0), 0);
  const hasEnergyExercise = energy && (energy.resistanceKcal != null || energy.cardioKcal != null || energy.otherKcal != null);
  const exerciseRecorded = hasEnergyExercise ? fromEnergy : fromLogs;

  if (energy?.manualTdee && energy.manualTdee > 0) {
    return { source: 'manual', sourceLabel: 'إنفاق كلي مُدخل يدويًا', expenditure: energy.manualTdee, baseline: energy.manualTdee, exerciseRecorded, exerciseAdded: 0,
      explanation: 'استُخدم الإنفاق الكلي الذي أدخلته (مثلًا من ساعة ذكية). هذا الرقم يشمل التمارين، لذلك لم تُضَف سعرات التمارين المسجلة مرة أخرى.' };
  }
  if (p.tdeeMethod === 'factor') {
    const base = em.bmr * p.activityFactor;
    return { source: 'factor', sourceLabel: 'الإنفاق المحسوب بمعامل النشاط', expenditure: base, baseline: base, exerciseRecorded, exerciseAdded: 0,
      explanation: 'معامل النشاط المختار يتضمن التمارين المعتادة أصلًا، لذلك لم تُضَف سعرات التمارين المسجلة حتى لا تُحسب مرتين. تظهر للاطلاع فقط.' };
  }
  const base = em.bmr * p.lifestyleFactor;
  if (exerciseRecorded === 0 && plannedKcal > 0) {
    return { source: 'split', sourceLabel: 'نشاط الحياة اليومية + تمرين اليوم المخطط', expenditure: base + plannedKcal, baseline: base, exerciseRecorded, exerciseAdded: plannedKcal,
      explanation: 'لم تُسجَّل سعرات تمارين لهذا اليوم، فأُضيف التقدير المخطط لتمرين اليوم الذي اخترته. سجّل التمرين الفعلي لتقدير أدق.' };
  }
  return { source: 'split', sourceLabel: 'نشاط الحياة اليومية + التمارين المسجلة', expenditure: base + exerciseRecorded, baseline: base, exerciseRecorded, exerciseAdded: exerciseRecorded,
    explanation: 'الإنفاق = الأيض الأساسي × معامل نشاط الحياة اليومية (دون تمارين) + سعرات التمارين المسجلة فعليًا في هذا اليوم.' };
}

/** Least-squares slope per day for (x = day index, y). */
export function linearTrend(points: { x: number; y: number }[]) {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0, den = 0;
  for (const p of points) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
  if (den === 0) return null;
  const slope = num / den;
  return { slope, intercept: my - slope * mx };
}

export function movingAverage<T>(rows: T[], key: keyof T, window = 7): (number | null)[] {
  return rows.map((_, i) => {
    const slice = rows.slice(Math.max(0, i - window + 1), i + 1).map((r) => r[key] as unknown as number | null).filter((v): v is number => v != null && !Number.isNaN(v));
    return slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : null;
  });
}

export function energyFromMacros(n: Pick<Nutrients, 'protein' | 'carbs' | 'fat'>) {
  return n.protein * 4 + n.carbs * 4 + n.fat * 9;
}
