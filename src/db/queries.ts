import { eq, desc, asc, and, sql, gte } from 'drizzle-orm';
import { db } from './index.ts';
import {
  announcements,
  orders,
  paymentMethods,
  providerConfigs,
  serviceCategories,
  services,
  siteSettings,
  ticketMessages,
  tickets,
  transactions,
  users,
} from './schema.ts';
import { parseAdminPermissions } from '../lib/admin-permissions.ts';
import { submitOrderToProvider } from '../lib/provider-api.ts';

export const DEFAULT_SITE_SETTINGS = {
  id: 1,
  siteName: 'CHOCOPH',
  siteTagline: 'Social Media Marketing Panel',
  supportEmail: 'support@proboostph.shop',
  allowRegistration: true,
  androidApkUrl: '',
  androidApkVersion: '1.0.0',
  androidApkNotes: '',
  pcAppUrl: '',
  pcAppVersion: '1.0.0',
  pcAppNotes: '',
  themePreset: 'ocean',
  themeMode: 'user',
};

export async function getSiteSettings() {
  try {
    const [row] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.id, 1))
      .limit(1);
    return row ?? DEFAULT_SITE_SETTINGS;
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

export async function getCatalog() {
  try {
    const categories = await db
      .select()
      .from(serviceCategories)
      .where(eq(serviceCategories.isActive, true))
      .orderBy(asc(serviceCategories.sortOrder), asc(serviceCategories.name));

    const serviceList = await db
      .select()
      .from(services)
      .where(eq(services.isActive, true))
      .orderBy(asc(services.id));

    return { categories, services: serviceList };
  } catch (error) {
    console.error('Database catalog fetch failed:', error);
    throw new Error('Unable to load services catalog right now.', { cause: error });
  }
}

