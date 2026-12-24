import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(), // UUID – נוצר דרך האפליקציה או ה-seed
  name: text('name').notNull(),
  deviceKeyHash: text('device_key_hash').unique(),
});

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  emoji: text('emoji').notNull().default('🏷️'),
  isCustom: integer('is_custom').notNull().default(0),
  sort: integer('sort').notNull().default(0),
});

export const merchantRules = sqliteTable('merchant_rules', {
  merchantNorm: text('merchant_norm').primaryKey(),
  categoryId: integer('category_id')
    .notNull()
    .references(() => categories.id, { onDelete: 'cascade' }),
});

export const budgets = sqliteTable('budgets', {
  id: text('id').primaryKey(),
  totalAgorot: integer('total_agorot').notNull(),
  startDate: text('start_date').notNull(), // YYYY-MM-DD
  endDate: text('end_date').notNull(),     // YYYY-MM-DD
  endDayOfMonth: integer('end_day_of_month').notNull().default(9),
  createdAt: text('created_at').notNull(),
});

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    type: text('type').$type<'charge' | 'credit'>().notNull(),
    amountAgorot: integer('amount_agorot').notNull(),
    currency: text('currency').notNull().default('ILS'),
    merchant: text('merchant').notNull(),
    merchantNorm: text('merchant_norm').notNull(),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    paymentMethod: text('payment_method'),
    occurredAt: text('occurred_at').notNull(), // ISO UTC
    occurredDate: text('occurred_date').notNull(), // YYYY-MM-DD Israel
    receivedAt: text('received_at').notNull(),
    source: text('source').$type<'manual' | 'apple_pay'>().notNull(),
    externalEventId: text('external_event_id').unique(),
    notes: text('notes'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    recurringRuleId: text('recurring_rule_id').references(() => recurringRules.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('idx_tx_occurred_date').on(t.occurredDate),
    index('idx_tx_user').on(t.userId),
    uniqueIndex('idx_tx_event').on(t.externalEventId),
    index('idx_tx_recurring_rule').on(t.recurringRuleId),
  ],
);

export const recurringRules = sqliteTable(
  'recurring_rules',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    type: text('type').$type<'charge' | 'credit'>().notNull(),
    amountAgorot: integer('amount_agorot').notNull(),
    merchant: text('merchant').notNull(),
    merchantNorm: text('merchant_norm').notNull(),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    paymentMethod: text('payment_method'),
    frequency: text('frequency').$type<'weekly' | 'monthly'>().notNull(),
    weekday: integer('weekday'),
    dayOfMonth: integer('day_of_month'),
    startDate: text('start_date').notNull(),
    endDate: text('end_date'),
    active: integer('active').notNull().default(1),
    lastGeneratedDate: text('last_generated_date'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_recurring_user').on(t.userId), index('idx_recurring_active').on(t.active)],
);

export type User = typeof users.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type BudgetRow = typeof budgets.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
export type RecurringRuleRow = typeof recurringRules.$inferSelect;
