// budget – Cloudflare Worker
// משרת את כל ה-API ואת הקבצים הסטטיים של ה-PWA (assets + SPA fallback).

import { drizzle } from 'drizzle-orm/d1';
import { and, desc, eq, gte, lte, like, or, sql } from 'drizzle-orm';
import { budgets, categories, transactions, users } from './db/schema';
import { authenticateDevice } from './auth';
import { computeBudgetState, type BudgetPeriod, type ExpenseLike } from './budget';
import { israelDate, todayIsrael, computeEndDate, addDays } from './lib/dates';
import { MoneyError, normalizeCurrency, parseAmountAgorot, agorotToDecimal } from './lib/money';
import { learnMerchantCategory, lookupCategoryForMerchant, normalizeMerchant } from './merchants';
import { isValidDateStr, nextOccurrence, occurrencesBetween, type Frequency, type RecurringSchedule } from './recurring';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  RATE_LIMIT_PER_MIN?: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });

const badRequest = (msg: string) => json({ error: msg }, 400);
const notFound = (msg = 'לא נמצא') => json({ error: msg }, 404);

// הגבלת קצב פשוטה ל-ingestion (per isolate, מספיקה ל-MVP)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimited(ip: string, limitPerMin: number): boolean {
  const now = Date.now();
  const b = rateBuckets.get(ip);
  if (!b || now > b.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  b.count += 1;
  return b.count > limitPerMin;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(req, env, url);
      } catch (err) {
        if (err instanceof MoneyError) return badRequest(err.message);
        console.error('api error', err);
        return json({ error: 'שגיאת שרת פנימית' }, 500);
      }
    }

    // קבצים סטטיים + fallback ל-SPA
    const asset = await env.ASSETS.fetch(req);
    if (asset.status !== 404) return asset;
    return env.ASSETS.fetch(new Request(new URL('/index.html', req.url)));
  },
};

async function handleApi(req: Request, env: Env, url: URL): Promise<Response> {
  const db = drizzle(env.DB);
  const p = url.pathname;
  const method = req.method;

  // ---- Apple Pay ingestion (מפתח מכשיר) ----
  if (p === '/api/transactions' && method === 'POST') {
    return handleIngest(req, env, db);
  }

  // הוראות קבע: יצירה עצילה של התרחשויות שפקעו עד היום – לפני כל קריאת נתונים,
  // כך שהתקציב/הסטטיסטיקות/הרשימות רואות אותן מיד, בלי cron.
  try {
    await materializeDueRecurring(env.DB);
  } catch (err) {
    console.error('materialize recurring failed', err);
  }

  // ---- סטטוס כללי לדשבורד ----
  if (p === '/api/state' && method === 'GET') {
    return handleState(env, db);
  }

  // ---- משתמשים ----
  if (p === '/api/users' && method === 'GET') {
    const rows = await db
      .select({ id: users.id, name: users.name, hasKey: users.deviceKeyHash })
      .from(users)
      .all();
    return json({ users: rows.map((r) => ({ id: r.id, name: r.name, hasDeviceKey: r.hasKey != null })) });
  }
  if (p === '/api/users' && method === 'POST') return createUser(req, db);
  const userMatch = p.match(/^\/api\/users\/([\w-]+)(\/device-key)?$/);
  if (userMatch) {
    if (userMatch[2] && method === 'POST') return setDeviceKey(req, env.DB, userMatch[1]);
    if (userMatch[2] && method === 'DELETE') return revokeDeviceKey(env.DB, userMatch[1]);
    if (!userMatch[2] && method === 'DELETE') return deleteUser(env.DB, userMatch[1]);
  }

  // ---- עסקאות ----
  if (p === '/api/expenses' && method === 'GET') return listExpenses(db, url);
  if (p === '/api/expenses' && method === 'POST') return createExpense(req, db, env.DB);
  if (p === '/api/expenses/check-duplicate' && method === 'GET') return checkDuplicate(db, url);
  const expenseMatch = p.match(/^\/api\/expenses\/([\w-]+)$/);
  if (expenseMatch && (method === 'PATCH' || method === 'PUT')) {
    return updateExpense(req, db, env.DB, expenseMatch[1]);
  }
  if (expenseMatch && method === 'DELETE') return deleteExpense(env.DB, expenseMatch[1]);

  // ---- תקציב ----
  if (p === '/api/budget' && method === 'GET') return getBudget(env, db);
  if (p === '/api/budget' && method === 'POST') return createBudget(req, db);
  if (p === '/api/budget' && method === 'PUT') return updateBudget(req, db);

  // ---- קטגוריות ----
  if (p === '/api/categories' && method === 'GET') {
    const rows = await db.select().from(categories).orderBy(categories.sort).all();
    return json({ categories: rows });
  }
  if (p === '/api/categories' && method === 'POST') return createCategory(req, env.DB);
  const catMatch = p.match(/^\/api\/categories\/(\d+)$/);
  if (catMatch && (method === 'PATCH' || method === 'PUT')) return updateCategory(req, db, Number(catMatch[1]));
  if (catMatch && method === 'DELETE') return deleteCategory(db, Number(catMatch[1]));

  // ---- הוראות קבע ----
  if (p === '/api/recurring' && method === 'GET') return listRecurring(env.DB);
  if (p === '/api/recurring' && method === 'POST') return createRecurring(req, env.DB);
  const recurringMatch = p.match(/^\/api\/recurring\/([\w-]+)$/);
  if (recurringMatch && (method === 'PATCH' || method === 'PUT')) return updateRecurring(req, env.DB, recurringMatch[1]);
  if (recurringMatch && method === 'DELETE') return deleteRecurring(env.DB, recurringMatch[1]);

  // ---- סטטיסטיקות ----
  if (p === '/api/stats' && method === 'GET') return getStats(db, env.DB, url);

  // ---- ייצוא CSV ----
  if (p === '/api/export.csv' && method === 'GET') return exportCsv(db, url);

  return notFound('נתיב לא קיים');
}

