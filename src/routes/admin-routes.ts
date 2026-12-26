import { Router } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, gte, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  orders,
  passwordResetTokens,
  paymentMethods,
  providerConfigs,
  serviceCategories,
  services,
  sessions,
  siteSettings,
  tickets,
  transactions,
  users,
  vouchers,
} from '../db/schema.ts';
import { getAdminOverview } from '../db/queries.ts';
import { ensureCatalogSeeded } from '../db/seed.ts';
import crypto from 'node:crypto';
import {
  SESSION_COOKIE_NAME,
  requireAdmin,
  requireAdminAccess,
  requireAdminPermission,
  requireAuth,
  sanitizeUser,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  decryptProviderSecret,
  encryptProviderSecret,
  generatePasswordResetToken,
  generateSessionToken,
  hashPassword,
  isAllowedExternalProviderUrl,
  isSafeHttpUrl,
  maskApiKey,
} from '../lib/security.ts';
import {
  fetchOrderStatusFromProvider,
  findActiveProviderByName,
  submitOrderToProvider,
} from '../lib/provider-api.ts';
import {
  ALL_ADMIN_PERMISSIONS,
  hasAdminPermission,
  isSuperAdmin,
  type AdminPermission,
} from '../lib/admin-permissions.ts';
import { getGeminiClient } from '../lib/gemini.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdminAccess);

function inferPlatformFromName(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('instagram') || lower.includes('ig ')) return 'Instagram';
  if (lower.includes('tiktok') || lower.includes('tik tok')) return 'TikTok';
  if (lower.includes('youtube') || lower.includes('yt ')) return 'YouTube';
  if (lower.includes('facebook') || lower.includes('fb ')) return 'Facebook';
  if (lower.includes('twitter') || lower.includes(' x ')) return 'Twitter/X';
  if (lower.includes('telegram') || lower.includes('tg ')) return 'Telegram';
  if (lower.includes('shopee')) return 'Shopee';
  if (lower.includes('spotify')) return 'Spotify';
  if (lower.includes('linkedin')) return 'LinkedIn';
  if (lower.includes('twitch')) return 'Twitch';
  if (lower.includes('discord')) return 'Discord';
  if (lower.includes('threads')) return 'Threads';
  return 'Other';
}

async function callUpstreamProvider(
  apiUrl: string,
  apiKey: string,
  action: 'balance' | 'services',
): Promise<unknown> {
  if (!isAllowedExternalProviderUrl(apiUrl)) {
    throw new Error('Provider URL must be a valid public https:// endpoint.');
  }

  const formBody = new URLSearchParams({ key: apiKey, action });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: formBody.toString(),
      redirect: 'error',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Provider returned HTTP ${response.status}.`);
    }

    const data: unknown = await response.json();
    if (
      data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      'error' in data &&
      typeof (data as Record<string, unknown>)['error'] === 'string'
    ) {
      const providerError = String((data as Record<string, unknown>)['error']).trim();
      const host = (() => {
        try {
          return new URL(apiUrl).hostname;
        } catch {
          return apiUrl;
        }
      })();
      if (/invalid\s*api\s*key/i.test(providerError)) {
        throw new Error(
          `${host} rejected this key: "${providerError}". Copy the active API key from ${host} (Account/API settings), click Edit, paste it, and click Update Provider.`,
        );
      }
      throw new Error(`${host}: ${providerError}`);
    }
    return data;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Provider request timed out after 15 seconds.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function deriveProviderName(apiUrl: string): string {
  try {
    const host = new URL(apiUrl).hostname.replace(/^www\./i, '');
    const base = host.split('.')[0] || host;
    return base.slice(0, 100);
  } catch {
    return 'SMM Provider';
  }
}

function serializeProvider(p: typeof providerConfigs.$inferSelect) {
  const envVal = p.apiKeyEnvVar ? process.env[p.apiKeyEnvVar]?.trim() : '';
  return {
    id: p.id,
    name: p.name,
    apiUrl: p.apiUrl,
    apiKeyEnvVar: p.apiKeyEnvVar,
    hasApiKey: Boolean(p.encryptedApiKey || envVal),
    apiKeyHint: p.apiKeyHint ?? (envVal ? 'ENV' : null),
    currency: p.currency,
    exchangeRate: p.exchangeRate,
    markupPercent: p.markupPercent,
    isActive: p.isActive,
    lastSyncedAt: p.lastSyncedAt ? new Date(p.lastSyncedAt).toISOString() : null,
  };
}

function resolveProviderKey(
  provider: typeof providerConfigs.$inferSelect,
  overrideKey?: string,
): { key: string | null; decryptFailed: boolean } {
  const temp = overrideKey?.trim();
  if (temp) return { key: temp, decryptFailed: false };
  if (provider.encryptedApiKey) {
    const decrypted = decryptProviderSecret(provider.encryptedApiKey);
    if (decrypted) return { key: decrypted, decryptFailed: false };
    return { key: null, decryptFailed: true };
  }
  const fromEnv = provider.apiKeyEnvVar ? process.env[provider.apiKeyEnvVar]?.trim() : '';
  return { key: fromEnv || null, decryptFailed: false };
}

// ---------- Overview ----------
adminRouter.get('/overview', async (req: AuthRequest, res) => {
  try {
    await ensureCatalogSeeded();
    const overview = await getAdminOverview();
    const actor = req.authUser!;
    if (isSuperAdmin(actor)) {
      res.json(overview);
      return;
    }

    const can = (p: AdminPermission) => hasAdminPermission(actor, p);
    res.json({
      metrics: overview.metrics,
      trend: can('analytics') ? overview.trend : [],
      platformBreakdown: can('analytics') ? overview.platformBreakdown : [],
      users: can('users') ? overview.users : [],
      orders: can('orders') || can('analytics') ? overview.orders : [],
      transactions: can('deposits') || can('transactions') || can('analytics') ? overview.transactions : [],
      services: can('services') || can('categories') || can('analytics') ? overview.services : [],
      categories: can('categories') || can('services') ? overview.categories : [],
      providers: can('providers') ? overview.providers : [],
      announcements: can('announcements') ? overview.announcements : [],
      paymentMethods: can('deposits') ? overview.paymentMethods : [],
      tickets: can('tickets') ? overview.tickets : [],
      settings: overview.settings,
    });
  } catch (error: unknown) {
    console.error('GET /api/admin/overview failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to load admin overview.' });
  }
});

// ---------- Site Branding & Registration Settings ----------
const siteSettingsSchema = z.object({
  siteName: z.string().trim().min(2, 'Website/App name must be at least 2 characters.').max(60),
  siteTagline: z.string().trim().min(2, 'Tagline must be at least 2 characters.').max(120),
  supportEmail: z
    .string()
    .trim()
    .max(160)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid support email.'),
  allowRegistration: z.boolean(),
  androidApkUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .default('')
    .refine((v) => v === '' || isSafeHttpUrl(v), 'Android APK link must start with https:// or http://'),
  androidApkVersion: z.string().trim().max(40).optional().default('1.0.0'),
  androidApkNotes: z.string().trim().max(500).optional().default(''),
  pcAppUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .default('')
    .refine((v) => v === '' || isSafeHttpUrl(v), 'PC app link must start with https:// or http://'),
  pcAppVersion: z.string().trim().max(40).optional().default('1.0.0'),
  pcAppNotes: z.string().trim().max(500).optional().default(''),
  themePreset: z
    .enum(['ocean', 'chocoph', 'emerald', 'violet', 'rose', 'cyan', 'christmas', 'spiderman'])
    .optional()
    .default('ocean'),
  themeMode: z.enum(['user', 'light', 'dark']).optional().default('user'),
});

adminRouter.patch('/settings', requireAdminPermission('settings'), async (req, res) => {
  const parsed = siteSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings payload.' });
    return;
  }

  try {
    const now = new Date();
    const [updated] = await db
      .insert(siteSettings)
      .values({
        id: 1,
        siteName: parsed.data.siteName,
        siteTagline: parsed.data.siteTagline,
        supportEmail: parsed.data.supportEmail,
        allowRegistration: parsed.data.allowRegistration,
        androidApkUrl: parsed.data.androidApkUrl,
        androidApkVersion: parsed.data.androidApkVersion || '1.0.0',
        androidApkNotes: parsed.data.androidApkNotes,
        pcAppUrl: parsed.data.pcAppUrl,
        pcAppVersion: parsed.data.pcAppVersion || '1.0.0',
        pcAppNotes: parsed.data.pcAppNotes,
        themePreset: parsed.data.themePreset,
        themeMode: parsed.data.themeMode,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: {
          siteName: parsed.data.siteName,
          siteTagline: parsed.data.siteTagline,
          supportEmail: parsed.data.supportEmail,
          allowRegistration: parsed.data.allowRegistration,
          androidApkUrl: parsed.data.androidApkUrl,
          androidApkVersion: parsed.data.androidApkVersion || '1.0.0',
          androidApkNotes: parsed.data.androidApkNotes,
          pcAppUrl: parsed.data.pcAppUrl,
          pcAppVersion: parsed.data.pcAppVersion || '1.0.0',
          pcAppNotes: parsed.data.pcAppNotes,
          themePreset: parsed.data.themePreset,
          themeMode: parsed.data.themeMode,
          updatedAt: now,
        },
      })
      .returning();

    res.json({ settings: updated });
  } catch (error) {
    console.error('PATCH /api/admin/settings failed:', error);
    res.status(500).json({ error: 'Unable to save site settings.' });
  }
});

// ---------- Orders ----------
const adminOrderUpdateSchema = z.object({
  status: z.enum(['Pending', 'Processing', 'In Progress', 'Completed', 'Partial', 'Canceled']),
  startCount: z.coerce.number().int().min(0).optional(),
  remains: z.coerce.number().int().min(0).optional(),
  link: z.string().trim().min(4).max(500).optional(),
  refillRequested: z.boolean().optional(),
  issuePartialRefund: z.boolean().optional(),
});

adminRouter.patch('/orders/:id', requireAdminPermission('orders'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }
  const parsed = adminOrderUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid order update.' });
    return;
  }
  if (parsed.data.link && !isSafeHttpUrl(parsed.data.link)) {
    res.status(400).json({ error: 'Link must start with https:// or http://.' });
    return;
  }

  try {
    const updatedOrder = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(orders).where(eq(orders.id, id)).limit(1);
      if (!current) return null;

      const nextRemains =
        parsed.data.status === 'Completed'
          ? 0
          : parsed.data.remains !== undefined
            ? Math.min(parsed.data.remains, current.quantity)
            : current.remains;

      if (parsed.data.status === 'Canceled') {
        const [canceledOrder] = await tx
          .update(orders)
          .set({
            status: 'Canceled',
            startCount: parsed.data.startCount ?? current.startCount,
            remains: nextRemains,
            link: parsed.data.link ?? current.link,
            refillRequested: parsed.data.refillRequested ?? false,
            updatedAt: new Date(),
          })
          .where(and(eq(orders.id, id), ne(orders.status, 'Canceled')))
          .returning();

        if (!canceledOrder) return current;

        const refundAmount = Number(current.charge).toFixed(4);
        const [refundedUser] = await tx
          .update(users)
          .set({
            balance: sql`${users.balance} + ${refundAmount}::numeric`,
            totalSpent: sql`GREATEST(0, ${users.totalSpent} - ${refundAmount}::numeric)`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, current.userId))
          .returning();

        if (refundedUser) {
          await tx.insert(transactions).values({
            userId: current.userId,
            type: 'refund',
            paymentMethod: 'Wallet',
            referenceNo: `REF-ORD-${current.id}`,
            amount: refundAmount,
            balanceAfter: refundedUser.balance,
            status: 'Completed',
            notes: `Automatic refund for canceled order #${current.id}`,
          });
        }
        return canceledOrder;
      }

      const [updated] = await tx
        .update(orders)
        .set({
          status: parsed.data.status,
          startCount: parsed.data.startCount ?? current.startCount,
          remains: nextRemains,
          link: parsed.data.link ?? current.link,
          refillRequested: parsed.data.refillRequested ?? current.refillRequested,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, id))
        .returning();

      // Optional proportional refund for Partial status
      if (
        parsed.data.status === 'Partial' &&
        parsed.data.issuePartialRefund &&
        current.status !== 'Partial' &&
        current.status !== 'Canceled' &&
        nextRemains > 0 &&
        current.quantity > 0
      ) {
        const ratio = Math.min(1, nextRemains / current.quantity);
        const refundVal = Number((Number(current.charge) * ratio).toFixed(4));
        if (refundVal > 0) {
          const refundStr = refundVal.toFixed(4);
          const [refundedUser] = await tx
            .update(users)
            .set({
              balance: sql`${users.balance} + ${refundStr}::numeric`,
              totalSpent: sql`GREATEST(0, ${users.totalSpent} - ${refundStr}::numeric)`,
              updatedAt: new Date(),
            })
            .where(eq(users.id, current.userId))
            .returning();

          if (refundedUser) {
            await tx.insert(transactions).values({
              userId: current.userId,
              type: 'refund',
              paymentMethod: 'Wallet',
              referenceNo: `PREF-ORD-${current.id}`,
              amount: refundStr,
              balanceAfter: refundedUser.balance,
              status: 'Completed',
              notes: `Partial refund (${nextRemains} undelivered) for order #${current.id}`,
            });
          }
        }
      }

      return updated;
    });

    if (!updatedOrder) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ order: updatedOrder });
  } catch (error) {
    console.error('PATCH /api/admin/orders/:id failed:', error);
    res.status(500).json({ error: 'Unable to update order.' });
  }
});

