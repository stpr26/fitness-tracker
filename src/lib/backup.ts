import { db, type StoredRecord } from './db';
import { COLLECTIONS, MEALS, type FoodEntry, type Measurement } from './types';

export const BACKUP_FORMAT = 'fitness-tracker-ar-backup';

export async function exportJSON() {
  const records = await db.records.toArray();
  const live = records.filter((r) => !r.deleted);
  const payload = {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    collections: Object.fromEntries(COLLECTIONS.map((c) => [c, live.filter((r) => r.collection === c).map((r) => r.data)])),
  };
  download(`backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 1), 'application/json');
}

/** mode 'merge' keeps existing records and adds/overwrites by id; 'replace' clears everything first. */
export async function importJSON(file: File, mode: 'merge' | 'replace') {
  const json = JSON.parse(await file.text());
  if (json?.format !== BACKUP_FORMAT || !json.collections) throw new Error('الملف ليس نسخة احتياطية صالحة لهذا التطبيق.');
  const now = Date.now();
  let count = 0;
  await db.transaction('rw', db.records, async () => {
    if (mode === 'replace') {
      // mark everything deleted (so deletions sync to cloud), then write the backup
      const all = await db.records.toArray();
      await db.records.bulkPut(all.map((r) => ({ ...r, deleted: 1 as const, dirty: 1 as const, updatedAt: now })));
    }
    for (const c of COLLECTIONS) {
      const items: any[] = json.collections[c] || [];
      const recs: StoredRecord[] = items.filter((x) => x && x.id).map((x) => ({ collection: c, id: String(x.id), date: x.date ?? '', data: x, updatedAt: now + 1, deleted: 0, dirty: 1 }));
      count += recs.length;
      await db.records.bulkPut(recs);
    }
  });
  return count;
}

const csvCell = (v: unknown) => {
  if (v == null) return '';
  const s = typeof v === 'number' ? (Math.round(v * 100) / 100).toString() : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCSV = (rows: unknown[][]) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\n');

export async function exportFoodCSV() {
  const recs = (await db.records.where('collection').equals('foods').toArray()).filter((r) => !r.deleted).map((r) => r.data as FoodEntry);
  recs.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const meal = (m: string) => MEALS.find((x) => x.key === m)?.label ?? m;
  const rows = [['التاريخ', 'الوجبة', 'الصنف', 'العلامة التجارية', 'الكمية', 'الوحدة', 'السعرات', 'البروتين (غ)', 'الكربوهيدرات (غ)', 'الدهون (غ)', 'الدهون المشبعة (غ)', 'الألياف (غ)', 'السكريات (غ)', 'الصوديوم (ملغ)']];
  for (const f of recs) rows.push([f.date, meal(f.meal), f.name, f.brand ?? '', f.amount, f.unit, f.nutrients.kcal, f.nutrients.protein, f.nutrients.carbs, f.nutrients.fat, f.nutrients.satFat ?? '', f.nutrients.fiber ?? '', f.nutrients.sugar ?? '', f.nutrients.sodium ?? ''] as any);
  download('food-log.csv', toCSV(rows), 'text/csv;charset=utf-8');
}

export async function exportMeasurementsCSV() {
  const recs = (await db.records.where('collection').equals('measurements').toArray()).filter((r) => !r.deleted).map((r) => r.data as Measurement);
  recs.sort((a, b) => a.date.localeCompare(b.date));
  const rows: unknown[][] = [['التاريخ', 'الوزن (كغ)', 'نسبة الدهون (%)', 'محيط الخصر (سم)', 'ملاحظات']];
  for (const m of recs) rows.push([m.date, m.weightKg, m.bodyFat ?? '', m.waistCm ?? '', m.notes ?? '']);
  download('measurements.csv', toCSV(rows), 'text/csv;charset=utf-8');
}

export function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
