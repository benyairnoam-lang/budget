// עיצוב סכומים ותאריכים להצגה

/** אגורות ל‑₪1,234.56 (מינוס אם שלילי) */
export function formatAgorot(agorot: number): string {
  return formatWithSign(agorot, '');
}

/** אגורות עם סימן + לחיובי (לזיכויים) */
export function formatAgorotSigned(agorot: number): string {
  return formatWithSign(agorot, agorot > 0 ? '+' : '');
}

/** פנימי: בונה סכום עם סימן אופציונלי, עטוף בבידוד כיווני (U+2066…U+2069)
 *  כדי שבמסך RTL המינוס/פלוס יוצגו תמיד בקצה השמאלי – ‎-₪35.08 */
function formatWithSign(agorot: number, sign: string): string {
  const neg = agorot < 0;
  const abs = Math.abs(agorot);
  const shekels = Math.floor(abs / 100);
  const agorotPart = abs % 100;
  const main = shekels.toLocaleString('he-IL');
  const s = `${sign}${neg ? '-' : ''}₪${main}.${String(agorotPart).padStart(2, '0')}`;
  return `\u{2066}${s}\u{2069}`;
}

/** סכום להזנה: "₪12.5" – מחזיר מחרוזת נקייה לשליחה לשרת */
export function cleanAmountInput(input: string): string {
  return input.replace(/[₪,\s]/g, '').trim();
}

/** YYYY-MM-DD -> dd.mm.yyyy */
export function formatDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  return `${d}.${m}.${y}`;
}

/** ISO timestamp -> dd.mm.yyyy HH:mm (לפי אזור הזמן המקומי) */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ISO timestamp -> HH:mm */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** תקופה: "21.12.2026 – 09.01.2027" */
export function formatPeriod(start: string, end: string): string {
  return `${formatDate(start)} – ${formatDate(end)}`;
}