export async function placeSingleOrder(input: {
  userId: number;
  serviceId: number;
  link: string;
  quantity: number;
  comments?: string;
  isMassOrder?: boolean;
}) {
  try {
    const localResult = await db.transaction(async (tx) => {
      const [service] = await tx
        .select()
        .from(services)
        .where(and(eq(services.id, input.serviceId), eq(services.isActive, true)))
        .limit(1);

      if (!service) {
        return { ok: false as const, status: 404, error: `Service #${input.serviceId} was not found or is inactive.` };
      }

      if (input.quantity < service.minQty || input.quantity > service.maxQty) {
        return {
          ok: false as const,
          status: 400,
          error: `Quantity for "${service.name}" must be between ${service.minQty.toLocaleString()} and ${service.maxQty.toLocaleString()}.`,
        };
      }

      const rate = Number(service.ratePer1000);
      const computedCharge = Number(((rate * input.quantity) / 1000).toFixed(4));
      if (!Number.isFinite(computedCharge) || computedCharge <= 0) {
        return { ok: false as const, status: 400, error: 'Calculated order charge is invalid.' };
      }

      const chargeStr = computedCharge.toFixed(4);

      // Atomic conditional balance deduction prevents double spending / race conditions
      const [debitedUser] = await tx
        .update(users)
        .set({
          balance: sql`${users.balance} - ${chargeStr}::numeric`,
          totalSpent: sql`${users.totalSpent} + ${chargeStr}::numeric`,
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, input.userId), gte(users.balance, chargeStr)))
        .returning();

      if (!debitedUser) {
        return {
          ok: false as const,
          status: 400,
          error: `Insufficient wallet balance. Required: ₱${computedCharge.toFixed(2)}.`,
        };
      }

      const [order] = await tx
        .insert(orders)
        .values({
          userId: input.userId,
          serviceId: service.id,
          serviceName: service.name,
          platform: service.platform,
          link: input.link,
          quantity: input.quantity,
          charge: chargeStr,
          startCount: 0,
          remains: input.quantity,
          status: 'Pending',
          comments: input.comments?.trim() || null,
          isMassOrder: Boolean(input.isMassOrder),
          refillRequested: false,
          providerName: service.providerName || null,
        })
        .returning();

      await tx.insert(transactions).values({
        userId: input.userId,
        type: 'order',
        paymentMethod: 'Wallet',
        referenceNo: `ORD-${order.id}`,
        amount: (-computedCharge).toFixed(4),
        balanceAfter: debitedUser.balance,
        status: 'Completed',
        notes: `${service.name} (${input.quantity.toLocaleString()} qty)`,
      });

      return {
        ok: true as const,
        order,
        service,
        balance: debitedUser.balance,
        totalSpent: debitedUser.totalSpent,
      };
    });

    if (!localResult.ok) return localResult;

    // Forward order to upstream SMM API v2 provider OUTSIDE the DB transaction
    const forward = await submitOrderToProvider({
      providerName: localResult.service.providerName,
      providerServiceId: localResult.service.providerServiceId,
      serviceType: localResult.service.serviceType,
      link: input.link,
      quantity: input.quantity,
      comments: input.comments,
    });

    if (forward.mode === 'forwarded') {
      const [updatedOrder] = await db
        .update(orders)
        .set({
          providerName: forward.providerName,
          providerOrderId: forward.providerOrderId,
          providerError: null,
          status: 'Processing',
          updatedAt: new Date(),
        })
        .where(eq(orders.id, localResult.order.id))
        .returning();
      return {
        ok: true as const,
        order: updatedOrder ?? localResult.order,
        balance: localResult.balance,
        totalSpent: localResult.totalSpent,
      };
    }

    if (forward.mode === 'timeout') {
      // Do NOT auto-refund on timeout — upstream might have accepted the order
      const [updatedOrder] = await db
        .update(orders)
        .set({
          providerName: forward.providerName,
          providerError: forward.error,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, localResult.order.id))
        .returning();
      return {
        ok: true as const,
        order: updatedOrder ?? localResult.order,
        balance: localResult.balance,
        totalSpent: localResult.totalSpent,
      };
    }

    if (forward.mode === 'rejected') {
      // Explicitly rejected before fulfillment — atomically refund customer wallet
      await db.transaction(async (tx) => {
        const [canceled] = await tx
          .update(orders)
          .set({
            status: 'Canceled',
            providerName: forward.providerName,
            providerError: forward.error,
            updatedAt: new Date(),
          })
          .where(and(eq(orders.id, localResult.order.id), eq(orders.status, 'Pending')))
          .returning();

        if (!canceled) return;

        const refundAmount = Number(localResult.order.charge).toFixed(4);
        const [refundedUser] = await tx
          .update(users)
          .set({
            balance: sql`${users.balance} + ${refundAmount}::numeric`,
            totalSpent: sql`GREATEST(0, ${users.totalSpent} - ${refundAmount}::numeric)`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, input.userId))
          .returning();

        if (refundedUser) {
          await tx.insert(transactions).values({
            userId: input.userId,
            type: 'refund',
            paymentMethod: 'Wallet',
            referenceNo: `REF-ORD-${localResult.order.id}`,
            amount: refundAmount,
            balanceAfter: refundedUser.balance,
            status: 'Completed',
            notes: `Auto-refund: provider rejected order #${localResult.order.id}`,
          });
        }
      });

      return {
        ok: false as const,
        status: 400,
        error: `Order could not be sent to provider and your wallet was refunded: ${forward.error}`,
      };
    }

    return {
      ok: true as const,
      order: localResult.order,
      balance: localResult.balance,
      totalSpent: localResult.totalSpent,
    };
  } catch (error) {
    console.error('Database order creation failed:', error);
    throw new Error('Unable to place order. Please try again.', { cause: error });
  }
}

