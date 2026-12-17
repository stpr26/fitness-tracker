import { useMemo } from 'react';
import { useCollection, useItem } from './db';
import { bodyComposition, computeTargets, cycleLength, energyModel } from './calc';
import { DEFAULT_PROFILE, type Measurement, type Profile, type WorkoutDay } from './types';

export function useAppModel() {
  const profileRec = useItem('profile', 'me');
  const measurements = useCollection('measurements');
  const planRaw = useCollection('plan');

  return useMemo(() => {
    const loading = profileRec === undefined || measurements === undefined || planRaw === undefined;
    const profile: Profile = { ...DEFAULT_PROFILE, ...(profileRec || {}) };
    const hasProfile = !!profileRec;
    const sorted: Measurement[] = [...(measurements || [])].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];
    // Use the most recent body-fat reading even if the latest weigh-in has none.
    const latestBf = [...sorted].reverse().find((m) => m.bodyFat != null)?.bodyFat ?? null;
    const n = cycleLength(profile);
    const plan: WorkoutDay[] = (planRaw || []).filter((d) => d.dayOfWeek < n).sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    if (!latest) return { loading, hasProfile, profile, measurements: sorted, latest: undefined, plan, comp: null, em: null, targets: null, latestBf };
    const comp = bodyComposition(profile, { weightKg: latest.weightKg, bodyFat: latest.bodyFat ?? latestBf });
    const em = energyModel(profile, comp, plan);
    const targets = computeTargets(profile, comp, em);
    return { loading, hasProfile, profile, measurements: sorted, latest, plan, comp, em, targets, latestBf };
  }, [profileRec, measurements, planRaw]);
}

export type AppModel = ReturnType<typeof useAppModel>;