// Send an existing unsent local order to its linked upstream API provider
adminRouter.post('/orders/:id/send-provider', requireAdminPermission('orders'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }

  try {
    const [order] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.providerOrderId) {
      res.status(400).json({ error: `Order #${order.id} was already sent (Provider ID #${order.providerOrderId}).` });
      return;
    }
    if (order.status === 'Canceled') {
      res.status(400).json({ error: 'Cannot send a canceled order to the provider.' });
      return;
    }

    const [svc] = await db.select().from(services).where(eq(services.id, order.serviceId)).limit(1);
    if (!svc || !svc.providerServiceId || svc.providerName === 'Direct') {
      res.status(400).json({ error: 'This service is not linked to an upstream API provider.' });
      return;
    }

    const forward = await submitOrderToProvider({
      providerName: svc.providerName,
      providerServiceId: svc.providerServiceId,
      serviceType: svc.serviceType,
      link: order.link,
      quantity: order.quantity,
      comments: order.comments,
    });

    if (forward.mode === 'forwarded') {
      const [updated] = await db
        .update(orders)
        .set({
          providerName: forward.providerName,
          providerOrderId: forward.providerOrderId,
          providerError: null,
          status: order.status === 'Pending' ? 'Processing' : order.status,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id))
        .returning();
      res.json({ order: updated });
      return;
    }

    if (forward.mode === 'local') {
      res.status(400).json({ error: 'Service is not linked to an upstream API provider.' });
      return;
    }

    await db
      .update(orders)
      .set({
        providerName: forward.providerName,
        providerError: forward.error,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));

    res.status(400).json({ error: forward.error });
  } catch (error) {
    console.error('POST /api/admin/orders/:id/send-provider failed:', error);
    res.status(500).json({ error: 'Unable to send order to provider.' });
  }
});

// Sync live order status from upstream API provider
adminRouter.post('/orders/:id/sync-status', requireAdminPermission('orders'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }

  try {
    const [order] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!order.providerOrderId) {
      res.status(400).json({ error: 'Order has not been sent to a provider yet.' });
      return;
    }
    const provider = await findActiveProviderByName(order.providerName);
    if (!provider) {
      res.status(400).json({ error: `No active provider found matching "${order.providerName ?? ''}".` });
      return;
    }

    const remote = await fetchOrderStatusFromProvider(provider, order.providerOrderId);

    const updatedOrder = await db.transaction(async (tx) => {
      if (remote.status === 'Canceled' && order.status !== 'Canceled') {
        const [canceled] = await tx
          .update(orders)
          .set({
            status: 'Canceled',
            startCount: remote.startCount ?? order.startCount,
            remains: remote.remains ?? order.remains,
            providerError: null,
            updatedAt: new Date(),
          })
          .where(and(eq(orders.id, order.id), ne(orders.status, 'Canceled')))
          .returning();

        if (canceled) {
          const refundAmount = Number(order.charge).toFixed(4);
          const [refundedUser] = await tx
            .update(users)
            .set({
              balance: sql`${users.balance} + ${refundAmount}::numeric`,
              totalSpent: sql`GREATEST(0, ${users.totalSpent} - ${refundAmount}::numeric)`,
              updatedAt: new Date(),
            })
            .where(eq(users.id, order.userId))
            .returning();

          if (refundedUser) {
            await tx.insert(transactions).values({
              userId: order.userId,
              type: 'refund',
              paymentMethod: 'Wallet',
              referenceNo: `REF-ORD-${order.id}`,
              amount: refundAmount,
              balanceAfter: refundedUser.balance,
              status: 'Completed',
              notes: `Auto-refund synced from provider for order #${order.id}`,
            });
          }
        }
        return canceled ?? order;
      }

      const [updated] = await tx
        .update(orders)
        .set({
          status: remote.status,
          startCount: remote.startCount ?? order.startCount,
          remains: remote.status === 'Completed' ? 0 : (remote.remains ?? order.remains),
          providerError: null,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id))
        .returning();
      return updated ?? order;
    });

    res.json({ order: updatedOrder });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to sync order status.' });
  }
});

const bulkOrderSchema = z.object({
  orderIds: z.array(z.coerce.number().int().positive()).min(1).max(100),
  status: z.enum(['Pending', 'Processing', 'In Progress', 'Completed', 'Canceled']),
});

adminRouter.post('/orders/bulk', requireAdminPermission('orders'), async (req, res) => {
  const parsed = bulkOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid bulk order request.' });
    return;
  }

  try {
    let updatedCount = 0;
    await db.transaction(async (tx) => {
      for (const orderId of parsed.data.orderIds) {
        const [current] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
        if (!current) continue;

        if (parsed.data.status === 'Canceled') {
          const [canceled] = await tx
            .update(orders)
            .set({ status: 'Canceled', refillRequested: false, updatedAt: new Date() })
            .where(and(eq(orders.id, orderId), ne(orders.status, 'Canceled')))
            .returning();
          if (canceled) {
            const refundStr = Number(current.charge).toFixed(4);
            const [refundedUser] = await tx
              .update(users)
              .set({
                balance: sql`${users.balance} + ${refundStr}::numeric`,
                totalSpent: sql`GREATEST(0, ${users.totalSpent} - ${refundStr}::numeric)`,
                updatedAt: new Date(),
              })
              .where(eq(users.id, current.userId))
              .returning();
            if (refundedUser) {
              await tx.insert(transactions).values({
                userId: current.userId,
                type: 'refund',
                paymentMethod: 'Wallet',
                referenceNo: `REF-ORD-${current.id}`,
                amount: refundStr,
                balanceAfter: refundedUser.balance,
                status: 'Completed',
                notes: `Bulk cancel refund for order #${current.id}`,
              });
            }
            updatedCount += 1;
          }
        } else {
          await tx
            .update(orders)
            .set({
              status: parsed.data.status,
              remains: parsed.data.status === 'Completed' ? 0 : current.remains,
              updatedAt: new Date(),
            })
            .where(eq(orders.id, orderId));
          updatedCount += 1;
        }
      }
    });

    res.json({ updatedCount });
  } catch (error) {
    console.error('POST /api/admin/orders/bulk failed:', error);
    res.status(500).json({ error: 'Bulk order update failed.' });
  }
});

// ---------- Categories CRUD ----------
const categorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  platform: z.string().trim().min(2).max(40),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

adminRouter.post('/categories', requireAdminPermission('categories'), async (req, res) => {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category fields.' });
    return;
  }
  try {
    const [created] = await db.insert(serviceCategories).values(parsed.data).returning();
    res.status(201).json({ category: created });
  } catch (error) {
    console.error('POST /api/admin/categories failed:', error);
    res.status(409).json({ error: 'Category name already exists or could not be created.' });
  }
});

adminRouter.patch('/categories/:id', requireAdminPermission('categories'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid category ID.' });
    return;
  }
  const parsed = categorySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category update.' });
    return;
  }
  try {
    const [updated] = await db
      .update(serviceCategories)
      .set(parsed.data)
      .where(eq(serviceCategories.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    res.json({ category: updated });
  } catch (error) {
    console.error('PATCH /api/admin/categories/:id failed:', error);
    res.status(500).json({ error: 'Unable to update category.' });
  }
});

