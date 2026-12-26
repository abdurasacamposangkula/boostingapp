import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('user'), // 'user' | 'subadmin' | 'admin'
  adminPermissions: text('admin_permissions').notNull().default('[]'),
  balance: numeric('balance', { precision: 12, scale: 4 }).notNull().default('0.0000'),
  totalSpent: numeric('total_spent', { precision: 12, scale: 4 }).notNull().default('0.0000'),
  apiKeyHash: text('api_key_hash').unique(),
  apiKeyPrefix: text('api_key_prefix'),
  currency: text('currency').notNull().default('PHP'),
  status: text('status').notNull().default('active'), // 'active' | 'suspended'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sessions = pgTable('sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const serviceCategories = pgTable('service_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  platform: text('platform').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id')
    .references(() => serviceCategories.id, { onDelete: 'restrict' })
    .notNull(),
  name: text('name').notNull(),
  platform: text('platform').notNull(),
  description: text('description').notNull(),
  ratePer1000: numeric('rate_per_1000', { precision: 10, scale: 4 }).notNull(),
  minQty: integer('min_qty').notNull(),
  maxQty: integer('max_qty').notNull(),
  avgTime: text('avg_time').notNull().default('1-2 hours'),
  refillAvailable: boolean('refill_available').notNull().default(false),
  cancelAvailable: boolean('cancel_available').notNull().default(false),
  serviceType: text('service_type').notNull().default('Default'), // 'Default' | 'Custom Comments' | 'Package'
  providerName: text('provider_name').notNull().default('Direct'),
  providerServiceId: text('provider_service_id'),
  saleOriginalRate: numeric('sale_original_rate', { precision: 10, scale: 4 }),
  saleOriginalMinQty: integer('sale_original_min_qty'),
  saleOriginalMaxQty: integer('sale_original_max_qty'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  serviceId: integer('service_id')
    .references(() => services.id, { onDelete: 'restrict' })
    .notNull(),
  serviceName: text('service_name').notNull(),
  platform: text('platform').notNull(),
  link: text('link').notNull(),
  quantity: integer('quantity').notNull(),
  charge: numeric('charge', { precision: 12, scale: 4 }).notNull(),
  startCount: integer('start_count').notNull().default(0),
  remains: integer('remains').notNull(),
  status: text('status').notNull().default('Pending'), // 'Pending' | 'Processing' | 'In Progress' | 'Completed' | 'Partial' | 'Canceled'
  comments: text('comments'),
  isMassOrder: boolean('is_mass_order').notNull().default(false),
  refillRequested: boolean('refill_requested').notNull().default(false),
  providerName: text('provider_name'),
  providerOrderId: text('provider_order_id'),
  providerError: text('provider_error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'deposit' | 'order' | 'refund' | 'admin_credit' | 'admin_debit'
  paymentMethod: text('payment_method').notNull(),
  referenceNo: text('reference_no'),
  amount: numeric('amount', { precision: 12, scale: 4 }).notNull(),
  balanceAfter: numeric('balance_after', { precision: 12, scale: 4 }).notNull(),
  status: text('status').notNull().default('Completed'), // 'Pending' | 'Completed' | 'Rejected'
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tickets = pgTable('tickets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  subject: text('subject').notNull(),
  category: text('category').notNull(), // 'Order Issue' | 'Payment / Deposit' | 'Refill Request' | 'API Support' | 'General'
  orderId: integer('order_id'),
  status: text('status').notNull().default('Open'), // 'Open' | 'Answered' | 'Closed'
  priority: text('priority').notNull().default('Normal'), // 'Low' | 'Normal' | 'High'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const ticketMessages = pgTable('ticket_messages', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => tickets.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  senderRole: text('sender_role').notNull().default('user'), // 'user' | 'admin'
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  category: text('category').notNull().default('Service Update'),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const providerConfigs = pgTable('provider_configs', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  apiUrl: text('api_url').notNull(),
  apiKeyEnvVar: text('api_key_env_var').notNull().default('UPSTREAM_PROVIDER_KEY'),
  encryptedApiKey: text('encrypted_api_key'),
  apiKeyHint: text('api_key_hint'),
  currency: text('currency').notNull().default('USD'),
  exchangeRate: numeric('exchange_rate', { precision: 10, scale: 4 }).notNull().default('58.0000'),
  markupPercent: numeric('markup_percent', { precision: 6, scale: 2 }).notNull().default('25.00'),
  isActive: boolean('is_active').notNull().default(true),
  lastSyncedAt: timestamp('last_synced_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paymentMethods = pgTable('payment_methods', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  accountName: text('account_name').notNull().default('PROBOOSTPH'),
  accountDetails: text('account_details').notNull(),
  instructions: text('instructions').notNull(),
  minAmount: numeric('min_amount', { precision: 10, scale: 2 }).notNull().default('20.00'),
  maxAmount: numeric('max_amount', { precision: 10, scale: 2 }).notNull().default('250000.00'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const siteSettings = pgTable('site_settings', {
  id: integer('id').primaryKey(),
  siteName: text('site_name').notNull().default('PROBOOSTPH'),
  siteTagline: text('site_tagline').notNull().default('Social Media Marketing Panel'),
  supportEmail: text('support_email').notNull().default('support@proboostph.shop'),
  allowRegistration: boolean('allow_registration').notNull().default(true),
  androidApkUrl: text('android_apk_url').notNull().default(''),
  androidApkVersion: text('android_apk_version').notNull().default('1.0.0'),
  androidApkNotes: text('android_apk_notes').notNull().default(''),
  pcAppUrl: text('pc_app_url').notNull().default(''),
  pcAppVersion: text('pc_app_version').notNull().default('1.0.0'),
  pcAppNotes: text('pc_app_notes').notNull().default(''),
  themePreset: text('theme_preset').notNull().default('ocean'),
  themeMode: text('theme_mode').notNull().default('user'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const vouchers = pgTable('vouchers', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  amount: numeric('amount', { precision: 12, scale: 4 }).notNull(),
  status: text('status').notNull().default('unused'), // 'unused' | 'used'
  notes: text('notes'),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  usedByUserId: integer('used_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  orders: many(orders),
  transactions: many(transactions),
  tickets: many(tickets),
}));

export const serviceCategoriesRelations = relations(serviceCategories, ({ many }) => ({
  services: many(services),
}));

export const servicesRelations = relations(services, ({ one, many }) => ({
  category: one(serviceCategories, {
    fields: [services.categoryId],
    references: [serviceCategories.id],
  }),
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  service: one(services, {
    fields: [orders.serviceId],
    references: [services.id],
  }),
}));

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
  user: one(users, {
    fields: [tickets.userId],
    references: [users.id],
  }),
  messages: many(ticketMessages),
}));

export const ticketMessagesRelations = relations(ticketMessages, ({ one }) => ({
  ticket: one(tickets, {
    fields: [ticketMessages.ticketId],
    references: [tickets.id],
  }),
  sender: one(users, {
    fields: [ticketMessages.senderId],
    references: [users.id],
  }),
}));
