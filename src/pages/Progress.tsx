import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { ResponsiveContainer, ComposedChart, LineChart, Line, Bar, BarChart, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine, Cell } from 'recharts';
import { Card, PageHeader, Tabs, Empty, Note, Progress as Bar2 } from '../components/ui';
import { useAppModel } from '../lib/model';
import { useDailySeries, type DayRow } from '../lib/series';
import { linearTrend, sumNutrients } from '../lib/calc';
import { useRange } from '../lib/db';
import { TAPE_FIELDS } from '../lib/types';
import { addDays, daysBetween, fmt, fmtShort, fmtSigned, todayISO, weekStart, parseISO } from '../lib/format';

type RangeKey = '7' | '30' | '90' | '365' | 'custom';
type Gran = 'day' | 'week' | 'month';

const monthFmt = new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', { month: 'short', year: '2-digit' });

interface Point { tape: Record<string, number | null>; key: string; label: string; weight: number | null; weightMA: number | null; trend: number | null; bodyFat: number | null; fatMass: number | null; kcal: number | null; target: number | null; protein: number | null; carbs: number | null; fat: number | null; balance: number | null; workouts: number; trainingPlanned: number; restDays: number; logged: number }

const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

function aggregate(rows: DayRow[], gran: Gran, from: string): Point[] {
  const keyOf = (d: string) => (gran === 'day' ? d : gran === 'week' ? weekStart(d) : d.slice(0, 7));
  const groups = new Map<string, DayRow[]>();
  rows.forEach((r) => { const k = keyOf(r.date); groups.set(k, [...(groups.get(k) || []), r]); });
  const wPts = rows.filter((r) => r.weight != null).map((r) => ({ x: daysBetween(from, r.date), y: r.weight as number }));
  const tr = linearTrend(wPts);
  return [...groups.entries()].map(([k, rs]) => {
    const logged = rs.filter((r) => r.logged);
    const mid = rs[Math.floor(rs.length / 2)].date;
    return {
      tape: Object.fromEntries(TAPE_FIELDS.map((t) => [t.key, avg(rs.map((r) => r.tape[t.key] ?? null))])),
      key: k,
      label: gran === 'month' ? monthFmt.format(parseISO(k + '-01')) : fmtShort(k),
      weight: avg(rs.map((r) => r.weight)),
      weightMA: gran === 'day' ? rs[0].weightMA : null,
      trend: tr && wPts.length >= 3 ? tr.intercept + tr.slope * daysBetween(from, mid) : null,
      bodyFat: avg(rs.map((r) => r.bodyFat)),
      fatMass: avg(rs.map((r) => r.fatMass)),
      kcal: avg(logged.map((r) => r.kcal)),
      target: avg(rs.map((r) => r.target || null)),
      protein: avg(logged.map((r) => r.protein)),
      carbs: avg(logged.map((r) => r.carbs)),
      fat: avg(logged.map((r) => r.fat)),
      balance: avg(logged.map((r) => r.balance)),
      workouts: rs.reduce((s, r) => s + (r.workouts > 0 ? 1 : 0), 0),
      trainingPlanned: rs.filter((r) => r.plannedTraining).length,
      restDays: rs.filter((r) => !r.plannedTraining).length,
      logged: logged.length,
    };
  });
}

const tooltipStyle = { direction: 'rtl' as const, borderRadius: 12, border: '1px solid #e2e8f0', fontFamily: 'Cairo', fontSize: 12 };
const axisTick = { fontSize: 11, fill: '#64748b' };
const numFmt = (v: any) => (typeof v === 'number' ? fmt(v, Math.abs(v) < 100 ? 1 : 0) : v);

function ChartBox({ children, h = 260 }: { children: React.ReactElement; h?: number }) {
  return <div style={{ width: '100%', height: h }} dir="ltr"><ResponsiveContainer>{children}</ResponsiveContainer></div>;
}

