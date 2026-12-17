import { describe, it, expect } from 'vitest';
import { bmi, bmrMifflin, bmrKatch, bodyComposition, computeTargets, energyModel, scaleNutrients, dayExpenditure, dailyAdjustment, netExerciseKcal } from '../calc';
import { DEFAULT_PROFILE, type Profile, type WorkoutDay } from '../types';
import { toNumber, normalizeSearch } from '../format';

const p: Profile = { ...DEFAULT_PROFILE, age: 30, sex: 'male', heightCm: 180, targetBodyFat: 15, goal: 'loss', rateKgPerWeek: 0.5, activityFactor: 1.55 };

describe('body composition', () => {
  it('computes BMI', () => expect(bmi(81, 180)).toBeCloseTo(25, 5));
  it('computes fat mass, FFM, target weight', () => {
    const c = bodyComposition(p, { weightKg: 90, bodyFat: 25 });
    expect(c.fatMass).toBeCloseTo(22.5);
    expect(c.ffm).toBeCloseTo(67.5);
    expect(c.targetWeight).toBeCloseTo(67.5 / 0.85, 5); // 79.41
    expect(c.massToChange).toBeCloseTo(79.4118 - 90, 3);
    expect(c.weeksToGoal).toBeCloseTo((90 - 79.4118) / 0.5, 2);
  });
  it('falls back to Boer LBM without body fat', () => {
    const c = bodyComposition(p, { weightKg: 80, bodyFat: null });
    expect(c.ffm).toBeCloseTo(0.407 * 80 + 0.267 * 180 - 19.2, 5);
    expect(c.targetWeight).toBeNull();
  });
});

describe('BMR / TDEE / targets', () => {
  it('Mifflin-St Jeor male/female', () => {
    expect(bmrMifflin(80, 180, 30, 'male')).toBeCloseTo(800 + 1125 - 150 + 5);
    expect(bmrMifflin(60, 165, 30, 'female')).toBeCloseTo(600 + 1031.25 - 150 - 161);
  });
  it('Katch-McArdle', () => expect(bmrKatch(70)).toBeCloseTo(370 + 1512));
  it('factor method + deficit', () => {
    const c = bodyComposition(p, { weightKg: 90, bodyFat: 25 });
    const em = energyModel(p, c, []);
    const bmr = bmrMifflin(90, 180, 30, 'male');
    expect(em.weeklyAvgTdee).toBeCloseTo(bmr * 1.55);
    expect(dailyAdjustment(p)).toBeCloseTo(-550);
    const t = computeTargets(p, c, em);
    expect(t.avg.kcal).toBe(Math.round((bmr * 1.55 - 550) / 10) * 10);
    expect(t.avg.protein).toBe(Math.round((2.2 * 67.5) / 5) * 5);
    // energy closes: P*4 + C*4 + F*9 ≈ kcal (rounding aside)
    expect(Math.abs(t.avg.protein * 4 + t.avg.carbs * 4 + t.avg.fat * 9 - t.avg.kcal)).toBeLessThan(60);
  });
  it('split method separates training and rest days and averages', () => {
    const sp: Profile = { ...p, tdeeMethod: 'split', lifestyleFactor: 1.3 };
    const plan: WorkoutDay[] = [1, 3, 5].map((d) => ({ id: 'd' + d, dayOfWeek: d, isRest: false, name: 'x', muscleGroups: [], exercises: [], cardio: [], resistanceMin: 60, estimatedKcal: 300 }));
    const c = bodyComposition(sp, { weightKg: 90, bodyFat: 25 });
    const em = energyModel(sp, c, plan);
    expect(em.trainingDayTdee - em.restDayTdee).toBeCloseTo(300);
    expect(em.weeklyAvgTdee).toBeCloseTo(em.restDayTdee + (300 * 3) / 7);
    expect(computeTargets(sp, c, em).separateDays).toBe(true);
  });
  it('manual adjustment overrides rate', () => expect(dailyAdjustment({ ...p, manualAdjustKcal: -300 })).toBe(-300));
});

describe('energy expenditure (no double counting)', () => {
  const c = bodyComposition(p, { weightKg: 90, bodyFat: 25 });
  const em = energyModel(p, c, []);
  it('factor method does not add exercise', () => {
    const r = dayExpenditure(p, em, { id: 'x', date: 'x', resistanceKcal: 300 }, []);
    expect(r.expenditure).toBeCloseTo(em.bmr * 1.55);
    expect(r.exerciseRecorded).toBe(300);
    expect(r.exerciseAdded).toBe(0);
  });
  it('manual TDEE is used as-is', () => {
    const r = dayExpenditure(p, em, { id: 'x', date: 'x', manualTdee: 2900, cardioKcal: 400 }, []);
    expect(r.expenditure).toBe(2900);
  });
  it('split method adds recorded exercise', () => {
    const sp: Profile = { ...p, tdeeMethod: 'split', lifestyleFactor: 1.3 };
    const em2 = energyModel(sp, c, []);
    const r = dayExpenditure(sp, em2, undefined, [{ id: 'w', date: 'x', name: '', muscleGroups: [], exercises: [], resistanceMin: 60, cardioMin: 0, resistanceKcal: 250, createdAt: 0 }]);
    expect(r.expenditure).toBeCloseTo(em2.bmr * 1.3 + 250);
  });
  it('net MET kcal', () => expect(netExerciseKcal(5, 80, 60)).toBeCloseTo(320));
});

describe('portion calculator formula (spec example)', () => {
  it('65 g of 20/35/10/300 per 100 g', () => {
    const n = scaleNutrients({ kcal: 300, protein: 20, carbs: 35, fat: 10 }, 65);
    expect(n.protein).toBeCloseTo(13);
    expect(n.carbs).toBeCloseTo(22.75);
    expect(n.fat).toBeCloseTo(6.5);
    expect(n.kcal).toBeCloseTo(195);
  });
});

describe('Arabic input helpers', () => {
  it('parses Arabic-Indic digits and decimal separator', () => {
    expect(toNumber('١٢٫٥')).toBe(12.5);
    expect(toNumber('۳۴')).toBe(34);
    expect(toNumber('3,5')).toBe(3.5);
    expect(toNumber('1,250')).toBe(1250);
  });
  it('normalizes search', () => expect(normalizeSearch('لَبنة إكسترا')).toBe(normalizeSearch('لبنه اكسترا')));
});