// ================= ingestion =================

async function handleIngest(req: Request, env: Env, db: ReturnType<typeof drizzle>) {
  const limit = Number(env.RATE_LIMIT_PER_MIN ?? 60);
  const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
  if (rateLimited(ip, limit)) {
    return json({ error: 'יותר מדי בקשות, נסה שוב מאוחר יותר' }, 429);
  }

  const auth = await authenticateDevice(req, env.DB);
  if (!auth.ok) return json({ error: auth.error }, 401);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }

  const merchant = String(body.merchant ?? '').trim();
  if (!merchant || merchant.length > 200) return badRequest('שם בית עסק חובה (עד 200 תווים)');

  const amountAgorot = parseAmountAgorot(body.amount);
  normalizeCurrency(body.currency); // ILS בלבד

  let occurredAt = new Date().toISOString();
  if (body.timestamp != null && body.timestamp !== '') {
    const d = new Date(String(body.timestamp));
    if (Number.isNaN(d.getTime())) return badRequest('timestamp לא תקין');
    occurredAt = d.toISOString();
  }

  const eventId = body.eventId != null ? String(body.eventId).slice(0, 128) : null;

  // מניעת כפילות: אותה עסקה נשלחה שוב (ריטריי של ה-Shortcut)
  if (eventId) {
    const existing = await env.DB
      .prepare('SELECT id FROM transactions WHERE external_event_id = ?')
      .bind(eventId)
      .first<{ id: string }>();
    if (existing) return json({ ok: true, duplicated: true, id: existing.id });
  }

  const merchantNorm = normalizeMerchant(merchant);
  const categoryId = await lookupCategoryForMerchant(env.DB, merchantNorm);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  try {
    await env.DB
      .prepare(
        `INSERT INTO transactions
           (id, user_id, type, amount_agorot, currency, merchant, merchant_norm, category_id,
            payment_method, occurred_at, occurred_date, received_at, source, external_event_id)
         VALUES (?, ?, 'charge', ?, 'ILS', ?, ?, ?, 'Apple Pay', ?, ?, ?, 'apple_pay', ?)`,
      )
      .bind(
        id,
        auth.userId,
        amountAgorot,
        merchant,
        merchantNorm,
        categoryId,
        occurredAt,
        israelDate(new Date(occurredAt)),
        now,
        eventId,
      )
      .run();
  } catch (err) {
    // מרוץ: שתי שליחות מקבילות עם אותו eventId
    if (eventId && String(err).includes('UNIQUE')) {
      const existing = await env.DB
        .prepare('SELECT id FROM transactions WHERE external_event_id = ?')
        .bind(eventId)
        .first<{ id: string }>();
      if (existing) return json({ ok: true, duplicated: true, id: existing.id });
    }
    throw err;
  }

  return json({ ok: true, id }, 201);
}

// ================= ניהול משתמשים מהאפליקציה =================

async function createUser(req: Request, db: ReturnType<typeof drizzle>) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }
  const name = String(body.name ?? '').trim();
  if (!name || name.length > 40) return badRequest('שם משתמש חובה (עד 40 תווים)');
  const id = crypto.randomUUID();
  await db.insert(users).values({ id, name, deviceKeyHash: null }).run();
  return json({ ok: true, id }, 201);
}

async function deleteUser(db: D1Database, id: string) {
  const tx = await db
    .prepare('SELECT COUNT(*) AS n FROM transactions WHERE user_id = ?')
    .bind(id)
    .first<{ n: number }>();
  if ((tx?.n ?? 0) > 0) {
    return json({ error: 'למשתמש יש עסקאות — אי אפשר למחוק אותו' }, 409);
  }
  const rules = await db
    .prepare('SELECT COUNT(*) AS n FROM recurring_rules WHERE user_id = ?')
    .bind(id)
    .first<{ n: number }>();
  if ((rules?.n ?? 0) > 0) {
    return json({ error: 'למשתמש יש הוראות קבע — מחקו אותן קודם' }, 409);
  }
  const res = await db.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return json({ error: 'משתמש לא נמצא' }, 404);
  return json({ ok: true });
}

/** המפתח נוצר בצד הלקוח; לשרת מגיע רק ה־SHA-256 (המפתח הגולמי לא נשמר). */
async function setDeviceKey(req: Request, db: D1Database, id: string) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }
  const hash = String(body.keyHash ?? '');
  if (!/^[a-f0-9]{64}$/.test(hash)) return badRequest('האש מפתח לא תקין');
  const user = await db.prepare('SELECT id FROM users WHERE id = ?').bind(id).first<{ id: string }>();
  if (!user) return json({ error: 'משתמש לא נמצא' }, 404);
  await db.prepare('UPDATE users SET device_key_hash = ? WHERE id = ?').bind(hash, id).run();
  return json({ ok: true });
}

async function revokeDeviceKey(db: D1Database, id: string) {
  await db.prepare('UPDATE users SET device_key_hash = NULL WHERE id = ?').bind(id).run();
  return json({ ok: true });
}

// ================= state =================