export default function ProgressPage() {
  const model = useAppModel();
  const [range, setRange] = useState<RangeKey>('30');
  const [gran, setGran] = useState<Gran>('day');
  const today = todayISO();
  const [cFrom, setCFrom] = useState(addDays(today, -60));
  const [cTo, setCTo] = useState(today);
  const from = range === 'custom' ? cFrom : addDays(today, -(Number(range) - 1));
  const to = range === 'custom' ? cTo : today;
  const rows = useDailySeries(model, from, to);
  const points = useMemo(() => (rows ? aggregate(rows, gran, from) : []), [rows, gran, from]);

  // Weekly comparison: current week vs previous 5
  const wFrom = addDays(weekStart(today), -35);
  const wRows = useDailySeries(model, wFrom, today);
  const weeks = useMemo(() => (wRows ? aggregate(wRows, 'week', wFrom).reverse() : []), [wRows, wFrom]);
  const foodsInRange = useRange('foods', from, to);

  if (!model.latest) return <div><PageHeader title="التقدم والتقارير" /><Empty>أضف قياسات الوزن من <Link to="/profile" className="font-bold text-brand-600 underline">الملف الشخصي</Link> لعرض التقدم.</Empty></div>;

  const first = model.measurements.find((m) => m.bodyFat != null);
  const currentBf = model.comp?.bodyFat ?? null;
  const tgtBf = model.profile.targetBodyFat;
  const bfProgress = first?.bodyFat != null && currentBf != null && first.bodyFat !== tgtBf ? ((first.bodyFat - currentBf) / (first.bodyFat - tgtBf)) * 100 : null;
  const loggedDays = rows?.filter((r) => r.logged) ?? [];
  const totals = sumNutrients((foodsInRange || []).map((f) => f.nutrients));
  const nDays = loggedDays.length || 1;
  const xProps = { dataKey: 'label', reversed: true, tick: axisTick, interval: 'preserveStartEnd' as const, minTickGap: 16 };
  const yProps = { orientation: 'right' as const, tick: axisTick, width: 44 };

  return (
    <div className="space-y-5">
      <PageHeader title="التقدم والتقارير" subtitle="الرسوم مبنية على بياناتك المسجلة فعليًا فقط." actions={<button className="btn-secondary no-print" onClick={() => window.print()}><Printer size={16} />طباعة التقرير</button>} />

      <div className="no-print flex flex-wrap items-center gap-3">
        <Tabs value={range} onChange={setRange} tabs={[{ value: '7', label: '7 أيام' }, { value: '30', label: '30 يومًا' }, { value: '90', label: '3 أشهر' }, { value: '365', label: 'سنة' }, { value: 'custom', label: 'مخصص' }]} />
        <Tabs value={gran} onChange={setGran} tabs={[{ value: 'day', label: 'يومي' }, { value: 'week', label: 'أسبوعي' }, { value: 'month', label: 'شهري' }]} />
        {range === 'custom' && <div className="mb-4 flex items-center gap-2 text-sm"><input type="date" className="input w-auto" value={cFrom} onChange={(e) => setCFrom(e.target.value)} />إلى<input type="date" className="input w-auto" value={cTo} onChange={(e) => setCTo(e.target.value)} /></div>}
      </div>

      {bfProgress != null && (
        <Card title="التقدم نحو نسبة الدهون المستهدفة">
          <Bar2 label={`من ${fmt(first!.bodyFat, 1)}% إلى ${fmt(tgtBf, 1)}% (الحالية ${fmt(currentBf, 1)}%)`} value={Math.max(0, bfProgress)} target={100} unit="%" />
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="الوزن (كغ)">
          {!points.some((p) => p.weight != null) ? <Empty>لا توجد قياسات وزن في هذه الفترة.</Empty> : (
            <ChartBox>
              <ComposedChart data={points} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis {...xProps} />
                <YAxis {...yProps} domain={['auto', 'auto']} />
                <Tooltip contentStyle={tooltipStyle} formatter={numFmt} />
                <Legend wrapperStyle={{ fontSize: 12, direction: 'rtl' }} />
                <Line type="monotone" dataKey="weight" name="الوزن" stroke="#2f8a73" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                {gran === 'day' && <Line type="monotone" dataKey="weightMA" name="المتوسط المتحرك (7 أيام)" stroke="#0ea5e9" strokeWidth={2} dot={false} connectNulls />}
                <Line type="linear" dataKey="trend" name="خط الاتجاه" stroke="#94a3b8" strokeDasharray="6 4" dot={false} />
                {model.comp?.targetWeight && <ReferenceLine y={model.comp.targetWeight} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'الهدف التقديري', fontSize: 11, fill: '#f59e0b', position: 'insideTopLeft' }} />}
              </ComposedChart>
            </ChartBox>
          )}
        </Card>

        <Card title="نسبة الدهون والكتلة الدهنية">
          {!points.some((p) => p.bodyFat != null) ? <Empty>لا توجد قياسات لنسبة الدهون في هذه الفترة.</Empty> : (
            <ChartBox>
              <LineChart data={points} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis {...xProps} />
                <YAxis {...yProps} yAxisId="bf" domain={['auto', 'auto']} />
                <YAxis yAxisId="fm" orientation="left" tick={axisTick} width={40} domain={['auto', 'auto']} />
                <Tooltip contentStyle={tooltipStyle} formatter={numFmt} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line yAxisId="bf" dataKey="bodyFat" name="نسبة الدهون (%)" stroke="#e11d48" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                <Line yAxisId="fm" dataKey="fatMass" name="الكتلة الدهنية (كغ)" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                <ReferenceLine yAxisId="bf" y={tgtBf} stroke="#f59e0b" strokeDasharray="4 4" />
              </LineChart>
            </ChartBox>
          )}
        </Card>

        {points.some((p) => TAPE_FIELDS.some((t) => p.tape[t.key] != null)) && (
          <Card title="محيطات الجسم (سم)">
            <ChartBox>
              <LineChart data={points.map((p) => ({ ...p, ...p.tape }))} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis {...xProps} />
                <YAxis {...yProps} domain={['auto', 'auto']} />
                <Tooltip contentStyle={tooltipStyle} formatter={numFmt} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {TAPE_FIELDS.filter((t) => points.some((p) => p.tape[t.key] != null)).map((t, i) => (
                  <Line key={t.key} dataKey={t.key} name={t.label} stroke={['#f59e0b', '#8b5cf6', '#0ea5e9', '#e11d48', '#10b981', '#64748b'][i % 6]} strokeWidth={2} dot={{ r: 3 }} connectNulls />
                ))}
              </LineChart>
            </ChartBox>
          </Card>
        )}

        <Card title="السعرات المستهلكة مقابل الهدف">
          {!loggedDays.length ? <Empty>لا توجد وجبات مسجلة في هذه الفترة.</Empty> : (
            <ChartBox>
              <ComposedChart data={points} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis {...xProps} />
                <YAxis {...yProps} />
                <Tooltip contentStyle={tooltipStyle} formatter={numFmt} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="kcal" name="المستهلك" fill="#48a68d" radius={[4, 4, 0, 0]} />
                <Line type="stepAfter" dataKey="target" name="المستهدف" stroke="#f59e0b" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ChartBox>
          )}
        </Card>

        <Card title="المغذيات الكبرى (غ)">
          {!loggedDays.length ? <Empty>لا توجد وجبات مسجلة في هذه الفترة.</Empty> : (
            <ChartBox>
              <LineChart data={points} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis {...xProps} />
                <YAxis {...yProps} />
                <Tooltip contentStyle={tooltipStyle} formatter={numFmt} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line dataKey="protein" name="البروتين" stroke="#0ea5e9" strokeWidth={2} dot={{ r: 2 }} connectNulls />
                <Line dataKey="carbs" name="الكربوهيدرات" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 2 }} connectNulls />
                <Line dataKey="fat" name="الدهون" stroke="#f43f5e" strokeWidth={2} dot={{ r: 2 }} connectNulls />
              </LineChart>
            </ChartBox>
          )}
        </Card>

        <Card title="العجز أو الفائض الحراري التقديري">
          {!loggedDays.length ? <Empty>لا توجد بيانات.</Empty> : (
            <ChartBox>
              <BarChart data={points} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis {...xProps} />
                <YAxis {...yProps} domain={[(min: number) => Math.min(0, Math.floor(min / 100) * 100), (max: number) => Math.max(0, Math.ceil(max / 100) * 100)]} />
                <Tooltip contentStyle={tooltipStyle} formatter={numFmt} />
                <ReferenceLine y={0} stroke="#94a3b8" />
                <Bar dataKey="balance" name="الفرق (المتناول − الإنفاق)" radius={[4, 4, 0, 0]}>
                  {points.map((p) => <Cell key={p.key} fill={(p.balance ?? 0) < 0 ? '#10b981' : '#f59e0b'} />)}
                </Bar>
              </BarChart>
            </ChartBox>
          )}
        </Card>

        <Card title="التمارين: أيام التدريب وأيام الراحة">
          <ChartBox>
            <BarChart data={gran === 'day' ? aggregate(rows || [], 'week', from) : points} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis {...xProps} />
              <YAxis {...yProps} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="workouts" name="أيام تدريب منجزة" fill="#2f8a73" radius={[4, 4, 0, 0]} />
              <Bar dataKey="trainingPlanned" name="أيام تدريب مخططة" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
              <Bar dataKey="restDays" name="أيام راحة مخططة" fill="#94a3b8" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartBox>
        </Card>
      </div>

      <Card title="مقارنة الأسبوع الحالي بالأسابيع السابقة">
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>الأسبوع (يبدأ السبت)</th><th>متوسط الوزن</th><th>التغير</th><th>متوسط السعرات</th><th>متوسط البروتين</th><th>متوسط العجز/الفائض</th><th>أيام التدريب</th><th>أيام مسجلة</th></tr></thead>
            <tbody>{weeks.map((w, i) => {
              const prev = weeks[i + 1];
              const ch = w.weight != null && prev?.weight != null ? w.weight - prev.weight : null;
              return (
                <tr key={w.key} className={i === 0 ? 'bg-brand-50/50 dark:bg-brand-900/10' : ''}>
                  <td className="whitespace-nowrap">{w.label}{i === 0 ? ' (الحالي)' : ''}</td>
                  <td className="ltr-num">{fmt(w.weight, 1)}</td>
                  <td className={`ltr-num ${ch == null ? '' : ch < 0 ? 'text-emerald-600' : 'text-amber-600'}`}>{ch == null ? '—' : fmtSigned(ch, 2)}</td>
                  <td className="ltr-num">{fmt(w.kcal, -1)}</td>
                  <td className="ltr-num">{fmt(w.protein)}</td>
                  <td className="ltr-num">{w.balance == null ? '—' : fmtSigned(Math.round(w.balance / 10) * 10)}</td>
                  <td className="ltr-num">{w.workouts}</td>
                  <td className="ltr-num">{w.logged}/7</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </Card>

      <Card title="تقرير التغذية للفترة المختارة">
        {!loggedDays.length ? <Empty>لا توجد وجبات مسجلة.</Empty> : (
          <>
            <div className="mb-2 text-xs muted">متوسطات يومية محسوبة على <span className="ltr-num">{loggedDays.length}</span> يومًا مسجلًا من أصل <span className="ltr-num">{rows?.length}</span>.</div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              {[['السعرات', totals.kcal / nDays, 'سعرة', 0], ['البروتين', totals.protein / nDays, 'غ', 0], ['الكربوهيدرات', totals.carbs / nDays, 'غ', 0], ['الدهون', totals.fat / nDays, 'غ', 0], ['الدهون المشبعة', totals.satFat / nDays, 'غ', 1], ['الألياف', totals.fiber / nDays, 'غ', 1], ['السكريات', totals.sugar / nDays, 'غ', 1], ['الصوديوم', totals.sodium / nDays, 'ملغ', 0]].map(([l, v, u, d]) => (
                <div key={l as string} className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/50"><div className="text-xs muted">{l}</div><div className="font-bold"><span className="ltr-num">{fmt(v as number, d as number)}</span> {u}</div></div>
              ))}
            </div>
            <p className="mt-2 text-xs muted">المغذيات الثانوية (المشبعة، الألياف، السكريات، الصوديوم) أقل من الواقع غالبًا لأن بعض الأصناف لا تتضمنها.</p>
          </>
        )}
      </Card>
      <Note>يتقلب وزن الجسم يوميًا بمقدار 0.5–2 كغ بسبب الماء والملح والكربوهيدرات ومحتوى الأمعاء، وتتفاوت قراءات نسبة الدهون من جهاز لآخر. لذلك اعتمد على المتوسط المتحرك وخط الاتجاه عبر عدة أسابيع، لا على قراءة واحدة.</Note>
    </div>
  );
}
