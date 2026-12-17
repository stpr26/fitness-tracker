import { fmt } from './format';
import type { Goal } from './types';
import { KCAL_PER_KG_FAT_TISSUE } from './calc';

export interface DayInput { goal: Goal; intake: number; target: number; expenditure: number; logged: boolean }

/** Neutral, non-judgmental interpretation of a single day. Never suggests burning off food. */
export function interpretDay(d: DayInput): string[] {
  if (!d.logged) return ['لم تُسجَّل أي وجبات لهذا اليوم بعد، لذلك لا يمكن تقييم التوازن الحراري.'];
  const out: string[] = [];
  const diff = d.intake - d.target;
  const tol = Math.max(100, d.target * 0.07);
  if (Math.abs(diff) <= tol) out.push(`المتناول (${fmt(d.intake)} سعرة) قريب من الهدف اليومي (${fmt(d.target)} سعرة).`);
  else if (diff > 0) out.push(`المتناول أعلى من الهدف اليومي بنحو ${fmt(diff, -1)} سعرة.`);
  else out.push(`المتناول أقل من الهدف اليومي بنحو ${fmt(-diff, -1)} سعرة.`);

  const bal = d.intake - d.expenditure;
  const balTxt = bal < 0 ? `عجز تقديري ≈ ${fmt(-bal, -1)} سعرة` : `فائض تقديري ≈ ${fmt(bal, -1)} سعرة`;
  if (d.goal === 'loss') out.push(bal < 0 ? `${balTxt}، وهو متسق مع هدف خسارة الدهون.` : `${balTxt}؛ هذا اليوم لا يتسق مع هدف خسارة الدهون، لكن العبرة بالمتوسط على عدة أيام.`);
  else if (d.goal === 'gain') out.push(bal > 0 ? `${balTxt}، وهو متسق مع هدف بناء العضلات.` : `${balTxt}؛ قد لا يكفي لدعم الزيادة إن تكرر على مدى الأسبوع.`);
  else out.push(Math.abs(bal) < 250 ? `${balTxt}، أي قريب من التوازن المناسب للمحافظة على الوزن.` : `${balTxt} مقارنةً بهدف المحافظة على الوزن.`);
  out.push('يوم واحد لا يكفي للحكم؛ تقديرات الإنفاق تحمل هامش خطأ كبيرًا، والاتجاه على مدى 1–2 أسبوع أكثر دلالة.');
  return out;
}

export interface WeekInput { goal: Goal; days: { intake: number; target: number; expenditure: number; logged: boolean }[]; weightChangePerWeek: number | null }

export function interpretWeek(w: WeekInput): string[] {
  const logged = w.days.filter((d) => d.logged);
  if (logged.length < 3) return ['سجِّل وجباتك لثلاثة أيام على الأقل خلال آخر 7 أيام للحصول على قراءة أسبوعية.'];
  const avgIntake = logged.reduce((s, d) => s + d.intake, 0) / logged.length;
  const avgTarget = logged.reduce((s, d) => s + d.target, 0) / logged.length;
  const avgBal = logged.reduce((s, d) => s + (d.intake - d.expenditure), 0) / logged.length;
  const expected = (avgBal * 7) / KCAL_PER_KG_FAT_TISSUE;
  const out = [`متوسط المتناول في ${logged.length} أيام مسجلة: ${fmt(avgIntake, -1)} سعرة مقابل هدف متوسط ${fmt(avgTarget, -1)} سعرة.`];
  out.push(`المتوسط اليومي ${avgBal < 0 ? 'للعجز' : 'للفائض'} التقديري ≈ ${fmt(Math.abs(avgBal), -1)} سعرة، ما يعادل نظريًا ${expected < 0 ? 'نزولًا' : 'زيادة'} بنحو ${fmt(Math.abs(expected), 2)} كغ أسبوعيًا.`);
  if (w.weightChangePerWeek != null) {
    out.push(`اتجاه الوزن الفعلي (متوسط متحرك): ${w.weightChangePerWeek < 0 ? 'نزول' : 'زيادة'} بنحو ${fmt(Math.abs(w.weightChangePerWeek), 2)} كغ أسبوعيًا.`);
    if (Math.abs(w.weightChangePerWeek - expected) > 0.35) out.push('الفرق بين التغير المتوقع والفعلي كبير نسبيًا؛ قد يعود ذلك لتقدير الإنفاق، أو دقة تسجيل الطعام، أو تقلبات الماء. إن استمر الفرق 2–3 أسابيع، عدِّل الهدف تدريجيًا (100–150 سعرة).');
  }
  if (w.goal === 'loss' && avgBal >= 0) out.push('المتوسط الأسبوعي لا يُظهر عجزًا حراريًا؛ هذا لا يتسق مع هدف خسارة الدهون إذا استمر.');
  if (w.goal === 'gain' && avgBal <= 0) out.push('المتوسط الأسبوعي لا يُظهر فائضًا حراريًا؛ قد يحدّ ذلك من زيادة الكتلة العضلية.');
  return out;
}
