import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { z } from 'zod';
import { eq, desc, asc, and, gt, isNull, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  announcements,
  orders,
  passwordResetTokens,
  paymentMethods,
  sessions,
  ticketMessages,
  tickets,
  transactions,
  users,
  vouchers,
} from './src/db/schema.ts';
import {
  getCatalog,
  getSiteSettings,
  getTicketsWithMessages,
  getUserDashboardStats,
  placeSingleOrder,
} from './src/db/queries.ts';
import { ensureCatalogSeeded } from './src/db/seed.ts';
import {
  requireAuth,
  sanitizeUser,
  SESSION_COOKIE_NAME,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { hasAdminPermission } from './src/lib/admin-permissions.ts';
import { requestRefillFromProvider } from './src/lib/provider-api.ts';
import {
  generateApiKey,
  generatePasswordResetToken,
  generateSessionToken,
  hashPassword,
  isSafeHttpUrl,
  parseCookieHeader,
  sha256Hex,
  verifyPassword,
} from './src/lib/security.ts';
import { adminRouter } from './src/routes/admin-routes.ts';

const app = express();
const PORT = Number(process.env['PORT'] ?? 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));

// Minimal secure headers compatible with iframe preview and Capacitor WebView
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Allow Capacitor Android WebView origins & same-origin
  const origin = req.headers.origin;
  if (
    origin &&
    (origin.startsWith('https://localhost') ||
      origin.startsWith('http://localhost') ||
      origin === 'capacitor://localhost')
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }
  next();
});

const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function setSessionCookie(res: express.Response, token: string) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: SESSION_DURATION_MS,
    path: '/',
  });
}

function clearSessionCookie(res: express.Response) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

// ---------- Health ----------
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'chocoph-api' });
});

// ---------- Live App Version & OTA Update Manifest ----------
const DEV_BOOT_BUILD_ID = `dev-${Date.now().toString(36)}`;

app.get('/api/app-version', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  let buildId = DEV_BOOT_BUILD_ID;
  let builtAt = new Date().toISOString();
  let assets: string[] = ['/', '/manifest.json', '/chocoph-icon.jpg'];

  const versionFile = path.resolve(process.cwd(), 'dist', 'version.json');
  if (fs.existsSync(versionFile)) {
    try {
      const raw = JSON.parse(fs.readFileSync(versionFile, 'utf8')) as {
        buildId?: string;
        builtAt?: string;
        assets?: string[];
      };
      if (raw.buildId) buildId = String(raw.buildId);
      if (raw.builtAt) builtAt = String(raw.builtAt);
      if (Array.isArray(raw.assets) && raw.assets.length > 0) {
        assets = raw.assets.filter((a) => typeof a === 'string' && a.startsWith('/'));
      }
    } catch {
      // Keep fallback metadata
    }
  }

  try {
    const settings = await getSiteSettings();
    res.json({
      siteName: settings.siteName,
      buildId,
      builtAt,
      assets,
      androidApkVersion: settings.androidApkVersion ?? '1.0.0',
      androidApkUrl: settings.androidApkUrl ?? '',
      androidApkNotes: settings.androidApkNotes ?? '',
      pcAppVersion: settings.pcAppVersion ?? '1.0.0',
      pcAppUrl: settings.pcAppUrl ?? '',
      pcAppNotes: settings.pcAppNotes ?? '',
      themePreset: settings.themePreset ?? 'ocean',
      themeMode: settings.themeMode ?? 'user',
    });
  } catch {
    res.json({
      siteName: 'CHOCOPH',
      buildId,
      builtAt,
      assets,
      androidApkVersion: '1.0.0',
      androidApkUrl: '',
      androidApkNotes: '',
      pcAppVersion: '1.0.0',
      pcAppUrl: '',
      pcAppNotes: '',
      themePreset: 'ocean',
      themeMode: 'user',
    });
  }
});

