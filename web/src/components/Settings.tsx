import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../App';
import { computeEndDate, israelToday } from '../lib/dates';
import { formatAgorot, formatDate, formatPeriod } from '../lib/format';
import UserBadge from './UserBadge';
import type { BudgetHistoryRow, Category, User } from '../types';
import { Card, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Switch } from './ui/switch';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Badge } from './ui/badge';
import { Copy, Download, KeyRound, Trash2 } from 'lucide-react';
import { cn } from '../lib/utils';

const EMOJI_PRESETS = ['🛒', '🍽️', '🚗', '⛽', '🏠', '💡', '💊', '🎬', '🎁', '📚', '💰', '🏷️'];

export default function Settings() {
  const { state, refresh, dark, setDark } = useApp();
  const budget = state?.budget;

  // טופס תקציב אחד: מצב 'edit' (נוכחי) או 'new' (תקופה חדשה) – לא שני טפסים זהים
  const [mode, setMode] = useState<'edit' | 'new'>('edit');
  const [total, setTotal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDay, setEndDay] = useState('9');
  const [npTotal, setNpTotal] = useState('');
  const [npStart, setNpStart] = useState('');
  const [npEndDay, setNpEndDay] = useState('9');
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetMsg, setBudgetMsg] = useState<string | null>(null);

  const [history, setHistory] = useState<BudgetHistoryRow[]>([]);

  const [newUserName, setNewUserName] = useState('');
  const [userBusy, setUserBusy] = useState(false);
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [keyInfo, setKeyInfo] = useState<{ name: string; key: string } | null>(null);
  const [confirmUserId, setConfirmUserId] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('🏷️');
  const [catMsg, setCatMsg] = useState<string | null>(null);
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [confirmCatId, setConfirmCatId] = useState<number | null>(null);

  useEffect(() => {
    if (budget) {
      setTotal((budget.totalAgorot / 100).toFixed(2));
      setStartDate(budget.startDate);
      setEndDay(String(budget.endDayOfMonth));
    }
    if (!budget) {
      setNpStart(israelToday());
      setNpTotal('3000');
    }
  }, [budget?.id]);

  useEffect(() => {
    void api.budget().then((b) => setHistory(b.history)).catch(() => {});
    void api.categories().then((c) => setCategories(c.categories)).catch(() => {});
  }, []);

  const activeTotal = mode === 'edit' ? total : npTotal;
  const activeStart = mode === 'edit' ? startDate : npStart;
  const activeEndDayRaw = mode === 'edit' ? endDay : npEndDay;
  const activeEndDay = Math.min(28, Math.max(1, Number(activeEndDayRaw) || 9));
  const previewEnd =
    /^\d{4}-\d{2}-\d{2}$/.test(activeStart) ? computeEndDate(activeStart, activeEndDay) : null;

  async function saveBudget() {
    setSavingBudget(true);
    setBudgetMsg(null);
    try {
      if (mode === 'edit') {
        await api.updateBudget({ total: activeTotal.replace(/[₪,\s]/g, ''), startDate: activeStart, endDayOfMonth: activeEndDay });
        setBudgetMsg('✓ התקציב נשמר');
      } else {
        await api.createBudget({ total: activeTotal.replace(/[₪,\s]/g, ''), startDate: activeStart, endDayOfMonth: activeEndDay });
        setBudgetMsg('✓ תקופה חדשה נוצרה');
        void api.budget().then((b) => setHistory(b.history));
      }
      await refresh();
    } catch (err) {
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה בשמירה');
    } finally {
      setSavingBudget(false);
    }
  }

  async function addUser() {
    const name = newUserName.trim();
    if (!name) return;
    setUserBusy(true);
    setUserMsg(null);
    try {
      await api.createUser(name);
      setNewUserName('');
      await refresh();
    } catch (err) {
      setUserMsg(err instanceof Error ? err.message : 'שגיאה בהוספת משתמש');
    } finally {
      setUserBusy(false);
    }
  }

  async function removeUser(u: User) {
    if (confirmUserId !== u.id) {
      setConfirmUserId(u.id);
      return;
    }
    setConfirmUserId(null);
    try {
      await api.deleteUser(u.id);
      await refresh();
    } catch (err) {
      setUserMsg(err instanceof Error ? err.message : 'שגיאה במחיקת משתמש');
    }
  }

  async function generateDeviceKey(u: User) {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const key = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
    const hash = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    setUserBusy(true);
    try {
      await api.createDeviceKey(u.id, hash);
      setKeyInfo({ name: u.name, key });
      await refresh();
    } catch (err) {
      setUserMsg(err instanceof Error ? err.message : 'שגיאה ביצירת מפתח');
    } finally {
      setUserBusy(false);
    }
  }

  async function revokeKey(u: User) {
    try {
      await api.revokeDeviceKey(u.id);
      await refresh();
    } catch (err) {
      setUserMsg(err instanceof Error ? err.message : 'שגיאה בביטול מפתח');
    }
  }

  async function copyKey(key: string) {
    try {
      await navigator.clipboard.writeText(key);
    } catch {
      /* דפדפן חסום – מעתיקים ידנית */
    }
  }

  async function addCategory() {
    const name = newCatName.trim();
    if (!name) return;
    setCatMsg(null);
    try {
      await api.createCategory(name, newCatEmoji);
      setNewCatName('');
      setCategories((await api.categories()).categories);
      await refresh();
    } catch (err) {
      setCatMsg(err instanceof Error ? err.message : 'שגיאה ביצירת קטגוריה');
    }
  }

  async function saveCategoryRename(cat: Category) {
    if (!editingCatName.trim()) return;
    try {
      await api.updateCategory(cat.id, { name: editingCatName.trim() });
      setCategories((await api.categories()).categories);
      setEditingCatId(null);
      await refresh();
    } catch (err) {
      setCatMsg(err instanceof Error ? err.message : 'שגיאה בעדכון');
    }
  }

  async function deleteCategory(cat: Category) {
    if (confirmCatId !== cat.id) {
      setConfirmCatId(cat.id);
      return;
    }
    setConfirmCatId(null);
    try {
      await api.deleteCategory(cat.id);
      setCategories((await api.categories()).categories);
      await refresh();
    } catch (err) {
      setCatMsg(err instanceof Error ? err.message : 'שגיאה במחיקה');
    }
  }

  const field = (label: string, input: React.ReactNode) => (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-muted-foreground">{label}</span>
      {input}
    </label>
  );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">הגדרות</h1>

      {/* ניווט־עוגנים: במקום גלילה אחת של יותר מ־2,000px */}
      <nav className="chip-row sticky top-0 z-20 bg-background/95 py-1 backdrop-blur" aria-label="סעיפי הגדרות">
        {[
          ['budget', 'תקציב'],
          ['users', 'משתמשים ומפתחות'],
          ['categories', 'קטגוריות'],
          ['history', 'היסטוריה'],
          ['export', 'גיבוי ואוטומציה'],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="flex min-h-11 shrink-0 items-center rounded-full bg-card px-4 text-sm font-medium shadow-sm">
            {label}
          </a>
        ))}
      </nav>

      {/* תקציב – טופס אחד, שני מצבים */}
      <Card id="budget">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle>תקציב</CardTitle>
          {budget && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <span dir="ltr">{formatDate(budget.startDate)}</span>
              <span aria-hidden="true">–</span>
              <span dir="ltr">{formatDate(budget.endDate)}</span>
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {mode === 'edit'
            ? 'עריכה מעדכנת את התקופה הנוכחית במקום.'
            : 'תקופה חדשה מתחילה מאפס – הסכום והתאריכים שלה, בלי יתרה מהקודמת.'}
        </p>
        <Tabs value={mode} onValueChange={(v) => setMode(v as 'edit' | 'new')} dir="rtl" className="mt-3">
          <TabsList className="grid-cols-2">
            <TabsTrigger value="edit" disabled={!budget}>תקופה נוכחית</TabsTrigger>
            <TabsTrigger value="new">תקופה חדשה</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="mt-4 flex flex-col gap-3">
          {field(
            'סה״כ תקציב לתקופה (₪)',
            <Input
              inputMode="decimal"
              value={activeTotal}
              onChange={(e) => (mode === 'edit' ? setTotal(e.target.value) : setNpTotal(e.target.value))}
              placeholder="3000"
            />,
          )}
          <div className="grid grid-cols-2 gap-2">
            {field(
              'תאריך התחלה',
              <Input
                type="date"
                value={activeStart}
                onChange={(e) => (mode === 'edit' ? setStartDate(e.target.value) : setNpStart(e.target.value))}
              />,
            )}
            {field(
              'יום סיום בחודש (1–28)',
              <Input
                type="number"
                min={1}
                max={28}
                value={activeEndDayRaw}
                onChange={(e) => (mode === 'edit' ? setEndDay(e.target.value) : setNpEndDay(e.target.value))}
              />,
            )}
          </div>
          {previewEnd && (
            <p className="text-xs text-muted-foreground">
              התקופה תסתיים ב־<b>{formatDate(previewEnd)}</b> (יום {activeEndDay} לחודש)
            </p>
          )}
          <Button
            size="lg"
            className="w-full"
            disabled={savingBudget || (mode === 'edit' && !budget) || !activeTotal.trim() || !activeStart}
            onClick={() => void saveBudget()}
          >
            {savingBudget ? 'שומר…' : mode === 'edit' ? 'שמירת תקציב' : 'יצירת תקופה חדשה'}
          </Button>
          {budgetMsg && <p className="text-center text-sm font-medium">{budgetMsg}</p>}
          {mode === 'edit' && budget?.state && (
            <div className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">
              נוצלו עד כה <span className="num">{formatAgorot(budget.state.spentAgorot)}</span> מתוך{' '}
              <span className="num">{formatAgorot(budget.state.totalAgorot)}</span> · זמין{' '}
              <span className="num">{formatAgorot(budget.state.availableAgorot)}</span>
            </div>
          )}
        </div>
      </Card>

      {/* העדפות: רק מצב כהה – בחירת “המשתמש שלי” כבר במסך הבית */}
      <Card>
        <CardTitle className="mb-2">העדפות</CardTitle>
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm">מצב כהה</span>
          <Switch checked={dark} onCheckedChange={setDark} aria-label="מצב כהה" />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">המשתמש הפעיל להוצאות ידניות נבחר במסך הבית.</p>
      </Card>

      {/* משתמשים ומפתחות */}
      <Card id="users">
        <CardTitle className="mb-1">משתמשים ומפתחות מכשיר</CardTitle>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          לכל משתמש אפשר ליצור <b>מפתח מכשיר</b> – הסיסמה של ה־Shortcut באייפון. המפתח נוצר בדפדפן ונשלח רק כהאש
          (SHA-256), ומוצג פעם אחת בלבד.
        </p>
        <ul className="mb-3 flex flex-col gap-2">
          {state?.users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-muted p-3">
              <UserBadge name={u.name} />
              {u.hasDeviceKey ? (
                <Badge variant="success">✓ מפתח פעיל</Badge>
              ) : (
                <Badge variant="warning">ללא מפתח</Badge>
              )}
              <span className="ms-auto flex gap-2">
                <Button size="sm" disabled={userBusy} onClick={() => void generateDeviceKey(u)}>
                  <KeyRound className="h-4 w-4" aria-hidden="true" /> {u.hasDeviceKey ? 'מפתח חדש' : 'יצירת מפתח'}
                </Button>
                {u.hasDeviceKey && (
                  <Button size="sm" variant="secondary" disabled={userBusy} onClick={() => void revokeKey(u)}>
                    ביטול
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={confirmUserId === u.id ? 'destructive' : 'ghost'}
                  className={confirmUserId === u.id ? '' : 'text-destructive'}
                  disabled={userBusy}
                  onClick={() => void removeUser(u)}
                >
                  {confirmUserId === u.id ? 'בטוח? מחיקה' : 'מחיקה'}
                </Button>
              </span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            placeholder="שם משתמש חדש…"
            onKeyDown={(e) => e.key === 'Enter' && void addUser()}
            aria-label="שם משתמש חדש"
          />
          <Button disabled={userBusy || !newUserName.trim()} onClick={() => void addUser()} className="shrink-0">
            הוספה
          </Button>
        </div>
        {userMsg && <p className="mt-2 text-sm font-medium">{userMsg}</p>}
        {keyInfo && (
          <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950/40">
            <div className="mb-1 text-sm font-semibold text-amber-800 dark:text-amber-300">
              המפתח של {keyInfo.name} — העתיקו עכשיו!
            </div>
            <p className="mb-2 text-xs leading-relaxed text-amber-700 dark:text-amber-400">
              זהו המפתח היחיד שיוצג. שמרו אותו והדביקו ב־Shortcut (Authorization: Bearer …).
            </p>
            <code className="num mb-2 block break-all rounded-lg bg-card px-2 py-1.5 text-xs">{keyInfo.key}</code>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void copyKey(keyInfo.key)}>
                <Copy className="h-4 w-4" aria-hidden="true" /> העתקה
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setKeyInfo(null)}>
                סגירה
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* קטגוריות */}
      <Card id="categories">
        <CardTitle className="mb-3">קטגוריות</CardTitle>
        <ul className="mb-4 flex flex-col gap-2">
          {categories.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-muted p-3">
              <span className="text-lg" aria-hidden="true">{c.emoji}</span>
              {editingCatId === c.id ? (
                <>
                  <Input
                    value={editingCatName}
                    onChange={(e) => setEditingCatName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void saveCategoryRename(c)}
                    className="min-h-11 flex-1"
                    aria-label="שם קטגוריה חדש"
                  />
                  <Button size="sm" onClick={() => void saveCategoryRename(c)}>שמירה</Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditingCatId(null)}>ביטול</Button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-sm font-medium">{c.name}</span>
                  {c.isCustom === 1 && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => { setEditingCatId(c.id); setEditingCatName(c.name); setConfirmCatId(null); }}
                      >
                        עריכה
                      </Button>
                      <Button
                        size="sm"
                        variant={confirmCatId === c.id ? 'destructive' : 'ghost'}
                        className={confirmCatId === c.id ? '' : 'text-destructive'}
                        onClick={() => void deleteCategory(c)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" /> {confirmCatId === c.id ? 'בטוח?' : 'מחיקה'}
                      </Button>
                    </>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2" role="group" aria-label="בחירת אמוג׳י לקטגוריה">
          {EMOJI_PRESETS.map((e) => (
            <button
              key={e}
              type="button"
              aria-pressed={newCatEmoji === e}
              onClick={() => setNewCatEmoji(e)}
              className={cn(
                'flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-xl transition',
                newCatEmoji === e ? 'bg-primary text-primary-foreground' : 'bg-muted',
              )}
            >
              {e}
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <Input
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="קטגוריה חדשה…"
            onKeyDown={(e) => e.key === 'Enter' && void addCategory()}
            aria-label="שם קטגוריה חדשה"
            className="flex-1"
          />
          <Button onClick={() => void addCategory()} className="shrink-0">
            הוספה
          </Button>
        </div>
        {catMsg && <p className="mt-2 text-sm font-medium">{catMsg}</p>}
      </Card>

      {/* היסטוריית תקופות */}
      {history.length > 0 && (
        <Card id="history">
          <CardTitle className="mb-3">תקופות קודמות</CardTitle>
          <ul className="flex flex-col gap-2">
            {history.map((h) => (
              <li key={h.id} className="rounded-xl bg-muted p-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{formatPeriod(h.startDate, h.endDate)}</span>
                  <span className="num">{formatAgorot(h.totalAgorot)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-sm">
                  <span>נוצלו: <span className="num">{formatAgorot(h.spentAgorot)}</span></span>
                  <span
                    className={cn(
                      'font-bold',
                      h.finalAvailableAgorot >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
                    )}
                  >
                    {h.finalAvailableAgorot >= 0 ? 'נחסך ' : 'חריגה '}
                    <span className="num">{formatAgorot(Math.abs(h.finalAvailableAgorot))}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* גיבוי ואוטומציה – כרטיס אחד במקום שניים */}
      <Card id="export">
        <CardTitle className="mb-2">גיבוי ואוטומציה</CardTitle>
        <a
          href="/api/export.csv"
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-muted px-4 text-sm font-semibold text-foreground active:scale-[0.98]"
        >
          <Download className="h-4 w-4" aria-hidden="true" /> הורדת כל העסקאות (CSV)
        </a>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          עסקאות מוכרות נכנסות אוטומטית דרך Shortcut באייפון ששולח POST ל־
          <code className="mx-1 rounded bg-muted px-1 py-0.5 text-xs">/api/transactions</code> עם מפתח המכשיר. המדריך
          להגדרת ה־Shortcut נמצא ב־README הפרויקט.
        </p>
      </Card>
    </div>
  );
}
