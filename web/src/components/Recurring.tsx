import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type RecurringInput } from '../api';
import { useApp } from '../App';
import { israelToday } from '../lib/dates';
import { formatAgorot, formatAgorotSigned, formatDate } from '../lib/format';
import { frequencyLabel, nextOccurrence, WEEKDAY_NAMES } from '../lib/recurring';
import type { RecurringRule } from '../types';
import { Card, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Skeleton } from './ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Pause, Pencil, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import { cn } from '../lib/utils';

const PAYMENT_PRESETS = ['Apple Pay', 'Bit', 'אשראי', 'מזומן'];

interface FormState {
  merchant: string;
  amount: string;
  type: 'charge' | 'credit';
  userId: string;
  categoryId: string;
  paymentPreset: string;
  paymentCustom: string;
  frequency: 'weekly' | 'monthly';
  weekday: number;
  dayOfMonth: string;
  startDate: string;
  endDate: string;
}

const emptyForm = (userId: string): FormState => ({
  merchant: '',
  amount: '',
  type: 'charge',
  userId,
  categoryId: '',
  paymentPreset: '',
  paymentCustom: '',
  frequency: 'monthly',
  weekday: 0,
  dayOfMonth: '9',
  startDate: israelToday(),
  endDate: '',
});

export default function Recurring() {
  const { state, userId, refresh } = useApp();
  const [rules, setRules] = useState<RecurringRule[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<RecurringRule | null | undefined>(undefined); // undefined = סגור, null = חדש
  const [form, setForm] = useState<FormState>(() => emptyForm(userId));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.recurring();
      setRules(res.rules);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בטעינה');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm(userId));
    setFormError(null);
    setConfirmDeleteId(null);
  };

  const openEdit = (rule: RecurringRule) => {
    setEditing(rule);
    setForm({
      merchant: rule.merchant,
      amount: (rule.amountAgorot / 100).toFixed(2),
      type: rule.type,
      userId: rule.userId,
      categoryId: rule.categoryId != null ? String(rule.categoryId) : '',
      paymentPreset: rule.paymentMethod && PAYMENT_PRESETS.includes(rule.paymentMethod) ? rule.paymentMethod : rule.paymentMethod ? 'אחר…' : '',
      paymentCustom: rule.paymentMethod && !PAYMENT_PRESETS.includes(rule.paymentMethod) ? rule.paymentMethod : '',
      frequency: rule.frequency,
      weekday: rule.weekday ?? 0,
      dayOfMonth: String(rule.dayOfMonth ?? 9),
      startDate: rule.startDate,
      endDate: rule.endDate ?? '',
    });
    setFormError(null);
    setConfirmDeleteId(null);
  };

  const preview = useMemo(
    () =>
      nextOccurrence(
        {
          frequency: form.frequency,
          weekday: form.weekday,
          dayOfMonth: form.dayOfMonth ? Number(form.dayOfMonth) : null,
          startDate: form.startDate || israelToday(),
          endDate: form.endDate || null,
        },
        israelToday(),
      ),
    [form],
  );

  async function save() {
    if (!form.merchant.trim()) return setFormError('שם בית עסק / תיאור חובה');
    if (!form.amount || Number(form.amount.replace(',', '.')) <= 0) return setFormError('סכום תקין חובה');
    if (!form.userId) return setFormError('בחרו משתמש');
    if (form.frequency === 'monthly') {
      const d = Number(form.dayOfMonth);
      if (!Number.isInteger(d) || d < 1 || d > 28) return setFormError('יום בחודש חייב להיות בין 1 ל־28');
    }
    if (form.endDate && form.endDate < form.startDate) return setFormError('תאריך הסיום חייב להיות אחרי ההתחלה');
    const payload: RecurringInput = {
      merchant: form.merchant.trim(),
      amount: form.amount,
      type: form.type,
      userId: form.userId,
      categoryId: form.categoryId === '' ? null : Number(form.categoryId),
      paymentMethod: form.paymentPreset === 'אחר…' ? form.paymentCustom.trim() || null : form.paymentPreset || null,
      frequency: form.frequency,
      weekday: form.frequency === 'weekly' ? form.weekday : null,
      dayOfMonth: form.frequency === 'monthly' ? Number(form.dayOfMonth) : null,
      startDate: form.startDate,
      endDate: form.endDate || null,
    };
    setSaving(true);
    try {
      if (editing) await api.updateRecurring(editing.id, payload);
      else await api.createRecurring(payload);
      setEditing(undefined);
      await load();
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'שגיאה בשמירה');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(rule: RecurringRule) {
    try {
      await api.updateRecurring(rule.id, { active: !rule.active });
      await load();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בעדכון');
    }
  }

  async function remove(rule: RecurringRule) {
    if (confirmDeleteId !== rule.id) {
      setConfirmDeleteId(rule.id);
      return;
    }
    setConfirmDeleteId(null);
    try {
      await api.deleteRecurring(rule.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה במחיקה');
    }
  }

  const chipCls = (active: boolean) =>
    cn(
      'min-h-11 cursor-pointer rounded-full px-3.5 py-2 text-sm font-medium transition',
      active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">הוראות קבע</h1>
        <Button onClick={openNew} disabled={editing !== undefined}>
          <Plus className="h-4 w-4" aria-hidden="true" /> הוראה חדשה
        </Button>
      </div>
      <p className="-mt-1 text-sm leading-relaxed text-muted-foreground">
        הוצאות קבועות (שכירות, מנוי, חשמל) שנוצרות אוטומטית בתקציב ובסטטיסטיקות ביום המתאים. מחיקת הוראה לא
        תמחק עסקאות שכבר נוצרו.
      </p>

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>
      )}

      {editing !== undefined && (
        <Card className="border-primary/40">
          <CardTitle className="mb-4">{editing ? 'עריכת הוראת קבע' : 'הוראה קבועה חדשה'}</CardTitle>
          <div className="flex flex-col gap-4">
            <Field label="סכום (₪) *">
              <div className="relative">
                <Input
                  inputMode="decimal"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  placeholder="0.00"
                  className="num pe-10 text-2xl font-bold"
                />
                <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-xl font-bold text-muted-foreground" aria-hidden="true">₪</span>
              </div>
            </Field>
            <Field label="בית עסק / תיאור *">
              <Input value={form.merchant} onChange={(e) => setForm({ ...form, merchant: e.target.value })} placeholder="לדוגמה: שכירות דירה" />
            </Field>
            <Field label="קטגוריה">
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={form.categoryId === ''} onClick={() => setForm({ ...form, categoryId: '' })} className={chipCls(form.categoryId === '')}>לא מסווג</button>
                {state?.categories.map((c) => (
                  <button key={c.id} type="button" aria-pressed={form.categoryId === String(c.id)} onClick={() => setForm({ ...form, categoryId: String(c.id) })} className={chipCls(form.categoryId === String(c.id))}>
                    {c.emoji} {c.name}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="אמצעי תשלום">
              <div className="flex flex-wrap gap-2">
                {[...PAYMENT_PRESETS, 'אחר…'].map((opt) => (
                  <button key={opt} type="button" aria-pressed={form.paymentPreset === opt} onClick={() => setForm({ ...form, paymentPreset: opt })} className={chipCls(form.paymentPreset === opt)}>{opt}</button>
                ))}
              </div>
              {form.paymentPreset === 'אחר…' && (
                <Input value={form.paymentCustom} onChange={(e) => setForm({ ...form, paymentCustom: e.target.value })} placeholder="לדוגמה: הוראת קבע" className="mt-2" />
              )}
            </Field>
            <Tabs value={form.type} onValueChange={(v) => setForm({ ...form, type: v as 'charge' | 'credit' })} dir="rtl">
              <TabsList className="grid-cols-2">
                <TabsTrigger value="charge">הוצאה חוזרת</TabsTrigger>
                <TabsTrigger value="credit">זיכוי חוזר</TabsTrigger>
              </TabsList>
            </Tabs>
            <Field label="למי">
              <div className="flex flex-wrap gap-2">
                {state?.users.map((u) => (
                  <button key={u.id} type="button" aria-pressed={form.userId === u.id} onClick={() => setForm({ ...form, userId: u.id })} className={chipCls(form.userId === u.id)}>{u.name}</button>
                ))}
              </div>
            </Field>
            <Tabs value={form.frequency} onValueChange={(v) => setForm({ ...form, frequency: v as 'weekly' | 'monthly' })} dir="rtl">
              <TabsList className="grid-cols-2">
                <TabsTrigger value="monthly">כל חודש</TabsTrigger>
                <TabsTrigger value="weekly">כל שבוע</TabsTrigger>
              </TabsList>
            </Tabs>
            {form.frequency === 'weekly' ? (
              <Field label="יום בשבוע">
                <div className="flex flex-wrap gap-2">
                  {WEEKDAY_NAMES.map((name, i) => (
                    <button key={name} type="button" aria-pressed={form.weekday === i} onClick={() => setForm({ ...form, weekday: i })} className={chipCls(form.weekday === i)}>{name}</button>
                  ))}
                </div>
              </Field>
            ) : (
              <Field label="יום בחודש (1–28)">
                <Input type="number" min={1} max={28} value={form.dayOfMonth} onChange={(e) => setForm({ ...form, dayOfMonth: e.target.value })} />
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="מתאריך">
                <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
              </Field>
              <Field label="עד תאריך (לא חובה)">
                <Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
              </Field>
            </div>
            <p className="rounded-xl bg-muted px-3 py-2 text-sm">
              {preview ? (
                <>
                  ההתרחשות הבאה: <b>{formatDate(preview)}</b> ·{' '}
                  {frequencyLabel({ frequency: form.frequency, weekday: form.weekday, dayOfMonth: Number(form.dayOfMonth) || null })}
                </>
              ) : (
                'אין התרחשות עתידית בתחומים שנבחרו.'
              )}
            </p>
            {formError && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{formError}</div>
            )}
            <div className="flex gap-2">
              <Button size="lg" className="flex-1" disabled={saving} onClick={() => void save()}>
                {saving ? 'שומר…' : editing ? 'שמירת שינויים' : 'יצירת הוראה'}
              </Button>
              <Button size="lg" variant="secondary" onClick={() => setEditing(undefined)}>ביטול</Button>
            </div>
          </div>
        </Card>
      )}

      {!rules ? (
        <div className="flex flex-col gap-3" aria-label="טוען" role="status">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : rules.length === 0 && editing === undefined ? (
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <Repeat className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">אין עדיין הוראות קבע. הוסיפו למשל שכירות או מנוי חוזר.</p>
          <Button onClick={openNew}><Plus className="h-4 w-4" aria-hidden="true" /> הוראה ראשונה</Button>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {rules.map((rule) => (
            <li key={rule.id}>
              <Card className="!p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted text-xl" aria-hidden="true">
                    {rule.categoryEmoji ?? '🔁'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[15px] font-semibold">{rule.merchant}</span>
                      {!rule.active && <Badge variant="warning">מושהה</Badge>}
                      {rule.active && rule.isEnded && <Badge variant="muted">הסתיים</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                      {frequencyLabel(rule)}
                      {rule.categoryName ? ` · ${rule.categoryName}` : ''}
                      {rule.userName ? ` · ${rule.userName}` : ''}
                      {rule.paymentMethod ? ` · ${rule.paymentMethod}` : ''}
                    </p>
                    <p className="mt-1 text-sm">
                      {rule.active && rule.nextOccurrence ? (
                        <>
                          הבאה: <b>{formatDate(rule.nextOccurrence)}</b>
                          {rule.endDate ? ` · עד ${formatDate(rule.endDate)}` : ''}
                        </>
                      ) : rule.active ? (
                        'אין התרחשות עתידית.'
                      ) : (
                        'מושהה — ההתרחשויות לא נוצרות.'
                      )}
                    </p>
                  </div>
                  <span className={cn('num shrink-0 text-[15px] font-bold', rule.type === 'credit' && 'text-emerald-600 dark:text-emerald-400')} style={{ direction: 'ltr' }}>
                    {rule.type === 'credit' ? formatAgorotSigned(rule.amountAgorot) : formatAgorot(rule.amountAgorot)}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button size="sm" variant="secondary" onClick={() => void toggleActive(rule)}>
                    {rule.active ? <><Pause className="h-4 w-4" aria-hidden="true" /> השהיה</> : <><Play className="h-4 w-4" aria-hidden="true" /> חידוש</>}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => openEdit(rule)}>
                    <Pencil className="h-4 w-4" aria-hidden="true" /> עריכה
                  </Button>
                  <Button size="sm" variant={confirmDeleteId === rule.id ? 'destructive' : 'ghost'} className={confirmDeleteId === rule.id ? '' : 'text-destructive'} onClick={() => void remove(rule)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" /> {confirmDeleteId === rule.id ? 'בטוח? מחיקה' : 'מחיקה'}
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
