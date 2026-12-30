import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../App';
import UserBadge from './UserBadge';
import { israelDateOf } from '../lib/dates';
import { formatAgorot, formatAgorotSigned, formatDate, formatDateTime, } from '../lib/format';
import type { ExpenseRow, RecentTransaction, StatsRow } from '../types';
import { Card, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Progress } from './ui/progress';
import { Check, Plus, RefreshCw, Repeat, Wallet } from 'lucide-react';
import type { RecurringRule } from '../types';

/** ממיר שורת עסקה אחרונה לצורה המלאה כדי לפתוח עריכה */
function toExpenseRow(tx: RecentTransaction): ExpenseRow {
  return {
    id: tx.id,
    merchant: tx.merchant,
    amountAgorot: tx.amountAgorot,
    currency: 'ILS',
    type: tx.type,
    source: tx.source,
    paymentMethod: tx.paymentMethod,
    occurredAt: tx.occurredAt,
    occurredDate: israelDateOf(tx.occurredAt),
    notes: tx.notes,
    externalEventId: null,
    userId: tx.userId,
    userName: tx.user,
    categoryId: tx.categoryId,
    categoryName: tx.categoryName,
    categoryEmoji: tx.categoryEmoji,
    recurringRuleId: tx.recurringRuleId ?? null,
  };
}

