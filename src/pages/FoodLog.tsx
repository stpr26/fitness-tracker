import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, ChevronLeft, Plus, Pencil, Copy, Trash2, BookmarkPlus, Droplets, CopyPlus, StickyNote } from 'lucide-react';
import { Card, PageHeader, Progress, Modal, Field, NumInput, Select, Note, toast } from '../components/ui';
import { AddFoodModal, NutrientLine } from '../components/FoodPicker';
import { putItem, putMany, removeItem, uid, useItem, useRange } from '../lib/db';
import { useProducts } from '../lib/catalog';
import { scaleNutrients, sumNutrients, targetForDate } from '../lib/calc';
import { DayChoicePicker, useDayChoice } from '../components/DayChoicePicker';
import { addDays, fmt, fmtDate, todayISO } from '../lib/format';
import { useAppModel } from '../lib/model';
import { MEALS, type FoodEntry, type MealType } from '../lib/types';

export function useSelectedDate() {
  const [date, setDate] = useState(() => sessionStorage.getItem('selectedDate') || todayISO());
  useEffect(() => { sessionStorage.setItem('selectedDate', date); }, [date]);
  return [date, setDate] as const;
}

export function DateBar({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const isToday = date === todayISO();
  return (
    <div className="flex items-center gap-1">
      <button className="btn-secondary !p-2" onClick={() => setDate(addDays(date, -1))} aria-label="اليوم السابق"><ChevronRight size={18} /></button>
      <input type="date" className="input w-auto" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      <button className="btn-secondary !p-2" onClick={() => setDate(addDays(date, 1))} aria-label="اليوم التالي"><ChevronLeft size={18} /></button>
      {!isToday && <button className="btn-ghost btn-sm" onClick={() => setDate(todayISO())}>اليوم</button>}
    </div>
  );
}

export default function FoodLog() {
  const [date, setDate] = useSelectedDate();
  const model = useAppModel();
  const entries = useRange('foods', date, date);
  const [adding, setAdding] = useState<MealType | null>(null);
  const [editing, setEditing] = useState<FoodEntry | null>(null);

  const totals = useMemo(() => sumNutrients((entries || []).map((e) => e.nutrients)), [entries]);
  const dayChoice = useDayChoice(date);
  const target = model.targets && model.em ? targetForDate(model.targets, model.em, date, dayChoice) : null;

  const duplicate = async (e: FoodEntry) => { await putItem('foods', { ...e, id: uid(), createdAt: Date.now() }); toast('تم تكرار الإدخال'); };
  const copyToToday = async (e: FoodEntry) => { await putItem('foods', { ...e, id: uid(), date: todayISO(), createdAt: Date.now() }); toast('نُسخ إلى اليوم'); };
  const copyYesterday = async () => {
    const prev = addDays(date, -1);
    const { getAll } = await import('../lib/db');
    const all = (await getAll('foods')).filter((f) => f.date === prev);
    if (!all.length) return toast('لا توجد إدخالات في اليوم السابق');
    await putMany('foods', all.map((f) => ({ ...f, id: uid(), date, createdAt: Date.now() })));
    toast(`نُسخ ${all.length} إدخالًا من اليوم السابق`);
  };
  const saveTemplate = async (meal: MealType, items: FoodEntry[]) => {
    const name = prompt('اسم الوجبة الجاهزة:', `${MEALS.find((m) => m.key === meal)?.label} المعتاد`);
    if (!name) return;
    await putItem('templates', { id: uid(), name, items: items.map(({ id: _i, date: _d, createdAt: _c, ...rest }) => rest) });
    toast('تم حفظ الوجبة الجاهزة');
  };

  return (
    <div className="space-y-5">
      <PageHeader title="سجل الوجبات" subtitle={fmtDate(date)} actions={<DateBar date={date} setDate={setDate} />} />

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="ملخص اليوم" className="lg:col-span-1">
          {target ? (
            <div className="space-y-4">
              <DayChoicePicker date={date} model={model} compact />
              <div className="text-xs muted">الهدف حسب {target.isTraining && model.targets?.separateDays ? 'يوم تدريب' : model.targets?.separateDays ? 'يوم راحة' : 'الهدف اليومي'}{model.targets?.manual ? ' (سعرات حددتها بنفسك)' : ''}</div>
              <Progress label="السعرات الحرارية" value={totals.kcal} target={target.kcal} unit="سعرة" />
              <Progress label="البروتين" value={totals.protein} target={target.protein} color="bg-sky-500" />
              <Progress label="الكربوهيدرات" value={totals.carbs} target={target.carbs} color="bg-violet-500" />
              <Progress label="الدهون" value={totals.fat} target={target.fat} color="bg-rose-400" />
            </div>
          ) : <Note>أكمل الملف الشخصي وأضف قياسًا للوزن لعرض الأهداف. المجاميع: <span className="ltr-num">{fmt(totals.kcal)}</span> سعرة.</Note>}
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <div>الدهون المشبعة: <span className="ltr-num font-semibold">{fmt(totals.satFat, 1)}</span> غ</div>
            <div>الألياف: <span className="ltr-num font-semibold">{fmt(totals.fiber, 1)}</span> غ{target ? <> / <span className="ltr-num">{fmt(target.fiber)}</span></> : null}</div>
            <div>السكريات: <span className="ltr-num font-semibold">{fmt(totals.sugar, 1)}</span> غ</div>
            <div>الصوديوم: <span className="ltr-num font-semibold">{fmt(totals.sodium)}</span> ملغ</div>
          </div>
          <p className="mt-2 text-[11px] muted">المغذيات الثانوية تُحسب فقط من الأصناف التي تتوفر لها هذه القيم.</p>
        </Card>

        <div className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary btn-sm" onClick={copyYesterday}><CopyPlus size={14} />نسخ وجبات اليوم السابق</button>
          </div>
          {entries === undefined ? null : MEALS.map((m) => {
            const items = entries.filter((e) => e.meal === m.key).sort((a, b) => a.createdAt - b.createdAt);
            const sub = sumNutrients(items.map((i) => i.nutrients));
            return (
              <Card key={m.key} title={<>{m.label} <span className="text-xs font-semibold muted">· <span className="ltr-num">{fmt(sub.kcal)}</span> سعرة</span></>}
                actions={<>
                  {items.length > 0 && <button className="btn-ghost btn-sm" onClick={() => saveTemplate(m.key, items)}><BookmarkPlus size={14} />حفظ كوجبة جاهزة</button>}
                  <button className="btn-primary btn-sm" onClick={() => setAdding(m.key)}><Plus size={14} />إضافة</button>
                </>}>
                {!items.length ? <p className="text-sm muted">لا توجد أصناف.</p> : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((e) => (
                      <li key={e.id} className="flex items-center gap-2 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold">{e.name}{e.brand ? <span className="text-xs font-normal muted"> · {e.brand}</span> : null}</div>
                          <div className="text-xs muted">{e.unit === 'quick' ? 'إضافة سريعة' : <><span className="ltr-num">{fmt(e.amount, 2)}</span> {e.unit === 'serving' ? `حصة (${fmt(e.grams, 1)} غ)` : e.unit === 'ml' ? 'مل' : 'غ'}</>}</div>
                          <NutrientLine n={e.nutrients} />
                        </div>
                        <div className="flex shrink-0">
                          <button className="btn-ghost !p-1.5" title="تعديل" onClick={() => setEditing(e)}><Pencil size={15} /></button>
                          <button className="btn-ghost !p-1.5" title="تكرار" onClick={() => duplicate(e)}><Copy size={15} /></button>
                          {date !== todayISO() && <button className="btn-ghost !p-1.5" title="نسخ إلى اليوم" onClick={() => copyToToday(e)}><CopyPlus size={15} /></button>}
                          <button className="btn-danger !p-1.5" title="حذف" onClick={() => removeItem('foods', e.id)}><Trash2 size={15} /></button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
          <div className="grid gap-4 sm:grid-cols-2">
            <WaterCard date={date} target={model.profile.waterTargetMl} />
            <DayNoteCard date={date} />
          </div>
        </div>
      </div>

      <AddFoodModal open={!!adding} onClose={() => setAdding(null)} date={date} meal={adding ?? 'other'} />
      <EditEntryModal entry={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function EditEntryModal({ entry, onClose }: { entry: FoodEntry | null; onClose: () => void }) {
  const products = useProducts();
  const [e, setE] = useState<FoodEntry | null>(entry);
  useEffect(() => setE(entry), [entry]);
  if (!e) return null;
  const product = products?.find((p) => p.id === e.productId);
  const save = async () => {
    let next = { ...e };
    if (e.unit !== 'quick' && entry && e.amount !== entry.amount) {
      if (!e.amount || e.amount <= 0) return toast('أدخل كمية صحيحة');
      if (product) {
        const grams = e.unit === 'serving' ? e.amount * (product.servingSize || 0) : e.amount;
        next = { ...next, grams, nutrients: scaleNutrients(product.per100, grams) };
      } else {
        // product deleted: scale the stored snapshot proportionally
        const f = e.amount / entry.amount;
        const s = (v?: number | null) => (v == null ? v : v * f);
        next = { ...next, grams: entry.grams * f, nutrients: { kcal: entry.nutrients.kcal * f, protein: entry.nutrients.protein * f, carbs: entry.nutrients.carbs * f, fat: entry.nutrients.fat * f, satFat: s(entry.nutrients.satFat), fiber: s(entry.nutrients.fiber), sugar: s(entry.nutrients.sugar), sodium: s(entry.nutrients.sodium) } };
      }
    }
    await putItem('foods', next);
    toast('تم حفظ التعديل');
    onClose();
  };
  return (
    <Modal open={!!entry} onClose={onClose} title="تعديل الإدخال">
      <div className="space-y-3">
        <Field label="الاسم"><input className="input" value={e.name} onChange={(ev) => setE({ ...e, name: ev.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          {e.unit !== 'quick' ? (
            <Field label={`الكمية (${e.unit === 'serving' ? 'حصة' : e.unit === 'ml' ? 'مل' : 'غ'})`}><NumInput value={e.amount} onChange={(v) => setE({ ...e, amount: v ?? 0 })} /></Field>
          ) : (
            <Field label="السعرات"><NumInput value={e.nutrients.kcal} onChange={(v) => setE({ ...e, nutrients: { ...e.nutrients, kcal: v ?? 0 } })} /></Field>
          )}
          <Field label="الوجبة"><Select value={e.meal} onChange={(v) => setE({ ...e, meal: v })} options={MEALS.map((m) => ({ value: m.key, label: m.label }))} /></Field>
          <Field label="التاريخ"><input type="date" className="input" value={e.date} onChange={(ev) => setE({ ...e, date: ev.target.value })} /></Field>
        </div>
        {e.unit === 'quick' && (
          <div className="grid grid-cols-3 gap-3">
            <Field label="البروتين (غ)"><NumInput value={e.nutrients.protein} onChange={(v) => setE({ ...e, nutrients: { ...e.nutrients, protein: v ?? 0 } })} /></Field>
            <Field label="الكربوهيدرات (غ)"><NumInput value={e.nutrients.carbs} onChange={(v) => setE({ ...e, nutrients: { ...e.nutrients, carbs: v ?? 0 } })} /></Field>
            <Field label="الدهون (غ)"><NumInput value={e.nutrients.fat} onChange={(v) => setE({ ...e, nutrients: { ...e.nutrients, fat: v ?? 0 } })} /></Field>
          </div>
        )}
        <div className="flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>إلغاء</button><button className="btn-primary" onClick={save}>حفظ</button></div>
      </div>
    </Modal>
  );
}

function WaterCard({ date, target }: { date: string; target: number }) {
  const rec = useItem('water', date);
  const ml = rec?.ml ?? 0;
  const add = (d: number) => putItem('water', { id: date, date, ml: Math.max(0, ml + d) });
  return (
    <Card title="شرب الماء" icon={<Droplets size={18} className="text-sky-500" />}>
      <Progress label="الماء" value={ml} target={target} unit="مل" color="bg-sky-500" />
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-secondary btn-sm" onClick={() => add(250)}>{'\u2066+250\u2069'} مل</button>
        <button className="btn-secondary btn-sm" onClick={() => add(500)}>{'\u2066+500\u2069'} مل</button>
        <button className="btn-ghost btn-sm" onClick={() => add(-250)}>{'\u2066−250\u2069'} مل</button>
      </div>
    </Card>
  );
}

function DayNoteCard({ date }: { date: string }) {
  const rec = useItem('notes', date);
  const [text, setText] = useState('');
  useEffect(() => { setText(rec?.text ?? ''); }, [rec, date]);
  return (
    <Card title="ملاحظات اليوم" icon={<StickyNote size={18} className="text-amber-500" />}>
      <textarea className="input min-h-[80px]" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== (rec?.text ?? '') && putItem('notes', { id: date, date, text })} placeholder="الجوع، النوم، الطاقة، أي ملاحظة…" />
      <p className="mt-1 text-[11px] muted">تُحفظ تلقائيًا عند الخروج من الحقل.</p>
    </Card>
  );
}
