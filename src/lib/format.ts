// Formatting helpers. Western (Latin) digits are used throughout for readability
// of decimals and units inside Arabic text; dates use the Gregorian calendar.

const nf = (digits: number) => new Intl.NumberFormat('ar-u-nu-latn', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const cache = new Map<number, Intl.NumberFormat>();
export function fmt(n: number | null | undefined, digits = 0): string {
  if (n == null || Number.isNaN(n) || !Number.isFinite(n)) return '—';
  if (digits < 0) { const step = 10 ** -digits; n = Math.round(n / step) * step; digits = 0; }
  if (!cache.has(digits)) cache.set(digits, nf(digits));
  return cache.get(digits)!.format(n);
}
// Wrapped in Unicode LTR isolates so the sign stays before the number inside Arabic text.
export const fmtSigned = (n: number, digits = 0) => '\u2066' + (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n), digits) + '\u2069';

export const todayISO = () => toISO(new Date());
export function toISO(d: Date) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
export const parseISO = (s: string) => new Date(s + 'T12:00:00');
export function addDays(iso: string, n: number) { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
export function daysBetween(a: string, b: string) { return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000); }
/** Week starts on Saturday (common in Arab countries). */
export function weekStart(iso: string) { const d = parseISO(iso); const diff = (d.getDay() + 1) % 7; d.setDate(d.getDate() - diff); return toISO(d); }

const dateFmt = new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short' });
export const fmtDate = (iso: string) => dateFmt.format(parseISO(iso));
export const fmtShort = (iso: string) => shortFmt.format(parseISO(iso));

/** Parses numbers typed with Arabic-Indic or Persian digits and Arabic decimal/thousands separators. */
export function toNumber(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (!s) return null;
  s = normalizeDigits(s).replace(/٫/g, '.').replace(/٬/g, '').replace(/,(?=\d{3}\b)/g, '').replace(/,/g, '.').replace(/\s/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function normalizeDigits(s: string) {
  return s
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
}

/** Normalizes Arabic text for searching: removes diacritics/tatweel, unifies alef/ya/ta-marbuta forms. */
export function normalizeSearch(s: string) {
  return normalizeDigits(s || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export const productName = (p: { nameAr?: string; nameEn?: string }) => p.nameAr || p.nameEn || 'منتج بلا اسم';