async function handleState(env: Env, db: ReturnType<typeof drizzle>) {
  const today = todayIsrael();

  const current = await env.DB
    .prepare('SELECT * FROM budgets ORDER BY start_date DESC, created_at DESC LIMIT 1')
    .first<BudgetRowRaw>();

  const userRows = await db.select({ id: users.id, name: users.name }).from(users).all();
  const categoryRows = await db.select().from(categories).orderBy(categories.sort).all();

  let budget = null;
  if (current) {
    const period: BudgetPeriod = {
      totalAgorot: current.total_agorot,
      startDate: current.start_date,
      endDate: current.end_date,
    };
    const exps = await getPeriodExpenses(env.DB, period);
    budget = {
      id: current.id,
      totalAgorot: current.total_agorot,
      startDate: current.start_date,
      endDate: current.end_date,
      endDayOfMonth: current.end_day_of_month,
      state: computeBudgetState(period, exps, today),
    };
  }

  const recent = await db
    .select({
      id: transactions.id,
      merchant: transactions.merchant,
      amountAgorot: transactions.amountAgorot,
      type: transactions.type,
      source: transactions.source,
      paymentMethod: transactions.paymentMethod,
      occurredAt: transactions.occurredAt,
      notes: transactions.notes,
      user: users.name,
      userId: transactions.userId,
      recurringRuleId: transactions.recurringRuleId,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      categoryEmoji: categories.emoji,
    })
    .from(transactions)
    .leftJoin(users, eq(transactions.userId, users.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .orderBy(desc(transactions.occurredAt))
    .limit(10)
    .all();

  return json({ today, users: userRows, categories: categoryRows, budget, recentTransactions: recent });
}

interface BudgetRowRaw {
  id: string;
  total_agorot: number;
  start_date: string;
  end_date: string;
  end_day_of_month: number;
  created_at: string;
}

async function getPeriodExpenses(db: D1Database, period: BudgetPeriod): Promise<ExpenseLike[]> {
  const rows = await db
    .prepare(
      `SELECT amount_agorot, type, occurred_date FROM transactions
       WHERE occurred_date >= ? AND occurred_date <= ?`,
    )
    .bind(period.startDate, period.endDate)
    .all<{ amount_agorot: number; type: 'charge' | 'credit'; occurred_date: string }>();
  return rows.results.map((r) => ({
    amountAgorot: r.amount_agorot,
    type: r.type,
    occurredAt: r.occurred_date,
    occurredDate: r.occurred_date,
  }));
}

// ================= expenses =================

async function listExpenses(db: ReturnType<typeof drizzle>, url: URL) {
  const conds = [];
  const userId = url.searchParams.get('userId');
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const categoryId = url.searchParams.get('categoryId');
  const paymentMethod = url.searchParams.get('paymentMethod');
  const source = url.searchParams.get('source');
  const type = url.searchParams.get('type');
  const q = url.searchParams.get('q')?.trim();

  if (userId) conds.push(eq(transactions.userId, userId));
  if (from) conds.push(gte(transactions.occurredDate, from));
  if (to) conds.push(lte(transactions.occurredDate, to));
  if (categoryId) conds.push(eq(transactions.categoryId, Number(categoryId)));
  if (paymentMethod) conds.push(eq(transactions.paymentMethod, paymentMethod));
  if (source === 'manual' || source === 'apple_pay') conds.push(eq(transactions.source, source));
  if (type === 'charge' || type === 'credit') conds.push(eq(transactions.type, type));
  if (q) {
    const pattern = `%${q.toLowerCase()}%`;
    conds.push(
      or(like(sql`lower(${transactions.merchant})`, pattern), like(sql`lower(${transactions.notes})`, pattern))!,
    );
  }

  const rows = await db
    .select({
      id: transactions.id,
      merchant: transactions.merchant,
      amountAgorot: transactions.amountAgorot,
      currency: transactions.currency,
      type: transactions.type,
      source: transactions.source,
      paymentMethod: transactions.paymentMethod,
      occurredAt: transactions.occurredAt,
      occurredDate: transactions.occurredDate,
      notes: transactions.notes,
      externalEventId: transactions.externalEventId,
      userId: transactions.userId,
      recurringRuleId: transactions.recurringRuleId,
      userName: users.name,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      categoryEmoji: categories.emoji,
    })
    .from(transactions)
    .leftJoin(users, eq(transactions.userId, users.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(transactions.occurredAt))
    .limit(500)
    .all();

  return json({ expenses: rows });
}

async function createExpense(req: Request, db: ReturnType<typeof drizzle>, raw: D1Database) {
  let body: Record<string, any>;
  try {
    body = (await req.json()) as Record<string, any>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }

  const merchant = String(body.merchant ?? '').trim();
  if (!merchant || merchant.length > 200) return badRequest('שם בית עסק או תיאור חובה');

  const amountAgorot = parseAmountAgorot(body.amount);
  const type = body.type === 'credit' ? 'credit' : 'charge';

  const userRow = await db.select({ id: users.id }).from(users).where(eq(users.id, String(body.userId ?? ''))).get();
  if (!userRow) return badRequest('משתמש לא תקין');

  let occurredAt = new Date().toISOString();
  if (body.occurredAt) {
    const d = new Date(String(body.occurredAt));
    if (Number.isNaN(d.getTime())) return badRequest('תאריך לא תקין');
    occurredAt = d.toISOString();
  }

  const merchantNorm = normalizeMerchant(merchant);
  let categoryId: number | null = body.categoryId != null ? Number(body.categoryId) : null;
  if (categoryId == null) categoryId = await lookupCategoryForMerchant(raw, merchantNorm);

  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  await db
    .insert(transactions)
    .values({
      id,
      userId: String(body.userId),
      type,
      amountAgorot,
      currency: 'ILS',
      merchant,
      merchantNorm,
      categoryId,
      paymentMethod: body.paymentMethod ? String(body.paymentMethod).slice(0, 60) : null,
      occurredAt,
      occurredDate: israelDate(new Date(occurredAt)),
      receivedAt: now,
      source: 'manual',
      externalEventId: null,
      notes: body.notes ? String(body.notes).slice(0, 500) : null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  if (categoryId != null) await learnMerchantCategory(raw, merchantNorm, categoryId);

  return json({ ok: true, id }, 201);
}

async function updateExpense(req: Request, db: ReturnType<typeof drizzle>, raw: D1Database, id: string) {
  let body: Record<string, any>;
  try {
    body = (await req.json()) as Record<string, any>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }

  const existing = await db.select().from(transactions).where(eq(transactions.id, id)).get();
  if (!existing) return notFound('העסקה לא נמצאה');

  const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };

  if (body.amount != null) patch.amountAgorot = parseAmountAgorot(body.amount);
  if (body.merchant != null) {
    const m = String(body.merchant).trim();
    if (!m || m.length > 200) return badRequest('שם בית עסק לא תקין');
    patch.merchant = m;
    patch.merchantNorm = normalizeMerchant(m);
  }
  if (body.type === 'charge' || body.type === 'credit') patch.type = body.type;
  if (body.categoryId !== undefined) patch.categoryId = body.categoryId == null ? null : Number(body.categoryId);
  if (body.paymentMethod !== undefined) patch.paymentMethod = body.paymentMethod;
  if (body.notes !== undefined) patch.notes = body.notes;
  if (body.occurredAt) {
    const d = new Date(String(body.occurredAt));
    if (Number.isNaN(d.getTime())) return badRequest('תאריך לא תקין');
    patch.occurredAt = d.toISOString();
    patch.occurredDate = israelDate(d);
  }

  await db.update(transactions).set(patch).where(eq(transactions.id, id)).run();

  // למידה: שינוי קטגוריה ידני נשמר לכלל בית העסק (גם כשמשנים רק את הקטגוריה)
  const categoryChanged =
    body.categoryId !== undefined && Number(patch.categoryId ?? existing.categoryId) !== existing.categoryId;
  if (categoryChanged && patch.categoryId != null) {
    await learnMerchantCategory(raw, String(patch.merchantNorm ?? existing.merchantNorm), Number(patch.categoryId));
  }

  return json({ ok: true });
}

async function deleteExpense(raw: D1Database, id: string) {
  const existing = await raw.prepare('SELECT id FROM transactions WHERE id = ?').bind(id).first();
  if (!existing) return notFound('העסקה לא נמצאה');
  await raw.prepare('DELETE FROM transactions WHERE id = ?').bind(id).run();
  return json({ ok: true });
}

async function checkDuplicate(db: ReturnType<typeof drizzle>, url: URL) {
  const merchant = url.searchParams.get('merchant')?.trim();
  const amount = url.searchParams.get('amount');
  if (!merchant || !amount) return badRequest('חובה merchant ו-amount');

  const norm = normalizeMerchant(merchant);
  const agorot = parseAmountAgorot(amount);
  const hours = Math.min(168, Math.max(1, Number(url.searchParams.get('hours') ?? 48)));
  const since = new Date(Date.now() - hours * 3600_000).toISOString();

  const rows = await db
    .select({
      id: transactions.id,
      merchant: transactions.merchant,
      amountAgorot: transactions.amountAgorot,
      source: transactions.source,
      occurredAt: transactions.occurredAt,
      userName: users.name,
    })
    .from(transactions)
    .leftJoin(users, eq(transactions.userId, users.id))
    .where(
      and(
        eq(transactions.merchantNorm, norm),
        eq(transactions.amountAgorot, agorot),
        eq(transactions.type, 'charge'),
        gte(transactions.occurredAt, since),
      ),
    )
    .all();

  return json({ duplicates: rows });
}

// ================= budget =================

async function getBudget(env: Env, db: ReturnType<typeof drizzle>) {
  const today = todayIsrael();
  const rows = await env.DB.prepare('SELECT * FROM budgets ORDER BY start_date DESC, created_at DESC').all<BudgetRowRaw>();
  const all = rows.results;

  const serialize = (r: BudgetRowRaw) => ({
    id: r.id,
    totalAgorot: r.total_agorot,
    startDate: r.start_date,
    endDate: r.end_date,
    endDayOfMonth: r.end_day_of_month,
  });

  let current = null;
  if (all.length > 0) {
    const period: BudgetPeriod = { totalAgorot: all[0].total_agorot, startDate: all[0].start_date, endDate: all[0].end_date };
    const exps = await getPeriodExpenses(env.DB, period);
    current = { ...serialize(all[0]), state: computeBudgetState(period, exps, today) };
  }

  // היסטוריית תקופות שנסגרו + סיכום (סעיף 11)
  const history = [];
  for (const r of all.slice(1)) {
    const period: BudgetPeriod = { totalAgorot: r.total_agorot, startDate: r.start_date, endDate: r.end_date };
    const exps = await getPeriodExpenses(env.DB, period);
    const state = computeBudgetState(period, exps, r.end_date);
    history.push({
      ...serialize(r),
      spentAgorot: state.spentAgorot,
      finalAvailableAgorot: state.availableAgorot,
      surplusAgorot: state.availableAgorot, // חיובי = לאנוּף, שלילי = חריגה
    });
  }

  return json({ current, history });
}

async function createBudget(req: Request, db: ReturnType<typeof drizzle>) {
  let body: Record<string, any>;
  try {
    body = (await req.json()) as Record<string, any>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }

  const totalAgorot = parseAmountAgorot(body.total ?? body.totalAgorot);
  const startDate = body.startDate ? String(body.startDate) : todayIsrael();
  const endDay = Math.min(28, Math.max(1, Number(body.endDayOfMonth ?? 9)));
  const endDate = body.endDate ? String(body.endDate) : computeEndDate(startDate, endDay);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return badRequest('תאריכים חייבים בפורמט YYYY-MM-DD');
  }
  if (endDate < startDate) return badRequest('תאריך הסיום חייב להיות אחרי ההתחלה');

  const id = crypto.randomUUID();
  await db
    .insert(budgets)
    .values({
      id,
      totalAgorot,
      startDate,
      endDate,
      endDayOfMonth: endDay,
      createdAt: new Date().toISOString(),
    })
    .run();

  return json({ ok: true, id }, 201);
}

async function updateBudget(req: Request, db: ReturnType<typeof drizzle>) {
  let body: Record<string, any>;
  try {
    body = (await req.json()) as Record<string, any>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }

  const current = await db.select().from(budgets).orderBy(desc(budgets.startDate), desc(budgets.createdAt)).limit(1).get();
  if (!current) return badRequest('אין תקציב פעיל לעדכון');

  const patch: Record<string, unknown> = {};
  if (body.total != null || body.totalAgorot != null) patch.totalAgorot = parseAmountAgorot(body.total ?? body.totalAgorot);
  if (body.startDate) patch.startDate = String(body.startDate);
  if (body.endDate) patch.endDate = String(body.endDate);
  if (body.endDayOfMonth != null) patch.endDayOfMonth = Math.min(28, Math.max(1, Number(body.endDayOfMonth)));

  const startDate = String(patch.startDate ?? current.startDate);
  const endDate = String(patch.endDate ?? (patch.endDayOfMonth ? computeEndDate(startDate, Number(patch.endDayOfMonth)) : current.endDate));
  if (endDate < startDate) return badRequest('תאריך הסיום חייב להיות אחרי ההתחלה');
  patch.endDate = endDate;

  if (Object.keys(patch).length === 0) return badRequest('אין מה לעדכן');

  await db.update(budgets).set(patch).where(eq(budgets.id, current.id)).run();
  return json({ ok: true });
}

// ================= categories =================

async function createCategory(req: Request, raw: D1Database) {
  let body: Record<string, any>;
  try {
    body = (await req.json()) as Record<string, any>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }
  const name = String(body.name ?? '').trim();
  if (!name || name.length > 40) return badRequest('שם קטגוריה לא תקין');

  try {
    const row = await raw
      .prepare('INSERT INTO categories (name, emoji, is_custom, sort) VALUES (?, ?, 1, 50) RETURNING id')
      .bind(name, String(body.emoji ?? '🏷️'))
      .first<{ id: number }>();
    return json({ ok: true, id: row?.id }, 201);
  } catch {
    return badRequest('קטגוריה בשם זה כבר קיימת');
  }
}

async function updateCategory(req: Request, db: ReturnType<typeof drizzle>, id: number) {
  let body: Record<string, any>;
  try {
    body = (await req.json()) as Record<string, any>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }
  const patch: Record<string, unknown> = {};
  if (body.name != null) patch.name = String(body.name).trim();
  if (body.emoji != null) patch.emoji = String(body.emoji);
  if (Object.keys(patch).length === 0) return badRequest('אין מה לעדכן');
  await db.update(categories).set(patch).where(eq(categories.id, id)).run();
  return json({ ok: true });
}

async function deleteCategory(db: ReturnType<typeof drizzle>, id: number) {
  const row = await db.select({ isCustom: categories.isCustom }).from(categories).where(eq(categories.id, id)).get();
  if (!row) return notFound('קטגוריה לא נמצאה');
  if (row.isCustom === 0) return badRequest('אפשר למחוק רק קטגוריה מותאמת אישית');
  await db.delete(categories).where(eq(categories.id, id)).run();
  return json({ ok: true });
}

// ================= stats =================

async function getStats(db: ReturnType<typeof drizzle>, raw: D1Database, url: URL) {
  const budgetRow = await db.select().from(budgets).orderBy(desc(budgets.startDate), desc(budgets.createdAt)).limit(1).get();
  const today = todayIsrael();
  const defFrom = budgetRow ? budgetRow.startDate : addDaysIso(today, -30);
  const defTo = budgetRow ? budgetRow.endDate : today;
  const from = url.searchParams.get('from') ?? defFrom;
  const to = url.searchParams.get('to') ?? defTo;

  const range = and(gte(transactions.occurredDate, from), lte(transactions.occurredDate, to));

  const byDay = await db
    .select({
      date: transactions.occurredDate,
      charge: sql<number>`coalesce(sum(case when ${transactions.type} = 'charge' then ${transactions.amountAgorot} else 0 end), 0)`,
      credit: sql<number>`coalesce(sum(case when ${transactions.type} = 'credit' then ${transactions.amountAgorot} else 0 end), 0)`,
    })
    .from(transactions)
    .where(range)
    .groupBy(transactions.occurredDate)
    .orderBy(transactions.occurredDate)
    .all();

  const byCategory = await db
    .select({
      categoryId: transactions.categoryId,
      name: categories.name,
      emoji: categories.emoji,
      total: sql<number>`coalesce(sum(${transactions.amountAgorot}), 0)`,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(range)
    .groupBy(transactions.categoryId, categories.name, categories.emoji)
    .orderBy(sql`sum(${transactions.amountAgorot}) desc`)
    .all();

  const byUser = await db
    .select({
      userId: transactions.userId,
      name: users.name,
      total: sql<number>`coalesce(sum(${transactions.amountAgorot}), 0)`,
    })
    .from(transactions)
    .leftJoin(users, eq(transactions.userId, users.id))
    .where(range)
    .groupBy(transactions.userId, users.name)
    .all();

  const byPayment = await db
    .select({
      paymentMethod: transactions.paymentMethod,
      total: sql<number>`coalesce(sum(${transactions.amountAgorot}), 0)`,
    })
    .from(transactions)
    .where(range)
    .groupBy(transactions.paymentMethod)
    .all();

  const bySource = await db
    .select({
      source: transactions.source,
      total: sql<number>`coalesce(sum(${transactions.amountAgorot}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(transactions)
    .where(range)
    .groupBy(transactions.source)
    .all();

  const totals = byDay.reduce(
    (acc, d) => ({ charge: acc.charge + d.charge, credit: acc.credit + d.credit }),
    { charge: 0, credit: 0 },
  );

  // ממוצע יומי ותחזית – ביחס לתקופת התקציב הנוכחית
  let forecast = null;
  if (budgetRow) {
    const period: BudgetPeriod = { totalAgorot: budgetRow.totalAgorot, startDate: budgetRow.startDate, endDate: budgetRow.endDate };
    const exps = await getPeriodExpensesRaw(raw, period);
    const state = computeBudgetState(period, exps, today);
    const daysInPeriod = Math.max(1, state.elapsedDays);
    const avgPerDay = Math.round(state.spentAgorot / daysInPeriod);
    const projectedSpend = state.spentAgorot + avgPerDay * Math.max(0, state.daysLeft);
    forecast = {
      avgPerDayAgorot: avgPerDay,
      projectedSpendAgorot: projectedSpend,
      projectedEndBalanceAgorot: state.totalAgorot - projectedSpend,
      daysLeft: state.daysLeft,
    };
  }

  // השוואה לתקופה הקודמת
  const prev = await db.select().from(budgets).orderBy(desc(budgets.startDate), desc(budgets.createdAt)).offset(1).limit(1).get();
  let previousPeriod = null;
  if (prev) {
    const period: BudgetPeriod = { totalAgorot: prev.totalAgorot, startDate: prev.startDate, endDate: prev.endDate };
    const exps = await getPeriodExpensesRaw(raw, period);
    const spent = exps.reduce((s, e) => s + (e.type === 'credit' ? -e.amountAgorot : e.amountAgorot), 0);
    previousPeriod = { startDate: prev.startDate, endDate: prev.endDate, totalAgorot: prev.totalAgorot, spentAgorot: spent };
  }

  return json({ from, to, byDay, byCategory, byUser, byPayment, bySource, totals, forecast, previousPeriod });
}

// ================= csv =================

async function exportCsv(db: ReturnType<typeof drizzle>, url: URL) {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const conds = [];
  if (from) conds.push(gte(transactions.occurredDate, from));
  if (to) conds.push(lte(transactions.occurredDate, to));

  const rows = await db
    .select({
      occurredAt: transactions.occurredAt,
      merchant: transactions.merchant,
      amountAgorot: transactions.amountAgorot,
      type: transactions.type,
      source: transactions.source,
      paymentMethod: transactions.paymentMethod,
      notes: transactions.notes,
      userName: users.name,
      categoryName: categories.name,
    })
    .from(transactions)
    .leftJoin(users, eq(transactions.userId, users.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(transactions.occurredAt))
    .all();

  const header = 'תאריך,שעה,בית עסק,משתמש,קטגוריה,אמצעי תשלום,סוג,מקור,סכום (₪),הערות';
  const lines = rows.map((r) => {
    const d = new Date(r.occurredAt);
    const date = israelDate(d);
    const time = d.toISOString().slice(11, 16);
    const amount = r.type === 'credit' ? `-${agorotToDecimal(r.amountAgorot)}` : agorotToDecimal(r.amountAgorot);
    const esc = (s: string | null) => `"${(s ?? '').replace(/"/g, '""')}"`;
    return [date, time, esc(r.merchant), esc(r.userName), esc(r.categoryName), esc(r.paymentMethod), r.type === 'credit' ? 'זיכוי' : 'חיוב', r.source === 'apple_pay' ? 'אוטומטי' : 'ידני', amount, esc(r.notes)].join(',');
  });

  const csv = '\uFEFF' + [header, ...lines].join('\r\n');
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="budget-export-${todayIsrael()}.csv"`,
    },
  });
}


// ================= הוראות קבע =================

interface RecurringRuleRaw {
  id: string;
  user_id: string;
  type: 'charge' | 'credit';
  amount_agorot: number;
  merchant: string;
  merchant_norm: string;
  category_id: number | null;
  payment_method: string | null;
  frequency: Frequency;
  weekday: number | null;
  day_of_month: number | null;
  start_date: string;
  end_date: string | null;
  active: number;
  last_generated_date: string | null;
  created_at: string;
  updated_at: string;
}

function scheduleOf(r: RecurringRuleRaw): RecurringSchedule {
  return {
    frequency: r.frequency,
    weekday: r.weekday,
    dayOfMonth: r.day_of_month,
    startDate: r.start_date,
    endDate: r.end_date,
  };
}

/** יוצר עסקאות אמיתיות לכל התרחשות שפקעה עד היום, פעם אחת בלבד (idempotent). */
async function materializeDueRecurring(raw: D1Database): Promise<void> {
  const today = todayIsrael();
  const rows = await raw.prepare('SELECT * FROM recurring_rules WHERE active = 1').all<RecurringRuleRaw>();
  const now = new Date().toISOString();
  for (const rule of rows.results) {
    const fromExclusive = rule.last_generated_date ?? addDays(rule.start_date, -1);
    const dates = occurrencesBetween(scheduleOf(rule), fromExclusive, today);
    for (const date of dates) {
      // 09:00 שעון ישראל (התאריך לוחש גם ב-offset קבוע, כי התאריך מחושב ב־Asia/Jerusalem)
      const occurredAt = new Date(`${date}T09:00:00+03:00`).toISOString();
      const eventId = `recurring:${rule.id}:${date}`;
      const existing = await raw
        .prepare('SELECT id FROM transactions WHERE external_event_id = ?')
        .bind(eventId)
        .first();
      if (existing) continue;
      try {
        await raw
          .prepare(
            `INSERT INTO transactions
               (id, user_id, type, amount_agorot, currency, merchant, merchant_norm, category_id,
                payment_method, occurred_at, occurred_date, received_at, source, external_event_id,
                notes, recurring_rule_id)
             VALUES (?, ?, ?, ?, 'ILS', ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            rule.user_id,
            rule.type,
            rule.amount_agorot,
            rule.merchant,
            rule.merchant_norm,
            rule.category_id,
            rule.payment_method,
            occurredAt,
            date,
            now,
            eventId,
            'הוראת קבע',
            rule.id,
          )
          .run();
      } catch (err) {
        // מרוץ: נוצר כבר – מתעלמים
        if (!String(err).includes('UNIQUE')) throw err;
      }
    }
    await raw
      .prepare('UPDATE recurring_rules SET last_generated_date = ?, updated_at = ? WHERE id = ?')
      .bind(today, now, rule.id)
      .run();
  }
}