adminRouter.delete('/categories/:id', requireAdminPermission('categories'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid category ID.' });
    return;
  }
  try {
    const linked = await db
      .select({ id: services.id })
      .from(services)
      .where(eq(services.categoryId, id))
      .limit(1);
    if (linked[0]) {
      res.status(400).json({ error: 'Move or delete all services in this category first.' });
      return;
    }
    const [deleted] = await db
      .delete(serviceCategories)
      .where(eq(serviceCategories.id, id))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/admin/categories/:id failed:', error);
    res.status(500).json({ error: 'Unable to delete category.' });
  }
});

// ---------- Services CRUD & Bulk Price Adjuster ----------
const serviceFullSchema = z.object({
  categoryId: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(200),
  platform: z.string().trim().min(2).max(40),
  description: z.string().trim().min(2).max(1200),
  ratePer1000: z.coerce.number().positive(),
  minQty: z.coerce.number().int().positive(),
  maxQty: z.coerce.number().int().positive(),
  avgTime: z.string().trim().min(1).max(60).default('1-2 hours'),
  refillAvailable: z.boolean().default(false),
  cancelAvailable: z.boolean().default(false),
  serviceType: z.enum(['Default', 'Custom Comments', 'Package']).default('Default'),
  providerName: z.string().trim().min(1).max(100).default('Direct'),
  providerServiceId: z.string().trim().max(60).nullable().optional(),
  isActive: z.boolean().default(true),
});

adminRouter.post('/services', requireAdminPermission('services'), async (req, res) => {
  const parsed = serviceFullSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid service payload.' });
    return;
  }
  if (parsed.data.maxQty < parsed.data.minQty) {
    res.status(400).json({ error: 'Max quantity must be >= min quantity.' });
    return;
  }
  try {
    const [created] = await db
      .insert(services)
      .values({
        ...parsed.data,
        ratePer1000: parsed.data.ratePer1000.toFixed(4),
        providerServiceId: parsed.data.providerServiceId || null,
      })
      .returning();
    res.status(201).json({ service: created });
  } catch (error) {
    console.error('POST /api/admin/services failed:', error);
    res.status(500).json({ error: 'Unable to create service.' });
  }
});

adminRouter.patch('/services/:id', requireAdminPermission('services'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid service ID.' });
    return;
  }
  const parsed = serviceFullSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid service update.' });
    return;
  }

  try {
    const payload: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.ratePer1000 !== undefined) {
      payload['ratePer1000'] = parsed.data.ratePer1000.toFixed(4);
    }
    if (
      parsed.data.minQty !== undefined &&
      parsed.data.maxQty !== undefined &&
      parsed.data.maxQty < parsed.data.minQty
    ) {
      res.status(400).json({ error: 'Max quantity must be >= min quantity.' });
      return;
    }

    const [updated] = await db
      .update(services)
      .set(payload)
      .where(eq(services.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Service not found.' });
      return;
    }
    res.json({ service: updated });
  } catch (error) {
    console.error('PATCH /api/admin/services/:id failed:', error);
    res.status(500).json({ error: 'Unable to update service.' });
  }
});

adminRouter.post('/services/:id/duplicate', requireAdminPermission('services'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid service ID.' });
    return;
  }
  try {
    const [orig] = await db.select().from(services).where(eq(services.id, id)).limit(1);
    if (!orig) {
      res.status(404).json({ error: 'Service not found.' });
      return;
    }
    const [copy] = await db
      .insert(services)
      .values({
        categoryId: orig.categoryId,
        name: `${orig.name} (Copy)`,
        platform: orig.platform,
        description: orig.description,
        ratePer1000: orig.ratePer1000,
        minQty: orig.minQty,
        maxQty: orig.maxQty,
        avgTime: orig.avgTime,
        refillAvailable: orig.refillAvailable,
        cancelAvailable: orig.cancelAvailable,
        serviceType: orig.serviceType,
        providerName: orig.providerName,
        providerServiceId: null,
        isActive: false,
      })
      .returning();
    res.status(201).json({ service: copy });
  } catch (error) {
    console.error('POST /api/admin/services/:id/duplicate failed:', error);
    res.status(500).json({ error: 'Unable to duplicate service.' });
  }
});

adminRouter.delete('/services/:id', requireAdminPermission('services'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid service ID.' });
    return;
  }
  try {
    const linkedOrders = await db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.serviceId, id))
      .limit(1);
    if (linkedOrders[0]) {
      res.status(400).json({ error: 'This service has existing orders. Disable it instead of deleting.' });
      return;
    }
    await db.delete(services).where(eq(services.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/admin/services/:id failed:', error);
    res.status(500).json({ error: 'Unable to delete service.' });
  }
});

const bulkPriceSchema = z.object({
  scope: z.enum(['all', 'platform', 'category', 'provider']),
  targetValue: z.string().trim().optional(),
  mode: z.enum(['percent', 'fixed']),
  amount: z.coerce.number().finite().refine((v) => v !== 0, 'Adjustment cannot be zero.'),
});

adminRouter.post('/services/bulk-price', requireAdminPermission('services'), async (req, res) => {
  const parsed = bulkPriceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid bulk price request.' });
    return;
  }

  try {
    let targetServices = await db.select().from(services);
    if (parsed.data.scope === 'platform' && parsed.data.targetValue) {
      targetServices = targetServices.filter((s) => s.platform === parsed.data.targetValue);
    } else if (parsed.data.scope === 'category' && parsed.data.targetValue) {
      targetServices = targetServices.filter((s) => s.categoryId === Number(parsed.data.targetValue));
    } else if (parsed.data.scope === 'provider' && parsed.data.targetValue) {
      targetServices = targetServices.filter((s) => s.providerName === parsed.data.targetValue);
    }

    let updatedCount = 0;
    await db.transaction(async (tx) => {
      for (const s of targetServices) {
        const currentRate = Number(s.ratePer1000);
        const nextRate =
          parsed.data.mode === 'percent'
            ? currentRate * (1 + parsed.data.amount / 100)
            : currentRate + parsed.data.amount;
        const clamped = Math.max(0.01, Number(nextRate.toFixed(4)));
        await tx
          .update(services)
          .set({ ratePer1000: clamped.toFixed(4) })
          .where(eq(services.id, s.id));
        updatedCount += 1;
      }
    });

    res.json({ updatedCount });
  } catch (error) {
    console.error('POST /api/admin/services/bulk-price failed:', error);
    res.status(500).json({ error: 'Unable to apply bulk price adjustment.' });
  }
});

// ---------- Reversible All-Services Flash Sale (e.g. ₱1 for 100–100 qty) ----------
const flashSaleSchema = z
  .object({
    pricePhp: z.coerce.number().finite().positive('Sale price must be greater than 0.').max(10000).default(1),
    minQty: z.coerce.number().int().min(1, 'Minimum quantity must be at least 1.').max(1000000).default(100),
    maxQty: z.coerce.number().int().min(1, 'Maximum quantity must be at least 1.').max(10000000).default(100),
  })
  .refine((v) => v.maxQty >= v.minQty, {
    message: 'Maximum quantity must be greater than or equal to minimum quantity.',
  });

adminRouter.post('/services/flash-sale', requireAdminPermission('services'), async (req, res) => {
  const parsed = flashSaleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid flash sale settings.' });
    return;
  }

  const { pricePhp, minQty, maxQty } = parsed.data;
  const computedRate = Math.max(0.01, Number(((pricePhp * 1000) / minQty).toFixed(4)));
  const rateStr = computedRate.toFixed(4);

  try {
    const result = await db.transaction(async (tx) => {
      // Preserve real original values only on services not already backed up
      const backedUp = await tx
        .update(services)
        .set({
          saleOriginalRate: services.ratePer1000,
          saleOriginalMinQty: services.minQty,
          saleOriginalMaxQty: services.maxQty,
        })
        .where(isNull(services.saleOriginalRate))
        .returning({ id: services.id });

      const updated = await tx
        .update(services)
        .set({
          ratePer1000: rateStr,
          minQty,
          maxQty,
        })
        .returning({ id: services.id });

      return { backedUpCount: backedUp.length, updatedCount: updated.length };
    });

    res.json({
      ...result,
      pricePhp,
      minQty,
      maxQty,
      ratePer1000: rateStr,
    });
  } catch (error) {
    console.error('POST /api/admin/services/flash-sale failed:', error);
    res.status(500).json({ error: 'Unable to activate flash sale.' });
  }
});

adminRouter.post('/services/flash-sale/restore', requireAdminPermission('services'), async (_req, res) => {
  try {
    const restoredCount = await db.transaction(async (tx) => {
      const restored = await tx
        .update(services)
        .set({
          ratePer1000: sql`${services.saleOriginalRate}`,
          minQty: sql`${services.saleOriginalMinQty}`,
          maxQty: sql`${services.saleOriginalMaxQty}`,
          saleOriginalRate: null,
          saleOriginalMinQty: null,
          saleOriginalMaxQty: null,
        })
        .where(sql`${services.saleOriginalRate} IS NOT NULL`)
        .returning({ id: services.id });

      return restored.length;
    });

    res.json({ restoredCount });
  } catch (error) {
    console.error('POST /api/admin/services/flash-sale/restore failed:', error);
    res.status(500).json({ error: 'Unable to restore original service prices.' });
  }
});

// ---------- Deposits & Payment Methods ----------
const adminDepositDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
});

adminRouter.post('/deposits/:id/decision', requireAdminPermission('deposits'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid transaction ID.' });
    return;
  }
  const parsed = adminDepositDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(transactions).where(eq(transactions.id, id)).limit(1);
      if (!current || current.type !== 'deposit') {
        return { ok: false as const, status: 404, error: 'Deposit transaction not found.' };
      }
      if (current.status !== 'Pending') {
        return { ok: false as const, status: 400, error: 'This deposit has already been processed.' };
      }

      if (parsed.data.decision === 'reject') {
        const [rejected] = await tx
          .update(transactions)
          .set({ status: 'Rejected', notes: `${current.notes ?? ''} (Rejected by admin)`.trim() })
          .where(and(eq(transactions.id, id), eq(transactions.status, 'Pending')))
          .returning();
        if (!rejected) return { ok: false as const, status: 400, error: 'Already processed.' };
        return { ok: true as const, transaction: rejected };
      }

      const [claimed] = await tx
        .update(transactions)
        .set({ status: 'Completed', notes: `Approved (${current.paymentMethod})` })
        .where(and(eq(transactions.id, id), eq(transactions.status, 'Pending')))
        .returning();
      if (!claimed) return { ok: false as const, status: 400, error: 'Already processed.' };

      const creditStr = Number(current.amount).toFixed(4);
      const [creditedUser] = await tx
        .update(users)
        .set({
          balance: sql`${users.balance} + ${creditStr}::numeric`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, current.userId))
        .returning();

      const [approved] = await tx
        .update(transactions)
        .set({ balanceAfter: creditedUser.balance })
        .where(eq(transactions.id, id))
        .returning();

      return { ok: true as const, transaction: approved };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ transaction: result.transaction });
  } catch (error) {
    console.error('POST /api/admin/deposits/:id/decision failed:', error);
    res.status(500).json({ error: 'Unable to process deposit decision.' });
  }
});