export default function Dashboard() {
  const { state, userId, setUserId, openAdd, setTab, refresh } = useApp();
  const [split, setSplit] = useState<StatsRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  async function onRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  const budget = state?.budget ?? null;
  const s = budget?.state;
  const [upcoming, setUpcoming] = useState<RecurringRule[]>([]);

  useEffect(() => {
    api.recurring().then((r) => setUpcoming(r.rules.filter((x) => x.active && x.nextOccurrence).slice(0, 3))).catch(() => {});
  }, []);

  // פילוח לפי משתמש בתקופת התקציב (עד היום)
  useEffect(() => {
    if (!budget) {
      setSplit([]);
      return;
    }
    let alive = true;
    api
      .stats(budget.startDate, state?.today)
      .then((st) => {
        if (alive) setSplit(st.byUser);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [budget?.id, state?.today]);

  if (!budget || !s) {
    return (
      <div className="mt-16 flex flex-col items-center gap-4 text-center">
        <Wallet className="h-12 w-12 text-muted-foreground" aria-hidden="true" />
        <div className="text-lg font-semibold">עוד לא הוגדר תקציב</div>
        <div className="max-w-60 text-sm text-muted-foreground">
          הגדירו סכום תקופה ותאריך התחלה במסך ההגדרות כדי להתחיל לעקוב אחרי התקציב היומי
        </div>
        <Button onClick={() => setTab('settings')}>הגדרת תקציב</Button>
      </div>
    );
  }

  const positive = s.availableAgorot >= 0;
  const elapsedPct = Math.round((s.elapsedDays / s.totalDays) * 100);
  const spentPct = Math.min(100, Math.round((s.spentAgorot / Math.max(1, s.totalAgorot)) * 100));
  const remaining = s.totalAgorot - s.spentAgorot;
  // פס אחד: נוצל מול צפוי לפי הזמן שחלף – לא שני פסים שונים באותו מראה
  const onTrack = s.spentAgorot <= (s.totalAgorot * s.elapsedDays) / s.totalDays;
  const showSplit = split.length > 1 && (state?.users.length ?? 0) > 1;

  return (
    <div className="flex flex-col gap-4">
      {/* בורר משתמש + תאריך */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1.5" role="group" aria-label="בחירת משתמש">
          {state?.users.map((u) => (
            <button
              key={u.id}
              onClick={() => setUserId(u.id)}
              aria-pressed={userId === u.id}
              className={`min-h-11 rounded-full px-4 text-sm font-medium transition ${
                userId === u.id ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground shadow-sm'
              }`}
            >
              {u.name}
            </button>
          ))}
        </div>
        <div className="text-xs text-muted-foreground">{formatDate(state!.today)}</div>
      </div>

      {/* הכרטיס הגדול – התקציב הזמין */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <CardTitle>זמין היום</CardTitle>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              aria-label="רענון נתונים"
              title="רענון נתונים"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={positive ? 'success' : 'danger'}>
              {positive ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
              {positive ? 'בתקציב' : 'חריגה'}
            </Badge>
            <Badge variant="muted">
              יום {s.elapsedDays} מתוך {s.totalDays}
            </Badge>
          </div>
        </div>
        <div
          className={`num mt-1 text-5xl font-bold tracking-tight ${
            positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          {formatAgorot(s.availableAgorot)}
        </div>

        {/* פס מסלול אחד: מיקום התקופה (סימן) מול אחוז הניצול בפועל */}
        <div className="relative mt-5">
          <Progress
            value={spentPct}
            label="אחוז התקציב שנוצל"
            barClassName={onTrack ? 'bg-emerald-500' : 'bg-amber-500'}
          />
          <span
            className="absolute -top-1 h-4 w-0.5 rounded bg-foreground"
            style={{ insetInlineStart: `calc(${elapsedPct}% - 2px)` }}
            title={`חלפו ${elapsedPct}% מהתקופה`}
            aria-hidden="true"
          />
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
          <span>
            חלפו {elapsedPct}% מהתקופה · נוצלו {spentPct}% מהתקציב
          </span>
          <span>{onTrack ? 'בתוך המסלול ✓' : 'מעל המסלול – שווה להאט'}</span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <MiniStat label="תקציב יומי" value={formatAgorot(s.dailyBaseAgorot)} />
          <MiniStat label="נוצל היום" value={formatAgorot(Math.max(0, s.spentTodayAgorot))} />
          <MiniStat label={s.daysLeft > 0 ? 'ימים נותרו' : 'סיום התקופה'} value={String(s.daysLeft)} />
        </div>

        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-1 border-t border-border pt-3 text-sm">
          <span className="text-muted-foreground">
            בסוף התקופה נשארו <b className="num text-foreground">{formatAgorot(remaining)}</b> מתוך{' '}
            <span className="num">{formatAgorot(s.totalAgorot)}</span>
          </span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <span dir="ltr">{formatDate(budget.startDate)}</span>
            <span aria-hidden="true">–</span>
            <span dir="ltr">{formatDate(budget.endDate)}</span>
          </span>
        </div>

        {s.carriedAgorot !== 0 && (
          <div className="mt-3 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
            יתרה שנדחפה מסוף היום הקודם:{' '}
            <b
              className={
                s.carriedAgorot < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
              }
            >
              {formatAgorot(s.carriedAgorot)}
            </b>
          </div>
        )}
      </Card>

      {/* פילוח לפי מי – פס מוערם אחד במקום שורה נפרדת לכל אחד */}
      {showSplit && (
        <Card>
          <CardTitle className="mb-3">הוצאות לפי מי</CardTitle>
          <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            {split.map((row, i) => (
              <div
                key={row.userId ?? 'x'}
                className="h-full"
                style={{
                  width: `${Math.max(2, Math.round((row.total / Math.max(1, s.spentAgorot)) * 100))}%`,
                  backgroundColor: ['#4f46e5', '#059669', '#f59e0b', '#e11d48', '#0ea5e9'][i % 5],
                }}
              />
            ))}
          </div>
          <ul className="mt-3 flex flex-col gap-1.5">
            {split.map((row) => (
              <li key={row.userId ?? 'x'} className="flex items-center justify-between text-sm">
                <span>{row.name ?? 'לא צוין'}</span>
                <span className="num font-semibold">{formatAgorot(row.total)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* הוראות קבע קרובות */}
      {upcoming.length > 0 && (
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Repeat className="h-4 w-4" aria-hidden="true" /> הוראות קבע קרובות
            </CardTitle>
            <Button variant="ghost" size="sm" onClick={() => setTab('recurring')}>
              ניהול
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {upcoming.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate font-medium">{r.merchant}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatDate(r.nextOccurrence!)}</span>
                <span className={`num shrink-0 font-semibold ${r.type === 'credit' ? 'text-emerald-600 dark:text-emerald-400' : ''}`} style={{ direction: 'ltr' }}>
                  {r.type === 'credit' ? formatAgorotSigned(r.amountAgorot) : formatAgorot(r.amountAgorot)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* עסקאות אחרונות */}
      <Card>
        <div className="mb-2 flex items-center justify-between">
          <CardTitle>עסקאות אחרונות</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => openAdd(null)}>
            <Plus className="h-4 w-4" aria-hidden="true" /> הוספה
          </Button>
        </div>
        {state?.recentTransactions.length === 0 && (
          <div className="py-6 text-center text-sm text-muted-foreground">אין עדיין עסקאות</div>
        )}
        <ul className="divide-y divide-border">
          {state?.recentTransactions.map((tx) => (
            <li key={tx.id}>
              <button
                className="flex w-full items-center gap-3 py-3 text-right active:bg-muted/60"
                onClick={() => openAdd(toExpenseRow(tx))}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-lg">
                  {tx.categoryEmoji ?? '🧾'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{tx.merchant}</span>
                    <UserBadge name={tx.user} />
                  </span>
                  <span className="block text-xs leading-snug text-muted-foreground">
                    {formatDateTime(tx.occurredAt)}
                    {tx.categoryName ? ` · ${tx.categoryName}` : ''}
                    {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}
                    {tx.source === 'apple_pay' ? ' · אוטומטי' : ''}
                    {tx.recurringRuleId ? ' · 🔁 הוראת קבע' : ''}
                  </span>
                </span>
                <span
                  className={`num shrink-0 text-sm font-semibold ${
                    tx.type === 'credit' ? 'text-emerald-600 dark:text-emerald-400' : ''
                  }`}
                  style={{ direction: 'ltr' }}
                >
                  {tx.type === 'credit' ? formatAgorotSigned(tx.amountAgorot) : formatAgorot(tx.amountAgorot)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted px-2 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="num mt-0.5 text-sm font-bold">{value}</div>
    </div>
  );
}
