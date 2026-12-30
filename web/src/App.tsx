import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import type { AppState, ExpenseRow } from './types';
import BottomNav from './components/BottomNav';
import Dashboard from './components/Dashboard';
import Expenses from './components/Expenses';
import AddExpense from './components/AddExpense';
import Stats from './components/Stats';
import Settings from './components/Settings';
import Recurring from './components/Recurring';
import { Skeleton } from './components/ui/skeleton';

export type Tab = 'home' | 'expenses' | 'add' | 'stats' | 'recurring' | 'settings';

interface AppContextValue {
  state: AppState | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  tab: Tab;
  setTab: (t: Tab) => void;
  userId: string;
  setUserId: (id: string) => void;
  dark: boolean;
  setDark: (d: boolean) => void;
  /** פותח את גליון ההוספה – עם עסקה לצורך עריכה */
  openAdd: (editing?: ExpenseRow | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp חייב להיות בתוך AppProvider');
  return ctx;
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [adding, setAdding] = useState<{ open: boolean; editing: ExpenseRow | null }>({
    open: false,
    editing: null,
  });

  const [userId, setUserIdState] = useState<string>(() => localStorage.getItem('ntb-user') ?? '');
  const setUserId = useCallback((id: string) => {
    setUserIdState(id);
    localStorage.setItem('ntb-user', id);
  }, []);

  const [dark, setDarkState] = useState<boolean>(() => {
    const saved = localStorage.getItem('ntb-dark');
    if (saved != null) return saved === '1';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  });
  const setDark = useCallback((d: boolean) => {
    setDarkState(d);
    localStorage.setItem('ntb-dark', d ? '1' : '0');
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const refresh = useCallback(async () => {
    try {
      const s = await api.state();
      setState(s);
      setError(null);
      // ברירת מחדל למשתמש: המשתמש השמור אם קיים, אחרת הראשון ברשימה
      setUserIdState((cur) => {
        if (cur && s.users.some((u) => u.id === cur)) return cur;
        const first = s.users[0]?.id ?? '';
        if (first) localStorage.setItem('ntb-user', first);
        return first;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בטעינת הנתונים');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // רענון אוטומטי כשחוזרים לאפליקציה (PWA iOS / מעבר לרקע וחזרה)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [refresh]);

  const openAdd = useCallback((editing?: ExpenseRow | null) => {
    setAdding({ open: true, editing: editing ?? null });
  }, []);

  const closeAdd = useCallback(() => {
    setAdding({ open: false, editing: null });
  }, []);

  const goHome = useCallback(() => setTab('home'), []);

  const renderTab = () => {
    switch (tab) {
      case 'home':
        return <Dashboard />;
      case 'expenses':
        return <Expenses />;
      case 'add':
        // לשוניית "הוספה" פותחת את גליון ההוספה מעל בית
        return <Dashboard />;
      case 'stats':
        return <Stats />;
      case 'recurring':
        return <Recurring />;
      case 'settings':
        return <Settings />;
    }
  };

  // פתיחת גליון כשלוחצים על "הוספה" בסרגל התחתון
  useEffect(() => {
    if (tab === 'add') {
      setTab('home');
      openAdd(null);
    }
  }, [tab, openAdd]);

  return (
    <AppContext.Provider
      value={{ state, loading, error, refresh, tab, setTab, userId, setUserId, dark, setDark, openAdd }}
    >
      <div dir="rtl" className="min-h-dvh bg-background text-foreground">
        {loading ? (
          <div className="pt-safe mx-auto w-full max-w-lg px-4" aria-label="טוען" role="status">
            <Skeleton className="h-11 w-40" />
            <Skeleton className="mt-4 h-48 w-full" />
            <Skeleton className="mt-4 h-40 w-full" />
            <Skeleton className="mt-4 h-56 w-full" />
          </div>
        ) : error && !state ? (
          <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="font-medium">לא ניתן להתחבר לשרת</div>
            <div className="text-sm text-muted-foreground">{error}</div>
            <button
              onClick={() => {
                setLoading(true);
                void refresh();
              }}
              className="min-h-11 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground"
            >
              נסו שוב
            </button>
          </div>
        ) : (
          <>
            <main className="pt-safe mx-auto w-full max-w-lg px-4 pb-28 sm:max-w-2xl">{renderTab()}</main>
            <BottomNav tab={tab} setTab={setTab} />
            {adding.open && <AddExpense editing={adding.editing} onClose={closeAdd} onSaved={goHome} />}
          </>
        )}
      </div>
    </AppContext.Provider>
  );
}