const paymentMethodSchema = z.object({
  name: z.string().trim().min(2).max(60),
  accountName: z.string().trim().min(2).max(120),
  accountDetails: z.string().trim().min(2).max(200),
  instructions: z.string().trim().min(5).max(500),
  minAmount: z.coerce.number().positive(),
  maxAmount: z.coerce.number().positive(),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

adminRouter.post('/payment-methods', requireAdmin, async (req, res) => {
  const parsed = paymentMethodSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment method.' });
    return;
  }
  try {
    const [created] = await db
      .insert(paymentMethods)
      .values({
        ...parsed.data,
        minAmount: parsed.data.minAmount.toFixed(2),
        maxAmount: parsed.data.maxAmount.toFixed(2),
      })
      .returning();
    res.status(201).json({ paymentMethod: created });
  } catch (error) {
    console.error('POST /api/admin/payment-methods failed:', error);
    res.status(409).json({ error: 'Payment method name already exists.' });
  }
});

adminRouter.patch('/payment-methods/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid payment method ID.' });
    return;
  }
  const parsed = paymentMethodSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload.' });
    return;
  }
  try {
    const payload: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.minAmount !== undefined) payload['minAmount'] = parsed.data.minAmount.toFixed(2);
    if (parsed.data.maxAmount !== undefined) payload['maxAmount'] = parsed.data.maxAmount.toFixed(2);
    const [updated] = await db
      .update(paymentMethods)
      .set(payload)
      .where(eq(paymentMethods.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Payment method not found.' });
      return;
    }
    res.json({ paymentMethod: updated });
  } catch (error) {
    console.error('PATCH /api/admin/payment-methods/:id failed:', error);
    res.status(500).json({ error: 'Unable to update payment method.' });
  }
});

adminRouter.delete('/payment-methods/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid payment method ID.' });
    return;
  }
  await db.delete(paymentMethods).where(eq(paymentMethods.id, id));
  res.json({ ok: true });
});

// ---------- Users ----------
const adminUserPatchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(['user', 'admin']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
});

adminRouter.patch('/users/:id', requireAdminPermission('users'), async (req: AuthRequest, res) => {
  const userId = Number(req.params['id']);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const parsed = adminUserPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid user update.' });
    return;
  }
  const actorIsSuper = isSuperAdmin(req.authUser);
  if (!actorIsSuper && parsed.data.role !== undefined) {
    res.status(403).json({ error: 'Only the Super Admin can change user roles.' });
    return;
  }
  if (userId === req.authUser!.id && parsed.data.role === 'user') {
    res.status(400).json({ error: 'You cannot remove your own admin role.' });
    return;
  }
  if (userId === req.authUser!.id && parsed.data.status === 'suspended') {
    res.status(400).json({ error: 'You cannot suspend your own account.' });
    return;
  }

  try {
    const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (!actorIsSuper && (target.role === 'admin' || target.role === 'subadmin')) {
      res.status(403).json({ error: 'Only the Super Admin can modify admin accounts.' });
      return;
    }
    const updatePayload: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.role === 'user' || parsed.data.role === 'admin') {
      updatePayload['adminPermissions'] = '[]';
    }
    const [updated] = await db
      .update(users)
      .set(updatePayload)
      .where(eq(users.id, userId))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('PATCH /api/admin/users/:id failed:', error);
    res.status(500).json({ error: 'Unable to update user.' });
  }
});

const adminUserCredentialsSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80).optional(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid Gmail / email address.')
    .max(160)
    .optional(),
  password: z
    .string()
    .max(128)
    .refine(
      (v) => v === '' || v.length >= 8,
      'New password must be at least 8 characters (or leave blank to keep current).',
    )
    .optional(),
});

const ADMIN_SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

adminRouter.patch('/users/:id/credentials', requireAdminPermission('users'), async (req: AuthRequest, res) => {
  const userId = Number(req.params['id']);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }

  const parsed = adminUserCredentialsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid account update.' });
    return;
  }

  const nextName = parsed.data.name;
  const nextEmail = parsed.data.email?.trim().toLowerCase();
  const rawPassword = parsed.data.password ?? '';
  const hasNewPassword = rawPassword.length > 0;

  if (nextName === undefined && nextEmail === undefined && !hasNewPassword) {
    res.status(400).json({ error: 'Provide a name, Gmail/email, or new password to update.' });
    return;
  }

  try {
    const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const actorIsSuper = isSuperAdmin(req.authUser);
    const isSelf = target.id === req.authUser!.id;
    if (!actorIsSuper && (target.role === 'admin' || target.role === 'subadmin')) {
      res.status(403).json({ error: 'Only the Super Admin (Owner) can edit admin credentials.' });
      return;
    }

    const emailChanged = nextEmail !== undefined && nextEmail !== target.email.toLowerCase();
    if (emailChanged && nextEmail) {
      const [conflict] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, nextEmail), ne(users.id, userId)))
        .limit(1);
      if (conflict) {
        res.status(409).json({ error: `${nextEmail} is already used by another account.` });
        return;
      }
    }

    // Prevent Owner from locking themselves out when switching Gmail without a password
    if (isSelf && emailChanged && !hasNewPassword && !target.passwordHash) {
      res.status(400).json({
        error: 'Please set a new password (min 8 characters) when changing your Owner Gmail so you stay signed in.',
      });
      return;
    }

    const passwordHash = hasNewPassword ? await hashPassword(rawPassword) : undefined;
    const isFirebaseUid =
      emailChanged &&
      !target.uid.startsWith('local_') &&
      !target.uid.startsWith('subadmin_') &&
      !target.uid.startsWith('member_seed_');

    const newUid = isFirebaseUid ? `local_${crypto.randomBytes(12).toString('hex')}` : undefined;

    let freshToken: string | undefined;
    const updatedUser = await db.transaction(async (tx) => {
      const updateSet: Record<string, unknown> = { updatedAt: new Date() };
      if (nextName !== undefined) updateSet['name'] = nextName;
      if (emailChanged && nextEmail) updateSet['email'] = nextEmail;
      if (newUid) updateSet['uid'] = newUid;
      if (passwordHash) updateSet['passwordHash'] = passwordHash;

      const [updated] = await tx
        .update(users)
        .set(updateSet)
        .where(eq(users.id, userId))
        .returning();

      if (emailChanged || hasNewPassword) {
        // Revoke all old sessions so old credentials/devices are signed out
        await tx.delete(sessions).where(eq(sessions.userId, userId));

        if (isSelf && (updated?.passwordHash || hasNewPassword)) {
          const issued = generateSessionToken();
          freshToken = issued.token;
          await tx.insert(sessions).values({
            userId,
            tokenHash: issued.tokenHash,
            expiresAt: new Date(Date.now() + ADMIN_SESSION_DURATION_MS),
          });
        }
      }

      return updated;
    });

    if (!updatedUser) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    if (freshToken) {
      res.cookie(SESSION_COOKIE_NAME, freshToken, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        partitioned: true,
        maxAge: ADMIN_SESSION_DURATION_MS,
        path: '/',
      });
    }

    res.json({
      user: sanitizeUser(updatedUser),
      ...(freshToken ? { token: freshToken } : {}),
    });
  } catch (error) {
    console.error('PATCH /api/admin/users/:id/credentials failed:', error);
    res.status(500).json({ error: 'Unable to update account credentials.' });
  }
});

const adminAdjustBalanceSchema = z.object({
  amount: z.coerce.number().finite().refine((v) => v !== 0, 'Amount cannot be zero.'),
  reason: z.string().trim().min(3).max(200),
});

adminRouter.post('/users/:id/balance', requireAdminPermission('users'), async (req, res) => {
  const userId = Number(req.params['id']);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const parsed = adminAdjustBalanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid balance adjustment.' });
    return;
  }

  try {
    const amountNum = Number(parsed.data.amount.toFixed(4));
    const amountStr = Math.abs(amountNum).toFixed(4);

    const updated = await db.transaction(async (tx) => {
      const [user] =
        amountNum > 0
          ? await tx
              .update(users)
              .set({
                balance: sql`${users.balance} + ${amountStr}::numeric`,
                updatedAt: new Date(),
              })
              .where(eq(users.id, userId))
              .returning()
          : await tx
              .update(users)
              .set({
                balance: sql`${users.balance} - ${amountStr}::numeric`,
                updatedAt: new Date(),
              })
              .where(and(eq(users.id, userId), gte(users.balance, amountStr)))
              .returning();

      if (!user) return null;

      await tx.insert(transactions).values({
        userId,
        type: amountNum > 0 ? 'admin_credit' : 'admin_debit',
        paymentMethod: 'Admin Adjustment',
        referenceNo: `ADJ-${Date.now()}`,
        amount: amountNum.toFixed(4),
        balanceAfter: user.balance,
        status: 'Completed',
        notes: parsed.data.reason,
      });
      return user;
    });

    if (!updated) {
      res.status(400).json({ error: 'User not found or insufficient balance for debit.' });
      return;
    }
    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('POST /api/admin/users/:id/balance failed:', error);
    res.status(500).json({ error: 'Unable to adjust user balance.' });
  }
});

adminRouter.post('/users/:id/reset-token', requireAdminPermission('users'), async (req, res) => {
  const userId = Number(req.params['id']);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }

  try {
    const [target] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const { token, tokenHash } = generatePasswordResetToken();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 30); // 30 minutes

    await db.transaction(async (tx) => {
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(
          and(eq(passwordResetTokens.userId, target.id), isNull(passwordResetTokens.usedAt)),
        );

      await tx.insert(passwordResetTokens).values({
        userId: target.id,
        tokenHash,
        expiresAt,
      });
    });

    const appUrl = process.env['APP_URL']?.trim();
    const host = (req.headers['x-forwarded-host'] ?? req.headers['host']) as string | undefined;
    const proto = req.headers['x-forwarded-proto'] === 'http' ? 'http' : 'https';
    const baseUrl =
      appUrl && isSafeHttpUrl(appUrl)
        ? appUrl.replace(/\/+$/, '')
        : host && !/[\s/\\]/.test(host)
          ? `${proto}://${host}`
          : '';
    const resetUrl = baseUrl ? `${baseUrl}/?resetToken=${encodeURIComponent(token)}` : `/?resetToken=${encodeURIComponent(token)}`;

    res.json({
      email: target.email,
      token,
      resetUrl,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    console.error('POST /api/admin/users/:id/reset-token failed:', error);
    res.status(500).json({ error: 'Unable to generate password reset link.' });
  }
});

