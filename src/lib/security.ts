import crypto from 'node:crypto';

const SCRYPT_KEY_LEN = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEY_LEN, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expected = Buffer.from(expectedHex, 'hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expected.length, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });

  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateSessionToken(): { token: string; tokenHash: string } {
  const raw = crypto.randomBytes(32).toString('hex');
  const token = `pb_sess_${raw}`;
  return { token, tokenHash: sha256Hex(token) };
}

export function generatePasswordResetToken(): { token: string; tokenHash: string } {
  const raw = crypto.randomBytes(32).toString('hex');
  const token = `pb_rst_${raw}`;
  return { token, tokenHash: sha256Hex(token) };
}

export function generateApiKey(): { apiKey: string; apiKeyHash: string; apiKeyPrefix: string } {
  const raw = crypto.randomBytes(24).toString('hex');
  const apiKey = `pb_live_${raw}`;
  return {
    apiKey,
    apiKeyHash: sha256Hex(apiKey),
    apiKeyPrefix: `${apiKey.slice(0, 12)}...${apiKey.slice(-4)}`,
  };
}

export function isSafeHttpUrl(input: string): boolean {
  try {
    const parsed = new URL(input.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isAllowedExternalProviderUrl(input: string): boolean {
  try {
    const parsed = new URL(input.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    const octets = host.match(/^172\.(\d+)\./);
    if (octets) {
      const second = Number(octets[1]);
      if (second >= 16 && second <= 31) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

export function isSameOriginRequest(req: { headers: Record<string, string | string[] | undefined> }): boolean {
  const origin = req.headers['origin'];
  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith === 'PROBOOSTPH') {
    return true;
  }
  if (typeof origin !== 'string') return true;
  const host = (req.headers['x-forwarded-host'] ?? req.headers['host']) as string | undefined;
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}
