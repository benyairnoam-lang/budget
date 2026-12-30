import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../App';
import UserBadge from './UserBadge';
import { israelDateOf } from '../lib/dates';
import { formatAgorot, formatAgorotSigned, formatDate, formatPeriod, formatTime } from '../lib/format';
import type { ExpenseRow, RecentTransaction, StatsRow } from '../types';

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
  };
}

export default function Dashboard() {
  const { state, userId, setUserId, openAdd, refresh } = useApp();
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
        <div className="text-5xl">💸</div>
        <div className="text-lg font-semibold">עוד לא הוגדר תקציב</div>
        <div className="max-w-60 text-sm text-slate-500">
          הגדירו סכום תקופה ותאריך התחלה במסך ההגדרות כדי להתחיל לעקוב אחרי התקציב היומי
        </div>
        <OpenSettingsButton />
      </div>
    );
  }

  const positive = s.availableAgorot >= 0;
  const elapsedPct = Math.round((s.elapsedDays / s.totalDays) * 100);

  return (
    <div className="flex flex-col gap-4">
      {/* בורר משתמש */}
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5">
          {state?.users.map((u) => (
            <button
              key={u.id}
              onClick={() => setUserId(u.id)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                userId === u.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {u.name}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-400">{formatDate(state!.today)}</div>
      </div>

      {/* הכרטיס הגדול – התקציב הזמין */}
      <section className="rounded-3xl bg-white p-5 shadow-sm dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400">זמין היום</div>
            <button
              onClick={() => void onRefresh()}
              disabled={refreshing}
              aria-label="רענון"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 active:scale-95 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-300"
            >
              <span className={refreshing ? 'inline-block animate-spin text-sm leading-none' : 'text-sm leading-none'}>
                ⟳
              </span>
            </button>
          </div>
          <div className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            יום {s.elapsedDays} מתוך {s.totalDays}
          </div>
        </div>
        <div
          className={`mt-1 text-5xl font-bold tracking-tight ${
            positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          {formatAgorot(s.availableAgorot)}
        </div>

        {/* פס התקדמות של התקופה */}
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full rounded-full ${positive ? 'bg-emerald-500' : 'bg-rose-500'}`}
            style={{ width: `${Math.min(100, elapsedPct)}%` }}
          />
        </div>
        <div className="mt-1.5 text-[11px] text-slate-400">
          {formatPeriod(budget.startDate, budget.endDate)}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <MiniStat label="תקציב יומי" value={formatAgorot(s.dailyBaseAgorot)} />
          <MiniStat label="נוסף היום" value={formatAgorot(Math.max(0, s.spentTodayAgorot))} />
          <MiniStat label={s.daysLeft > 0 ? 'ימים נותרו' : 'סיום התקופה'} value={String(s.daysLeft)} />
        </div>

        {s.carriedAgorot !== 0 && (
          <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            יתרה שנדחפה מסוף היום הקודם:{' '}
            <b className={s.carriedAgorot < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}>
              {formatAgorot(s.carriedAgorot)}
            </b>
          </div>
        )}
      </section>

      {/* יתרה כוללת מתקופת התקציב */}
      <section className="rounded-3xl bg-white p-5 shadow-sm dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
            יתרה בסוף התקופה
          </div>
          <div className="text-[11px] text-slate-400">{formatPeriod(budget.startDate, budget.endDate)}</div>
        </div>
        {(() => {
          const remaining = s.totalAgorot - s.spentAgorot;
          const ok = remaining >= 0;
          const spentPct = Math.min(100, Math.max(0, Math.round((s.spentAgorot / Math.max(1, s.totalAgorot)) * 100)));
          return (
            <>
              <div
                className={`mt-1 text-3xl font-bold tracking-tight ${
                  ok ? 'text-slate-800 dark:text-slate-100' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatAgorot(remaining)}
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full ${spentPct < 85 ? 'bg-indigo-500' : spentPct < 100 ? 'bg-amber-500' : 'bg-rose-500'}`}
                  style={{ width: `${spentPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] text-slate-400">
                <span>
                  נוצלו {formatAgorot(s.spentAgorot)} ({spentPct}%)
                </span>
                <span>מתוך {formatAgorot(s.totalAgorot)}</span>
              </div>
            </>
          );
        })()}
      </section>
      {/* סך הוצאות עד כה – מתחילת תקופת התקציב, כולל הוראות קבע (תצוגה בלבד) */}
      {state?.monthlySummary && (
        <section className="rounded-3xl bg-white p-5 shadow-sm dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400">הוצאות עד כה</div>
            {state.monthlySummary.periodStart && (
              <div className="text-[11px] text-slate-400">מתחילת התקופה · {formatDate(state.monthlySummary.periodStart)}</div>
            )}
          </div>
          <div className="mt-1 text-3xl font-bold tracking-tight text-slate-800 dark:text-slate-100">
            {formatAgorot(state.monthlySummary.totalAgorot)}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-center">
            <MiniStat label="הוצאות בפועל" value={formatAgorot(state.monthlySummary.realSpentAgorot)} />
            <MiniStat
              label={`הוראות קבע (${(state.standingOrders ?? []).length})`}
              value={formatAgorot(state.monthlySummary.standingOrdersAgorot)}
            />
          </div>
          {(state.standingOrders ?? []).length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {state.standingOrders!.map((o) => (
                <li
                  key={o.id}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                >
                  {o.categoryEmoji ?? '🏷️'} {o.merchant} · {formatAgorot(o.amountAgorot)}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 text-[11px] text-slate-400">הסך הכולל כולל הוראות קבע</div>
        </section>
      )}
      {split.length > 0 && (
        <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
          <div className="mb-2 text-sm font-semibold text-slate-500 dark:text-slate-400">הוצאות לפי מי</div>
          <div className="flex flex-col gap-2">
            {split.map((row) => {
              const total = s.spentAgorot || 1;
              const pct = Math.max(2, Math.round((row.total / Math.abs(total || 1)) * 100));
              return (
                <div key={row.userId ?? 'x'} className="flex items-center gap-3">
                  <div className="w-14 text-sm font-medium">{row.name ?? 'לא צוין'}</div>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>
                  <div className="w-20 text-left text-sm font-semibold" style={{ direction: 'ltr' }}>
                    {formatAgorot(row.total)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* עסקאות אחרונות */}
      <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
        <div className="mb-1 flex items-center justify-between">
          <div className="text-sm font-semibold text-slate-500 dark:text-slate-400">עסקאות אחרונות</div>
          <button onClick={() => openAdd(null)} className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
            + הוספה ידנית
          </button>
        </div>
        {state?.recentTransactions.length === 0 && (
          <div className="py-6 text-center text-sm text-slate-400">אין עדיין עסקאות</div>
        )}
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {state?.recentTransactions.map((tx) => (
            <li key={tx.id}>
              <button
                className="flex w-full items-center gap-3 py-2.5 text-right active:bg-slate-50 dark:active:bg-slate-800/50"
                onClick={() => openAdd(toExpenseRow(tx))}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-lg dark:bg-slate-800">
                  {tx.categoryEmoji ?? '🧾'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{tx.merchant}</span>
                    <UserBadge name={tx.user} />
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    {formatTime(tx.occurredAt)}
                    {tx.source === 'apple_pay' ? ' · אוטומטי' : ''}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-sm font-semibold ${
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
      </section>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2 py-2 dark:bg-slate-800/60">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="mt-0.5 text-sm font-bold">{value}</div>
    </div>
  );
}

function OpenSettingsButton() {
  const { setTab } = useApp();
  return (
    <button
      onClick={() => setTab('settings')}
      className="rounded-xl bg-indigo-600 px-5 py-2.5 font-medium text-white active:scale-95"
    >
      הגדרת תקציב
    </button>
  );
}