// ---------- Tickets ----------
const adminTicketPatchSchema = z.object({
  status: z.enum(['Open', 'Answered', 'Closed']).optional(),
  priority: z.enum(['Low', 'Normal', 'High']).optional(),
});

adminRouter.patch('/tickets/:id', requireAdminPermission('tickets'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ticket ID.' });
    return;
  }
  const parsed = adminTicketPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ticket update.' });
    return;
  }
  try {
    const [updated] = await db
      .update(tickets)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(tickets.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    res.json({ ticket: updated });
  } catch (error) {
    console.error('PATCH /api/admin/tickets/:id failed:', error);
    res.status(500).json({ error: 'Unable to update ticket.' });
  }
});

// ---------- Announcements ----------
const announcementSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(1000),
  category: z.string().trim().min(2).max(50).default('Service Update'),
  isPublished: z.boolean().default(true),
});

adminRouter.post('/announcements', requireAdminPermission('announcements'), async (req, res) => {
  const parsed = announcementSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid announcement.' });
    return;
  }
  try {
    const [created] = await db.insert(announcements).values(parsed.data).returning();
    res.status(201).json({ announcement: created });
  } catch (error) {
    console.error('POST /api/admin/announcements failed:', error);
    res.status(500).json({ error: 'Unable to create announcement.' });
  }
});

adminRouter.patch('/announcements/:id', requireAdminPermission('announcements'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid announcement ID.' });
    return;
  }
  const parsed = announcementSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid announcement update.' });
    return;
  }
  try {
    const [updated] = await db
      .update(announcements)
      .set(parsed.data)
      .where(eq(announcements.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    res.json({ announcement: updated });
  } catch (error) {
    console.error('PATCH /api/admin/announcements/:id failed:', error);
    res.status(500).json({ error: 'Unable to update announcement.' });
  }
});

adminRouter.delete('/announcements/:id', requireAdminPermission('announcements'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid announcement ID.' });
    return;
  }
  await db.delete(announcements).where(eq(announcements.id, id));
  res.json({ ok: true });
});

// ---------- Upstream API Providers & Live Service/Category Fetcher ----------
const defaultFxRate = (currency: 'PHP' | 'USD' | 'EUR'): number => {
  if (currency === 'PHP') return 1;
  if (currency === 'EUR') return 63;
  return 58;
};

const normalizeProviderUrl = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

const providerSchema = z.object({
  name: z.string().trim().max(100).optional(),
  apiUrl: z.preprocess(
    (val) => (typeof val === 'string' ? normalizeProviderUrl(val) : val),
    z.string().trim().url('Enter a valid provider HTTPS URL.'),
  ),
  apiKey: z.string().trim().max(500).optional(),
  apiKeyEnvVar: z.string().trim().max(80).optional(),
  currency: z.enum(['USD', 'PHP', 'EUR']).default('USD'),
  exchangeRate: z.coerce.number().positive().optional(),
  markupPercent: z.coerce.number().min(0).max(1000).default(25),
  isActive: z.boolean().default(true),
});

adminRouter.post('/providers', requireAdminPermission('providers'), async (req, res) => {
  const parsed = providerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid provider details.' });
    return;
  }
  if (!isAllowedExternalProviderUrl(parsed.data.apiUrl)) {
    res.status(400).json({ error: 'Provider URL must be a public https:// endpoint.' });
    return;
  }
  const rawKey = parsed.data.apiKey?.trim() ?? '';
  const envVar = parsed.data.apiKeyEnvVar?.trim().toUpperCase() || 'UPSTREAM_PROVIDER_KEY';
  const finalName = parsed.data.name?.trim() || deriveProviderName(parsed.data.apiUrl);
  const fxRate =
    parsed.data.currency === 'PHP'
      ? 1
      : parsed.data.exchangeRate && parsed.data.exchangeRate > 0
        ? parsed.data.exchangeRate
        : defaultFxRate(parsed.data.currency);
  try {
    const [created] = await db
      .insert(providerConfigs)
      .values({
        name: finalName,
        apiUrl: parsed.data.apiUrl,
        apiKeyEnvVar: envVar,
        encryptedApiKey: rawKey ? encryptProviderSecret(rawKey) : null,
        apiKeyHint: rawKey ? maskApiKey(rawKey) : null,
        currency: parsed.data.currency,
        exchangeRate: fxRate.toFixed(4),
        markupPercent: parsed.data.markupPercent.toFixed(2),
        isActive: parsed.data.isActive,
      })
      .returning();
    res.status(201).json({ provider: serializeProvider(created) });
  } catch (error) {
    console.error('POST /api/admin/providers failed:', error);
    res.status(500).json({ error: 'Unable to save provider configuration.' });
  }
});

adminRouter.patch('/providers/:id', requireAdminPermission('providers'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid provider ID.' });
    return;
  }
  const parsed = providerSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid provider update.' });
    return;
  }
  if (parsed.data.apiUrl && !isAllowedExternalProviderUrl(parsed.data.apiUrl)) {
    res.status(400).json({ error: 'Provider URL must be a public https:// endpoint.' });
    return;
  }
  try {
    const payload: Record<string, unknown> = {};
    if (parsed.data.apiUrl !== undefined) {
      payload['apiUrl'] = parsed.data.apiUrl;
      if (!parsed.data.name?.trim()) {
        payload['name'] = deriveProviderName(parsed.data.apiUrl);
      }
    }
    if (parsed.data.name?.trim()) {
      payload['name'] = parsed.data.name.trim();
    }
    if (parsed.data.apiKey && parsed.data.apiKey.trim().length > 0) {
      const cleanKey = parsed.data.apiKey.trim();
      payload['encryptedApiKey'] = encryptProviderSecret(cleanKey);
      payload['apiKeyHint'] = maskApiKey(cleanKey);
    }
    if (parsed.data.apiKeyEnvVar?.trim()) {
      payload['apiKeyEnvVar'] = parsed.data.apiKeyEnvVar.trim().toUpperCase();
    }
    if (parsed.data.currency !== undefined) {
      payload['currency'] = parsed.data.currency;
      if (parsed.data.currency === 'PHP') {
        payload['exchangeRate'] = '1.0000';
      } else if (parsed.data.exchangeRate === undefined) {
        payload['exchangeRate'] = defaultFxRate(parsed.data.currency).toFixed(4);
      }
    }
    if (parsed.data.exchangeRate !== undefined && parsed.data.currency !== 'PHP') {
      payload['exchangeRate'] = parsed.data.exchangeRate.toFixed(4);
    }
    if (parsed.data.markupPercent !== undefined) {
      payload['markupPercent'] = parsed.data.markupPercent.toFixed(2);
    }
    if (parsed.data.isActive !== undefined) {
      payload['isActive'] = parsed.data.isActive;
    }
    const [updated] = await db
      .update(providerConfigs)
      .set(payload)
      .where(eq(providerConfigs.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    res.json({ provider: serializeProvider(updated) });
  } catch (error) {
    console.error('PATCH /api/admin/providers/:id failed:', error);
    res.status(500).json({ error: 'Unable to update provider.' });
  }
});

adminRouter.delete('/providers/:id', requireAdminPermission('providers'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid provider ID.' });
    return;
  }
  await db.delete(providerConfigs).where(eq(providerConfigs.id, id));
  res.json({ ok: true });
});

adminRouter.post('/providers/:id/balance', requireAdminPermission('providers'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid provider ID.' });
    return;
  }
  const overrideKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : undefined;

  try {
    const [provider] = await db.select().from(providerConfigs).where(eq(providerConfigs.id, id)).limit(1);
    if (!provider) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    const { key, decryptFailed } = resolveProviderKey(provider, overrideKey);
    if (!key) {
      res.status(400).json({
        error: decryptFailed
          ? 'Saved API key could not be read. Paste it in the "One-time API key" box above or click Edit to save it again.'
          : 'Paste your API key in the "One-time API key" box above (or click Edit to save it).',
      });
      return;
    }

    const result = await callUpstreamProvider(provider.apiUrl, key, 'balance');
    res.json({ balance: result });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unable to check provider balance.';
    const isProviderRejection = /rejected this key|invalid\s*api\s*key|timed out|returned http/i.test(msg);
    if (!isProviderRejection) {
      console.warn('POST /api/admin/providers/:id/balance warning:', msg);
    }
    res.status(isProviderRejection ? 400 : 502).json({ error: msg });
  }
});

