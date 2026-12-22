import type { Request, Response, NextFunction } from 'express';
import { eq, gt, and } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { sessions, users } from '../db/schema.ts';
import { sha256Hex, parseCookieHeader, isSameOriginRequest } from '../lib/security.ts';
import {
  hasAdminPermission,
  isStaffAdmin,
  parseAdminPermissions,
  type AdminPermission,
} from '../lib/admin-permissions.ts';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: string;
  adminPermissions: AdminPermission[];
  balance: string;
  totalSpent: string;
  apiKeyPrefix: string | null;
  currency: string;
  status: string;
  createdAt: Date;
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
  authMethod?: 'firebase' | 'session';
}

export const SESSION_COOKIE_NAME = 'pb_session';

function shouldPromoteToAdmin(email: string): boolean {
  const configured = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
  if (!configured) return false;
  return email.trim().toLowerCase() === configured;
}

async function upsertFirebaseUser(uid: string, email: string, name: string): Promise<AuthUser> {
  const normalizedEmail = email.trim().toLowerCase();
  const existingByUid = await db
    .select()
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  if (existingByUid[0]) {
    const current = existingByUid[0];
    const nextRole = shouldPromoteToAdmin(normalizedEmail) ? 'admin' : current.role;
    const [updated] = await db
      .update(users)
      .set({
        email: normalizedEmail,
        role: nextRole,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();
    return sanitizeUser(updated);
  }

  // Link by email if an email/password account already exists for the verified Google email
  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existingByEmail[0]) {
    const current = existingByEmail[0];
    const nextRole = shouldPromoteToAdmin(normalizedEmail) ? 'admin' : current.role;
    const [updated] = await db
      .update(users)
      .set({
        uid,
        role: nextRole,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();
    return sanitizeUser(updated);
  }

  // Check if any admin exists yet (first-run fallback only if ADMIN_EMAIL isn't set)
  const existingAdmins = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, 'admin'))
    .limit(1);

  const assignAdmin =
    shouldPromoteToAdmin(normalizedEmail) ||
    (!process.env['ADMIN_EMAIL']?.trim() && existingAdmins.length === 0);

  const [created] = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      name: name || normalizedEmail.split('@')[0] || 'Member',
      role: assignAdmin ? 'admin' : 'user',
      balance: '0.0000',
      totalSpent: '0.0000',
      currency: 'PHP',
      status: 'active',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        updatedAt: new Date(),
      },
    })
    .returning();

  return sanitizeUser(created);
}

export function sanitizeUser(row: typeof users.$inferSelect): AuthUser {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    name: row.name,
    role: row.role,
    adminPermissions: row.role === 'admin' ? [] : parseAdminPermissions(row.adminPermissions),
    balance: row.balance,
    totalSpent: row.totalSpent,
    apiKeyPrefix: row.apiKeyPrefix ?? null,
    currency: row.currency,
    status: row.status,
    createdAt: row.createdAt,
  };
}

async function resolveSessionToken(token: string): Promise<AuthUser | null> {
  const tokenHash = sha256Hex(token);
  const now = new Date();
  const rows = await db
    .select({
      user: users,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  if (!rows[0]) return null;
  return sanitizeUser(rows[0].user);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        res.status(401).json({ error: 'Authentication token is empty.' });
        return;
      }

      if (token.startsWith('pb_sess_')) {
        const user = await resolveSessionToken(token);
        if (!user) {
          res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
          return;
        }
        if (user.status === 'suspended') {
          res.status(403).json({ error: 'Your account has been suspended.' });
          return;
        }
        req.authUser = user;
        req.authMethod = 'session';
        next();
        return;
      }

      // Firebase ID token verification
      const decoded = await adminAuth.verifyIdToken(token);
      if (!decoded.email) {
        res.status(401).json({ error: 'Google account must provide an email address.' });
        return;
      }
      const user = await upsertFirebaseUser(
        decoded.uid,
        decoded.email,
        decoded.name ?? decoded.email.split('@')[0] ?? 'Member',
      );
      if (user.status === 'suspended') {
        res.status(403).json({ error: 'Your account has been suspended.' });
        return;
      }
      req.authUser = user;
      req.authMethod = 'firebase';
      next();
      return;
    }

    // Fallback to HttpOnly cookie session for browser reloads
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    if (cookieToken && cookieToken.startsWith('pb_sess_')) {
      const method = req.method.toUpperCase();
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !isSameOriginRequest(req)) {
        res.status(403).json({ error: 'Cross-site request blocked.' });
        return;
      }
      const user = await resolveSessionToken(cookieToken);
      if (user) {
        if (user.status === 'suspended') {
          res.status(403).json({ error: 'Your account has been suspended.' });
          return;
        }
        req.authUser = user;
        req.authMethod = 'session';
        next();
        return;
      }
    }

    res.status(401).json({ error: 'Please sign in to access this resource.' });
  } catch (error) {
    console.error('Authentication check failed:', error);
    res.status(401).json({ error: 'Authentication failed. Please sign in again.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Super Administrator privileges required.' });
    return;
  }
  next();
};

export const requireAdminAccess = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!isStaffAdmin(req.authUser)) {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
};

export const requireAdminPermission = (permission: AdminPermission) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasAdminPermission(req.authUser, permission)) {
      res.status(403).json({ error: 'You do not have permission to access this admin section.' });
      return;
    }
    next();
  };
};
