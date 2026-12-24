import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { providerConfigs } from '../db/schema.ts';
import { decryptProviderSecret, isAllowedExternalProviderUrl } from './security.ts';

export type ProviderRow = typeof providerConfigs.$inferSelect;

export type ForwardOrderResult =
  | { mode: 'local' }
  | { mode: 'forwarded'; providerName: string; providerOrderId: string }
  | { mode: 'rejected'; providerName: string; error: string }
  | { mode: 'timeout'; providerName: string; error: string };

export function resolveProviderApiKey(
  provider: ProviderRow,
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

export async function findActiveProviderByName(providerName?: string | null): Promise<ProviderRow | null> {
  const target = (providerName ?? '').trim().toLowerCase();
  if (!target || target === 'direct') return null;

  const rows = await db
    .select()
    .from(providerConfigs)
    .where(eq(providerConfigs.isActive, true));

  const exact = rows.find((r) => r.name.trim().toLowerCase() === target);
  if (exact) return exact;

  // Fallback match against hostname label if provider name was renamed
  return (
    rows.find((r) => {
      try {
        const host = new URL(r.apiUrl).hostname.replace(/^www\./i, '').toLowerCase();
        const label = host.split('.')[0] ?? '';
        return label === target || host === target;
      } catch {
        return false;
      }
    }) ?? null
  );
}

function getHostLabel(apiUrl: string): string {
  try {
    return new URL(apiUrl).hostname.replace(/^www\./i, '');
  } catch {
    return apiUrl;
  }
}

export async function callUpstreamSmmApi(
  apiUrl: string,
  apiKey: string,
  params: Record<string, string>,
  timeoutMs = 15000,
): Promise<unknown> {
  if (!isAllowedExternalProviderUrl(apiUrl)) {
    throw new Error('Provider URL must be a valid public https:// endpoint.');
  }

  const formBody = new URLSearchParams({ key: apiKey, ...params });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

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
      const host = getHostLabel(apiUrl);
      throw new Error(`${host} returned HTTP ${response.status}.`);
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
      const host = getHostLabel(apiUrl);
      if (/invalid\s*api\s*key/i.test(providerError)) {
        throw new Error(
          `${host} rejected the API key ("Invalid API Key"). Re-save the active API key in Admin Panel → API Providers → Edit.`,
        );
      }
      throw new Error(`${host}: ${providerError}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function submitOrderToProvider(input: {
  providerName?: string | null;
  providerServiceId?: string | null;
  serviceType?: string | null;
  link: string;
  quantity: number;
  comments?: string | null;
}): Promise<ForwardOrderResult> {
  const remoteServiceId = (input.providerServiceId ?? '').trim();
  const providerName = (input.providerName ?? '').trim();
  if (!remoteServiceId || !providerName || providerName.toLowerCase() === 'direct') {
    return { mode: 'local' };
  }

  const provider = await findActiveProviderByName(providerName);
  if (!provider) {
    return {
      mode: 'rejected',
      providerName,
      error: `No active API provider found matching "${providerName}". Check Admin Panel → API Providers.`,
    };
  }

  const { key, decryptFailed } = resolveProviderApiKey(provider);
  if (!key) {
    return {
      mode: 'rejected',
      providerName: provider.name,
      error: decryptFailed
        ? `Saved API key for ${provider.name} could not be read on this server. Open Admin Panel → API Providers → Edit, re-paste the active API key, and click Update Provider.`
        : `No API key saved for ${provider.name}. Open Admin Panel → API Providers → Edit, paste your active API key, and click Update Provider.`,
    };
  }

  const params: Record<string, string> = {
    action: 'add',
    service: remoteServiceId,
    link: input.link,
    quantity: String(input.quantity),
  };
  if (input.serviceType === 'Custom Comments' && input.comments?.trim()) {
    params['comments'] = input.comments.trim();
  }

  try {
    const data = await callUpstreamSmmApi(provider.apiUrl, key, params);
    const orderVal =
      data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, unknown>)['order']
        : undefined;

    if (orderVal === undefined || orderVal === null || String(orderVal).trim() === '') {
      return {
        mode: 'rejected',
        providerName: provider.name,
        error: `${getHostLabel(provider.apiUrl)} did not return an order ID.`,
      };
    }

    return {
      mode: 'forwarded',
      providerName: provider.name,
      providerOrderId: String(orderVal).trim(),
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        mode: 'timeout',
        providerName: provider.name,
        error: `${getHostLabel(provider.apiUrl)} timed out after 15s. Verify in provider panel before refunding or resending to avoid duplicates.`,
      };
    }
    return {
      mode: 'rejected',
      providerName: provider.name,
      error: err instanceof Error ? err.message : `Failed to submit order to ${provider.name}.`,
    };
  }
}

export function normalizeUpstreamStatus(raw?: unknown): string {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'completed' || s === 'complete') return 'Completed';
  if (s === 'in progress' || s === 'inprogress' || s === 'in_progress') return 'In Progress';
  if (s === 'processing') return 'Processing';
  if (s === 'partial') return 'Partial';
  if (s === 'canceled' || s === 'cancelled' || s === 'refunded' || s === 'fail' || s === 'failed') {
    return 'Canceled';
  }
  return 'Pending';
}

export async function fetchOrderStatusFromProvider(
  provider: ProviderRow,
  providerOrderId: string,
): Promise<{ status: string; startCount: number | null; remains: number | null }> {
  const { key, decryptFailed } = resolveProviderApiKey(provider);
  if (!key) {
    throw new Error(
      decryptFailed
        ? `Saved API key for ${provider.name} could not be read. Re-save it in Admin Panel → API Providers → Edit.`
        : `No API key saved for ${provider.name}.`,
    );
  }
  const data = await callUpstreamSmmApi(provider.apiUrl, key, {
    action: 'status',
    order: providerOrderId,
  });
  const obj = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const startRaw = Number(obj['start_count']);
  const remainsRaw = Number(obj['remains']);
  return {
    status: normalizeUpstreamStatus(obj['status']),
    startCount: Number.isFinite(startRaw) && startRaw >= 0 ? Math.floor(startRaw) : null,
    remains: Number.isFinite(remainsRaw) && remainsRaw >= 0 ? Math.floor(remainsRaw) : null,
  };
}

export async function requestRefillFromProvider(
  providerName: string | null | undefined,
  providerOrderId: string | null | undefined,
): Promise<{ ok: boolean; refillId?: string; error?: string }> {
  const remoteOrderId = (providerOrderId ?? '').trim();
  if (!remoteOrderId) return { ok: false };
  const provider = await findActiveProviderByName(providerName);
  if (!provider) return { ok: false, error: 'Provider not found.' };
  const { key } = resolveProviderApiKey(provider);
  if (!key) return { ok: false, error: 'Provider API key missing.' };
  try {
    const data = await callUpstreamSmmApi(provider.apiUrl, key, {
      action: 'refill',
      order: remoteOrderId,
    });
    const refill =
      data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, unknown>)['refill']
        : undefined;
    return { ok: true, refillId: refill !== undefined ? String(refill) : undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Upstream refill failed.' };
  }
}