adminRouter.post('/providers/:id/fetch-services', requireAdminPermission('providers'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid provider ID.' });
    return;
  }
  const overrideKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : undefined;

  try {
    const [provider] = await db.select().from(providerConfigs).where(eq(providerConfigs.id, id)).limit(1);
    if (!provider) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    const { key, decryptFailed } = resolveProviderKey(provider, overrideKey);
    if (!key) {
      res.status(400).json({
        error: decryptFailed
          ? 'Saved API key could not be read. Paste it in the "One-time API key" box above or click Edit to save it again.'
          : 'Paste your API key in the "One-time API key" box above (or click Edit to save it).',
      });
      return;
    }

    const raw = await callUpstreamProvider(provider.apiUrl, key, 'services');
    if (!Array.isArray(raw)) {
      res.status(502).json({ error: 'Provider did not return a standard SMM services array.' });
      return;
    }

    const existingFromProvider = await db
      .select({ providerServiceId: services.providerServiceId })
      .from(services)
      .where(eq(services.providerName, provider.name));
    const existingSet = new Set(existingFromProvider.map((r) => String(r.providerServiceId ?? '')));

    const fx = provider.currency === 'PHP' ? 1 : Number(provider.exchangeRate) || 58;
    const markupMult = 1 + (Number(provider.markupPercent) || 0) / 100;

    const normalized = raw
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, 5000)
      .map((item) => {
        const svcId = String(item['service'] ?? '').trim();
        const rawRate = Number(item['rate'] ?? 0) || 0;
        const suggestedPhpRate = Number(Math.max(0.01, rawRate * fx * markupMult).toFixed(4));
        const rawType = String(item['type'] ?? 'Default');
        const safeType =
          rawType.toLowerCase().includes('comment')
            ? 'Custom Comments'
            : rawType.toLowerCase().includes('package')
              ? 'Package'
              : 'Default';

        const rawName = String(item['name'] ?? '').trim();
        const rawCategory = String(item['category'] ?? '').trim();

        return {
          service: svcId,
          name: (rawName.length > 0 ? rawName : `Service #${svcId}`).slice(0, 200),
          category: (rawCategory.length > 0 ? rawCategory : 'General').slice(0, 120),
          type: safeType,
          rate: rawRate,
          min: Math.max(1, Math.floor(Number(item['min'] ?? 10) || 10)),
          max: Math.max(1, Math.floor(Number(item['max'] ?? 10000) || 10000)),
          refill: Boolean(item['refill']),
          cancel: Boolean(item['cancel']),
          suggestedPhpRate,
          alreadyImported: existingSet.has(svcId),
        };
      })
      .filter((item) => item.service.length > 0);

    const categories = Array.from(new Set(normalized.map((s) => s.category))).sort();

    await db
      .update(providerConfigs)
      .set({ lastSyncedAt: new Date() })
      .where(eq(providerConfigs.id, id));

    res.json({
      providerName: provider.name,
      currency: provider.currency,
      exchangeRate: Number(provider.exchangeRate),
      markupPercent: Number(provider.markupPercent),
      categories,
      services: normalized,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unable to fetch services from provider.';
    const isProviderRejection = /rejected this key|invalid\s*api\s*key|timed out|returned http/i.test(msg);
    if (!isProviderRejection) {
      console.warn('POST /api/admin/providers/:id/fetch-services warning:', msg);
    }
    res.status(isProviderRejection ? 400 : 502).json({ error: msg });
  }
});

const importServicesSchema = z.object({
  updateExisting: z.boolean().default(true),
  items: z
    .array(
      z.object({
        service: z.string().trim().min(1).max(60),
        name: z.string().trim().max(200).transform((v) => (v.length > 0 ? v : 'Untitled Service')),
        category: z.string().trim().max(120).transform((v) => (v.length > 0 ? v : 'General')),
        type: z.enum(['Default', 'Custom Comments', 'Package']).default('Default'),
        phpRate: z.coerce.number().finite().transform((v) => (v > 0 ? v : 0.01)),
        min: z.coerce.number().finite().transform((v) => Math.max(1, Math.floor(v || 1))),
        max: z.coerce.number().finite().transform((v) => Math.max(1, Math.floor(v || 10000))),
        refill: z.boolean().default(false),
        cancel: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(2500),
});

adminRouter.post('/providers/:id/import-services', requireAdminPermission('providers'), async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid provider ID.' });
    return;
  }
  const parsed = importServicesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid import payload.' });
    return;
  }

  try {
    const [provider] = await db.select().from(providerConfigs).where(eq(providerConfigs.id, id)).limit(1);
    if (!provider) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }

    const stats = await db.transaction(async (tx) => {
      const existingCats = await tx
        .select()
        .from(serviceCategories)
        .orderBy(asc(serviceCategories.sortOrder));
      const catByName = new Map(existingCats.map((c) => [c.name.toLowerCase(), c]));
      let maxSort = existingCats.reduce((acc, c) => Math.max(acc, c.sortOrder), 0);

      let createdCategories = 0;
      let importedServices = 0;
      let updatedServices = 0;

      const existingProviderServices = await tx
        .select()
        .from(services)
        .where(eq(services.providerName, provider.name));
      const svcByProviderId = new Map(
        existingProviderServices.map((s) => [String(s.providerServiceId ?? ''), s]),
      );

      for (const item of parsed.data.items) {
        const catKey = item.category.trim().toLowerCase();
        let cat = catByName.get(catKey);
        const inferredPlatform = inferPlatformFromName(`${item.category} ${item.name}`);

        if (!cat) {
          maxSort += 1;
          const [createdCat] = await tx
            .insert(serviceCategories)
            .values({
              name: item.category.trim(),
              platform: inferredPlatform,
              sortOrder: maxSort,
              isActive: true,
            })
            .onConflictDoNothing()
            .returning();

          if (createdCat) {
            cat = createdCat;
            createdCategories += 1;
          } else {
            const [found] = await tx
              .select()
              .from(serviceCategories)
              .where(eq(serviceCategories.name, item.category.trim()))
              .limit(1);
            cat = found;
          }
          if (cat) catByName.set(catKey, cat);
        }

        if (!cat) continue;

        const existingSvc = svcByProviderId.get(item.service);
        const safeMax = Math.max(item.min, item.max);

        if (existingSvc) {
          if (parsed.data.updateExisting) {
            await tx
              .update(services)
              .set({
                categoryId: cat.id,
                name: item.name,
                platform: inferredPlatform,
                ratePer1000: item.phpRate.toFixed(4),
                minQty: item.min,
                maxQty: safeMax,
                refillAvailable: item.refill,
                cancelAvailable: item.cancel,
                serviceType: item.type,
              })
              .where(eq(services.id, existingSvc.id));
            updatedServices += 1;
          }
        } else {
          await tx.insert(services).values({
            categoryId: cat.id,
            name: item.name,
            platform: inferredPlatform,
            description: `Imported from ${provider.name} (Service #${item.service}). Ensure target link is public before ordering.`,
            ratePer1000: item.phpRate.toFixed(4),
            minQty: item.min,
            maxQty: safeMax,
            avgTime: '1-2 hours',
            refillAvailable: item.refill,
            cancelAvailable: item.cancel,
            serviceType: item.type,
            providerName: provider.name,
            providerServiceId: item.service,
            isActive: true,
          });
          importedServices += 1;
        }
      }

      await tx
        .update(providerConfigs)
        .set({ lastSyncedAt: new Date() })
        .where(eq(providerConfigs.id, id));

      return { createdCategories, importedServices, updatedServices };
    });

    res.json(stats);
  } catch (error) {
    console.error('POST /api/admin/providers/:id/import-services failed:', error);
    res.status(500).json({ error: 'Unable to import selected provider services.' });
  }
});

const bulkServiceActionSchema = z.object({
  serviceIds: z.array(z.number().int().positive()).min(1).max(2500),
  action: z.enum(['enable', 'disable', 'delete', 'move_category']),
  categoryId: z.number().int().positive().optional(),
});

adminRouter.post('/services/bulk-action', requireAdminPermission('services'), async (req, res) => {
  const parsed = bulkServiceActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid bulk action payload.' });
    return;
  }

  const { serviceIds, action, categoryId } = parsed.data;
  try {
    if (action === 'enable' || action === 'disable') {
      const updated = await db
        .update(services)
        .set({ isActive: action === 'enable' })
        .where(inArray(services.id, serviceIds))
        .returning({ id: services.id });
      res.json({ updatedCount: updated.length, skippedCount: 0 });
      return;
    }

    if (action === 'move_category') {
      if (!categoryId) {
        res.status(400).json({ error: 'Select a target category.' });
        return;
      }
      const [cat] = await db
        .select()
        .from(serviceCategories)
        .where(eq(serviceCategories.id, categoryId))
        .limit(1);
      if (!cat) {
        res.status(404).json({ error: 'Target category not found.' });
        return;
      }
      const updated = await db
        .update(services)
        .set({ categoryId: cat.id, platform: cat.platform })
        .where(inArray(services.id, serviceIds))
        .returning({ id: services.id });
      res.json({ updatedCount: updated.length, skippedCount: 0 });
      return;
    }

    // delete — skip services referenced by existing orders
    const orderedRows = await db
      .select({ serviceId: orders.serviceId })
      .from(orders)
      .where(inArray(orders.serviceId, serviceIds));
    const protectedIds = new Set(orderedRows.map((r) => r.serviceId));
    const deletableIds = serviceIds.filter((id) => !protectedIds.has(id));

    if (deletableIds.length === 0) {
      res.json({ updatedCount: 0, skippedCount: serviceIds.length });
      return;
    }

    const deleted = await db
      .delete(services)
      .where(inArray(services.id, deletableIds))
      .returning({ id: services.id });
    res.json({ updatedCount: deleted.length, skippedCount: protectedIds.size });
  } catch (error) {
    console.error('POST /api/admin/services/bulk-action failed:', error);
    res.status(500).json({ error: 'Bulk service operation failed.' });
  }
});

// Maintenance Tool 1: Auto-categorize services dumped into "General" by inferred platform
adminRouter.post('/tools/auto-categorize-general', requireAdminPermission('tools'), async (_req, res) => {
  try {
    const result = await db.transaction(async (tx) => {
      const allCats = await tx
        .select()
        .from(serviceCategories)
        .orderBy(asc(serviceCategories.sortOrder));
      const generalCat = allCats.find((c) => c.name.trim().toLowerCase() === 'general');
      if (!generalCat) {
        return { movedCount: 0, createdCategories: 0 };
      }

      const generalSvcs = await tx
        .select({ id: services.id, name: services.name })
        .from(services)
        .where(eq(services.categoryId, generalCat.id));

      if (generalSvcs.length === 0) {
        return { movedCount: 0, createdCategories: 0 };
      }

      const byPlatformIds = new Map<string, number[]>();
      for (const svc of generalSvcs) {
        const plat = inferPlatformFromName(svc.name);
        if (plat === 'Other') continue;
        const arr = byPlatformIds.get(plat) ?? [];
        arr.push(svc.id);
        byPlatformIds.set(plat, arr);
      }

      const catByName = new Map(allCats.map((c) => [c.name.trim().toLowerCase(), c]));
      let maxSort = allCats.reduce((acc, c) => Math.max(acc, c.sortOrder), 0);
      let createdCategories = 0;
      let movedCount = 0;

      for (const [plat, ids] of byPlatformIds.entries()) {
        const catName = `${plat} Services`;
        const catKey = catName.toLowerCase();
        let targetCat =
          catByName.get(catKey) ??
          allCats.find((c) => c.id !== generalCat.id && c.platform.toLowerCase() === plat.toLowerCase());

        if (!targetCat) {
          maxSort += 1;
          const [created] = await tx
            .insert(serviceCategories)
            .values({
              name: catName,
              platform: plat,
              sortOrder: maxSort,
              isActive: true,
            })
            .onConflictDoNothing()
            .returning();
          if (created) {
            targetCat = created;
            createdCategories += 1;
            catByName.set(catKey, created);
            allCats.push(created);
          } else {
            const [found] = await tx
              .select()
              .from(serviceCategories)
              .where(eq(serviceCategories.name, catName))
              .limit(1);
            targetCat = found;
          }
        }

        if (!targetCat) continue;

        // Chunk updates in batches of 500 to keep SQL param counts fast
        for (let i = 0; i < ids.length; i += 500) {
          const chunk = ids.slice(i, i + 500);
          await tx
            .update(services)
            .set({ categoryId: targetCat.id, platform: plat })
            .where(inArray(services.id, chunk));
          movedCount += chunk.length;
        }
      }

      return { movedCount, createdCategories };
    });

    res.json(result);
  } catch (error) {
    console.error('POST /api/admin/tools/auto-categorize-general failed:', error);
    res.status(500).json({ error: 'Unable to auto-categorize General services.' });
  }
});

