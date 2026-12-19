import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, CircleDashed, LifeBuoy } from 'lucide-react';
import { Card, PageHeader, Note } from '../components/ui';
import { GETTING_STARTED, HELP } from '../lib/help';
import { useAppModel } from '../lib/model';
import { useCollection } from '../lib/db';
import { useAuthState } from './Admin';
import { visitedPages } from '../components/Layout';

const ORDER = ['/', '/profile', '/targets', '/workouts', '/food', '/products', '/scanner', '/calculator', '/energy', '/progress', '/settings', '/admin'];

export function useGettingStartedProgress() {
  const model = useAppModel();
  const foods = useCollection('foods');
  return [
    !!model.hasProfile,
    model.measurements.length > 0,
    visitedPages().includes('/targets'),
    model.plan.length > 0,
    (foods?.length ?? 0) > 0,
  ];
}

export function GettingStarted({ compact }: { compact?: boolean }) {
  const done = useGettingStartedProgress();
  const count = done.filter(Boolean).length;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="font-semibold">أنجزت {count} من {GETTING_STARTED.length} خطوات</span>
        <div className="h-2 w-32 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full bg-brand-500" style={{ width: `${(count / GETTING_STARTED.length) * 100}%` }} /></div>
      </div>
      <ol className="space-y-2">
        {GETTING_STARTED.map((s, i) => (
          <li key={s.title}>
            <Link to={s.to} className="flex items-start gap-3 rounded-xl p-2 hover:bg-slate-50 dark:hover:bg-slate-800/60">
              {done[i] ? <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-500" /> : <CircleDashed size={20} className="mt-0.5 shrink-0 text-slate-400" />}
              <div className="flex-1">
                <div className={`font-semibold ${done[i] ? 'text-slate-400 line-through' : ''}`}>{i + 1}. {s.title}</div>
                {!compact && <div className="text-xs muted">{s.text}</div>}
              </div>
              <ArrowLeft size={16} className="mt-1 shrink-0 muted" />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function HelpPage() {
  const auth = useAuthState();
  const pages = ORDER.filter((r) => r !== '/admin' || auth?.isAdmin);
  return (
    <div className="space-y-5">
      <PageHeader title="دليل الاستخدام" subtitle="كل ما تحتاجه لاستخدام الموقع، خطوة بخطوة." />

      <Card title="ابدأ من هنا" icon={<LifeBuoy size={18} />}>
        <p className="mb-3 text-sm muted">اتبع هذه الخطوات بالترتيب في أول استخدام. بعدها يكفيك يوميًا: اختيار تمرين اليوم، وتسجيل وجباتك، وتحديث وزنك من وقت لآخر.</p>
        <GettingStarted />
      </Card>

      <Card title="روتينك اليومي">
        <ol className="list-decimal space-y-1.5 ps-5 text-sm">
          <li>افتح <b>لوحة التحكم</b> واختر <b>تمرين اليوم</b> (اليوم الأول، الثاني… أو راحة).</li>
          <li>سجّل كل وجبة في <b>سجل الوجبات</b> بعد أكلها، وتابع المتبقي من السعرات والبروتين.</li>
          <li>بعد التمرين سجّله في <b>التمارين ← سجل التمارين</b>.</li>
          <li>مرة أو مرتين أسبوعيًا، صباحًا قبل الأكل: <b>الملف الشخصي ← تحديث القياسات</b>.</li>
          <li>كل أسبوعين، راجع <b>التقدم والتقارير</b> لترى الاتجاه.</li>
        </ol>
      </Card>

      <Card title="شرح الصفحات">
        <p className="mb-3 text-sm muted">في أعلى كل صفحة زر <b>«كيف أستخدم هذه الصفحة؟»</b> يعرض الشرح نفسه.</p>
        <div className="space-y-2">
          {pages.map((r) => {
            const h = HELP[r];
            return (
              <details key={r} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <summary className="cursor-pointer font-bold">{h.title}</summary>
                <p className="mt-2 text-sm">{h.purpose}</p>
                <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm">{h.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                {h.tips && <ul className="mt-2 list-disc space-y-1 ps-5 text-xs muted">{h.tips.map((s) => <li key={s}>{s}</li>)}</ul>}
                <Link to={r} className="btn-ghost btn-sm mt-2">اذهب إلى الصفحة <ArrowLeft size={14} /></Link>
              </details>
            );
          })}
        </div>
      </Card>

      <Card title="أسئلة شائعة">
        <dl className="space-y-3 text-sm">
          {[
            ['هل يرى غيري بياناتي؟', 'لا. كل حساب يرى بياناته فقط.'],
            ['كيف أفتح حسابي على جهاز آخر؟', 'افتح الموقع وسجّل الدخول بالبريد وكلمة المرور نفسيهما؛ تظهر بياناتك تلقائيًا.'],
            ['لماذا تغيّرت سعراتي المستهدفة؟', 'لأنها تتبع آخر وزن سجلته، وتمرين اليوم الذي اخترته. يمكنك أيضًا تحديدها بنفسك من «الاحتياجات اليومية».'],
            ['لا أجد طعامًا معينًا', 'ابحث بكلمة أقصر، أو أضفه من «قاعدة بيانات المنتجات ← منتج جديد»، أو امسح ملصقه، أو استخدم «إضافة سريعة».'],
            ['عدّلت صنفًا من قاعدة الموقع، هل تغيّر للجميع؟', 'لا، تعديلك يُحفظ لك وحدك. اضغط «استعادة الأصل» للعودة إلى النسخة الأصلية.'],
            ['نسيت كلمة المرور', 'اضغط «نسيت كلمة المرور؟» في شاشة الدخول، وافتح الرابط من الجهاز نفسه.'],
          ].map(([q, a]) => <div key={q}><dt className="font-semibold">{q}</dt><dd className="muted">{a}</dd></div>)}
        </dl>
      </Card>
      <Note>جميع الأرقام تقديرات مبنية على معادلات علمية، وليست استشارة طبية.</Note>
    </div>
  );
}