interface ParsedRecurring {
  merchant: string;
  amountAgorot: number;
  type: 'charge' | 'credit';
  userId: string;
  categoryId: number | null;
  paymentMethod: string | null;
  frequency: Frequency;
  weekday: number | null;
  dayOfMonth: number | null;
  startDate: string;
  endDate: string | null;
  active: boolean;
}

function parseRecurringBody(body: Record<string, any>, existing?: RecurringRuleRaw): { ok: true; value: ParsedRecurring } | { ok: false; error: string } {
  const get = (key: string, fallback: unknown) => (body[key] !== undefined ? body[key] : fallback);
  const merchant = String(get('merchant', existing?.merchant ?? '') ?? '').trim();
  if (!merchant || merchant.length > 200) return { ok: false, error: 'שם בית עסק או תיאור חובה' };

  let amountAgorot: number;
  try {
    amountAgorot = parseAmountAgorot(get('amount', existing ? existing.amount_agorot / 100 : undefined));
  } catch {
    return { ok: false, error: 'סכום לא תקין' };
  }

  const frequency = String(get('frequency', existing?.frequency ?? '') ?? '');
  if (frequency !== 'weekly' && frequency !== 'monthly') return { ok: false, error: 'תדירות לא תקינה' };

  const weekdayRaw = get('weekday', existing?.weekday ?? null);
  const weekday = weekdayRaw == null || weekdayRaw === '' ? null : Number(weekdayRaw);
  const dayRaw = get('dayOfMonth', existing?.day_of_month ?? null);
  const dayOfMonth = dayRaw == null || dayRaw === '' ? null : Number(dayRaw);
  if (frequency === 'weekly' && (weekday == null || !Number.isInteger(weekday) || weekday < 0 || weekday > 6)) {
    return { ok: false, error: 'בחירת שבועית דורשת יום בשבוע (0–6)' };
  }
  if (frequency === 'monthly' && (dayOfMonth == null || !Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 28)) {
    return { ok: false, error: 'בחירת חודשית דורשת יום בחודש (1–28)' };
  }

  const startDate = String(get('startDate', existing?.start_date ?? '') ?? '');
  if (!isValidDateStr(startDate)) return { ok: false, error: 'תאריך התחלה לא תקין' };
  const endRaw = get('endDate', existing?.end_date ?? null);
  const endDate = endRaw == null || endRaw === '' ? null : String(endRaw);
  if (endDate && !isValidDateStr(endDate)) return { ok: false, error: 'תאריך סיום לא תקין' };
  if (endDate && endDate < startDate) return { ok: false, error: 'תאריך הסיום חייב להיות אחרי ההתחלה' };

  const categoryRaw = get('categoryId', existing?.category_id ?? null);
  return {
    ok: true,
    value: {
      merchant,
      amountAgorot,
      type: get('type', existing?.type ?? 'charge') === 'credit' ? 'credit' : 'charge',
      userId: String(get('userId', existing?.user_id ?? '') ?? ''),
      categoryId: categoryRaw == null || categoryRaw === '' ? null : Number(categoryRaw),
      paymentMethod: get('paymentMethod', existing?.payment_method ?? null)
        ? String(get('paymentMethod', existing?.payment_method ?? null)).slice(0, 60)
        : null,
      frequency,
      weekday: frequency === 'weekly' ? weekday : null,
      dayOfMonth: frequency === 'monthly' ? dayOfMonth : null,
      startDate,
      endDate,
      active: get('active', existing?.active ?? 1) !== false && get('active', existing?.active ?? 1) !== 0 && get('active', existing?.active ?? 1) !== '0',
    },
  };
}

