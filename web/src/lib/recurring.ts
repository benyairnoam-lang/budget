// צפייה מקומית בהתרחשות הבאה – אותו אלגוריתם כמו worker/src/recurring.ts (השרת הוא מקור האמת).

export interface RecurringPreview {
  frequency: 'weekly' | 'monthly';
  weekday?: number | null;
  dayOfMonth?: number | null;
  startDate: string;
  endDate?: string | null;
}

function dayIndex(dateStr: string): number {
  return Math.round(Date.parse(dateStr + 'T00:00:00Z') / 86_400_000);
}

export function nextOccurrence(s: RecurringPreview, from: string): string | null {
  let idx = Math.max(dayIndex(from), dayIndex(s.startDate));
  const limit = dayIndex(s.endDate ?? from) + 400;
  for (; idx <= limit; idx++) {
    const date = new Date(idx * 86_400_000).toISOString().slice(0, 10);
    if (s.endDate && date > s.endDate) return null;
    const matches =
      s.frequency === 'weekly'
        ? new Date(idx * 86_400_000).getUTCDay() === (s.weekday ?? 0)
        : Number(date.slice(8, 10)) === (s.dayOfMonth ?? 1);
    if (matches) return date;
  }
  return null;
}

export const WEEKDAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export function frequencyLabel(r: { frequency: 'weekly' | 'monthly'; weekday?: number | null; dayOfMonth?: number | null }): string {
  if (r.frequency === 'weekly') return `כל שבוע ביום ${WEEKDAY_NAMES[r.weekday ?? 0] ?? ''}`;
  return `כל חודש ביום ${r.dayOfMonth ?? ''}`;
}
