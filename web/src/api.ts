// לקוח API דק מעל fetch

import type {
  AppState,
  BudgetHistoryRow,
  BudgetInfo,
  BudgetResponse,
  Category,
  DuplicateRow,
  ExpenseRow,
  StatsResponse,
  StandingOrder,
  User,
} from './types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let msg = `שגיאה (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      /* גוף לא תקין – משאירים את הודעת ברירת המחדל */
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export interface ExpenseInput {
  merchant: string;
  amount: string; // נשלח כמחרוזת – השרת מנרמל
  type: 'charge' | 'credit';
  userId: string;
  categoryId?: number | null;
  paymentMethod?: string | null;
  occurredAt?: string; // ISO
  notes?: string | null;
}

export const api = {
  state: () => request<AppState>('/api/state'),

  users: () => request<{ users: User[] }>('/api/users'),

  createUser: (name: string) =>
    request<{ ok: boolean; id: string }>('/api/users', { method: 'POST', body: JSON.stringify({ name }) }),

  deleteUser: (id: string) => request<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE' }),

  /** keyHash = SHA-256 של המפתח שנוצר בדפדפן; המפתח הגולמי לא נשלח לשרת */
  createDeviceKey: (userId: string, keyHash: string) =>
    request<{ ok: boolean }>(`/api/users/${userId}/device-key`, { method: 'POST', body: JSON.stringify({ keyHash }) }),

  revokeDeviceKey: (userId: string) =>
    request<{ ok: boolean }>(`/api/users/${userId}/device-key`, { method: 'DELETE' }),

  categories: () => request<{ categories: Category[] }>('/api/categories'),

  createCategory: (name: string, emoji: string) =>
    request<{ ok: boolean; id: number }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify({ name, emoji }),
    }),

  updateCategory: (id: number, patch: { name?: string; emoji?: string }) =>
    request<{ ok: boolean }>(`/api/categories/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  deleteCategory: (id: number) => request<{ ok: boolean }>(`/api/categories/${id}`, { method: 'DELETE' }),

  expenses: (params: Record<string, string | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v != null && v !== '') qs.set(k, v);
    }
    const q = qs.toString();
    return request<{ expenses: ExpenseRow[] }>(`/api/expenses${q ? `?${q}` : ''}`);
  },

  createExpense: (input: ExpenseInput) =>
    request<{ ok: boolean; id: string }>('/api/expenses', { method: 'POST', body: JSON.stringify(input) }),

  updateExpense: (id: string, patch: Partial<ExpenseInput>) =>
    request<{ ok: boolean }>(`/api/expenses/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  deleteExpense: (id: string) => request<{ ok: boolean }>(`/api/expenses/${id}`, { method: 'DELETE' }),

  checkDuplicate: (merchant: string, amount: string) => {
    const qs = new URLSearchParams({ merchant, amount });
    return request<{ duplicates: DuplicateRow[] }>(`/api/expenses/check-duplicate?${qs.toString()}`);
  },

  budget: () => request<BudgetResponse>('/api/budget'),

  updateBudget: (patch: { total?: string; startDate?: string; endDate?: string; endDayOfMonth?: number }) =>
    request<{ ok: boolean }>('/api/budget', { method: 'PUT', body: JSON.stringify(patch) }),

  createBudget: (input: { total: string; startDate?: string; endDayOfMonth?: number; endDate?: string }) =>
    request<{ ok: boolean; id: string }>('/api/budget', { method: 'POST', body: JSON.stringify(input) }),

  stats: (from?: string, to?: string) => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const q = qs.toString();
    return request<StatsResponse>(`/api/stats${q ? `?${q}` : ''}`);
  },

  standingOrders: () => request<{ orders: StandingOrder[] }>('/api/standing-orders'),

  createStandingOrder: (input: { merchant: string; amount: string; categoryId?: number | null; notes?: string | null }) =>
    request<{ ok: boolean; id: string }>('/api/standing-orders', { method: 'POST', body: JSON.stringify(input) }),

  updateStandingOrder: (
    id: string,
    patch: { merchant?: string; amount?: string; categoryId?: number | null; notes?: string | null },
  ) => request<{ ok: boolean }>(`/api/standing-orders/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  deleteStandingOrder: (id: string) => request<{ ok: boolean }>(`/api/standing-orders/${id}`, { method: 'DELETE' }),
};

export type { BudgetHistoryRow, BudgetInfo };