import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../App';
import { computeEndDate, israelToday } from '../lib/dates';
import { formatAgorot, formatDate, formatPeriod, cleanAmountInput } from '../lib/format';
import UserBadge from './UserBadge';
import type { BudgetHistoryRow, Category, StandingOrder, User } from '../types';

export default function Settings() {
  const { state, refresh, userId, setUserId, dark, setDark } = useApp();
  const budget = state?.budget;

  const [total, setTotal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDay, setEndDay] = useState('9');
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetMsg, setBudgetMsg] = useState<string | null>(null);

  const [history, setHistory] = useState<BudgetHistoryRow[]>([]);

  // טופס תקופה חדשה
  const [npTotal, setNpTotal] = useState('');
  const [npStart, setNpStart] = useState('');
  const [npEndDay, setNpEndDay] = useState('9');
  const [npSaving, setNpSaving] = useState(false);

  // ניהול משתמשים + מפתחות מכשיר
  const [newUserName, setNewUserName] = useState('');
  const [userBusy, setUserBusy] = useState(false);
  const [keyInfo, setKeyInfo] = useState<{ name: string; key: string } | null>(null);

  // הוראות קבע
  const [soName, setSoName] = useState('');
  const [soAmount, setSoAmount] = useState('');
  const [soCategory, setSoCategory] = useState('');
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [soSaving, setSoSaving] = useState(false);
  const [soMsg, setSoMsg] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('🏷️');

  useEffect(() => {
    if (budget) {
      setTotal((budget.totalAgorot / 100).toFixed(2));
      setStartDate(budget.startDate);
      setEndDay(String(budget.endDayOfMonth));
    }
    if (!budget) {
      const t = israelToday();
      setNpStart(t);
      setNpTotal('3000');
    }
  }, [budget?.id]);

  useEffect(() => {
    void api.budget().then((b) => setHistory(b.history)).catch(() => {});
    void api.categories().then((c) => setCategories(c.categories)).catch(() => {});
  }, []);

  const endDayNum = Math.min(28, Math.max(1, Number(endDay) || 9));
  const previewEnd = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? computeEndDate(startDate, endDayNum) : null;

  async function saveBudget() {
    setSavingBudget(true);
    setBudgetMsg(null);
    try {
      await api.updateBudget({ total: total.replace(/[₪,\s]/g, ''), startDate, endDayOfMonth: endDayNum });
      setBudgetMsg('✓ התקציב נשמר');
      await refresh();
    } catch (err) {
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה בשמירה');
    } finally {
      setSavingBudget(false);
    }
  }

  async function createNewPeriod() {
    setNpSaving(true);
    setBudgetMsg(null);
    try {
      const day = Math.min(28, Math.max(1, Number(npEndDay) || 9));
      await api.createBudget({
        total: npTotal.replace(/[₪,\s]/g, ''),
        startDate: npStart,
        endDayOfMonth: day,
      });
      setBudgetMsg('✓ תקופה חדשה נוצרה');
      await refresh();
      void api.budget().then((b) => setHistory(b.history));
    } catch (err) {
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה ביצירת תקופה');
    } finally {
      setNpSaving(false);
    }
  }

  async function addUser() {
    const name = newUserName.trim();
    if (!name) return;
    setUserBusy(true);
    try {
      await api.createUser(name);
      setNewUserName('');
      await refresh();
    } catch (err) {
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה בהוספת משתמש');
    } finally {
      setUserBusy(false);
    }
  }

  async function removeUser(u: User) {
    if (!window.confirm(`למחוק את המשתמש "${u.name}"?`)) return;
    try {
      await api.deleteUser(u.id);
      await refresh();
    } catch (err) {
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה במחיקת משתמש');
    }
  }

  /** יצירת מפתח מכשיר בצד הלקוח: המפתח נוצר בדפדפן ונשלח לשרת רק כ־SHA-256 */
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
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה ביצירת מפתח');
    } finally {
      setUserBusy(false);
    }
  }

  async function revokeKey(u: User) {
    if (!window.confirm(`לבטל את מפתח המכשיר של "${u.name}"?`)) return;
    try {
      await api.revokeDeviceKey(u.id);
      await refresh();
    } catch (err) {
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה בביטול מפתח');
    }
  }

  async function copyKey(key: string) {
    try {
      await navigator.clipboard.writeText(key);
    } catch {
      /* דפדפן חסום – מעתיקים ידנית */
    }
  }

  // ---- הוראות קבע ----

  function startEditOrder(o: StandingOrder) {
    setEditingOrderId(o.id);
    setSoName(o.merchant);
    setSoAmount((o.amountAgorot / 100).toFixed(2));
    setSoCategory(o.categoryId != null ? String(o.categoryId) : '');
    setSoMsg(null);
  }

  async function saveOrder() {
    setSoSaving(true);
    setSoMsg(null);
    try {
      const amount = cleanAmountInput(soAmount);
      const categoryId = soCategory === '' ? null : Number(soCategory);
      if (editingOrderId) {
        await api.updateStandingOrder(editingOrderId, { merchant: soName.trim(), amount, categoryId });
        setSoMsg('✓ הוראת הקבע עודכנה');
      } else {
        await api.createStandingOrder({ merchant: soName.trim(), amount, categoryId });
        setSoMsg('✓ הוראת הקבע נוספה');
      }
      setEditingOrderId(null);
      setSoName('');
      setSoAmount('');
      setSoCategory('');
      await refresh();
    } catch (err) {
      setSoMsg(err instanceof Error ? err.message : 'שגיאה בשמירה');
    } finally {
      setSoSaving(false);
    }
  }

  async function deleteOrder(o: StandingOrder) {
    if (!window.confirm(`למחוק את הוראת הקבע "${o.merchant}"?`)) return;
    try {
      await api.deleteStandingOrder(o.id);
      if (editingOrderId === o.id) {
        setEditingOrderId(null);
        setSoName('');
        setSoAmount('');
        setSoCategory('');
      }
      await refresh();
    } catch (err) {
      setSoMsg(err instanceof Error ? err.message : 'שגיאה במחיקה');
    }
  }

  async function addCategory() {
    const name = newCatName.trim();
    if (!name) return;
    try {
      await api.createCategory(name, newCatEmoji.trim() || '🏷️');
      setNewCatName('');
      setCategories((await api.categories()).categories);
      await refresh();
    } catch (err) {
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה ביצירת קטגוריה');
    }
  }

  async function renameCategory(cat: Category) {
    const name = window.prompt('שם קטגוריה חדש:', cat.name);
    if (!name?.trim()) return;
    try {
      await api.updateCategory(cat.id, { name: name.trim() });
      setCategories((await api.categories()).categories);
      await refresh();
    } catch (err) {
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה בעדכון');
    }
  }

  async function deleteCategory(cat: Category) {
    if (!window.confirm(`למחוק את הקטגוריה "${cat.name}"?`)) return;
    try {
      await api.deleteCategory(cat.id);
      setCategories((await api.categories()).categories);
      await refresh();
    } catch (err) {
      setBudgetMsg(err instanceof Error ? err.message : 'שגיאה במחיקה');
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">הגדרות</h1>

      {/* הגדרת תקציב */}
      <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
        <div className="mb-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
          התקציב הנוכחי {budget ? `(${formatPeriod(budget.startDate, budget.endDate)})` : ''}
        </div>
        <p className="mb-3 text-xs text-slate-400">
          ⚠️ שמירה כאן מעדכנת את התקופה הנוכחית במקום. להפעלת תקופה חדשה — השתמשו בסעיף &ldquo;תקופה חדשה&rdquo;
          מתחת.
        </p>
        <div className="flex flex-col gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              סה"כ תקציב לתקופה (₪)
            </span>
            <input
              inputMode="decimal"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              className={inputCls}
              placeholder="3000"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">תאריך התחלה</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                יום סיום בחודש (1–28)
              </span>
              <input
                type="number"
                min={1}
                max={28}
                value={endDay}
                onChange={(e) => setEndDay(e.target.value)}
                className={inputCls}
              />
            </label>
          </div>
          {previewEnd && (
            <div className="text-xs text-slate-400">
              התקופה תסתיים ב־<b>{formatDate(previewEnd)}</b> (יום {endDayNum} לחודש)
            </div>
          )}
          <button
            onClick={() => void saveBudget()}
            disabled={savingBudget || !budget}
            className="rounded-2xl bg-indigo-600 py-2.5 font-semibold text-white active:scale-[0.98] disabled:opacity-50"
          >
            {savingBudget ? 'שומר…' : 'שמירת תקציב'}
          </button>
          {budgetMsg && <div className="text-center text-xs text-slate-500">{budgetMsg}</div>}
        </div>
        {budget?.state && (
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            נוצלו עד כה {formatAgorot(budget.state.spentAgorot)} מתוך {formatAgorot(budget.state.totalAgorot)} ·
            {' '}זמין {formatAgorot(budget.state.availableAgorot)}
          </div>
        )}
      </section>

      {/* תקופה חדשה */}
      <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
        <div className="mb-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
          תקופה חדשה
        </div>
        <p className="mb-3 text-xs leading-relaxed text-slate-400">
          כשהתקופה הנוכחית מסתיימת (יום {budget ? String(budget.endDayOfMonth) : '9'} לחודש הבא) — מגדירים כאן
          תקופה חדשה. התקופה החדשה מתחילה מאפס: הסכום החדש שלכם, בלי חריגה מהקודמת. התקופה הישירה נשמרת
          ב&ldquo;תקופות קודמות&rdquo;.
        </p>
        <div className="flex flex-col gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              סה"כ תקציב לתקופה החדשה (₪)
            </span>
            <input
              inputMode="decimal"
              value={npTotal}
              onChange={(e) => setNpTotal(e.target.value)}
              className={inputCls}
              placeholder="3000"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                תאריך התחלה
              </span>
              <input
                type="date"
                value={npStart}
                onChange={(e) => setNpStart(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                יום סיום בחודש (1–28)
              </span>
              <input
                type="number"
                min={1}
                max={28}
                value={npEndDay}
                onChange={(e) => setNpEndDay(e.target.value)}
                className={inputCls}
              />
            </label>
          </div>
          {/^\d{4}-\d{2}-\d{2}$/.test(npStart) && (
            <div className="text-xs text-slate-400">
              התקופה החדשה תסתיים ב־<b>{formatDate(computeEndDate(npStart, Math.min(28, Math.max(1, Number(npEndDay) || 9))))}</b>
            </div>
          )}
          <button
            onClick={() => void createNewPeriod()}
            disabled={npSaving || !npTotal.trim() || !npStart}
            className="rounded-2xl bg-emerald-600 py-2.5 font-semibold text-white active:scale-[0.98] disabled:opacity-50"
          >
            {npSaving ? 'יוצר…' : 'יצירת תקופה חדשה'}
          </button>
        </div>
      </section>

      {/* הוראות קבע */}
      <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
        <div className="mb-1 text-sm font-semibold text-slate-500 dark:text-slate-400">הוראות קבע</div>
        <p className="mb-3 text-xs leading-relaxed text-slate-400">
          הוצאות קבועות שחוזרות כל חודש (לדוגמה: חשבון אינטרנט 150 ₪). הוראות הקבע מוצגות בסיכום &ldquo;הוצאות עד
          כה&rdquo; בדשבורד, לא משנות את חישוב התקציב, ונשארות גם כשיוצרים תקופה חדשה.
        </p>
        <ul className="mb-3 flex flex-col gap-1">
          {(state?.standingOrders ?? []).map((o) => (
            <li key={o.id} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span className="text-lg">{o.categoryEmoji ?? '🏷️'}</span>
              <span className="flex-1 text-sm">
                {o.merchant}
                {o.notes ? <span className="block text-[11px] text-slate-400">{o.notes}</span> : null}
              </span>
              <span className="text-sm font-semibold" style={{ direction: 'ltr' }}>
                {formatAgorot(o.amountAgorot)}
              </span>
              <button
                onClick={() => startEditOrder(o)}
                className="px-1.5 text-sm text-slate-400"
                aria-label="עריכה"
              >
                ✏️
              </button>
              <button onClick={() => void deleteOrder(o)} className="px-1.5 text-sm" aria-label="מחיקה">
                🗑️
              </button>
            </li>
          ))}
          {(state?.standingOrders ?? []).length === 0 && (
            <li className="py-2 text-center text-xs text-slate-400">אין עדיין הוראות קבע</li>
          )}
        </ul>
        <div className="flex flex-col gap-2">
          <input
            value={soName}
            onChange={(e) => setSoName(e.target.value)}
            placeholder="שם ההוראה – למשל: חשבון אינטרנט"
            className={inputCls}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              inputMode="decimal"
              value={soAmount}
              onChange={(e) => setSoAmount(e.target.value)}
              placeholder="סכום (₪)"
              className={inputCls}
            />
            <select
              value={soCategory}
              onChange={(e) => setSoCategory(e.target.value)}
              className={inputCls}
              aria-label="קטגוריה"
            >
              <option value="">ללא קטגוריה</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
          </div>
          {soMsg && <div className="text-center text-xs text-slate-500">{soMsg}</div>}
          <button
            onClick={() => void saveOrder()}
            disabled={soSaving || !soName.trim() || !soAmount.trim()}
            className="rounded-2xl bg-indigo-600 py-2.5 font-semibold text-white active:scale-[0.98] disabled:opacity-50"
          >
            {soSaving ? 'שומר…' : editingOrderId ? 'שמירת שינויים' : 'הוספת הוראת קבע'}
          </button>
          {editingOrderId && (
            <button
              onClick={() => {
                setEditingOrderId(null);
                setSoName('');
                setSoAmount('');
                setSoCategory('');
              }}
              className="text-center text-xs text-slate-400 underline"
            >
              ביטול עריכה
            </button>
          )}
        </div>
      </section>

      {/* העדפות */}
      <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
        <div className="mb-3 text-sm font-semibold text-slate-500 dark:text-slate-400">העדפות</div>
        <div className="flex items-center justify-between py-1.5">
          <span className="text-sm">מצב כהה</span>
          <button
            onClick={() => setDark(!dark)}
            role="switch"
            aria-checked={dark}
            className={`relative h-7 w-12 rounded-full transition ${dark ? 'bg-indigo-600' : 'bg-slate-300'}`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${
                dark ? 'right-1' : 'right-6'
              }`}
            />
          </button>
        </div>
        <div className="flex items-center justify-between py-1.5">
          <span className="text-sm">המשתמש שלי (להוצאות ידניות)</span>
          <div className="flex gap-1.5">
            {state?.users.map((u) => (
              <button
                key={u.id}
                onClick={() => setUserId(u.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  userId === u.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {u.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* משתמשים ומפתחות מכשיר */}
      <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
        <div className="mb-1 text-sm font-semibold text-slate-500 dark:text-slate-400">משתמשים</div>
        <p className="mb-3 text-xs leading-relaxed text-slate-400">
          הוסיפו משתמשים לרשימה. לכל משתמש אפשר ליצור <b>מפתח מכשיר</b> — הסיסמה של ה־Shortcut באייפון. המפתח
          נוצר בדפדפן שלכם ונשלח לשרת רק כהאש (SHA-256); השרת לא רואה את המפתח עצמו, והוא מוצג פעם אחת בלבד.
        </p>
        <ul className="mb-3 flex flex-col gap-1">
          {state?.users.map((u) => (
            <li key={u.id} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <UserBadge name={u.name} />
              <span className="flex-1 text-xs text-slate-400">
                {u.hasDeviceKey ? '🔑 מפתח מכשיר פעיל' : 'ללא מפתח מכשיר'}
              </span>
              <button
                onClick={() => void generateDeviceKey(u)}
                disabled={userBusy}
                className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                {u.hasDeviceKey ? 'מפתח חדש' : 'יצירת מפתח'}
              </button>
              <button
                onClick={() => void removeUser(u)}
                disabled={userBusy}
                className="px-1.5 text-sm"
                aria-label="מחיקת משתמש"
              >
                🗑️
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            placeholder="שם משתמש חדש…"
            className={inputCls}
            onKeyDown={(e) => e.key === 'Enter' && void addUser()}
          />
          <button
            onClick={() => void addUser()}
            disabled={userBusy || !newUserName.trim()}
            className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            הוספה
          </button>
        </div>
        {keyInfo && (
          <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950/40">
            <div className="mb-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
              🔑 המפתח של {keyInfo.name} — העתיקו עכשיו!
            </div>
            <p className="mb-2 text-xs leading-relaxed text-amber-700 dark:text-amber-400">
              זהו המפתח היחיד שיוצג. שמרו אותו במקום בטוח והדביקו ב־Shortcut ( Authorization: Bearer … ).
            </p>
            <code className="mb-2 block break-all rounded-lg bg-white px-2 py-1.5 text-[11px] text-slate-700 dark:bg-slate-900 dark:text-slate-200">
              {keyInfo.key}
            </code>
            <div className="flex gap-2">
              <button
                onClick={() => void copyKey(keyInfo.key)}
                className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white"
              >
                📋 העתקה
              </button>
              <button
                onClick={() => setKeyInfo(null)}
                className="rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200"
              >
                סגירה
              </button>
            </div>
          </div>
        )}
      </section>

      {/* קטגוריות */}
      <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
        <div className="mb-3 text-sm font-semibold text-slate-500 dark:text-slate-400">קטגוריות</div>
        <ul className="mb-3 flex flex-col gap-1">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span className="text-lg">{c.emoji}</span>
              <span className="flex-1 text-sm">{c.name}</span>
              {c.isCustom === 1 && (
                <>
                  <button onClick={() => void renameCategory(c)} className="px-1.5 text-sm text-slate-400" aria-label="עריכה">
                    ✏️
                  </button>
                  <button onClick={() => void deleteCategory(c)} className="px-1.5 text-sm" aria-label="מחיקה">
                    🗑️
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input
            value={newCatEmoji}
            onChange={(e) => setNewCatEmoji(e.target.value)}
            className="w-14 rounded-xl border border-slate-200 bg-white px-2 py-2 text-center dark:border-slate-700 dark:bg-slate-800"
            aria-label="אמוג'י"
          />
          <input
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="קטגוריה חדשה…"
            className={inputCls}
            onKeyDown={(e) => e.key === 'Enter' && void addCategory()}
          />
          <button
            onClick={() => void addCategory()}
            className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
          >
            הוספה
          </button>
        </div>
      </section>

      {/* היסטוריית תקופות */}
      {history.length > 0 && (
        <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
          <div className="mb-3 text-sm font-semibold text-slate-500 dark:text-slate-400">תקופות קודמות</div>
          <ul className="flex flex-col gap-2">
            {history.map((h) => (
              <li key={h.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{formatPeriod(h.startDate, h.endDate)}</span>
                  <span>{formatAgorot(h.totalAgorot)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-sm">
                  <span>נוצלו: {formatAgorot(h.spentAgorot)}</span>
                  <span
                    className={`font-bold ${
                      h.finalAvailableAgorot >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {h.finalAvailableAgorot >= 0 ? 'נחסך ' : 'חריגה '}
                    {formatAgorot(Math.abs(h.finalAvailableAgorot))}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ייצוא */}
      <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
        <div className="mb-2 text-sm font-semibold text-slate-500 dark:text-slate-400">גיבוי וייצוא</div>
        <a
          href="/api/export.csv"
          className="block rounded-2xl bg-slate-100 py-2.5 text-center text-sm font-semibold text-slate-700 active:scale-[0.98] dark:bg-slate-800 dark:text-slate-200"
        >
          ⬇️ הורדת כל העסקאות (CSV)
        </a>
      </section>

      {/* אוטומציית Apple Pay */}
      <section className="rounded-3xl bg-white p-4 shadow-sm dark:bg-slate-900">
        <div className="mb-2 text-sm font-semibold text-slate-500 dark:text-slate-400">קליטת Apple Pay</div>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          עסקאות מוכרות נכנסות אוטומטית דרך Shortcut באייפון ששולח אליהן POST ל־
          <code className="mx-1 rounded bg-slate-100 px-1 py-0.5 text-[10px] dark:bg-slate-800">
            /api/transactions
          </code>
          עם מפתח המכשיר. מדריך להגדרת ה־Shortcut נמצא ב־README הפרויקט.
        </p>
      </section>
    </div>
  );
}

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-800';