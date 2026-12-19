import { describe, it, expect } from 'vitest';
import { autoMap, convertRow, guessOptions, TEMPLATE_CSV, type ImportOptions } from '../importFoods';

const base: ImportOptions = { basis: '100g', sodiumUnit: 'mg', defaultCategory: '', defaultBrand: '', sourceNote: '' };

describe('food file import', () => {
  it('maps the app template (Arabic headers)', () => {
    const headers = TEMPLATE_CSV.replace(/^\uFEFF/, '').split('\n')[0].split(',');
    const m = autoMap(headers);
    expect(headers[m.nameAr!]).toBe('الاسم بالعربية');
    expect(headers[m.nameEn!]).toBe('الاسم بالإنجليزية');
    expect(headers[m.kcal!]).toBe('الطاقة');
    expect(headers[m.protein!]).toBe('البروتين');
    expect(headers[m.satFat!]).toBe('الدهون المشبعة');
    expect(headers[m.fat!]).toBe('الدهون');
    expect(headers[m.servingSize!]).toBe('حجم الحصة');
    expect(headers[m.servingLabel!]).toBe('وصف الحصة');
  });

  it('maps an Open Food Facts export and converts units', () => {
    const headers = ['code', 'product_name', 'product_name_ar', 'brands', 'categories', 'serving_size', 'serving_quantity', 'energy_100g', 'energy-kcal_100g', 'fat_100g', 'saturated-fat_100g', 'carbohydrates_100g', 'sugars_100g', 'fiber_100g', 'proteins_100g', 'salt_100g', 'sodium_100g'];
    const m = autoMap(headers);
    expect(headers[m.nameAr!]).toBe('product_name_ar');
    expect(headers[m.nameEn!]).toBe('product_name');
    expect(headers[m.kcal!]).toBe('energy-kcal_100g');
    expect(headers[m.kj!]).toBe('energy_100g');
    expect(headers[m.sodium!]).toBe('sodium_100g');
    expect(guessOptions(headers, m).sodiumUnit).toBe('g');
    const row = ['6281007000000', 'Labneh', 'لبنة', 'Almarai', 'en:dairies, en:cheeses', '30 g', '30', '628', '150', '11', '7', '4', '3', '0', '9', '0.25', '0.1'];
    const r = convertRow(row, m, { ...base, sodiumUnit: 'g' }, 2);
    expect(r.errors).toEqual([]);
    expect(r.product!.id).toBe('bc-6281007000000');
    expect(r.product!.nameAr).toBe('لبنة');
    expect(r.product!.per100.kcal).toBe(150);
    expect(r.product!.per100.sodium).toBe(100);
    expect(r.product!.category).toBe('dairies');
    expect(r.product!.servingSize).toBe(30);
  });

  it('per-serving values are converted to per 100 g; invalid rows are rejected', () => {
    const headers = ['name', 'calories', 'protein', 'carbs', 'fat', 'serving size (g)'];
    const m = autoMap(headers);
    const ok = convertRow(['Shawarma', '600', '35', '55', '25', '250'], m, { ...base, basis: 'serving' }, 2);
    expect(ok.product!.per100.kcal).toBe(240);
    expect(ok.product!.per100.protein).toBe(14);
    const bad = convertRow(['Bad', '100', '80', '40', '10', ''], m, base, 3);
    expect(bad.product).toBeNull();
    const missing = convertRow(['', '100', '1', '1', '1', ''], m, base, 4);
    expect(missing.errors).toContain('لا يوجد اسم');
  });

  it('re-importing the same item gives the same id (no duplicates)', () => {
    const m = autoMap(['الاسم', 'الطاقة', 'البروتين', 'الكربوهيدرات', 'الدهون']);
    const a = convertRow(['تمر', '277', '1.8', '75', '0.2'], m, base, 2).product!;
    const b = convertRow(['تمر', '277', '1.8', '75', '0.2'], m, base, 2).product!;
    expect(a.id).toBe(b.id);
  });
});
