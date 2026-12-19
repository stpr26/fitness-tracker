import { describe, it, expect } from 'vitest';
import { parseLabel, validateNutrition } from '../ocrParse';

describe('OCR label parser', () => {
  it('parses an English US-style label', () => {
    const text = `Nutrition Facts
Serving size 1 bar (60g)
Calories 210
Total Fat 7g 9%
Saturated Fat 3.5g 18%
Trans Fat 0g
Cholesterol 10mg 3%
Sodium 200mg 9%
Total Carbohydrate 23g 8%
Dietary Fiber 5g 18%
Total Sugars 2g
Protein 20g`;
    const r = parseLabel(text);
    expect(r.fields.kcal?.candidates[0]).toBe(210);
    expect(r.fields.fat?.candidates[0]).toBe(7);
    expect(r.fields.satFat?.candidates[0]).toBe(3.5);
    expect(r.fields.transFat?.candidates[0]).toBe(0);
    expect(r.fields.sodium?.candidates[0]).toBe(200);
    expect(r.fields.carbs?.candidates[0]).toBe(23);
    expect(r.fields.fiber?.candidates[0]).toBe(5);
    expect(r.fields.sugar?.candidates[0]).toBe(2);
    expect(r.fields.protein?.candidates[0]).toBe(20);
    expect(r.servingSize).toEqual({ value: 60, unit: 'g' });
  });

  it('parses an Arabic GCC-style two-column label with Arabic-Indic digits', () => {
    const text = `معلومات غذائية
حجم الحصة: ١٧٠ غ
لكل ١٠٠ غ   لكل حصة
الطاقة (كيلو سعر) ٦٥   ١١٠
البروتين (غ) ١٠٫٢   ١٧٫٣
إجمالي الكربوهيدرات (غ) ٣٫٦   ٦٫١
السكريات (غ) ٣٫٢   ٥٫٤
إجمالي الدهون (غ) ٠٫٤   ٠٫٧
الدهون المشبعة (غ) ٠٫١   ٠٫٢
الصوديوم (ملغ) ٣٦   ٦١`;
    const r = parseLabel(text);
    expect(r.fields.kcal?.candidates).toEqual([110, 65]);
    expect(r.fields.protein?.candidates).toEqual([17.3, 10.2]);
    expect(r.fields.carbs?.candidates).toEqual([6.1, 3.6]);
    expect(r.fields.sugar?.candidates).toEqual([5.4, 3.2]);
    expect(r.fields.fat?.candidates).toEqual([0.7, 0.4]);
    expect(r.fields.satFat?.candidates).toEqual([0.2, 0.1]);
    expect(r.fields.sodium?.candidates).toEqual([61, 36]);
    expect(r.servingSize).toEqual({ value: 170, unit: 'g' });
    // columns are in visual left-to-right order: per serving (left), per 100 g (right)
    expect(r.basisHints).toEqual(['serving', '100g']);
    expect(r.columns).toBe(2);
  });

  it('handles EU kJ/kcal energy, decimal commas and salt', () => {
    const text = `Nutrition per 100 ml
Energy 272 kJ / 65 kcal
Fat 3,6 g
of which saturates 2,4 g
Carbohydrate 4,7 g
of which sugars 4,7 g
Protein 3,2 g
Salt 0,1 g`;
    const r = parseLabel(text);
    expect(r.fields.kcal?.candidates[0]).toBe(65);
    expect(r.fields.fat?.candidates[0]).toBe(3.6);
    expect(r.fields.satFat?.candidates[0]).toBe(2.4);
    expect(r.fields.carbs?.candidates[0]).toBe(4.7);
    expect(r.fields.sugar?.candidates[0]).toBe(4.7);
    expect(r.fields.protein?.candidates[0]).toBe(3.2);
    expect(r.fields.sodium?.candidates[0]).toBe(40);
    expect(r.fields.sodium?.derived).toBeTruthy();
    expect(r.basisHints).toContain('100ml');
  });

  it('converts kJ-only energy', () => {
    const r = parseLabel('Energy 1000 kJ\nProtein 10 g');
    expect(r.fields.kcal?.candidates[0]).toBeCloseTo(239.01, 1);
  });

  it('does not invent missing values', () => {
    const r = parseLabel('Protein 12 g\nFat 3 g');
    expect(r.fields.kcal).toBeUndefined();
    expect(r.fields.carbs).toBeUndefined();
  });

  it('validation flags impossible values', () => {
    const issues = validateNutrition({ kcal: 300, protein: 60, carbs: 50, fat: 10 }, '100g', null);
    expect(issues.some((i) => i.level === 'error')).toBe(true);
    const ok = validateNutrition({ kcal: 65, protein: 10.2, carbs: 3.6, fat: 0.4 }, '100g', null);
    expect(ok.filter((i) => i.level === 'error')).toHaveLength(0);
    const missing = validateNutrition({ kcal: null, protein: 1, carbs: 1, fat: 1 }, '100g', null);
    expect(missing[0].level).toBe('error');
  });
});

describe('OCR artefacts', () => {
  it('ignores misread unit parentheses and £ for غ', () => {
    const r = parseLabel('حجم الحصة: £170\nلكل £100 لكل حصة\nالبروتين )8( 10.2 17.3\nالكربوهيدرات (غ) 3.6 6.1\nالصوديوم (ملغ) 36 61');
    expect(r.fields.protein?.candidates).toEqual([17.3, 10.2]);
    expect(r.fields.carbs?.candidates).toEqual([6.1, 3.6]);
    expect(r.fields.sodium?.candidates).toEqual([61, 36]);
    expect(r.servingSize?.value).toBe(170);
    expect(r.basisHints).toEqual(['serving', '100g']);
  });
  it('keeps numeric parentheticals such as kcal in brackets', () => {
    const r = parseLabel('Energy 1250 kJ (299 kcal)');
    expect(r.fields.kcal?.candidates[0]).toBe(299);
  });
});
