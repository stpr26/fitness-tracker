import type { Product } from './types';

/**
 * Optional starter list of GENERIC foods (no brands), approximate values per
 * 100 g / 100 ml based on USDA FoodData Central (SR Legacy). Imported only when
 * the user presses the button. Branded products are never pre-filled: enter
 * them from the actual package label or via the label scanner.
 */
type Ref = [nameAr: string, nameEn: string, category: string, basis: 'g' | 'ml', serving: number | null, servingLabel: string, kcal: number, p: number, c: number, f: number, fiber: number | null, sugar: number | null, satFat?: number | null, sodium?: number | null];

const REF: Ref[] = [
  ['أرز أبيض مطبوخ', 'White rice, cooked', 'حبوب ونشويات', 'g', 150, 'كوب تقريبًا', 130, 2.7, 28.2, 0.3, 0.4, 0.1, 0.1, 1],
  ['صدر دجاج مشوي بدون جلد', 'Chicken breast, roasted, skinless', 'لحوم ودواجن', 'g', 120, 'قطعة متوسطة', 165, 31, 0, 3.6, 0, 0, 1, 74],
  ['بيض كامل نيء', 'Egg, whole, raw', 'بيض وألبان', 'g', 50, 'بيضة كبيرة', 143, 12.6, 0.7, 9.5, 0, 0.4, 3.1, 142],
  ['لحم بقري مفروم 90% مطبوخ', 'Ground beef 90% lean, cooked', 'لحوم ودواجن', 'g', 100, '', 217, 26.1, 0, 11.7, 0, 0, 4.6, 76],
  ['تونة معلبة بالماء مصفاة', 'Tuna, canned in water, drained', 'أسماك', 'g', 80, 'علبة صغيرة مصفاة', 116, 25.5, 0, 0.8, 0, 0, 0.2, 338],
  ['سلمون مطبوخ', 'Salmon (farmed), cooked', 'أسماك', 'g', 120, '', 206, 22.1, 0, 12.4, 0, 0, 2.5, 61],
  ['خبز عربي أبيض', 'Pita bread, white', 'حبوب ونشويات', 'g', 60, 'رغيف صغير', 275, 9.1, 55.7, 1.2, 2.2, 1.3, 0.2, 536],
  ['خبز عربي أسمر (قمح كامل)', 'Pita bread, whole wheat', 'حبوب ونشويات', 'g', 64, 'رغيف', 266, 9.8, 55, 2.6, 7.4, 0.8, 0.4, 527],
  ['شوفان', 'Oats, rolled, dry', 'حبوب ونشويات', 'g', 40, 'نصف كوب', 389, 16.9, 66.3, 6.9, 10.6, 0, 1.2, 2],
  ['بطاطس مسلوقة', 'Potato, boiled', 'خضروات', 'g', 150, 'حبة متوسطة', 87, 1.9, 20.1, 0.1, 1.8, 0.9, 0, 4],
  ['عدس مطبوخ', 'Lentils, boiled', 'بقوليات', 'g', 200, 'كوب', 116, 9, 20.1, 0.4, 7.9, 1.8, 0.1, 2],
  ['حمص مطبوخ', 'Chickpeas, boiled', 'بقوليات', 'g', 160, 'كوب', 164, 8.9, 27.4, 2.6, 7.6, 4.8, 0.3, 7],
  ['خيار', 'Cucumber, with peel', 'خضروات', 'g', 100, '', 15, 0.7, 3.6, 0.1, 0.5, 1.7, 0, 2],
  ['طماطم', 'Tomato, raw', 'خضروات', 'g', 120, 'حبة متوسطة', 18, 0.9, 3.9, 0.2, 1.2, 2.6, 0, 5],
  ['موز', 'Banana, raw', 'فواكه', 'g', 118, 'حبة متوسطة', 89, 1.1, 22.8, 0.3, 2.6, 12.2, 0.1, 1],
  ['تفاح بالقشر', 'Apple, raw, with skin', 'فواكه', 'g', 180, 'حبة متوسطة', 52, 0.3, 13.8, 0.2, 2.4, 10.4, 0, 1],
  ['تمر مجهول', 'Dates, medjool', 'فواكه', 'g', 24, 'حبة', 277, 1.8, 75, 0.2, 6.7, 66.5, 0, 1],
  ['زيت زيتون', 'Olive oil', 'دهون وزيوت', 'ml', 15, 'ملعقة كبيرة', 804, 0, 0, 91, 0, 0, 12.6, 0],
  ['حليب كامل الدسم 3.25%', 'Milk, whole 3.25%', 'بيض وألبان', 'ml', 250, 'كوب', 63, 3.2, 4.9, 3.4, 0, 5.2, 1.9, 44],
  ['زبادي يوناني قليل الدسم سادة', 'Greek yogurt, plain, nonfat', 'بيض وألبان', 'g', 170, 'علبة', 59, 10.2, 3.6, 0.4, 0, 3.2, 0.1, 36],
  ['لوز', 'Almonds', 'مكسرات وبذور', 'g', 28, 'حفنة (≈ 23 حبة)', 579, 21.2, 21.6, 49.9, 12.5, 4.4, 3.8, 1],
  ['زبدة الفول السوداني', 'Peanut butter, smooth', 'مكسرات وبذور', 'g', 32, 'ملعقتان كبيرتان', 588, 25.1, 20, 50.4, 6, 9.2, 10.3, 459],
];

export function referenceProducts(): Product[] {
  return REF.map((r, i) => ({
    id: `ref-${i + 1}`,
    nameAr: r[0], nameEn: r[1], category: r[2], basis: r[3], servingSize: r[4], servingLabel: r[5],
    per100: { kcal: r[6], protein: r[7], carbs: r[8], fat: r[9], fiber: r[10], sugar: r[11], satFat: r[12] ?? null, sodium: r[13] ?? null },
    brand: '', source: 'reference',
    notes: 'قيم مرجعية تقريبية لصنف عام (USDA FoodData Central). تختلف القيم الفعلية حسب الصنف وطريقة الطهي.',
    createdAt: Date.now(),
  }));
}

export const CATEGORIES = ['بيض وألبان', 'لحوم ودواجن', 'أسماك', 'حبوب ونشويات', 'بقوليات', 'خضروات', 'فواكه', 'مكسرات وبذور', 'دهون وزيوت', 'وجبات خفيفة بروتينية', 'ألواح بروتين', 'مكملات غذائية', 'مشروبات', 'وجبات جاهزة', 'وجبات منزلية', 'حلويات', 'أخرى'];