export async function getUserDashboardStats(userId: number) {
  try {
    const userOrders = await db
      .select({
        status: orders.status,
        charge: orders.charge,
        platform: orders.platform,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(eq(orders.userId, userId));

    const counts = {
      total: userOrders.length,
      pending: 0,
      inProgress: 0,
      completed: 0,
      partial: 0,
      canceled: 0,
    };

    const platformSpend: Record<string, number> = {};
    const dailySpendMap: Record<string, { date: string; spend: number; orders: number }> = {};

    for (const o of userOrders) {
      if (o.status === 'Pending' || o.status === 'Processing') counts.pending += 1;
      else if (o.status === 'In Progress') counts.inProgress += 1;
      else if (o.status === 'Completed') counts.completed += 1;
      else if (o.status === 'Partial') counts.partial += 1;
      else if (o.status === 'Canceled') counts.canceled += 1;

      const chargeVal = Number(o.charge);
      if (o.status !== 'Canceled') {
        platformSpend[o.platform] = (platformSpend[o.platform] ?? 0) + chargeVal;
      }

      const dayKey = new Date(o.createdAt).toISOString().slice(0, 10);
      if (!dailySpendMap[dayKey]) {
        dailySpendMap[dayKey] = { date: dayKey, spend: 0, orders: 0 };
      }
      dailySpendMap[dayKey].spend += o.status === 'Canceled' ? 0 : chargeVal;
      dailySpendMap[dayKey].orders += 1;
    }

    // Build last 7 days series for clean trend chart
    const trend: Array<{ label: string; spend: number; orders: number }> = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const entry = dailySpendMap[key];
      trend.push({
        label,
        spend: Number((entry?.spend ?? 0).toFixed(2)),
        orders: entry?.orders ?? 0,
      });
    }

    const platformBreakdown = Object.entries(platformSpend)
      .map(([platform, spend]) => ({ platform, spend: Number(spend.toFixed(2)) }))
      .sort((a, b) => b.spend - a.spend);

    const openTicketsRows = await db
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.userId, userId), eq(tickets.status, 'Open')));

    const activeAnnouncements = await db
      .select()
      .from(announcements)
      .where(eq(announcements.isPublished, true))
      .orderBy(desc(announcements.createdAt))
      .limit(5);

    return {
      counts,
      openTickets: openTicketsRows.length,
      trend,
      platformBreakdown,
      announcements: activeAnnouncements,
    };
  } catch (error) {
    console.error('Database dashboard stats failed:', error);
    throw new Error('Unable to load dashboard summary.', { cause: error });
  }
}

export async function getTicketsWithMessages(userId?: number) {
  try {
    const ticketRows = userId
      ? await db
          .select({
            id: tickets.id,
            userId: tickets.userId,
            subject: tickets.subject,
            category: tickets.category,
            orderId: tickets.orderId,
            status: tickets.status,
            priority: tickets.priority,
            createdAt: tickets.createdAt,
            updatedAt: tickets.updatedAt,
            userName: users.name,
            userEmail: users.email,
          })
          .from(tickets)
          .innerJoin(users, eq(tickets.userId, users.id))
          .where(eq(tickets.userId, userId))
          .orderBy(desc(tickets.updatedAt))
      : await db
          .select({
            id: tickets.id,
            userId: tickets.userId,
            subject: tickets.subject,
            category: tickets.category,
            orderId: tickets.orderId,
            status: tickets.status,
            priority: tickets.priority,
            createdAt: tickets.createdAt,
            updatedAt: tickets.updatedAt,
            userName: users.name,
            userEmail: users.email,
          })
          .from(tickets)
          .innerJoin(users, eq(tickets.userId, users.id))
          .orderBy(desc(tickets.updatedAt));

    const results = [];
    for (const t of ticketRows) {
      const msgs = await db
        .select({
          id: ticketMessages.id,
          senderRole: ticketMessages.senderRole,
          senderName: users.name,
          message: ticketMessages.message,
          createdAt: ticketMessages.createdAt,
        })
        .from(ticketMessages)
        .innerJoin(users, eq(ticketMessages.senderId, users.id))
        .where(eq(ticketMessages.ticketId, t.id))
        .orderBy(asc(ticketMessages.createdAt));

      results.push({ ...t, messages: msgs });
    }
    return results;
  } catch (error) {
    console.error('Database ticket fetch failed:', error);
    throw new Error('Unable to load support tickets.', { cause: error });
  }
}

