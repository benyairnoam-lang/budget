import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../App';
import { daysBetween } from '../lib/dates';
import { formatAgorot, formatDate } from '../lib/format';
import type { StatsResponse } from '../types';
import { Card, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Skeleton } from './ui/skeleton';
import { AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react';

export default function Stats() {
  const { state } = useApp();
  const budget = state?.budget ?? null;

  const [from, setFrom] = useState<string>(budget?.startDate ?? '');
  const [to, setTo] = useState<string>(budget?.endDate ?? '');
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (budget && !from) {
      setFrom(budget.startDate);
      setTo(budget.endDate);
    }
  }, [budget]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const s = await api.stats(from || undefined, to || undefined);
      setStats(s);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בטעינת הסטטיסטיקות');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!budget && !stats) {
    return <div className="py-10 text-center text-sm text-slate-400">אין עדיין נתונים להצגה</div>;
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">סטטיסטיקות</h1>

      {/* טווח תאריכים */}
      <div className="flex items-end gap-2">
        <label className="flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">מתאריך</span>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="מתאריך" />
        </label>
        <span className="pb-3 text-slate-400" aria-hidden="true">←</span>
        <label className="flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">עד תאריך</span>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="עד תאריך" />
        </label>
        {budget && (
          <Button variant="secondary" onClick={() => { setFrom(budget.startDate); setTo(budget.endDate); }}>
            תקופת התקציב
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}
      {loading && !stats ? (
        <div className="flex flex-col gap-4" aria-label="טוען" role="status">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : stats ? (
        <>
          {/* פסק־דין אחד: תחזית + השוואה לתקופה הקודמת + סך התקופה */}
          {stats.forecast && budget?.state && (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>תחזית לסוף התקופה · {budget.state.daysLeft} ימים נותרו</CardTitle>
                {stats.previousPeriod && (
                  <DeltaLine
                    current={budget.state.spentAgorot}
                    previous={stats.previousPeriod.spentAgorot}
                  />
                )}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                הוצאות <span className="num">{formatAgorot(stats.totals.charge)}</span> · זיכויים{' '}
                <span className="num text-emerald-600 dark:text-emerald-400">{formatAgorot(stats.totals.credit)}</span>{' '}
                בתקופה <span className="inline-flex items-center gap-1"><span dir="ltr">{formatDate(stats.from)}</span><span aria-hidden="true">–</span><span dir="ltr">{formatDate(stats.to)}</span></span>
              </div>
              <div
                className={`num mt-3 text-4xl font-bold ${
                  stats.forecast.projectedEndBalanceAgorot >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatAgorot(stats.forecast.projectedEndBalanceAgorot)}
              </div>
              <div className="text-sm text-muted-foreground">
                {stats.forecast.projectedEndBalanceAgorot >= 0 ? 'יתרה צפויה בסוף התקופה' : 'חריגה צפויה בסוף התקופה'}
              </div>
              {budget.state.elapsedDays <= 3 && (
                <div className="mt-3 flex gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    מבוסס על {budget.state.elapsedDays} יום בלבד — לא להסתמך עד יום 3–4.
                  </span>
                </div>
              )}
              <div className="mt-4 grid grid-cols-2 gap-2 text-center">
                <ForecastCell label="ממוצע יומי" value={formatAgorot(stats.forecast.avgPerDayAgorot)} />
                <ForecastCell label="צריכה משוערת" value={formatAgorot(stats.forecast.projectedSpendAgorot)} />
              </div>
            </Card>
          )}

          {/* גרף תקציב מצטבר: תוכנן מול בפועל */}
          {budget && <CumulativeSection stats={stats} />}

          {/* גרף הוצאה יומית */}
          <DailyBarsSection stats={stats} />

          {/* פילוחים */}
          <BarList
            title="לפי קטגוריה"
            rows={stats.byCategory.map((r) => ({
              key: String(r.categoryId ?? 'none'),
              label: `${r.emoji ?? '🏷️'} ${r.name ?? 'לא מסווג'}`,
              total: r.total,
            }))}
          />
          <BarList
            title="לפי משתמש"
            rows={stats.byUser.map((r) => ({ key: r.userId ?? 'x', label: r.name ?? 'לא צוין', total: r.total }))}
          />
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between rounded-3xl border border-border bg-card px-4 py-3 text-sm font-semibold">
              פילוחים נוספים — אמצעי תשלום ומקור
              <span aria-hidden="true" className="text-muted-foreground group-open:rotate-180">⌄</span>
            </summary>
            <div className="mt-3 flex flex-col gap-4">
          <BarList
            title="לפי אמצעי תשלום"
            rows={stats.byPayment.map((r) => ({
              key: r.paymentMethod ?? 'x',
              label: r.paymentMethod ?? 'לא צוין',
              total: r.total,
            }))}
          />
          <BarList
            title="לפי מקור"
            rows={stats.bySource.map((r) => ({
              key: r.source ?? 'x',
              label: r.source === 'apple_pay' ? '📱 אוטומטי (Apple Pay)' : '✍️ ידני',
              total: r.total,
            }))}
          />
            </div>
          </details>

        </>
      ) : null}
    </div>
  );
}

function ForecastCell({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-xl bg-muted px-2 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={`mt-0.5 text-sm font-bold ${
          tone === 'good'
            ? 'text-emerald-600 dark:text-emerald-400'
            : tone === 'bad'
              ? 'text-rose-600 dark:text-rose-400'
              : ''
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function DeltaLine({ current, previous }: { current: number; previous: number }) {
  if (previous === 0) return null;
  const diff = current - previous;
  const pct = Math.round((diff / Math.abs(previous)) * 100);
  const better = diff <= 0;
  return (
    <Badge variant={better ? 'success' : 'danger'}>
      {better ? <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" /> : <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />}
      {Math.abs(pct)}% {better ? 'פחות' : 'יותר'} מקודמת
    </Badge>
  );
}

/** גרף קווי: תקציב מצטבר מתוכנן מול צריכה בפועל */
function CumulativeSection({ stats }: { stats: StatsResponse }) {
  const { state } = useApp();
  const budget = state?.budget;
  if (!budget?.state) return null;

  const st = budget.state;
  const totalDays = st.totalDays;
  const days = daysBetween(budget.startDate, budget.endDate);
  const todayIdx = Math.min(totalDays - 1, st.elapsedDays - 1);

  // מסלול מתוכנן: קו ישר מ‑0 עד התקציב המלא
  const planned: number[] = [];
  for (let i = 0; i < totalDays; i++) {
    planned.push(Math.floor((st.totalAgorot * (i + 1)) / totalDays));
  }

  // צריכה מצטברת בפועל (עד היום בלבד)
  const netByDay = new Map<string, number>();
  for (const d of stats.byDay) netByDay.set(d.date, d.charge - d.credit);
  let acc = 0;
  const actual: Array<number | null> = [];
  for (let i = 0; i < totalDays; i++) {
    if (i > todayIdx) {
      actual.push(null);
      continue;
    }
    acc += netByDay.get(days[i]) ?? 0;
    actual.push(acc);
  }

  const W = 320;
  const H = 150;
  const PAD = 10;
  const maxY = Math.max(st.totalAgorot, ...actual.map((v) => v ?? 0), 1);
  const x = (i: number) => PAD + (i / Math.max(1, totalDays - 1)) * (W - 2 * PAD);
  const y = (v: number) => H - PAD - (v / maxY) * (H - 2 * PAD);

  const plannedPts = planned.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const actualPts = actual
    .map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`))
    .filter((p): p is string => p != null)
    .join(' ');

  return (
    <Card>
      <div className="mb-1 text-sm font-semibold text-muted-foreground">
        תקציב מצטבר: מתוכנן מול בפועל
      </div>
      <div className="mb-2 flex gap-4 text-xs text-muted-foreground">
        <span>— מקווקו = מתוכנן</span>
        <span className="text-indigo-500">— קו רציף = בפועל</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="גרף תקציב מצטבר">
        {/* קו אפס */}
        <line x1={PAD} y1={y(0)} x2={W - PAD} y2={y(0)} stroke="#cbd5e1" strokeWidth="1" />
        <polyline points={plannedPts} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="5 4" />
        <polyline points={actualPts} fill="none" stroke="#6366f1" strokeWidth="2.5" strokeLinejoin="round" />
        {/* נקודת "היום" */}
        {actual[todayIdx] != null && (
          <circle cx={x(todayIdx)} cy={y(actual[todayIdx] as number)} r="3.5" fill="#6366f1" />
        )}
      </svg>
      <div dir="ltr" className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{formatDate(budget.startDate)}</span>
        <span>{formatDate(budget.endDate)}</span>
      </div>
    </Card>
  );
}

/** גרף עמודות הוצאה יומית */
function DailyBarsSection({ stats }: { stats: StatsResponse }) {
  if (stats.byDay.length === 0) return null;

  const W = 320;
  const H = 120;
  const PAD = 6;
  const values = stats.byDay.map((d) => d.charge - d.credit);
  const maxV = Math.max(1, ...values.map((v) => Math.abs(v)));
  const slot = (W - 2 * PAD) / values.length;
  const barW = Math.max(3, slot * 0.62);

  return (
    <Card>
      <div className="mb-2 text-sm font-semibold text-muted-foreground">הוצאה יומית</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="גרף הוצאות יומיות">
        <line x1={PAD} y1={H / 2} x2={W - PAD} y2={H / 2} stroke="#cbd5e1" strokeWidth="1" />
        {values.map((v, i) => {
          const cx = PAD + i * slot + slot / 2;
          const h = (Math.abs(v) / maxV) * (H / 2 - PAD);
          const neg = v < 0;
          return (
            <rect
              key={stats.byDay[i].date}
              x={cx - barW / 2}
              y={neg ? H / 2 : H / 2 - h}
              width={barW}
              height={Math.max(1.5, h)}
              rx={2}
              fill={neg ? '#10b981' : '#f43f5e'}
              opacity={0.85}
            >
              <title>
                {formatDate(stats.byDay[i].date)}: {formatAgorot(v)}
              </title>
            </rect>
          );
        })}
      </svg>
      <div dir="ltr" className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{formatDate(stats.byDay[0].date)}</span>
        <span>{formatDate(stats.byDay[stats.byDay.length - 1].date)}</span>
      </div>
    </Card>
  );
}

const BAR_COLORS = ['#4f46e5', '#059669', '#f59e0b', '#e11d48', '#0ea5e9', '#8b5cf6', '#14b8a6', '#f97316'];

function BarList({ title, rows }: { title: string; rows: Array<{ key: string; label: string; total: number }> }) {
  const visible = rows.filter((r) => r.total !== 0);
  if (visible.length === 0) return null;
  const max = Math.max(...visible.map((r) => Math.abs(r.total)));
  const sumAbs = visible.reduce((acc, r) => acc + Math.abs(r.total), 0) || 1;
  return (
    <Card>
      <div className="mb-2 text-sm font-semibold text-muted-foreground">{title}</div>
      <div className="flex flex-col gap-2.5">
        {visible.map((r, i) => (
          <div key={r.key}>
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate text-sm">{r.label}</span>
              <span className="text-xs text-muted-foreground">
                {Math.round((Math.abs(r.total) / sumAbs) * 100)}%
              </span>
              <span className="shrink-0 text-sm font-semibold" style={{ direction: 'ltr' }}>
                {formatAgorot(r.total)}
              </span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(3, Math.round((Math.abs(r.total) / max) * 100))}%`,
                  backgroundColor: BAR_COLORS[i % BAR_COLORS.length],
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

