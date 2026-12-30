// טיפוסים התואמים בדיוק ל-API של ה-Worker

export interface User {
  id: string;
  name: string;
  /** האם קיים מפתח מכשיר משויך (להצגה במסך המשתמשים) */
  hasDeviceKey?: boolean;
}

export interface Category {
  id: number;
  name: string;
  emoji: string;
  isCustom: number; // 1 = מותאם אישית (ניתן למחיקה)
  sort: number;
}

export interface BudgetState {
  totalAgorot: number;
  totalDays: number;
  elapsedDays: number;
  daysLeft: number;
  dailyBaseAgorot: number;
  allowedAgorot: number;
  spentAgorot: number;
  spentTodayAgorot: number;
  availableAgorot: number;
  carriedAgorot: number;
  remainingAgorot: number;
}

export interface BudgetInfo {
  id: string;
  totalAgorot: number;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  endDayOfMonth: number;
  state?: BudgetState;
}

export interface BudgetHistoryRow extends BudgetInfo {
  spentAgorot: number;
  finalAvailableAgorot: number;
  surplusAgorot: number;
}

export interface RecentTransaction {
  id: string;
  merchant: string;
  amountAgorot: number;
  type: 'charge' | 'credit';
  source: 'manual' | 'apple_pay';
  paymentMethod: string | null;
  occurredAt: string;
  notes: string | null;
  user: string | null;
  userId: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryEmoji: string | null;
}

export interface StandingOrder {
  id: string;
  merchant: string; // שם הוראת הקבע, למשל "חשבון אינטרנט"
  amountAgorot: number;
  categoryId: number | null;
  categoryName: string | null;
  categoryEmoji: string | null;
  notes: string | null;
  createdAt: string;
}

export interface MonthlySummary {
  periodStart: string | null; // תחילת תקופת התקציב (YYYY-MM-DD), או null אם אין תקופה
  realSpentAgorot: number; // הוצאות אמיתיות (נטו) מתחילת התקופה ועד היום
  standingOrdersAgorot: number; // סכום כל הוראות הקבע
  totalAgorot: number; // סך הכול: הוצאות בפועל + הוראות קבע
}

export interface AppState {
  today: string;
  users: User[];
  categories: Category[];
  budget: BudgetInfo | null;
  recentTransactions: RecentTransaction[];
  standingOrders: StandingOrder[];
  monthlySummary: MonthlySummary;
}

export interface ExpenseRow {
  id: string;
  merchant: string;
  amountAgorot: number;
  currency: string;
  type: 'charge' | 'credit';
  source: 'manual' | 'apple_pay';
  paymentMethod: string | null;
  occurredAt: string;
  occurredDate: string;
  notes: string | null;
  externalEventId: string | null;
  userId: string | null;
  userName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryEmoji: string | null;
}

export interface DuplicateRow {
  id: string;
  merchant: string;
  amountAgorot: number;
  source: string;
  occurredAt: string;
  userName: string | null;
}

export interface StatsDay {
  date: string;
  charge: number;
  credit: number;
}

export interface StatsRow {
  categoryId?: number | null;
  name?: string | null;
  emoji?: string | null;
  userId?: string | null;
  paymentMethod?: string | null;
  source?: string | null;
  total: number;
  count?: number;
}

export interface Forecast {
  avgPerDayAgorot: number;
  projectedSpendAgorot: number;
  projectedEndBalanceAgorot: number;
  daysLeft: number;
}

export interface PreviousPeriod {
  startDate: string;
  endDate: string;
  totalAgorot: number;
  spentAgorot: number;
}

export interface StatsResponse {
  from: string;
  to: string;
  byDay: StatsDay[];
  byCategory: StatsRow[];
  byUser: StatsRow[];
  byPayment: StatsRow[];
  bySource: StatsRow[];
  totals: { charge: number; credit: number };
  forecast: Forecast | null;
  previousPeriod: PreviousPeriod | null;
}

export interface BudgetResponse {
  current: BudgetInfo | null;
  history: BudgetHistoryRow[];
}