export async function getAdminOverview() {
  try {
    const rawUsers = await db.select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      name: users.name,
      role: users.role,
      adminPermissions: users.adminPermissions,
      balance: users.balance,
      totalSpent: users.totalSpent,
      apiKeyPrefix: users.apiKeyPrefix,
      currency: users.currency,
      status: users.status,
      createdAt: users.createdAt,
    }).from(users).orderBy(desc(users.createdAt));

    const allUsers = rawUsers.map((u) => ({
      ...u,
      adminPermissions: u.role === 'admin' ? [] : parseAdminPermissions(u.adminPermissions),
    }));

    const allOrders = await db
      .select({
        id: orders.id,
        userId: orders.userId,
        userEmail: users.email,
        userName: users.name,
        serviceId: orders.serviceId,
        serviceName: orders.serviceName,
        platform: orders.platform,
        link: orders.link,
        quantity: orders.quantity,
        charge: orders.charge,
        startCount: orders.startCount,
        remains: orders.remains,
        status: orders.status,
        comments: orders.comments,
        isMassOrder: orders.isMassOrder,
        refillRequested: orders.refillRequested,
        providerName: orders.providerName,
        providerOrderId: orders.providerOrderId,
        providerError: orders.providerError,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
      })
      .from(orders)
      .innerJoin(users, eq(orders.userId, users.id))
      .orderBy(desc(orders.createdAt))
      .limit(500);

    const allDeposits = await db
      .select({
        id: transactions.id,
        userId: transactions.userId,
        userEmail: users.email,
        userName: users.name,
        type: transactions.type,
        paymentMethod: transactions.paymentMethod,
        referenceNo: transactions.referenceNo,
        amount: transactions.amount,
        balanceAfter: transactions.balanceAfter,
        status: transactions.status,
        notes: transactions.notes,
        createdAt: transactions.createdAt,
      })
      .from(transactions)
      .innerJoin(users, eq(transactions.userId, users.id))
      .orderBy(desc(transactions.createdAt))
      .limit(400);

    const allServices = await db
      .select()
      .from(services)
      .orderBy(asc(services.id));

    const allCategories = await db
      .select()
      .from(serviceCategories)
      .orderBy(asc(serviceCategories.sortOrder), asc(serviceCategories.name));

    const rawProviders = await db
      .select()
      .from(providerConfigs)
      .orderBy(asc(providerConfigs.id));

    const providers = rawProviders.map((p) => {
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
    });

    const allAnnouncements = await db
      .select()
      .from(announcements)
      .orderBy(desc(announcements.createdAt));

    const allPaymentMethods = await db
      .select()
      .from(paymentMethods)
      .orderBy(asc(paymentMethods.sortOrder), asc(paymentMethods.name));

    const allTickets = await getTicketsWithMessages();
    const currentSettings = await getSiteSettings();

    const platformMap: Record<string, number> = {};
    const dailyMap: Record<string, { revenue: number; orders: number }> = {};
    let totalRevenue = 0;

    for (const o of allOrders) {
      const val = Number(o.charge);
      if (o.status !== 'Canceled') {
        totalRevenue += val;
        platformMap[o.platform] = (platformMap[o.platform] ?? 0) + val;
      }
      const key = new Date(o.createdAt).toISOString().slice(0, 10);
      if (!dailyMap[key]) dailyMap[key] = { revenue: 0, orders: 0 };
      dailyMap[key].revenue += o.status === 'Canceled' ? 0 : val;
      dailyMap[key].orders += 1;
    }

    const trend: Array<{ label: string; revenue: number; orders: number }> = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const item = dailyMap[key];
      trend.push({
        label,
        revenue: Number((item?.revenue ?? 0).toFixed(2)),
        orders: item?.orders ?? 0,
      });
    }

    const platformBreakdown = Object.entries(platformMap)
      .map(([platform, revenue]) => ({ platform, revenue: Number(revenue.toFixed(2)) }))
      .sort((a, b) => b.revenue - a.revenue);

    const totalDepositsApproved = allDeposits
      .filter((t) => t.type === 'deposit' && t.status === 'Completed')
      .reduce((acc, t) => acc + Number(t.amount), 0);

    return {
      metrics: {
        totalUsers: allUsers.length,
        activeUsers: allUsers.filter((u) => u.status === 'active').length,
        suspendedUsers: allUsers.filter((u) => u.status === 'suspended').length,
        totalOrders: allOrders.length,
        pendingOrders: allOrders.filter((o) => o.status === 'Pending' || o.status === 'Processing').length,
        inProgressOrders: allOrders.filter((o) => o.status === 'In Progress').length,
        completedOrders: allOrders.filter((o) => o.status === 'Completed').length,
        refillRequests: allOrders.filter((o) => o.refillRequested).length,
        pendingDeposits: allDeposits.filter((t) => t.type === 'deposit' && t.status === 'Pending').length,
        openTickets: allTickets.filter((t) => t.status === 'Open').length,
        activeServices: allServices.filter((s) => s.isActive).length,
        totalServices: allServices.length,
        totalCategories: allCategories.length,
        totalRevenue: Number(totalRevenue.toFixed(2)),
        totalDepositsApproved: Number(totalDepositsApproved.toFixed(2)),
      },
      trend,
      platformBreakdown,
      users: allUsers,
      orders: allOrders,
      transactions: allDeposits,
      services: allServices,
      categories: allCategories,
      providers,
      announcements: allAnnouncements,
      paymentMethods: allPaymentMethods,
      tickets: allTickets,
      settings: currentSettings,
    };
  } catch (error) {
    console.error('Database admin overview failed:', error);
    throw new Error('Unable to load admin overview.', { cause: error });
  }
}
