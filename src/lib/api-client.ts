import { auth } from './firebase.ts';

function resolveApiBase(): string {
  const configured = (import.meta.env['VITE_API_BASE_URL'] ?? '').trim().replace(/\/+$/, '');
  if (!configured) return '';

  // Never route internal /api/* calls to an upstream SMM reseller /api/v2 endpoint
  if (/\/api(\/v\d+)?$/i.test(configured)) {
    return '';
  }

  if (typeof window !== 'undefined') {
    const isCapacitor =
      window.location.protocol === 'capacitor:' ||
      Boolean(
        (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
      );
    if (!isCapacitor) {
      try {
        const parsed = new URL(configured);
        if (parsed.origin === window.location.origin) return '';
        // Always use same-origin backend on preview / local full-stack hosts
        if (
          window.location.hostname.endsWith('.run.app') ||
          window.location.hostname === 'localhost' ||
          window.location.hostname === '127.0.0.1'
        ) {
          return '';
        }
      } catch {
        return '';
      }
    }
  }

  return configured;
}

const API_BASE = resolveApiBase();

let inMemorySessionToken: string | null = null;

export function setSessionToken(token: string | null) {
  inMemorySessionToken = token;
}

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

export interface ApiRequestOptions extends RequestInit {
  skipAuth?: boolean;
}

const RETRY_DELAYS_MS = [400, 1000];

export async function apiRequest<T = unknown>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { skipAuth = false, ...fetchOptions } = options;
  const method = (fetchOptions.method ?? 'GET').toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD';

  const headers = new Headers(fetchOptions.headers);
  if (!skipAuth || !isIdempotent) {
    headers.set('X-Requested-With', 'PROBOOSTPH');
  }

  if (fetchOptions.body && typeof fetchOptions.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Prefer active email/password session token in memory, otherwise Firebase ID token
  if (!skipAuth) {
    if (inMemorySessionToken) {
      headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
    } else {
      try {
        await auth.authStateReady();
        if (auth.currentUser) {
          const idToken = await auth.currentUser.getIdToken();
          headers.set('Authorization', `Bearer ${idToken}`);
        }
      } catch {
        // Unauthenticated request or Firebase unavailable
      }
    }
  }

  let response: Response | null = null;
  let lastError: unknown = null;
  const maxAttempts = isIdempotent ? RETRY_DELAYS_MS.length + 1 : 1;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      response = await fetch(`${API_BASE}${path}`, {
        ...fetchOptions,
        headers,
        credentials: skipAuth ? 'same-origin' : 'include',
      });
      break;
    } catch (err) {
      lastError = err;
      const isNetworkError = err instanceof TypeError;
      if (!isIdempotent || !isNetworkError || attempt >= RETRY_DELAYS_MS.length) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }

  if (!response) {
    throw lastError instanceof Error ? lastError : new Error('Network request failed.');
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  let payload: unknown = null;
  if (isJson) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as Record<string, unknown>)['error'] === 'string'
        ? String((payload as Record<string, unknown>)['error'])
        : `Request failed (${response.status})`;
    throw new Error(message);
  }

  return payload as T;
}

export function formatPHP(value: string | number): string {
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return '₱0.00';
  return `₱${num.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatRate(value: string | number): string {
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return '₱0.00';
  return `₱${num.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`;
}