async function resolveCategory(raw: D1Database, merchantNorm: string, categoryId: number | null): Promise<number | null> {
  if (categoryId != null) {
    const cat = await raw.prepare('SELECT id FROM categories WHERE id = ?').bind(categoryId).first();
    if (!cat) return null;
    await learnMerchantCategory(raw, merchantNorm, categoryId);
    return categoryId;
  }
  return lookupCategoryForMerchant(raw, merchantNorm);
}

async function listRecurring(raw: D1Database) {
  const today = todayIsrael();
  const rows = await raw
    .prepare(
      `SELECT r.*, u.name AS user_name, c.name AS category_name, c.emoji AS category_emoji
       FROM recurring_rules r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN categories c ON c.id = r.category_id
       ORDER BY r.created_at ASC`,
    )
    .all<RecurringRuleRaw & { user_name: string | null; category_name: string | null; category_emoji: string | null }>();
  const rules = rows.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    type: r.type,
    amountAgorot: r.amount_agorot,
    merchant: r.merchant,
    categoryId: r.category_id,
    categoryName: r.category_name,
    categoryEmoji: r.category_emoji,
    paymentMethod: r.payment_method,
    frequency: r.frequency,
    weekday: r.weekday,
    dayOfMonth: r.day_of_month,
    startDate: r.start_date,
    endDate: r.end_date,
    active: r.active === 1,
    nextOccurrence: r.active === 1 ? nextOccurrence(scheduleOf(r), today) : null,
    isEnded: r.end_date != null && r.end_date < today,
    lastGeneratedDate: r.last_generated_date,
  }));
  // קרובים קודם; בלי התרחשות (מושהים/נסתיימו) בסוף
  rules.sort((a, b) => {
    if (!a.nextOccurrence && !b.nextOccurrence) return 0;
    if (!a.nextOccurrence) return 1;
    if (!b.nextOccurrence) return -1;
    return a.nextOccurrence < b.nextOccurrence ? -1 : 1;
  });
  return json({ rules });
}