// Maintenance Tool 2: Purge expired / already-used password reset tokens
adminRouter.post('/tools/purge-reset-tokens', requireAdminPermission('tools'), async (_req, res) => {
  try {
    const deleted = await db
      .delete(passwordResetTokens)
      .where(
        sql`${passwordResetTokens.usedAt} IS NOT NULL OR ${passwordResetTokens.expiresAt} < NOW()`,
      )
      .returning({ id: passwordResetTokens.id });
    res.json({ purgedCount: deleted.length });
  } catch (error) {
    console.error('POST /api/admin/tools/purge-reset-tokens failed:', error);
    res.status(500).json({ error: 'Unable to purge expired reset tokens.' });
  }
});

// Maintenance Tool 3: Delete empty categories (0 services)
adminRouter.post('/tools/delete-empty-categories', requireAdminPermission('tools'), async (_req, res) => {
  try {
    const usedRows = await db
      .selectDistinct({ categoryId: services.categoryId })
      .from(services);
    const usedIds = new Set(usedRows.map((r) => r.categoryId));
    const allCats = await db.select({ id: serviceCategories.id }).from(serviceCategories);
    const emptyIds = allCats.map((c) => c.id).filter((id) => !usedIds.has(id));

    if (emptyIds.length === 0) {
      res.json({ deletedCount: 0 });
      return;
    }

    const deleted = await db
      .delete(serviceCategories)
      .where(inArray(serviceCategories.id, emptyIds))
      .returning({ id: serviceCategories.id });
    res.json({ deletedCount: deleted.length });
  } catch (error) {
    console.error('POST /api/admin/tools/delete-empty-categories failed:', error);
    res.status(500).json({ error: 'Unable to delete empty categories.' });
  }
});

// Maintenance Tool 4: Disable broken services (rate <= 0 or minQty > maxQty)
adminRouter.post('/tools/disable-invalid-services', requireAdminPermission('tools'), async (_req, res) => {
  try {
    const disabled = await db
      .update(services)
      .set({ isActive: false })
      .where(
        sql`${services.isActive} = true AND (${services.ratePer1000} <= 0 OR ${services.minQty} > ${services.maxQty})`,
      )
      .returning({ id: services.id });
    res.json({ disabledCount: disabled.length });
  } catch (error) {
    console.error('POST /api/admin/tools/disable-invalid-services failed:', error);
    res.status(500).json({ error: 'Unable to disable invalid services.' });
  }
});

// Maintenance Tool 5: Disable duplicate services (same provider + name + category, keeps lowest ID)
adminRouter.post('/tools/disable-duplicate-services', requireAdminPermission('tools'), async (_req, res) => {
  try {
    const allSvcs = await db
      .select({
        id: services.id,
        categoryId: services.categoryId,
        providerName: services.providerName,
        name: services.name,
        isActive: services.isActive,
      })
      .from(services)
      .orderBy(asc(services.id));

    const seen = new Set<string>();
    const dupIds: number[] = [];
    for (const s of allSvcs) {
      if (!s.isActive) continue;
      const key = `${s.providerName.trim().toLowerCase()}|${s.categoryId}|${s.name.trim().toLowerCase()}`;
      if (seen.has(key)) dupIds.push(s.id);
      else seen.add(key);
    }

    if (dupIds.length === 0) {
      res.json({ disabledCount: 0 });
      return;
    }

    let disabledCount = 0;
    for (let i = 0; i < dupIds.length; i += 500) {
      const chunk = dupIds.slice(i, i + 500);
      const rows = await db
        .update(services)
        .set({ isActive: false })
        .where(inArray(services.id, chunk))
        .returning({ id: services.id });
      disabledCount += rows.length;
    }

    res.json({ disabledCount });
  } catch (error) {
    console.error('POST /api/admin/tools/disable-duplicate-services failed:', error);
    res.status(500).json({ error: 'Unable to scan duplicate services.' });
  }
});

// ---------- Super Admin-Only: Manage Sub-Admins & Permissions ----------
const permissionEnum = z.enum(ALL_ADMIN_PERMISSIONS as [AdminPermission, ...AdminPermission[]]);

const createSubAdminSchema = z.object({
  mode: z.enum(['create', 'promote']).default('create'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80).optional(),
  email: z.string().trim().email('Enter a valid email address.').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128).optional(),
  permissions: z.array(permissionEnum).min(1, 'Select at least one admin section.'),
});

const updateSubAdminSchema = z.object({
  permissions: z.array(permissionEnum).min(1, 'Select at least one admin section.'),
  status: z.enum(['active', 'suspended']).optional(),
});

adminRouter.post('/admins', requireAdmin, async (req: AuthRequest, res) => {
  const parsed = createSubAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid sub-admin details.' });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const uniquePerms = Array.from(new Set(parsed.data.permissions));

  try {
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (parsed.data.mode === 'promote') {
      if (!existing) {
        res.status(404).json({
          error: `No account found for ${normalizedEmail}. Switch to "Create New" to add them.`,
        });
        return;
      }
      if (existing.role === 'admin') {
        res.status(400).json({ error: 'This account is already a Super Admin with full access.' });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({
          role: 'subadmin',
          adminPermissions: JSON.stringify(uniquePerms),
          status: 'active',
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning();
      res.status(200).json({ admin: sanitizeUser(updated) });
      return;
    }

    if (existing) {
      res.status(409).json({
        error: `${normalizedEmail} already exists. Use "Promote Existing" to make them a sub-admin.`,
      });
      return;
    }
    if (!parsed.data.name || !parsed.data.password) {
      res.status(400).json({
        error: 'Name and password (at least 8 characters) are required for a new sub-admin.',
      });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const uid = `subadmin_${crypto.randomBytes(12).toString('hex')}`;
    const [created] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        name: parsed.data.name,
        passwordHash,
        role: 'subadmin',
        adminPermissions: JSON.stringify(uniquePerms),
        balance: '0.0000',
        totalSpent: '0.0000',
        currency: 'PHP',
        status: 'active',
      })
      .returning();

    res.status(201).json({ admin: sanitizeUser(created) });
  } catch (error) {
    console.error('POST /api/admin/admins failed:', error);
    res.status(500).json({ error: 'Unable to save sub-admin account.' });
  }
});

adminRouter.patch('/admins/:id', requireAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid admin ID.' });
    return;
  }
  const parsed = updateSubAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid permissions update.' });
    return;
  }
  if (id === req.authUser!.id) {
    res.status(400).json({ error: 'You cannot modify your own Super Admin access here.' });
    return;
  }

  try {
    const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Admin account not found.' });
      return;
    }
    if (target.role === 'admin') {
      res.status(400).json({ error: 'Super Admin permissions cannot be restricted.' });
      return;
    }
    const uniquePerms = Array.from(new Set(parsed.data.permissions));
    const [updated] = await db
      .update(users)
      .set({
        role: 'subadmin',
        adminPermissions: JSON.stringify(uniquePerms),
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    res.json({ admin: sanitizeUser(updated) });
  } catch (error) {
    console.error('PATCH /api/admin/admins/:id failed:', error);
    res.status(500).json({ error: 'Unable to update sub-admin permissions.' });
  }
});

adminRouter.delete('/admins/:id', requireAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid admin ID.' });
    return;
  }
  if (id === req.authUser!.id) {
    res.status(400).json({ error: 'You cannot remove your own Super Admin role.' });
    return;
  }

  try {
    const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (target.role === 'admin') {
      res.status(400).json({ error: 'Super Admin accounts cannot be removed here.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({
        role: 'user',
        adminPermissions: '[]',
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    res.json({ admin: sanitizeUser(updated) });
  } catch (error) {
    console.error('DELETE /api/admin/admins/:id failed:', error);
    res.status(500).json({ error: 'Unable to remove sub-admin role.' });
  }
});

const transferOwnerSchema = z.object({
  confirmEmail: z.string().trim().toLowerCase().email('Enter the exact email address to confirm.'),
  oldOwnerRole: z.enum(['subadmin', 'user']).default('subadmin'),
});

adminRouter.post('/admins/:id/transfer-owner', requireAdmin, async (req: AuthRequest, res) => {
  const targetId = Number(req.params['id']);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'Invalid target account ID.' });
    return;
  }
  if (targetId === req.authUser!.id) {
    res.status(400).json({ error: 'You are already the Super Admin (Owner).' });
    return;
  }

  const parsed = transferOwnerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid ownership transfer request.' });
    return;
  }

  try {
    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Target account not found.' });
      return;
    }
    if (target.status !== 'active') {
      res.status(400).json({ error: 'Target account must be active before transferring ownership.' });
      return;
    }
    if (parsed.data.confirmEmail !== target.email.toLowerCase()) {
      res.status(400).json({ error: `Confirmation email must match "${target.email}".` });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const now = new Date();
      const [newOwner] = await tx
        .update(users)
        .set({
          role: 'admin',
          adminPermissions: '[]',
          status: 'active',
          updatedAt: now,
        })
        .where(eq(users.id, targetId))
        .returning();

      const [previousOwner] = await tx
        .update(users)
        .set({
          role: parsed.data.oldOwnerRole,
          adminPermissions:
            parsed.data.oldOwnerRole === 'subadmin'
              ? JSON.stringify(ALL_ADMIN_PERMISSIONS)
              : '[]',
          updatedAt: now,
        })
        .where(eq(users.id, req.authUser!.id))
        .returning();

      return { newOwner, previousOwner };
    });

    res.json({
      newOwner: sanitizeUser(result.newOwner),
      previousOwner: sanitizeUser(result.previousOwner),
    });
  } catch (error) {
    console.error('POST /api/admin/admins/:id/transfer-owner failed:', error);
    res.status(500).json({ error: 'Unable to transfer ownership right now.' });
  }
});

const aiCaptionMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().trim().min(1).max(2000),
});

const aiCaptionRequestSchema = z.object({
  messages: z.array(aiCaptionMessageSchema).min(1).max(20),
  siteName: z.string().trim().min(1).max(60).optional(),
  style: z.enum(['many', 'promo', 'feature', 'short', 'story']).optional().default('many'),
  language: z.enum(['taglish', 'tagalog', 'english']).optional().default('taglish'),
});

const CAPTION_STYLE_INSTRUCTIONS: Record<z.infer<typeof aiCaptionRequestSchema>['style'], string> = {
  many: 'Provide 6 to 10 varied, ready-to-post social media captions (mix of short punchy, hype promo, bullet-feature list, and soft-sell/urgent hooks). Separate each caption clearly with numbered headings like "Caption 1: ...".',
  promo: 'Provide 5 to 6 high-converting promo and flash-sale captions with urgency hooks, clear calls to action (DM / Comment / Order now), emojis, and hashtags.',
  feature: 'Provide 5 to 6 announcement captions highlighting new app features clearly using clean bullet points and customer benefits.',
  short: 'Provide 8 to 10 short, punchy 1-to-3 line captions ideal for Reels, TikTok, Facebook Stories, and MyDay posts.',
  story: 'Provide 2 to 3 clean, trustworthy notice/announcement posts suitable for pasting directly into an in-app Notice board or pinned Facebook post.',
};

const CAPTION_LANGUAGE_INSTRUCTIONS: Record<z.infer<typeof aiCaptionRequestSchema>['language'], string> = {
  taglish: 'Write in natural, friendly Filipino Taglish (like how Philippine online sellers and SMM panel owners post on Facebook and TikTok).',
  tagalog: 'Write primarily in clear, engaging Tagalog/Filipino with common social media terms only where natural.',
  english: 'Write in clean, engaging English suitable for social media marketing posts.',
};

function isTransientGeminiError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /\b(429|500|502|503|504|timeout|timed out|ECONNRESET|ETIMEDOUT|fetch failed|UNAVAILABLE)\b/i.test(message);
}

adminRouter.post(
  '/ai-captions',
  requireAdminPermission('announcements'),
  async (req: AuthRequest, res) => {
    const parsed = aiCaptionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid caption chat request.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Caption Assistant is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const brand = parsed.data.siteName?.trim() || 'CHOCOPH';
    const systemInstruction = [
      `You are the social media caption and announcement copywriter inside the Admin Panel of ${brand}, a Philippine social media marketing (SMM) boosting panel app.`,
      `Only mention platform features when relevant to the admin's request. Known features of ${brand}: automated orders, wallet funding (GCash/Maya/bank manual verification), multi-platform services (Facebook, TikTok, Instagram, YouTube, Shopee, Telegram, etc.), reseller API v2, support tickets, Android APK with fast zero-uninstall in-app updates (1-100% progress bar), PC/Desktop download link, customizable global dashboard themes including animated Christmas and Spider-Man themes, and reversible all-services ₱1 flash sale mode.`,
      CAPTION_LANGUAGE_INSTRUCTIONS[parsed.data.language],
      CAPTION_STYLE_INSTRUCTIONS[parsed.data.style],
      'Format using plain text with clean line breaks, emojis, and relevant hashtags (e.g. #BoostingPH #SMMPanel #OnlineNegosyo). Do NOT wrap the entire response in code blocks and do NOT use markdown bold asterisks (**). Keep every caption ready to copy and paste directly onto Facebook, TikTok, Instagram, or the app Notices board.',
    ].join('\n\n');

    const conversationPrompt = parsed.data.messages
      .map((msg) => `${msg.role === 'user' ? 'Admin' : 'Assistant'}: ${msg.text}`)
      .join('\n\n');

    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: conversationPrompt,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        });

        const reply = interaction.output_text?.trim();
        if (!reply) {
          res.status(502).json({
            error: 'AI returned an empty response. Please try rephrasing your prompt.',
          });
          return;
        }

        res.json({ reply });
        return;
      } catch (error) {
        lastError = error;
        if (attempt === 0 && isTransientGeminiError(error)) {
          await new Promise((resolve) => setTimeout(resolve, 600));
          continue;
        }
        break;
      }
    }

    const errMsg = lastError instanceof Error ? lastError.message : String(lastError ?? '');
    console.error('POST /api/admin/ai-captions failed:', lastError);

    if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(errMsg)) {
      res.status(502).json({
        error: 'Gemini API key was rejected. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }
    if (/RESOURCE_EXHAUSTED|quota|429/i.test(errMsg)) {
      res.status(429).json({
        error: 'AI caption quota reached for now. Please wait a moment and try again.',
      });
      return;
    }

    res.status(502).json({
      error: 'Unable to reach the AI caption assistant right now. Please try again shortly.',
    });
  },
);

// ---------- Vouchers Management ----------
const VOUCHER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomVoucherSegment(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += VOUCHER_ALPHABET[bytes[i]! % VOUCHER_ALPHABET.length];
  }
  return out;
}

function buildVoucherCode(prefixRaw: string): string {
  const cleaned = prefixRaw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'CHOCO';
  return `${cleaned}-${randomVoucherSegment(4)}-${randomVoucherSegment(4)}`;
}

async function listVouchersWithSummary() {
  const rows = await db
    .select({
      id: vouchers.id,
      code: vouchers.code,
      amount: vouchers.amount,
      status: vouchers.status,
      notes: vouchers.notes,
      createdByUserId: vouchers.createdByUserId,
      usedByUserId: vouchers.usedByUserId,
      usedByName: users.name,
      usedByEmail: users.email,
      usedAt: vouchers.usedAt,
      createdAt: vouchers.createdAt,
    })
    .from(vouchers)
    .leftJoin(users, eq(vouchers.usedByUserId, users.id))
    .orderBy(desc(vouchers.createdAt), desc(vouchers.id));

  let unusedCount = 0;
  let usedCount = 0;
  let unusedTotal = 0;
  let usedTotal = 0;

  for (const row of rows) {
    const val = Number(row.amount) || 0;
    if (row.status === 'used') {
      usedCount += 1;
      usedTotal += val;
    } else {
      unusedCount += 1;
      unusedTotal += val;
    }
  }

  return {
    vouchers: rows.map((r) => ({
      ...r,
      usedAt: r.usedAt ? new Date(r.usedAt).toISOString() : null,
      createdAt: new Date(r.createdAt).toISOString(),
    })),
    summary: {
      total: rows.length,
      unusedCount,
      usedCount,
      unusedTotal: Number(unusedTotal.toFixed(2)),
      usedTotal: Number(usedTotal.toFixed(2)),
    },
  };
}

const generateVouchersSchema = z.object({
  amount: z.coerce.number().positive('Amount must be greater than ₱0.').max(1000000, 'Amount is too large.'),
  count: z.coerce.number().int().min(1).max(200).optional().default(1),
  prefix: z.string().trim().max(12).optional().default('CHOCO'),
  customCode: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(200).optional(),
});

adminRouter.get(
  '/vouchers',
  requireAdminPermission('vouchers'),
  async (_req, res) => {
    try {
      const data = await listVouchersWithSummary();
      res.json(data);
    } catch (error) {
      console.error('GET /api/admin/vouchers failed:', error);
      res.status(500).json({ error: 'Unable to load vouchers.' });
    }
  },
);

adminRouter.post(
  '/vouchers/generate',
  requireAdminPermission('vouchers'),
  async (req: AuthRequest, res) => {
    const parsed = generateVouchersSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid voucher details.' });
      return;
    }

    const amountStr = parsed.data.amount.toFixed(4);
    const notesVal = parsed.data.notes?.trim() || null;
    const rawCustom = parsed.data.customCode?.trim();

    try {
      if (rawCustom) {
        const normalized = rawCustom.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (normalized.length < 3) {
          res.status(400).json({ error: 'Custom code must have at least 3 letters or numbers.' });
          return;
        }
        const [inserted] = await db
          .insert(vouchers)
          .values({
            code: normalized,
            amount: amountStr,
            status: 'unused',
            notes: notesVal,
            createdByUserId: req.authUser!.id,
          })
          .onConflictDoNothing({ target: vouchers.code })
          .returning();

        if (!inserted) {
          res.status(409).json({
            error: `Voucher code "${normalized}" already exists. Duplicates are not allowed.`,
          });
          return;
        }

        const data = await listVouchersWithSummary();
        res.status(201).json({
          created: [inserted],
          ...data,
        });
        return;
      }

      const targetCount = parsed.data.count;
      const insertedRows: Array<typeof vouchers.$inferSelect> = [];
      let attempts = 0;
      const maxAttempts = targetCount * 6;

      while (insertedRows.length < targetCount && attempts < maxAttempts) {
        const needed = targetCount - insertedRows.length;
        const batch = new Set<string>();
        while (batch.size < needed) {
          batch.add(buildVoucherCode(parsed.data.prefix));
        }
        attempts += needed;

        const rows = await db
          .insert(vouchers)
          .values(
            Array.from(batch).map((code) => ({
              code,
              amount: amountStr,
              status: 'unused',
              notes: notesVal,
              createdByUserId: req.authUser!.id,
            })),
          )
          .onConflictDoNothing({ target: vouchers.code })
          .returning();

        insertedRows.push(...rows);
      }

      if (insertedRows.length === 0) {
        res.status(500).json({ error: 'Unable to generate unique voucher codes. Please try again.' });
        return;
      }

      const data = await listVouchersWithSummary();
      res.status(201).json({
        created: insertedRows,
        ...data,
      });
    } catch (error) {
      console.error('POST /api/admin/vouchers/generate failed:', error);
      res.status(500).json({ error: 'Unable to generate vouchers right now.' });
    }
  },
);

adminRouter.delete(
  '/vouchers/:id',
  requireAdminPermission('vouchers'),
  async (req, res) => {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid voucher ID.' });
      return;
    }

    try {
      const [existing] = await db.select().from(vouchers).where(eq(vouchers.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Voucher not found.' });
        return;
      }
      if (existing.status === 'used') {
        res.status(400).json({ error: 'Used vouchers cannot be deleted to preserve audit records.' });
        return;
      }

      await db.delete(vouchers).where(and(eq(vouchers.id, id), eq(vouchers.status, 'unused')));
      res.json({ deletedId: id });
    } catch (error) {
      console.error('DELETE /api/admin/vouchers/:id failed:', error);
      res.status(500).json({ error: 'Unable to delete voucher.' });
    }
  },
);


