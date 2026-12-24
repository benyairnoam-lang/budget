import { useState } from 'react';
import { Drawer } from 'vaul';
import { api, type ExpenseInput } from '../api';
import { useApp } from '../App';
import { localInputToISO, nowLocalInput } from '../lib/dates';
import { cleanAmountInput, formatAgorot, formatDateTime } from '../lib/format';
import type { DuplicateRow, ExpenseRow } from '../types';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { cn } from '../lib/utils';

interface Props {
  editing: ExpenseRow | null;
  onClose: () => void;
  onSaved: () => void;
}

const PAYMENT_PRESETS = ['Apple Pay', 'Bit', 'אשראי', 'מזומן'];

export default function AddExpense({ editing, onClose, onSaved }: Props) {
  const { state, userId, refresh } = useApp();

  const [merchant, setMerchant] = useState(editing?.merchant ?? '');
  const [amount, setAmount] = useState(editing ? (editing.amountAgorot / 100).toFixed(2) : '');
  const [categoryId, setCategoryId] = useState<string>(
    editing?.categoryId != null ? String(editing.categoryId) : '',
  );
  const [paymentPreset, setPaymentPreset] = useState<string>(() =>
    editing?.paymentMethod && PAYMENT_PRESETS.includes(editing.paymentMethod) ? editing.paymentMethod : '',
  );
  const [paymentCustom, setPaymentCustom] = useState<string>(() =>
    editing?.paymentMethod && !PAYMENT_PRESETS.includes(editing.paymentMethod) ? editing.paymentMethod : '',
  );
  const paymentMethod = paymentPreset === 'אחר…' ? paymentCustom : paymentPreset;
  const [when, setWhen] = useState(editing ? isoToInput(editing.occurredAt) : nowLocalInput());
  const [isCredit, setIsCredit] = useState(editing?.type === 'credit');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [showMore, setShowMore] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateRow[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function buildPayload(): ExpenseInput | null {
    const m = merchant.trim();
    const a = cleanAmountInput(amount);
    if (!m) {
      setError('צריך להזין בית עסק / תיאור');
      return null;
    }
    if (!a || Number(a.replace(',', '.')) <= 0) {
      setError('צריך להזין סכום תקין');
      return null;
    }
    if (!userId) {
      setError('בחרו משתמש (במסך הבית)');
      return null;
    }
    setError(null);
    return {
      merchant: m,
      amount: a,
      type: isCredit ? 'credit' : 'charge',
      userId,
      categoryId: categoryId === '' ? null : Number(categoryId),
      paymentMethod: paymentMethod.trim() || null,
      occurredAt: localInputToISO(when),
      notes: notes.trim() || null,
    };
  }

  async function save(force = false) {
    const payload = buildPayload();
    if (!payload) return;
    setSaving(true);
    try {
      if (!force) {
        const res = await api.checkDuplicate(payload.merchant, payload.amount);
        const others = res.duplicates.filter((d) => d.id !== editing?.id);
        if (others.length > 0) {
          setDuplicates(others);
          setSaving(false);
          return;
        }
      }
      if (editing) {
        await api.updateExpense(editing.id, payload);
      } else {
        await api.createExpense(payload);
      }
      await refresh();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בשמירה');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!editing || !confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await api.deleteExpense(editing.id);
      await refresh();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה במחיקה');
      setSaving(false);
    }
  }

  const chipCls = (active: boolean) =>
    cn(
      'min-h-11 cursor-pointer rounded-full px-3.5 py-2 text-sm font-medium transition',
      active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
    );

  return (
    <Drawer.Root open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-card p-5 pb-safe outline-none">
          <Drawer.Handle className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-border" />
          <div className="mb-4 flex items-center justify-between">
            <Drawer.Title className="text-lg font-bold">{editing ? 'עריכת עסקה' : 'הוספת הוצאה'}</Drawer.Title>
            <Drawer.Description className="sr-only">טופס הוספת או עריכת עסקה</Drawer.Description>
            <button
              onClick={onClose}
              className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground active:bg-muted"
              aria-label="סגירה"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-col gap-4">
            {/* 1 · סכום – השדה הראשון, עם ₪ בפנים */}
            <Field label="סכום (₪) *">
              <div className="relative">
                <Input
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="num pe-10 text-2xl font-bold"
                  aria-label="סכום בשקלים"
                />
                <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-xl font-bold text-muted-foreground" aria-hidden="true">
                  ₪
                </span>
              </div>
            </Field>

            {/* 2 · בית עסק */}
            <Field label="בית עסק / תיאור *">
              <Input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="לדוגמה: רמי לוי" />
            </Field>

            {/* 3 · קטגוריה כצ'יפים – זיהוי, לא זיכרון */}
            <Field label="קטגוריה">
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={categoryId === ''} onClick={() => setCategoryId('')} className={chipCls(categoryId === '')}>
                  לא מסווג
                </button>
                {state?.categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={categoryId === String(c.id)}
                    onClick={() => setCategoryId(String(c.id))}
                    className={chipCls(categoryId === String(c.id))}
                  >
                    {c.emoji} {c.name}
                  </button>
                ))}
              </div>
            </Field>

            {/* 4 · אמצעי תשלום */}
            <Field label="אמצעי תשלום">
              <div className="flex flex-wrap gap-2">
                {[...PAYMENT_PRESETS, 'אחר…'].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={paymentPreset === opt}
                    onClick={() => setPaymentPreset(opt)}
                    className={chipCls(paymentPreset === opt)}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              {paymentPreset === 'אחר…' && (
                <Input value={paymentCustom} onChange={(e) => setPaymentCustom(e.target.value)} placeholder="לדוגמה: הוראת קבע" className="mt-2" />
              )}
            </Field>

            {/* 5 · סוג */}
            <Tabs value={isCredit ? 'credit' : 'charge'} onValueChange={(v) => setIsCredit(v === 'credit')} dir="rtl">
              <TabsList className="grid-cols-2">
                <TabsTrigger value="charge">הוצאה</TabsTrigger>
                <TabsTrigger value="credit">זיכוי / החזר</TabsTrigger>
              </TabsList>
            </Tabs>

            {/* פרטים נוספים – מקופלים כברירת מחדל (תאריך כבר “עכשיו”) */}
            <button
              type="button"
              aria-expanded={showMore}
              onClick={() => setShowMore((v) => !v)}
              className="min-h-11 text-sm font-semibold text-primary"
            >
              {showMore ? 'הסרת פרטים נוספים ⌃' : 'פרטים נוספים: תאריך, שעה, הערה ⌄'}
            </button>
            {showMore && (
              <div className="flex flex-col gap-4">
                <Field label="תאריך ושעה">
                  <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                </Field>
                <Field label="הערות">
                  <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="לא חובה" />
                </Field>
              </div>
            )}

            {duplicates && duplicates.length > 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950/40">
                <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" /> נמצאו עסקאות דומות לאחרונה:
                </div>
                <ul className="mb-2 flex flex-col gap-1 text-xs text-amber-800 dark:text-amber-300">
                  {duplicates.map((d) => (
                    <li key={d.id}>
                      {d.merchant} · {formatAgorot(d.amountAgorot)} · {d.userName ?? 'לא צוין'} · {formatDateTime(d.occurredAt)}
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    className="flex-1 bg-amber-600 text-white hover:bg-amber-600"
                    onClick={() => { setDuplicates(null); void save(true); }}
                  >
                    זו עסקה אחרת – שמרו
                  </Button>
                  <Button variant="secondary" className="flex-1" onClick={() => setDuplicates(null)}>
                    ביטול
                  </Button>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>
            )}

            <div className="sticky bottom-0 flex flex-col gap-2 bg-card pb-1 pt-2">
              <Button size="lg" className="w-full" disabled={saving} onClick={() => void save(false)}>
                {saving ? 'שומר…' : editing ? 'שמירת שינויים' : 'הוספת עסקה'}
              </Button>
              {editing && (
                <Button
                  variant={confirmDelete ? 'destructive' : 'ghost'}
                  className={confirmDelete ? '' : 'text-destructive'}
                  disabled={saving}
                  onClick={() => void remove()}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {confirmDelete ? 'בטוח? לחצו שוב למחיקה סופית' : 'מחיקת עסקה'}
                </Button>
              )}
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function isoToInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
