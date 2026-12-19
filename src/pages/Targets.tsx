import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, Target } from 'lucide-react';
import { Card, Field, NumInput, Select, PageHeader, Stat, Note, Empty, toast } from '../components/ui';
import { putItem } from '../lib/db';
import { useAppModel } from '../lib/model';
import { ACTIVITY_LEVELS, LIFESTYLE_LEVELS, bodyComposition, computeTargets, energyModel, type MacroTargets } from '../lib/calc';
import { fmt, fmtSigned } from '../lib/format';
import { cycleDayLabel, type Profile } from '../lib/types';
import { GoalRateFields } from './Profile';

function MacroBlock({ title, t, maintenance }: { title: string; t: MacroTargets; maintenance: number }) {
  return (
    <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="font-bold">{title}</h3>
        <span className="text-xs muted">المحافظة ≈ <span className="ltr-num">{fmt(maintenance)}</span></span>
      </div>
      <div className="mb-3 text-3xl font-extrabold text-brand-700 dark:text-brand-300"><span className="ltr-num">{fmt(t.kcal)}</span> <span className="text-sm font-semibold muted">سعرة</span></div>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div><div className="text-xs muted">البروتين</div><div className="font-bold"><span className="ltr-num">{fmt(t.protein)}</span> غ</div></div>
        <div><div className="text-xs muted">الكربوهيدرات</div><div className="font-bold"><span className="ltr-num">{fmt(t.carbs)}</span> غ</div></div>
        <div><div className="text-xs muted">الدهون</div><div className="font-bold"><span className="ltr-num">{fmt(t.fat)}</span> غ</div></div>
        <div><div className="text-xs muted">الألياف (اختياري)</div><div className="font-bold">≥ <span className="ltr-num">{fmt(t.fiber)}</span> غ</div></div>
      </div>
    </div>
  );
}

