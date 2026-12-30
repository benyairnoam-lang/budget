-- הוראות קבע (Standing Orders) – הוצאות קבועות שחוזרות כל חודש (לדוגמה: חשבון אינטרנט 150 ₪).
-- תכלית: תצוגה בלבד – ההוראות אינן משנות חישוב התקציב (המנוע לא נגוע).
-- הטבלה בלתי תלויה בתקופות: יצירת תקופת תקציב חדשה מתאפסת על הוצאות
-- אבל הוראות הקבע נשארות בדיוק כפי שהוגדרו.
CREATE TABLE standing_orders (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,              -- שם/תיאור, למשל "חשבון אינטרנט" (עד 120 תווים)
  amount_agorot INTEGER NOT NULL CHECK (amount_agorot > 0),
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,  -- אופציונלי, לבית ללא משתמש
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
