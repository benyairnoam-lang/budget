PRAGMA foreign_keys = ON;

-- הוראות קבע: תבנית עסקה חוזרת. ההתרחשויות נוצרות כעסקאות אמיתיות (עם
-- recurring_rule_id ו-external_event_id דטרמיניסטי), כך שהתקציב והסטטיסטיקות
-- רואים אותן בלי מנגנון מקביל. יום חודשי מוגבל ל-1–28 כדי למנוע בעיית חודשים קצרים.
CREATE TABLE recurring_rules (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('charge','credit')),
  amount_agorot INTEGER NOT NULL CHECK (amount_agorot > 0),
  merchant TEXT NOT NULL,
  merchant_norm TEXT NOT NULL,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  payment_method TEXT,
  frequency TEXT NOT NULL CHECK (frequency IN ('weekly','monthly')),
  weekday INTEGER CHECK (weekday BETWEEN 0 AND 6),          -- weekly בלבד: 0 = ראשון
  day_of_month INTEGER CHECK (day_of_month BETWEEN 1 AND 28), -- monthly בלבד
  start_date TEXT NOT NULL,
  end_date TEXT,                                            -- NULL = ללא סוף
  active INTEGER NOT NULL DEFAULT 1,
  last_generated_date TEXT,                                -- עד כאן כבר נוצרו התרחשויות
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (frequency = 'weekly' AND weekday BETWEEN 0 AND 6 AND day_of_month IS NULL)
    OR (frequency = 'monthly' AND day_of_month BETWEEN 1 AND 28 AND weekday IS NULL)
  )
);

CREATE INDEX idx_recurring_user ON recurring_rules(user_id);
CREATE INDEX idx_recurring_active ON recurring_rules(active);

-- קישור עסקה נוצרת להוראת הקבע שיצרה אותה (NULL לעסקאות רגילות)
ALTER TABLE transactions ADD COLUMN recurring_rule_id TEXT REFERENCES recurring_rules(id) ON DELETE SET NULL;
CREATE INDEX idx_tx_recurring_rule ON transactions(recurring_rule_id);