export default function TargetsPage() {
  const model = useAppModel();
  const [draft, setDraft] = useState<Profile>(model.profile);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (!dirty) setDraft(model.profile); }, [model.profile, dirty]);
  const set = (p: Partial<Profile>) => { setDraft((d) => ({ ...d, ...p })); setDirty(true); };
  const save = async () => { await putItem('profile', draft); setDirty(false); toast('تم حفظ الإعدادات'); };

  if (!model.latest) {
    return (
      <div>
        <PageHeader title="الاحتياجات اليومية من السعرات والمغذيات الكبرى" />
        <Empty>أدخل بياناتك الأساسية وأول قياس للوزن في <Link className="font-bold text-brand-600 underline" to="/profile">الملف الشخصي</Link> أولًا.</Empty>
      </div>
    );
  }

  // Live preview using the unsaved draft
  const comp = bodyComposition(draft, { weightKg: model.latest.weightKg, bodyFat: model.latest.bodyFat ?? model.latestBf });
  const em = energyModel(draft, comp, model.plan);
  const t = computeTargets(draft, comp, em);
  const auto = computeTargets({ ...draft, manualTargetKcal: null, manualTargetTrainingKcal: null }, comp, em);
  const manual = draft.manualAdjustKcal != null;
  const manualKcal = draft.manualTargetKcal != null;
  const hasTrainingDays = em.trainingDaysPerWeek > 0 && em.trainingDaysPerWeek < em.cycleDays;

  return (
    <div className="space-y-5">
      <PageHeader title="الاحتياجات اليومية من السعرات والمغذيات الكبرى" subtitle="تُحدَّث النتائج فورًا أثناء تعديل الإعدادات، ولا تُعتمد إلا بعد الحفظ." actions={<button className="btn-primary" onClick={save} disabled={!dirty}><Save size={16} />حفظ الإعدادات</button>} />

      <Card title="السعرات المستهدفة" icon={<Target size={18} />}>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={manualKcal}
            onChange={(e) => set(e.target.checked ? { manualTargetKcal: auto.separateDays ? auto.rest.kcal : auto.avg.kcal, manualTargetTrainingKcal: auto.separateDays ? auto.training.kcal : null } : { manualTargetKcal: null, manualTargetTrainingKcal: null })} />
          تحديد السعرات المستهدفة بنفسي
        </label>
        {!manualKcal ? (
          <p className="mt-2 text-sm muted">تُحسب السعرات المستهدفة تلقائيًا من قياساتك وهدفك ونشاطك: <b className="ltr-num">{fmt(auto.avg.kcal)}</b> سعرة يوميًا في المتوسط. فعِّل الخيار أعلاه إن أردت رقمًا خاصًا بك، مثل رقم حدده لك مدرب أو أخصائي تغذية.</p>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={hasTrainingDays ? 'السعرات في يوم الراحة' : 'السعرات اليومية'} hint={`المقترح حسب الحساب: ${fmt(auto.separateDays ? auto.rest.kcal : auto.avg.kcal)} سعرة`}>
                <NumInput value={draft.manualTargetKcal} onChange={(v) => set({ manualTargetKcal: v })} suffix="سعرة" />
              </Field>
              {hasTrainingDays && (
                <Field label="السعرات في يوم التدريب (اختياري)" hint={`اتركه فارغًا ليكون مثل يوم الراحة. المقترح: ${fmt(auto.training.kcal)} سعرة`}>
                  <NumInput value={draft.manualTargetTrainingKcal} onChange={(v) => set({ manualTargetTrainingKcal: v })} suffix="سعرة" />
                </Field>
              )}
            </div>
            <p className="text-xs muted">يُعاد حساب البروتين والدهون والكربوهيدرات تلقائيًا من السعرات التي تحددها. ألغِ تحديد الخيار للعودة إلى الحساب التلقائي.</p>
          </div>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title="إعدادات الحساب" className="lg:col-span-2">
          <div className="space-y-3">
            <GoalRateFields draft={draft} set={set} />
            {!manualKcal && <Field label="تعديل العجز أو الفائض يدويًا">
              <div className="flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={manual} onChange={(e) => set({ manualAdjustKcal: e.target.checked ? Math.round(t.dailyAdjust) : null })} />
                <span className="text-sm">تحديد المقدار يدويًا بدل حسابه من المعدل</span>
              </div>
            </Field>}
            {manual && !manualKcal && (
              <Field label="المقدار اليومي (سالب = عجز، موجب = فائض)"><NumInput value={draft.manualAdjustKcal} onChange={(v) => set({ manualAdjustKcal: v ?? 0 })} suffix="سعرة" /></Field>
            )}
            <Field label="طريقة تقدير معدل الأيض الأساسي (BMR)" hint={comp.ffmFromBodyFat ? undefined : 'معادلة كاتش–مكاردل تتطلب إدخال نسبة الدهون.'}>
              <Select value={draft.bmrMethod} onChange={(v) => set({ bmrMethod: v })} options={[
                { value: 'mifflin', label: 'ميفلين–سانت جيور (الافتراضية)' },
                { value: 'katch', label: 'كاتش–مكاردل (تعتمد على الكتلة الخالية من الدهون)' },
                { value: 'average', label: 'متوسط المعادلتين' },
              ]} />
            </Field>
            <Field label="طريقة حساب إجمالي الإنفاق اليومي للطاقة (TDEE)">
              <Select value={draft.tdeeMethod} onChange={(v) => set({ tdeeMethod: v })} options={[
                { value: 'factor', label: 'معامل نشاط واحد يشمل التمارين' },
                { value: 'split', label: 'نشاط الحياة اليومية + جدول التمارين (أهداف منفصلة لأيام التدريب والراحة)' },
              ]} />
            </Field>
            {draft.tdeeMethod === 'factor' ? (
              <Field label="مستوى النشاط"><Select value={draft.activityFactor} onChange={(v) => set({ activityFactor: v })} options={ACTIVITY_LEVELS} /></Field>
            ) : (
              <>
                <Field label="نشاط الحياة اليومية (دون التمارين)"><Select value={draft.lifestyleFactor} onChange={(v) => set({ lifestyleFactor: v })} options={LIFESTYLE_LEVELS} /></Field>
                <Field label="شدة تمارين المقاومة (MET)" hint="3.5 خفيفة، 5 متوسطة، 6 عالية. تُستخدم لتقدير سعرات الجلسة إن لم تُحدِّدها في الجدول. تختلف هذه السعرات كثيرًا بين الأشخاص.">
                  <NumInput value={draft.resistanceMet} onChange={(v) => set({ resistanceMet: v ?? 5 })} suffix="MET" />
                </Field>
              </>
            )}
            <Field label="البروتين لكل كغ من الكتلة الخالية من الدهون" hint="النطاق الشائع: 1.8–2.7 غ/كغ من الكتلة الخالية من الدهون، والأعلى عند العجز الحراري.">
              <NumInput value={draft.proteinPerKgFfm} onChange={(v) => set({ proteinPerKgFfm: v ?? 2.2 })} suffix="غ/كغ" />
            </Field>
            <Field label="نسبة الدهون من السعرات" hint="بحد أدنى 0.6 غ لكل كغ من وزن الجسم؛ الباقي يُخصَّص للكربوهيدرات.">
              <NumInput value={draft.fatPercent} onChange={(v) => set({ fatPercent: v ?? 25 })} suffix="%" />
            </Field>
            <Field label="هدف شرب الماء اليومي"><NumInput value={draft.waterTargetMl} onChange={(v) => set({ waterTargetMl: v ?? 2500 })} suffix="مل" /></Field>
          </div>
        </Card>

        <div className="space-y-5 lg:col-span-3">
          <Card title="الطاقة">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <Stat label="معدل الأيض الأساسي (BMR)" value={fmt(em.bmr, 0)} unit="سعرة" hint={em.bmrUsed} />
              <Stat label="ميفلين–سانت جيور" value={fmt(em.bmrMifflin)} unit="سعرة" />
              <Stat label="كاتش–مكاردل" value={em.bmrKatch != null ? fmt(em.bmrKatch) : '—'} unit="سعرة" hint={em.bmrKatch == null ? 'تتطلب نسبة الدهون' : undefined} />
              <Stat label="إجمالي الإنفاق اليومي للطاقة (متوسط أسبوعي)" value={fmt(t.maintenance.avg)} unit="سعرة" hint={`± 10% تقريبًا (${fmt(t.maintenance.avg * 0.9, -1)}–${fmt(t.maintenance.avg * 1.1)})`} />
              <Stat label="سعرات المحافظة التقديرية" value={fmt(t.maintenance.avg)} unit="سعرة" />
              <Stat label={t.dailyAdjust < 0 ? 'العجز الحراري اليومي' : t.dailyAdjust > 0 ? 'الفائض الحراري اليومي' : 'العجز/الفائض'} value={fmtSigned(Math.round(t.dailyAdjust / 10) * 10)} unit="سعرة" tone={t.dailyAdjust < 0 ? 'good' : undefined} />
            </div>
          </Card>

          {t.separateDays ? (
            <div className="grid gap-4 md:grid-cols-2">
              <MacroBlock title="يوم التدريب" t={t.training} maintenance={t.maintenance.training} />
              <MacroBlock title="يوم الراحة" t={t.rest} maintenance={t.maintenance.rest} />
              <div className="md:col-span-2"><MacroBlock title="المتوسط الأسبوعي" t={t.avg} maintenance={t.maintenance.avg} /></div>
            </div>
          ) : (
            <MacroBlock title="الهدف اليومي" t={t.avg} maintenance={t.maintenance.avg} />
          )}

          {draft.tdeeMethod === 'split' && (
            <Card title="الإنفاق المخطط حسب أيام دورة التمارين">
              {!model.plan.length ? <Empty>لم تُنشئ جدول تمارين بعد. <Link to="/workouts" className="font-bold text-brand-600 underline">أنشئ الجدول</Link> لاحتساب أيام التدريب.</Empty> : (
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>اليوم</th><th>النوع</th><th>سعرات التمرين المخططة (صافية)</th><th>الإنفاق التقديري</th></tr></thead>
                    <tbody>{em.perDay.map((d) => (
                      <tr key={d.dayOfWeek}><td>{cycleDayLabel(d.dayOfWeek)}</td><td>{d.isTraining ? <span className="chip !bg-brand-50 !text-brand-700">تدريب</span> : <span className="chip">راحة</span>}</td><td className="ltr-num">{fmt(d.exerciseKcal, -1)}</td><td className="ltr-num font-semibold">{fmt(Math.round(d.tdee / 10) * 10)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {t.warnings.map((w) => <Note key={w} tone="warn">{w}</Note>)}
          <Note>
            جميع الأرقام <strong>تقديرات</strong> مقرَّبة عمدًا (السعرات لأقرب 10، والغرامات لأقرب 5). تحمل معادلات الأيض خطأً فرديًا يقارب ±10%، لذلك تعامل مع الأهداف كنقطة بداية، ثم عدِّلها بعد 2–3 أسابيع حسب اتجاه متوسط الوزن الفعلي.
            معادلة ميفلين–سانت جيور لا تأخذ تكوين الجسم في الحسبان، بينما تعتمد كاتش–مكاردل على الكتلة الخالية من الدهون، فتكون دقتها رهينة بدقة قياس نسبة الدهون.
            يُفترض أن 1 كغ من نسيج الجسم يعادل نحو 7700 سعرة، وهو تقريب لا ينطبق بدقة على كل شخص.
          </Note>
        </div>
      </div>
    </div>
  );
}
