import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useApp } from '../App';
import UserBadge from './UserBadge';
import { diffDays, israelDateOf, israelToday } from '../lib/dates';
import { formatAgorot, formatAgorotSigned, formatDate, formatTime } from '../lib/format';
import type { ExpenseRow } from '../types';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Skeleton } from './ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Search, SearchX } from 'lucide-react';
import { cn } from '../lib/utils';

interface Filters {
  userId: string;
  categoryId: string;
  source: string;
  type: string;
  from: string;
  to: string;
  q: string;
}

const emptyFilters: Filters = { userId: '', categoryId: '', source: '', type: '', from: '', to: '', q: '' };

function dateStr(daysAgo: number, today: string): string {
  return new Date(Date.parse(today + 'T00:00:00Z') - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

export default function Expenses() {
  const { state, openAdd } = useApp();
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [preset, setPreset] = useState<string>('all');
  const [rows, setRows] = useState<ExpenseRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCustomDates, setShowCustomDates] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.expenses({
        userId: filters.userId,
        categoryId: filters.categoryId,
        source: filters.source,
        type: filters.type,
        from: filters.from,
        to: filters.to,
        q: filters.q,
      });
      setRows(res.expenses);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בטעינה');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const anyFilter = Object.values(filters).some((v) => v !== '');

  const applyPreset = (id: string) => {
    setPreset(id);
    const today = israelToday();
    if (id === 'all') set({ from: '', to: '' });
    else if (id === 'today') set({ from: today, to: today });
    else if (id === '7') set({ from: dateStr(6, today), to: today });
    else if (id === '30') set({ from: dateStr(29, today), to: today });
    else if (id === 'budget' && state?.budget) set({ from: state.budget.startDate, to: state.budget.endDate });
  };

  const totals = useMemo(() => {
    if (!rows) return null;
    return {
      count: rows.length,
      charge: rows.filter((r) => r.type === 'charge').reduce((a, r) => a + r.amountAgorot, 0),
      credit: rows.filter((r) => r.type === 'credit').reduce((a, r) => a + r.amountAgorot, 0),
    };
  }, [rows]);

  // קיבוץ לפי יום – כך רואים תבניות, לא רק רשימה אחת ארוכה
  const grouped = useMemo(() => {
    if (!rows) return [];
    const map = new Map<string, ExpenseRow[]>();
    for (const r of rows) {
      const day = israelDateOf(r.occurredAt);
      map.set(day, [...(map.get(day) ?? []), r]);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [rows]);

  const dayLabel = (day: string) => {
    const today = israelToday();
    if (day === today) return 'היום';
    if (diffDays(day, today) === 1) return 'אתמול';
    return formatDate(day);
  };

  const chipCls = (active: boolean) =>
    cn(
      'min-h-11 shrink-0 cursor-pointer rounded-full px-4 text-sm font-medium transition',
      active ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground shadow-sm',
    );

  return (
    <div className="flex flex-col gap-3">
      <div className="sticky top-0 z-20 -mx-4 bg-background/95 px-4 pb-2 pt-1 backdrop-blur">
        <h1 className="mb-3 text-xl font-bold">עסקאות</h1>
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={filters.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="חיפוש בית עסק או הערה…"
            className="ps-11"
            aria-label="חיפוש"
          />
        </div>
        <div className="mt-3">
          <Tabs
            value={filters.type || 'all'}
            onValueChange={(v) => set({ type: v === 'all' ? '' : v })}
            dir="rtl"
          >
            <TabsList className="grid-cols-3">
              <TabsTrigger value="all">הכל</TabsTrigger>
              <TabsTrigger value="charge">הוצאות</TabsTrigger>
              <TabsTrigger value="credit">זיכויים</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {/* טווח זמן: קיצורים במקום שני שדות תאריך פתוחים */}
      <div className="chip-row" role="group" aria-label="טווח זמן">
        {[
          ['all', 'כל הזמנים'],
          ['today', 'היום'],
          ['7', '7 ימים'],
          ['30', '30 ימים'],
          ...(state?.budget ? [['budget', 'תקופת התקציב']] as const : []),
        ].map(([id, label]) => (
          <button key={id} onClick={() => applyPreset(id)} aria-pressed={preset === id} className={chipCls(preset === id)}>
            {label}
          </button>
        ))}
        <button
          onClick={() => setShowCustomDates((v) => !v)}
          aria-expanded={showCustomDates}
          className={chipCls(showCustomDates)}
        >
          תאריכים מותאמים…
        </button>
      </div>

      {showCustomDates && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">מתאריך</span>
            <Input
              type="date"
              value={filters.from}
              onChange={(e) => {
                setPreset('custom');
                set({ from: e.target.value });
              }}
              aria-label="מתאריך"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">עד תאריך</span>
            <Input
              type="date"
              value={filters.to}
              onChange={(e) => {
                setPreset('custom');
                set({ to: e.target.value });
              }}
              aria-label="עד תאריך"
            />
          </label>
        </div>
      )}

      {/* סינונים כשורות צ'יפים נגליות – לא 6 select-ים צפופים */}
      <div>
        <div className="mb-1 text-xs font-medium text-muted-foreground">משתמש</div>
        <div className="chip-row" role="group" aria-label="סינון לפי משתמש">
          <button onClick={() => set({ userId: '' })} aria-pressed={!filters.userId} className={chipCls(!filters.userId)}>
            הכל
          </button>
          {state?.users.map((u) => (
            <button
              key={u.id}
              onClick={() => set({ userId: u.id })}
              aria-pressed={filters.userId === u.id}
              className={chipCls(filters.userId === u.id)}
            >
              {u.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 text-xs font-medium text-muted-foreground">קטגוריה</div>
        <div className="chip-row" role="group" aria-label="סינון לפי קטגוריה">
          <button onClick={() => set({ categoryId: '' })} aria-pressed={!filters.categoryId} className={chipCls(!filters.categoryId)}>
            הכל
          </button>
          {state?.categories.map((c) => (
            <button
              key={c.id}
              onClick={() => set({ categoryId: String(c.id) })}
              aria-pressed={filters.categoryId === String(c.id)}
              className={chipCls(filters.categoryId === String(c.id))}
            >
              {c.emoji} {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="chip-row" role="group" aria-label="סינון לפי מקור">
        {[
          ['', 'כל המקורות'],
          ['apple_pay', 'אוטומטי (Apple Pay)'],
          ['manual', 'ידני'],
        ].map(([value, label]) => (
          <button
            key={value || 'all'}
            onClick={() => set({ source: value })}
            aria-pressed={filters.source === value}
            className={chipCls(filters.source === value)}
          >
            {label}
          </button>
        ))}
        {anyFilter && (
          <Button variant="secondary" onClick={() => { setFilters(emptyFilters); setPreset('all'); }}>
            ניקוי סינון ✕
          </Button>
        )}
      </div>

      {totals && !loading && (
        <p className="text-sm text-muted-foreground">
          <b className="num text-foreground">{totals.count}</b> עסקאות · הוצאות <span className="num">{formatAgorot(totals.charge)}</span> ·
          זיכויים <span className="num text-emerald-600 dark:text-emerald-400">{formatAgorot(totals.credit)}</span>
        </p>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>
      )}

      {loading && !rows ? (
        <div className="flex flex-col gap-2" aria-label="טוען" role="status">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : rows && rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <SearchX className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">לא נמצאו עסקאות תואמות לסינון</p>
          {anyFilter && (
            <Button variant="secondary" onClick={() => { setFilters(emptyFilters); setPreset('all'); }}>
              ניקוי סינון
            </Button>
          )}
        </Card>
      ) : (
        grouped.map(([day, dayRows]) => (
          <section key={day} aria-label={dayLabel(day)}>
            <h2 className="mb-2 mt-1 text-sm font-semibold text-muted-foreground">{dayLabel(day)}</h2>
            <ul className="flex flex-col gap-2">
              {dayRows.map((tx) => (
                <li key={tx.id}>
                  <Card className="!p-3">
                    <button className="flex w-full items-center gap-3 text-right active:opacity-70" onClick={() => openAdd(tx)}>
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-xl">
                        {tx.categoryEmoji ?? '🧾'}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[15px] font-medium">{tx.merchant}</span>
                          <UserBadge name={tx.userName} />
                        </span>
                        <span className="block text-xs leading-snug text-muted-foreground">
                          {formatTime(tx.occurredAt)}
                          {tx.categoryName ? ` · ${tx.categoryName}` : ''}
                          {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}
                          {tx.source === 'apple_pay' ? ' · אוטומטי' : ''}
                          {tx.recurringRuleId ? ' · 🔁 הוראת קבע' : ''}
                          {tx.notes ? ` · 💬 ${tx.notes}` : ''}
                        </span>
                      </span>
                      <span
                        className={cn('num shrink-0 text-[15px] font-bold', tx.type === 'credit' && 'text-emerald-600 dark:text-emerald-400')}
                        style={{ direction: 'ltr' }}
                      >
                        {tx.type === 'credit' ? formatAgorotSigned(tx.amountAgorot) : formatAgorot(tx.amountAgorot)}
                      </span>
                    </button>
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {rows && rows.length >= 500 && (
        <div className="py-2 text-center text-xs text-muted-foreground">מוצגות עד 500 העסקאות האחרונות</div>
      )}
    </div>
  );
}
