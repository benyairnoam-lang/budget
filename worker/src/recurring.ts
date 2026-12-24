// לוגיקת הוראות קבע: חישוב התרחשויות חוזרות ב-YYYY-MM-DD (Asia/Jerusalem).
// תדר חודשי מוגבל ליום 1–28, כך שאין בעיית חודשים קצרים (31/30/29) כמו בתקציב.

export type Frequency = 'weekly' | 'monthly';

export interface RecurringSchedule {
  frequency: Frequency;
  /** 0 = יום ראשון … 6 = שבת – רק ל-weekly */
  weekday?: number | null;
  /** 1–28 – רק ל-monthly */
  dayOfMonth?: number | null;
  startDate: string; // YYYY-MM-DD
  endDate?: string | null; // YYYY-MM-DD, ריק = ללא סוף
  active?: boolean;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isValidDateStr(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function dayIndex(dateStr: string): number {
  return Math.round(Date.parse(dateStr + 'T00:00:00Z') / 86_400_000);
}
function fromDayIndex(idx: number): string {
  return new Date(idx * 86_400_000).toISOString().slice(0, 10);
}
function weekdayOf(dateStr: string): number {
  return new Date(dayIndex(dateStr) * 86_400_000).getUTCDay();
}

/** האם התאריך מתאים לתדיר (ללא התחשבות בהתחלה/סוף) */
export function matchesSchedule(schedule: RecurringSchedule, dateStr: string): boolean {
  if (schedule.frequency === 'weekly') return weekdayOf(dateStr) === (schedule.weekday ?? 0);
  return Number(dateStr.slice(8, 10)) === (schedule.dayOfMonth ?? 1);
}

function withinBounds(schedule: RecurringSchedule, dateStr: string): boolean {
  if (dateStr < schedule.startDate) return false;
  if (schedule.endDate && dateStr > schedule.endDate) return false;
  return true;
}

/** ההתרחשות הראשונה בתאריך >= from (ובתחומי ההתחלה/הסוף) */
export function nextOccurrence(schedule: RecurringSchedule, from: string): string | null {
  if (!isValidDateStr(from)) return null;
  let idx = Math.max(dayIndex(from), dayIndex(schedule.startDate));
  const limit = dayIndex(schedule.endDate ?? from) + 400; // חסם בטיחות (מעל שנה)
  for (; idx <= limit; idx++) {
    const date = fromDayIndex(idx);
    if (schedule.endDate && date > schedule.endDate) return null;
    if (matchesSchedule(schedule, date)) return date;
  }
  return null;
}

/** כל ההתרחשויות בטווח (from, to] – from בלעדי, to כלול. משמש ליצירה עצילה. */
export function occurrencesBetween(schedule: RecurringSchedule, fromExclusive: string, toInclusive: string): string[] {
  const out: string[] = [];
  const startIdx = Math.max(dayIndex(fromExclusive) + 1, dayIndex(schedule.startDate));
  const endIdx = dayIndex(toInclusive);
  for (let idx = startIdx; idx <= endIdx; idx++) {
    const date = fromDayIndex(idx);
    if (schedule.endDate && date > schedule.endDate) break;
    if (matchesSchedule(schedule, date)) out.push(date);
  }
  return out;
}

/** ההתרחשות הבאה אחרי תאריך נתון (בלעדי) – לצפייה ב-UI */
export function nextAfter(schedule: RecurringSchedule, after: string): string | null {
  return nextOccurrence(schedule, fromDayIndex(dayIndex(after) + 1));
}
