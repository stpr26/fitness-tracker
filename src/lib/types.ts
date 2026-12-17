export type Sex = 'male' | 'female';
export type Goal = 'loss' | 'maintain' | 'gain';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks' | 'other';
export type Basis = 'g' | 'ml';
export type BmrMethod = 'mifflin' | 'katch' | 'average';
/** factor: one activity factor that already includes exercise.
 *  split: lifestyle factor (no exercise) + planned exercise calories added per training day. */
export type TdeeMethod = 'factor' | 'split';

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  satFat?: number | null;
  fiber?: number | null;
  sugar?: number | null;
  sodium?: number | null; // mg
}

export interface Profile {
  id: 'me';
  name?: string;
  age: number;
  sex: Sex;
  heightCm: number;
  targetBodyFat: number;
  activityFactor: number; // used when tdeeMethod = factor
  lifestyleFactor: number; // used when tdeeMethod = split
  tdeeMethod: TdeeMethod;
  bmrMethod: BmrMethod;
  goal: Goal;
  rateKgPerWeek: number; // positive number; direction from goal
  manualAdjustKcal: number | null; // overrides rate-based deficit/surplus when set (negative = deficit)
  proteinPerKgFfm: number;
  fatPercent: number; // % of calories
  waterTargetMl: number;
  resistanceMet: number; // MET used for estimating resistance-training kcal
  notes?: string;
}

export interface Measurement {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  bodyFat?: number | null;
  waistCm?: number | null;
  notes?: string;
}

export interface Product {
  id: string;
  nameAr?: string;
  nameEn?: string;
  brand?: string;
  category?: string;
  basis: Basis; // values are per 100 g or 100 ml
  servingSize?: number | null; // in g or ml
  servingLabel?: string;
  per100: Nutrients;
  ingredients?: string;
  notes?: string;
  image?: string; // small data URL
  barcode?: string;
  source?: 'manual' | 'ocr' | 'reference';
  favorite?: boolean;
  createdAt: number;
}

export interface FoodEntry {
  id: string;
  date: string;
  meal: MealType;
  productId?: string;
  name: string;
  brand?: string;
  amount: number;
  unit: 'g' | 'ml' | 'serving' | 'quick';
  grams: number; // amount in g/ml actually eaten (0 for quick add)
  nutrients: Nutrients; // snapshot of what was eaten
  createdAt: number;
}

export interface MealTemplate {
  id: string;
  name: string;
  items: Omit<FoodEntry, 'id' | 'date' | 'createdAt'>[];
}

export interface ExercisePlan {
  name: string;
  sets?: number | null;
  reps?: string;
  weightKg?: number | null;
  durationMin?: number | null;
}

export interface CardioPlan {
  type: string;
  durationMin: number;
  kcal?: number | null;
}

export interface WorkoutDay {
  id: string; // 'd0'..'d6'
  dayOfWeek: number; // 0 = Sunday
  isRest: boolean;
  name: string;
  muscleGroups: string[];
  exercises: ExercisePlan[];
  cardio: CardioPlan[];
  resistanceMin: number;
  estimatedKcal?: number | null; // user override for planned session
}

export interface SetLog { reps: number | null; weightKg: number | null }
export interface ExerciseLog { name: string; sets: SetLog[]; durationMin?: number | null }

export interface WorkoutLog {
  id: string;
  date: string;
  name: string;
  muscleGroups: string[];
  exercises: ExerciseLog[];
  resistanceMin: number;
  cardioType?: string;
  cardioMin: number;
  resistanceKcal?: number | null;
  cardioKcal?: number | null;
  notes?: string;
  createdAt: number;
}

export interface EnergyDay {
  id: string; // = date
  date: string;
  resistanceKcal?: number | null;
  cardioKcal?: number | null;
  otherKcal?: number | null;
  manualTdee?: number | null; // e.g. from a wearable; includes all activity
  notes?: string;
}

export interface WaterDay { id: string; date: string; ml: number }
export interface DayNote { id: string; date: string; text: string }

export interface CollectionMap {
  profile: Profile;
  measurements: Measurement;
  products: Product;
  foods: FoodEntry;
  templates: MealTemplate;
  plan: WorkoutDay;
  workouts: WorkoutLog;
  energy: EnergyDay;
  water: WaterDay;
  notes: DayNote;
}
export type CollectionName = keyof CollectionMap;
export const COLLECTIONS: CollectionName[] = ['profile', 'measurements', 'products', 'foods', 'templates', 'plan', 'workouts', 'energy', 'water', 'notes'];

export const MEALS: { key: MealType; label: string }[] = [
  { key: 'breakfast', label: 'الفطور' },
  { key: 'lunch', label: 'الغداء' },
  { key: 'dinner', label: 'العشاء' },
  { key: 'snacks', label: 'الوجبات الخفيفة' },
  { key: 'other', label: 'أخرى' },
];

export const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export const DEFAULT_PROFILE: Profile = {
  id: 'me',
  age: 30,
  sex: 'male',
  heightCm: 175,
  targetBodyFat: 15,
  activityFactor: 1.55,
  lifestyleFactor: 1.3,
  tdeeMethod: 'factor',
  bmrMethod: 'mifflin',
  goal: 'loss',
  rateKgPerWeek: 0.5,
  manualAdjustKcal: null,
  proteinPerKgFfm: 2.2,
  fatPercent: 25,
  waterTargetMl: 2500,
  resistanceMet: 5,
};