// ---------- Public Catalog & Announcements ----------
app.get('/api/catalog', async (_req, res) => {
  try {
    await ensureCatalogSeeded();
    const catalog = await getCatalog();
    const settings = await getSiteSettings();
    const latestAnnouncements = await db
      .select()
      .from(announcements)
      .where(eq(announcements.isPublished, true))
      .orderBy(desc(announcements.createdAt))
      .limit(5);

    res.json({
      categories: catalog.categories,
      services: catalog.services,
      announcements: latestAnnouncements,
      settings,
    });
  } catch (error: unknown) {
    console.error('GET /api/catalog failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load catalog.' });
  }
});

// ---------- Authentication (Email/Password + Firebase Sync) ----------
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

app.post('/api/auth/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration details.' });
    return;
  }

  try {
    const currentSettings = await getSiteSettings();
    if (!currentSettings.allowRegistration) {
      res.status(403).json({ error: 'New account registrations are currently closed.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing[0]) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const adminEmailEnv = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
    const existingAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'admin'))
      .limit(1);

    const assignAdmin =
      (adminEmailEnv && normalizedEmail === adminEmailEnv) ||
      (!adminEmailEnv && existingAdmins.length === 0);

    const passwordHash = await hashPassword(parsed.data.password);
    const uid = `local_${crypto.randomUUID()}`;

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        name: parsed.data.name,
        passwordHash,
        role: assignAdmin ? 'admin' : 'user',
        balance: '0.0000',
        totalSpent: '0.0000',
        currency: 'PHP',
        status: 'active',
      })
      .returning();

    const { token, tokenHash } = generateSessionToken();
    await db.insert(sessions).values({
      userId: created.id,
      tokenHash,
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    });

    setSessionCookie(res, token);
    res.status(201).json({
      token,
      user: sanitizeUser(created),
    });
  } catch (error) {
    console.error('POST /api/auth/register failed:', error);
    res.status(500).json({ error: 'Unable to create account. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login details.' });
    return;
  }

  try {
    const normalizedEmail = parsed.data.email.toLowerCase();
    const [found] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!found || !found.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const ok = await verifyPassword(parsed.data.password, found.passwordHash);
    if (!ok) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (found.status === 'suspended') {
      res.status(403).json({ error: 'Your account has been suspended.' });
      return;
    }

    const { token, tokenHash } = generateSessionToken();
    await db.insert(sessions).values({
      userId: found.id,
      tokenHash,
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    });

    setSessionCookie(res, token);
    res.json({
      token,
      user: sanitizeUser(found),
    });
  } catch (error) {
    console.error('POST /api/auth/login failed:', error);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const cookies = parseCookieHeader(req.headers.cookie);
    const token =
      (authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : null) ??
      cookies[SESSION_COOKIE_NAME] ??
      null;

    if (token && token.startsWith('pb_sess_')) {
      await db.delete(sessions).where(eq(sessions.tokenHash, sha256Hex(token)));
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/auth/logout failed:', error);
    clearSessionCookie(res);
    res.json({ ok: true });
  }
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(160),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(20, 'Enter a valid reset token.').max(200),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters.')
    .max(128),
});

const PASSWORD_RESET_TTL_MS = 1000 * 60 * 30; // 30 minutes
const PASSWORD_RESET_COOLDOWN_MS = 1000 * 60; // 60 seconds

function buildResetBaseUrl(req: express.Request): string | null {
  const appUrl = process.env['APP_URL']?.trim();
  if (appUrl && isSafeHttpUrl(appUrl)) {
    return appUrl.replace(/\/+$/, '');
  }
  const host = (req.headers['x-forwarded-host'] ?? req.headers['host']) as string | undefined;
  if (!host || /[\s/\\]/.test(host)) return null;
  const proto = req.headers['x-forwarded-proto'] === 'http' ? 'http' : 'https';
  const candidate = `${proto}://${host}`;
  return isSafeHttpUrl(candidate) ? candidate : null;
}

