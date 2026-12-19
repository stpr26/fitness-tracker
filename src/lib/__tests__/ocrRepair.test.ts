import { describe, it, expect } from 'vitest';
import { parseLabel, scoreParse, isComplete, mergeParses, flagDisagreements } from '../ocrParse';
import { locateTable } from '../ocr';

describe('OCR repairs', () => {
  it('"g" read as "9": over 100 g, 2-decimal, and part > whole', () => {
    const p = parseLabel('Calories 210\nTotal Fat 7g\nSaturated Fat 3.59\nTotal Carbohydrate 23g\nTotal Sugars 29\nProtein 20g');
    expect(p.fields.satFat!.candidates[0]).toBe(3.5);
    expect(p.fields.sugar!.candidates[0]).toBe(2);
    const q = parseLabel('Energy 472 kcal\nFat 24g\nCarbohydrate 569\nProtein 7.5g');
    expect(q.fields.carbs!.candidates[0]).toBe(56);
  });

  it('uses energy agreement to fix a macro read with a trailing 9', () => {
    // 10g protein read as "109" would be impossible per 100 g; 19 → 1 is decided by the energy check
    const p = parseLabel('Energy 120 kcal\nProtein 19\nCarbohydrate 20g\nFat 4g');
    expect(p.fields.protein!.candidates[0]).toBe(1);
    expect(p.fields.protein!.derived).toMatch(/الطاقة/);
  });

  it('drops a table border read as "1" at the line end', () => {
    const p = parseLabel('Fat 24g 9.6g 1\nCarbohydrate 56g 22.4g 1\nProtein 7.5g 3g 1\nEnergy 472 kcal 189 kcal');
    expect(p.fields.fat!.candidates).toEqual([24, 9.6]);
    expect(p.fields.carbs!.candidates).toEqual([56, 22.4]);
  });

  it('puts columns in visual order for Arabic/bilingual lines (RTL text order)', () => {
    // Arabic line in logical (right-to-left) order: per-100 column (right) comes first
    const p = parseLabel('لكل 100 غ لكل حصة\nالطاقة 65 110\nالبروتين 10.2 17.3\nالكربوهيدرات 3.6 6.1\nالدهون 0.4 0.7');
    expect(p.basisHints).toEqual(['serving', '100g']);
    expect(p.fields.protein!.candidates).toEqual([17.3, 10.2]);
    // bilingual row read right-to-left: "الدهون 9.6g 24g Fat" → visual [24, 9.6]
    const q = parseLabel('Per 100g Per serving\nالدهون 9.6g 24g Fat');
    expect(q.fields.fat!.candidates).toEqual([24, 9.6]);
  });

  it('scores complete, consistent readings higher and merges missing fields as uncertain', () => {
    const good = parseLabel('Calories 210\nTotal Fat 7g\nTotal Carbohydrate 23g\nProtein 20g\nSodium 200mg');
    const bad = parseLabel('Calories 21\nTotal Fat 7g\nProtein 9\nDietary Fiber 5g');
    expect(isComplete(good)).toBe(true);
    expect(isComplete(bad)).toBe(false);
    expect(scoreParse(good, 80)).toBeGreaterThan(scoreParse(bad, 80));
    const merged = mergeParses(good, [bad]);
    expect(merged.fields.fiber!.candidates[0]).toBe(5);
    expect(merged.fields.fiber!.confidence).toBeLessThanOrEqual(50);
    flagDisagreements(merged, [bad]);
    expect(merged.fields.protein!.derived).toMatch(/اختلفت/);
    expect(merged.fields.fat!.derived).toBeUndefined();
  });

  it('locates the nutrition table inside a wider photo', () => {
    const L = (text: string, x0: number, y0: number, x1: number) => ({ text, bbox: { x0, y0, x1, y1: y0 + 20 } });
    const lines = [L('BRAND NEW', 50, 40, 600), L('Nutrition Facts', 700, 500, 1000), L('Calories 210', 700, 560, 1000), L('Total Fat 7g', 700, 590, 1000), L('Protein 20g', 700, 620, 1000)];
    const box = locateTable(lines, 2000, 1200)!;
    expect(box.x).toBeGreaterThan(0.3);
    expect(box.y).toBeGreaterThan(0.35);
    expect(box.w * box.h).toBeLessThan(0.2);
  });
});

describe('energy lines', () => {
  it('kJ/kcal pairs where "kcal" wrapped to the next line, numbers above the word Energy', () => {
    const p = parseLabel('Per 100g Per serving\n1975 kJ / 472 790 kJ / 189\nEnergy kcal kcal\nFat 24g 9.6g\nCarbohydrate 56g 22.4g\nProtein 7.5g 3g');
    expect(p.fields.kcal!.candidates).toEqual([472, 189]);
  });
});
