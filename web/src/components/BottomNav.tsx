import { useApp, type Tab } from '../App';
import { BarChart3, Home, Plus, ReceiptText, Repeat, Settings as SettingsIcon, type LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';

const tabs: Array<{ id: Tab; label: string; icon: LucideIcon }> = [
  { id: 'home', label: 'בית', icon: Home },
  { id: 'expenses', label: 'עסקאות', icon: ReceiptText },
  { id: 'add', label: 'הוספה', icon: Plus },
  { id: 'stats', label: 'סטטיסטיקות', icon: BarChart3 },
  { id: 'recurring', label: 'חוזרות', icon: Repeat },
  { id: 'settings', label: 'הגדרות', icon: SettingsIcon },
];

export default function BottomNav({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  return (
    <nav
      aria-label="ניווט ראשי"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card"
    >
      <div className="mx-auto grid w-full max-w-lg grid-cols-6">
        {tabs.map((t) => {
          const active = tab === t.id;
          const Icon = t.icon;
          if (t.id === 'add') {
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-label={t.label}
                className="flex min-h-14 flex-col items-center justify-center gap-0.5 pt-1"
              >
                <span className="flex h-12 w-12 -translate-y-2 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-primary/30 active:scale-95">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="text-xs font-medium text-muted-foreground">{t.label}</span>
              </button>
            );
          }
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center gap-1 py-2',
                active ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className={cn('text-xs', active ? 'font-bold' : 'font-medium')}>{t.label}</span>
              <span
                className={cn('h-1 w-6 rounded-full', active ? 'bg-primary' : 'bg-transparent')}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
