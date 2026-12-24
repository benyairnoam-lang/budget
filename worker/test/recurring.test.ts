import { describe, expect, it } from 'vitest';
import { nextAfter, nextOccurrence, occurrencesBetween, type RecurringSchedule } from '../src/recurring';

const monthly9: RecurringSchedule = { frequency: 'monthly', dayOfMonth: 9, startDate: '2026-12-23' };
const weeklySunday: RecurringSchedule = { frequency: 'weekly', weekday: 0, startDate: '2026-12-23' }; // 23.12.2026 = יום רביעי

describe('nextOccurrence – חודשי', () => {
  it('ההתרחשות הראשונה היא היום הקרוב ביום 9 לחודש', () => {
    expect(nextOccurrence(monthly9, '2026-12-23')).toBe('2027-01-09'); // התחלה 23.12 אינה עצמה התרחשות
    expect(nextOccurrence(monthly9, '2026-12-24')).toBe('2027-01-09');
  });
  it('עוברת מעבר שנה', () => {
    expect(nextOccurrence(monthly9, '2026-12-10')).toBe('2027-01-09');
  });
  it('כובדת endDate – אחרי הסיום אין התרחשות', () => {
    expect(nextOccurrence({ ...monthly9, endDate: '2027-01-09' }, '2027-01-10')).toBeNull();
    expect(nextOccurrence({ ...monthly9, endDate: '2027-01-09' }, '2027-01-01')).toBe('2027-01-09');
  });
});

describe('nextOccurrence – שבועי', () => {
  it('התרחשות הבאה היא יום ראשון', () => {
    // 23.12.2026 הוא יום רביעי; ראשון הבא הוא 27.12
    expect(nextOccurrence(weeklySunday, '2026-12-23')).toBe('2026-12-27');
    expect(nextOccurrence(weeklySunday, '2026-12-27')).toBe('2026-12-27');
    expect(nextAfter(weeklySunday, '2026-12-27')).toBe('2027-01-03');
  });
  it('לא לפני startDate', () => {
    expect(nextOccurrence({ ...weeklySunday, startDate: '2026-12-28' }, '2026-12-23')).toBe('2027-01-03');
  });
});

describe('occurrencesBetween', () => {
  it('חודשי: from בלעדי, to כלול, לא לפני startDate', () => {
    expect(occurrencesBetween(monthly9, '2026-12-08', '2027-02-09')).toEqual(['2027-01-09', '2027-02-09']);
    expect(occurrencesBetween(monthly9, '2026-12-09', '2026-12-09')).toEqual([]);
  });
  it('שבועי: שלוש התרחשויות ב־3 שבועות', () => {
    expect(occurrencesBetween(weeklySunday, '2026-12-22', '2027-01-10')).toEqual([
      '2026-12-27',
      '2027-01-03',
      '2027-01-10',
    ]);
  });
  it('כובדת endDate', () => {
    expect(occurrencesBetween({ ...monthly9, endDate: '2027-01-09' }, '2026-12-22', '2027-03-01')).toEqual(['2027-01-09']);
  });
});