async function sendResetEmailIfConfigured(
  toEmail: string,
  resetUrl: string,
  siteName: string,
): Promise<boolean> {
  const resendKey = process.env['RESEND_API_KEY']?.trim();
  const fromEmail = process.env['EMAIL_FROM']?.trim();
  if (!resendKey || !fromEmail) return false;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: `Reset your ${siteName} password`,
        text: `We received a request to reset your ${siteName} password.\n\nUse this single-use link within 30 minutes:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return response.ok;
  } catch (err) {
    console.error('Password reset email send failed:', err);
    return false;
  }
}

app.post('/api/auth/forgot-password', async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid email address.' });
    return;
  }

  const genericMessage =
    'If an account exists for this email, a password reset link has been sent. Check your inbox or contact support if email delivery is not configured yet.';

  try {
    const normalizedEmail = parsed.data.email.toLowerCase();
    const [found] = await db
      .select({ id: users.id, email: users.email, status: users.status })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!found || found.status === 'suspended') {
      res.json({ ok: true, message: genericMessage });
      return;
    }

    const recentThreshold = new Date(Date.now() - PASSWORD_RESET_COOLDOWN_MS);
    const [recentToken] = await db
      .select({ id: passwordResetTokens.id })
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.userId, found.id),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.createdAt, recentThreshold),
        ),
      )
      .limit(1);

    if (recentToken) {
      res.json({ ok: true, message: genericMessage });
      return;
    }

    const { token, tokenHash } = generatePasswordResetToken();
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

    await db.transaction(async (tx) => {
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(
          and(eq(passwordResetTokens.userId, found.id), isNull(passwordResetTokens.usedAt)),
        );

      await tx.insert(passwordResetTokens).values({
        userId: found.id,
        tokenHash,
        expiresAt,
      });
    });

    const baseUrl = buildResetBaseUrl(req);
    if (baseUrl) {
      const currentSettings = await getSiteSettings();
      const resetUrl = `${baseUrl}/?resetToken=${encodeURIComponent(token)}`;
      await sendResetEmailIfConfigured(found.email, resetUrl, currentSettings.siteName);
    }

    res.json({ ok: true, message: genericMessage });
  } catch (error) {
    console.error('POST /api/auth/forgot-password failed:', error);
    res.status(500).json({ error: 'Unable to process password reset request right now.' });
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reset details.' });
    return;
  }

  if (!parsed.data.token.startsWith('pb_rst_')) {
    res.status(400).json({ error: 'Invalid or expired reset link.' });
    return;
  }

  try {
    const tokenHash = sha256Hex(parsed.data.token);
    const now = new Date();
    const newPasswordHash = await hashPassword(parsed.data.newPassword);

    const updated = await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(passwordResetTokens.tokenHash, tokenHash),
            isNull(passwordResetTokens.usedAt),
            gt(passwordResetTokens.expiresAt, now),
          ),
        )
        .returning();

      if (!claimed) return null;

      const [updatedUser] = await tx
        .update(users)
        .set({ passwordHash: newPasswordHash, updatedAt: now })
        .where(eq(users.id, claimed.userId))
        .returning({ id: users.id });

      if (!updatedUser) return null;

      // Revoke all existing sessions after password change
      await tx.delete(sessions).where(eq(sessions.userId, claimed.userId));
      return updatedUser;
    });

    if (!updated) {
      res.status(400).json({ error: 'This reset link is invalid, expired, or has already been used.' });
      return;
    }

    clearSessionCookie(res);
    res.json({
      ok: true,
      message: 'Your password has been updated. Please sign in with your new password.',
    });
  } catch (error) {
    console.error('POST /api/auth/reset-password failed:', error);
    res.status(500).json({ error: 'Unable to reset password right now.' });
  }
});

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

app.post('/api/me/api-key', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { apiKey, apiKeyHash, apiKeyPrefix } = generateApiKey();
    const [updated] = await db
      .update(users)
      .set({
        apiKeyHash,
        apiKeyPrefix,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.authUser!.id))
      .returning();

    res.json({
      apiKey,
      apiKeyPrefix: updated.apiKeyPrefix,
    });
  } catch (error) {
    console.error('POST /api/me/api-key failed:', error);
    res.status(500).json({ error: 'Unable to generate API key.' });
  }
});

// ---------- Dashboard Summary ----------
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureCatalogSeeded();
    const stats = await getUserDashboardStats(req.authUser!.id);
    const recentOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, req.authUser!.id))
      .orderBy(desc(orders.createdAt))
      .limit(6);

    res.json({
      user: req.authUser,
      stats,
      recentOrders,
    });
  } catch (error: unknown) {
    console.error('GET /api/dashboard failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to load dashboard.' });
  }
});

// ---------- Orders ----------
const newOrderSchema = z.object({
  serviceId: z.coerce.number().int().positive(),
  link: z.string().trim().min(4, 'Target link is required.').max(500),
  quantity: z.coerce.number().int().positive(),
  comments: z.string().max(4000).optional(),
});

app.get('/api/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'] : '';
    const memberOrderCols = {
      id: orders.id,
      userId: orders.userId,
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
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
    };
    const rows =
      statusFilter && statusFilter !== 'All'
        ? await db
            .select(memberOrderCols)
            .from(orders)
            .where(and(eq(orders.userId, req.authUser!.id), eq(orders.status, statusFilter)))
            .orderBy(desc(orders.createdAt))
            .limit(250)
        : await db
            .select(memberOrderCols)
            .from(orders)
            .where(eq(orders.userId, req.authUser!.id))
            .orderBy(desc(orders.createdAt))
            .limit(250);

    res.json({ orders: rows });
  } catch (error) {
    console.error('GET /api/orders failed:', error);
    res.status(500).json({ error: 'Unable to load orders.' });
  }
});

app.post('/api/orders', requireAuth, async (req: AuthRequest, res) => {
  const parsed = newOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid order fields.' });
    return;
  }

  if (!isSafeHttpUrl(parsed.data.link)) {
    res.status(400).json({ error: 'Link must be a valid http:// or https:// URL.' });
    return;
  }

  try {
    const result = await placeSingleOrder({
      userId: req.authUser!.id,
      serviceId: parsed.data.serviceId,
      link: parsed.data.link,
      quantity: parsed.data.quantity,
      comments: parsed.data.comments,
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const { providerError: _err, providerName: _pname, providerOrderId: _poid, ...publicOrder } = result.order;
    res.status(201).json({
      order: publicOrder,
      balance: result.balance,
      totalSpent: result.totalSpent,
    });
  } catch (error: unknown) {
    console.error('POST /api/orders failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to place order.' });
  }
});

const massOrderSchema = z.object({
  lines: z.string().trim().min(3, 'Enter at least one order line.').max(20000),
});

app.post('/api/orders/mass', requireAuth, async (req: AuthRequest, res) => {
  const parsed = massOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid mass order input.' });
    return;
  }

  const rawLines = parsed.data.lines
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (rawLines.length === 0 || rawLines.length > 50) {
    res.status(400).json({ error: 'Submit between 1 and 50 order lines per batch.' });
    return;
  }

  const succeeded: Array<{ line: number; orderId: number; charge: string }> = [];
  const failed: Array<{ line: number; error: string }> = [];
  let latestBalance = req.authUser!.balance;
  let latestSpent = req.authUser!.totalSpent;

  for (let i = 0; i < rawLines.length; i += 1) {
    const parts = rawLines[i]!.split('|').map((p) => p.trim());
    if (parts.length !== 3) {
      failed.push({ line: i + 1, error: 'Use format: service_id | link | quantity' });
      continue;
    }
    const serviceId = Number(parts[0]);
    const link = parts[1]!;
    const quantity = Number(parts[2]);
    if (!Number.isInteger(serviceId) || serviceId <= 0 || !Number.isInteger(quantity) || quantity <= 0) {
      failed.push({ line: i + 1, error: 'Service ID and quantity must be positive integers.' });
      continue;
    }
    if (!isSafeHttpUrl(link)) {
      failed.push({ line: i + 1, error: 'Link must start with https:// or http://' });
      continue;
    }

    try {
      const resOrder = await placeSingleOrder({
        userId: req.authUser!.id,
        serviceId,
        link,
        quantity,
        isMassOrder: true,
      });
      if (resOrder.ok) {
        succeeded.push({ line: i + 1, orderId: resOrder.order.id, charge: resOrder.order.charge });
        latestBalance = resOrder.balance;
        latestSpent = resOrder.totalSpent;
      } else {
        failed.push({ line: i + 1, error: resOrder.error });
      }
    } catch {
      failed.push({ line: i + 1, error: 'Failed to process order line.' });
    }
  }

  res.json({
    succeeded,
    failed,
    balance: latestBalance,
    totalSpent: latestSpent,
  });
});

app.post('/api/orders/:id/refill', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }

  try {
    const [updated] = await db
      .update(orders)
      .set({ refillRequested: true, updatedAt: new Date() })
      .where(and(eq(orders.id, id), eq(orders.userId, req.authUser!.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (updated.providerOrderId) {
      await requestRefillFromProvider(updated.providerName, updated.providerOrderId).catch(() => {});
    }

    const { providerError: _err, providerName: _pname, providerOrderId: _poid, ...publicOrder } = updated;
    res.json({ order: publicOrder });
  } catch (error) {
    console.error('POST /api/orders/:id/refill failed:', error);
    res.status(500).json({ error: 'Unable to submit refill request.' });
  }
});

// ---------- Wallet & Deposits ----------
const depositSchema = z.object({
  paymentMethod: z.string().trim().min(2, 'Select a payment method.').max(60),
  amount: z.coerce.number().positive().min(1, 'Enter a valid deposit amount.').max(500000),
  referenceNo: z.string().trim().min(4, 'Enter the payment reference number.').max(120),
  notes: z.string().trim().max(400).optional(),
});

app.get('/api/wallet', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureCatalogSeeded();
    const history = await db
      .select()
      .from(transactions)
      .where(eq(transactions.userId, req.authUser!.id))
      .orderBy(desc(transactions.createdAt))
      .limit(150);

    const methods = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.isActive, true))
      .orderBy(asc(paymentMethods.sortOrder), asc(paymentMethods.name));

    res.json({
      balance: req.authUser!.balance,
      totalSpent: req.authUser!.totalSpent,
      transactions: history,
      paymentMethods: methods,
    });
  } catch (error) {
    console.error('GET /api/wallet failed:', error);
    res.status(500).json({ error: 'Unable to load wallet history.' });
  }
});

app.post('/api/wallet/deposit', requireAuth, async (req: AuthRequest, res) => {
  const parsed = depositSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid deposit details.' });
    return;
  }

  try {
    const [method] = await db
      .select()
      .from(paymentMethods)
      .where(and(eq(paymentMethods.name, parsed.data.paymentMethod), eq(paymentMethods.isActive, true)))
      .limit(1);

    if (method) {
      const minAmt = Number(method.minAmount);
      const maxAmt = Number(method.maxAmount);
      if (parsed.data.amount < minAmt || parsed.data.amount > maxAmt) {
        res.status(400).json({
          error: `Amount for ${method.name} must be between ₱${minAmt.toFixed(2)} and ₱${maxAmt.toLocaleString('en-PH')}.`,
        });
        return;
      }
    }

    const [txRecord] = await db
      .insert(transactions)
      .values({
        userId: req.authUser!.id,
        type: 'deposit',
        paymentMethod: parsed.data.paymentMethod,
        referenceNo: parsed.data.referenceNo,
        amount: parsed.data.amount.toFixed(4),
        balanceAfter: req.authUser!.balance,
        status: 'Pending',
        notes: parsed.data.notes || 'Pending manual payment verification',
      })
      .returning();

    res.status(201).json({ transaction: txRecord });
  } catch (error) {
    console.error('POST /api/wallet/deposit failed:', error);
    res.status(500).json({ error: 'Unable to submit deposit request.' });
  }
});

const redeemVoucherSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'Enter a valid voucher code.')
    .max(64, 'Voucher code is too long.'),
});

app.post('/api/wallet/redeem-voucher', requireAuth, async (req: AuthRequest, res) => {
  const parsed = redeemVoucherSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Please enter a valid voucher code.',
    });
    return;
  }

  const normalizedCode = parsed.data.code.toUpperCase().replace(/\s+/g, '');

  try {
    const result = await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(vouchers)
        .set({
          status: 'used',
          usedByUserId: req.authUser!.id,
          usedAt: new Date(),
        })
        .where(and(eq(vouchers.code, normalizedCode), eq(vouchers.status, 'unused')))
        .returning();

      if (!claimed) {
        const [existing] = await tx
          .select({ id: vouchers.id, status: vouchers.status })
          .from(vouchers)
          .where(eq(vouchers.code, normalizedCode))
          .limit(1);

        if (!existing) {
          return { ok: false as const, status: 404, error: 'Voucher code not found. Double-check the code and try again.' };
        }
        return { ok: false as const, status: 409, error: 'This voucher code has already been used.' };
      }

      const amountNum = Number(claimed.amount);
      if (!Number.isFinite(amountNum) || amountNum <= 0) {
        throw new Error('Voucher amount is invalid.');
      }
      const amountStr = amountNum.toFixed(4);

      const [creditedUser] = await tx
        .update(users)
        .set({
          balance: sql`${users.balance} + ${amountStr}::numeric`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.authUser!.id))
        .returning();

      if (!creditedUser) {
        throw new Error('User account not found.');
      }

      const [txRecord] = await tx
        .insert(transactions)
        .values({
          userId: req.authUser!.id,
          type: 'voucher',
          paymentMethod: 'Voucher',
          referenceNo: claimed.code,
          amount: amountStr,
          balanceAfter: creditedUser.balance,
          status: 'Completed',
          notes: claimed.notes
            ? `Voucher redeemed: ${claimed.notes}`
            : 'Voucher redeemed',
        })
        .returning();

      return {
        ok: true as const,
        voucher: {
          code: claimed.code,
          amount: claimed.amount,
          usedAt: claimed.usedAt,
        },
        balance: creditedUser.balance,
        totalSpent: creditedUser.totalSpent,
        transaction: txRecord,
      };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      voucher: result.voucher,
      balance: result.balance,
      totalSpent: result.totalSpent,
      transaction: result.transaction,
    });
  } catch (error) {
    console.error('POST /api/wallet/redeem-voucher failed:', error);
    res.status(500).json({ error: 'Unable to redeem voucher right now.' });
  }
});

// ---------- Support Tickets ----------
const createTicketSchema = z.object({
  subject: z.string().trim().min(3).max(160),
  category: z.enum(['Order Issue', 'Payment / Deposit', 'Refill Request', 'API Support', 'General']),
  orderId: z.coerce.number().int().positive().optional().nullable(),
  priority: z.enum(['Low', 'Normal', 'High']).optional(),
  message: z.string().trim().min(5).max(3000),
});

const replyTicketSchema = z.object({
  message: z.string().trim().min(2).max(3000),
});

app.get('/api/tickets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const isTicketStaff = hasAdminPermission(req.authUser!, 'tickets');
    const items = await getTicketsWithMessages(isTicketStaff && req.query['scope'] === 'all' ? undefined : req.authUser!.id);
    res.json({ tickets: items });
  } catch (error: unknown) {
    console.error('GET /api/tickets failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to load tickets.' });
  }
});

app.post('/api/tickets', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid ticket details.' });
    return;
  }

  try {
    const created = await db.transaction(async (tx) => {
      const [ticket] = await tx
        .insert(tickets)
        .values({
          userId: req.authUser!.id,
          subject: parsed.data.subject,
          category: parsed.data.category,
          orderId: parsed.data.orderId ?? null,
          priority: parsed.data.priority ?? 'Normal',
          status: 'Open',
        })
        .returning();

      await tx.insert(ticketMessages).values({
        ticketId: ticket.id,
        senderId: req.authUser!.id,
        senderRole: 'user',
        message: parsed.data.message,
      });

      return ticket;
    });

    res.status(201).json({ ticket: created });
  } catch (error) {
    console.error('POST /api/tickets failed:', error);
    res.status(500).json({ error: 'Unable to create support ticket.' });
  }
});

app.post('/api/tickets/:id/reply', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ticket ID.' });
    return;
  }
  const parsed = replyTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Reply cannot be empty.' });
    return;
  }

  try {
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, id)).limit(1);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }

    const isAdmin = hasAdminPermission(req.authUser!, 'tickets');
    if (!isAdmin && ticket.userId !== req.authUser!.id) {
      res.status(403).json({ error: 'You cannot reply to this ticket.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.insert(ticketMessages).values({
        ticketId: ticket.id,
        senderId: req.authUser!.id,
        senderRole: isAdmin ? 'admin' : 'user',
        message: parsed.data.message,
      });

      await tx
        .update(tickets)
        .set({
          status: isAdmin ? 'Answered' : 'Open',
          updatedAt: new Date(),
        })
        .where(eq(tickets.id, ticket.id));
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/tickets/:id/reply failed:', error);
    res.status(500).json({ error: 'Unable to send reply.' });
  }
});

// ---------- Standard SMM Reseller API v2 ----------
app.post('/api/v2', async (req, res) => {
  const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
  const action = typeof req.body?.action === 'string' ? req.body.action.trim().toLowerCase() : '';

  if (!key) {
    res.status(401).json({ error: 'Missing API key' });
    return;
  }

  try {
    const [apiUser] = await db
      .select()
      .from(users)
      .where(and(eq(users.apiKeyHash, sha256Hex(key)), eq(users.status, 'active')))
      .limit(1);

    if (!apiUser) {
      res.status(401).json({ error: 'Invalid API key' });
      return;
    }

    if (action === 'balance') {
      res.json({
        balance: Number(apiUser.balance).toFixed(4),
        currency: apiUser.currency,
      });
      return;
    }

    if (action === 'services') {
      await ensureCatalogSeeded();
      const catalog = await getCatalog();
      const categoryMap = new Map(catalog.categories.map((c) => [c.id, c.name]));
      res.json(
        catalog.services.map((s) => ({
          service: s.id,
          name: s.name,
          type: s.serviceType,
          category: categoryMap.get(s.categoryId) ?? s.platform,
          rate: Number(s.ratePer1000).toFixed(4),
          min: String(s.minQty),
          max: String(s.maxQty),
          refill: s.refillAvailable,
          cancel: s.cancelAvailable,
        })),
      );
      return;
    }

    if (action === 'add') {
      const serviceId = Number(req.body?.service);
      const link = typeof req.body?.link === 'string' ? req.body.link.trim() : '';
      const quantity = Number(req.body?.quantity);
      if (!Number.isInteger(serviceId) || serviceId <= 0 || !Number.isInteger(quantity) || quantity <= 0) {
        res.status(400).json({ error: 'Invalid service or quantity' });
        return;
      }
      if (!isSafeHttpUrl(link)) {
        res.status(400).json({ error: 'Invalid link URL' });
        return;
      }

      const result = await placeSingleOrder({
        userId: apiUser.id,
        serviceId,
        link,
        quantity,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ order: result.order.id });
      return;
    }

    if (action === 'status') {
      const orderId = Number(req.body?.order);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        res.status(400).json({ error: 'Invalid order ID' });
        return;
      }
      const [order] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.userId, apiUser.id)))
        .limit(1);

      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      res.json({
        charge: Number(order.charge).toFixed(4),
        start_count: String(order.startCount),
        status: order.status,
        remains: String(order.remains),
        currency: apiUser.currency,
      });
      return;
    }

    if (action === 'refill') {
      const orderId = Number(req.body?.order);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        res.status(400).json({ error: 'Invalid order ID' });
        return;
      }
      const [updated] = await db
        .update(orders)
        .set({ refillRequested: true, updatedAt: new Date() })
        .where(and(eq(orders.id, orderId), eq(orders.userId, apiUser.id)))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      if (updated.providerOrderId) {
        await requestRefillFromProvider(updated.providerName, updated.providerOrderId).catch(() => {});
      }
      res.json({ refill: updated.id });
      return;
    }

    res.status(400).json({ error: 'Unsupported action. Use balance, services, add, status, or refill.' });
  } catch (error) {
    console.error('POST /api/v2 failed:', error);
    res.status(500).json({ error: 'Internal API error' });
  }
});

// ---------- Admin Routes (RBAC Protected) ----------
app.use('/api/admin', adminRouter);

// Unknown API routes always return JSON 404 instead of SPA index.html
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ---------- Frontend Serving (Vite Dev Middleware / Static Prod Build) ----------
async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html') || filePath.endsWith('version.json')) {
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            }
          },
        }),
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CHOCOPH server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