async function createRecurring(req: Request, raw: D1Database) {
  let body: Record<string, any>;
  try {
    body = (await req.json()) as Record<string, any>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }
  const parsed = parseRecurringBody(body);
  if (!parsed.ok) return badRequest(parsed.error);
  const v = parsed.value;
  const user = await raw.prepare('SELECT id FROM users WHERE id = ?').bind(v.userId).first();
  if (!user) return badRequest('משתמש לא תקין');
  const merchantNorm = normalizeMerchant(v.merchant);
  const categoryId = await resolveCategory(raw, merchantNorm, v.categoryId);
  if (v.categoryId != null && categoryId == null) return badRequest('קטגוריה לא תקינה');
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await raw
    .prepare(
      `INSERT INTO recurring_rules
         (id, user_id, type, amount_agorot, merchant, merchant_norm, category_id, payment_method,
          frequency, weekday, day_of_month, start_date, end_date, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, v.userId, v.type, v.amountAgorot, v.merchant, merchantNorm, categoryId, v.paymentMethod, v.frequency, v.weekday, v.dayOfMonth, v.startDate, v.endDate, v.active ? 1 : 0, now, now)
    .run();
  return json({ ok: true, id }, 201);
}

async function updateRecurring(req: Request, raw: D1Database, id: string) {
  let body: Record<string, any>;
  try {
    body = (await req.json()) as Record<string, any>;
  } catch {
    return badRequest('גוף הבבק לא תקין (JSON)');
  }
  const existing = await raw.prepare('SELECT * FROM recurring_rules WHERE id = ?').bind(id).first<RecurringRuleRaw>();
  if (!existing) return notFound('ההוראה לא נמצאה');
  const parsed = parseRecurringBody(body, existing);
  if (!parsed.ok) return badRequest(parsed.error);
  const v = parsed.value;
  if (v.userId !== existing.user_id) {
    const user = await raw.prepare('SELECT id FROM users WHERE id = ?').bind(v.userId).first();
    if (!user) return badRequest('משתמש לא תקין');
  }
  const merchantNorm = normalizeMerchant(v.merchant);
  const categoryId = await resolveCategory(raw, merchantNorm, v.categoryId);
  if (v.categoryId != null && categoryId == null) return badRequest('קטגוריה לא תקינה');
  // השהיה: קדמים את last_generated_date להיום, כדי שחידוש לא ייצור התרחשויות מהתקופה המושהית
  const lastGenerated = v.active && existing.active !== 1 ? existing.last_generated_date : v.active === false && existing.active === 1 ? todayIsrael() : existing.last_generated_date;
  await raw
    .prepare(
      `UPDATE recurring_rules SET user_id=?, type=?, amount_agorot=?, merchant=?, merchant_norm=?, category_id=?,
         payment_method=?, frequency=?, weekday=?, day_of_month=?, start_date=?, end_date=?, active=?, last_generated_date=?,
         updated_at=? WHERE id=?`,
    )
    .bind(v.userId, v.type, v.amountAgorot, v.merchant, merchantNorm, categoryId, v.paymentMethod, v.frequency, v.weekday, v.dayOfMonth, v.startDate, v.endDate, v.active ? 1 : 0, lastGenerated, new Date().toISOString(), id)
    .run();
  return json({ ok: true });
}

async function deleteRecurring(raw: D1Database, id: string) {
  const existing = await raw.prepare('SELECT id FROM recurring_rules WHERE id = ?').bind(id).first();
  if (!existing) return notFound('ההוראה לא נמצאה');
  // עסקאות שכבר נוצרו נשארות (רק הקישור להוראה נותק)
  await raw.prepare('UPDATE transactions SET recurring_rule_id = NULL WHERE recurring_rule_id = ?').bind(id).run();
  await raw.prepare('DELETE FROM recurring_rules WHERE id = ?').bind(id).run();
  return json({ ok: true });
}

// ================= helpers =================

function addDaysIso(dateStr: string, n: number): string {
  return new Date(Date.parse(dateStr + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
}

// גישה ל-D1 גולמי עבור שאילתות upsert
async function getPeriodExpensesRaw(raw: D1Database, period: BudgetPeriod): Promise<ExpenseLike[]> {
  const rows = await raw
    .prepare(
      `SELECT amount_agorot, type, occurred_date FROM transactions
       WHERE occurred_date >= ? AND occurred_date <= ?`,
    )
    .bind(period.startDate, period.endDate)
    .all<{ amount_agorot: number; type: 'charge' | 'credit'; occurred_date: string }>();
  return rows.results.map((r) => ({
    amountAgorot: r.amount_agorot,
    type: r.type,
    occurredAt: r.occurred_date,
    occurredDate: r.occurred_date,
  }));
}
