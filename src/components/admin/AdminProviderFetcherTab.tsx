import { useMemo, useState, type FormEvent } from 'react';
import {
  CloudDownload,
  Loader2,
  Trash2,
  Wallet,
  Search,
  Pencil,
  CheckSquare,
  Square,
  Plus,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react';
import { apiRequest, formatRate } from '../../lib/api-client.ts';
import type { FetchedProviderService, ProviderConfigItem } from '../../types.ts';

interface AdminProviderFetcherTabProps {
  providers: ProviderConfigItem[];
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminProviderFetcherTab({
  providers,
  onRefresh,
  onNotify,
}: AdminProviderFetcherTabProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingKeyHint, setEditingKeyHint] = useState<string | null>(null);
  const [apiUrl, setApiUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [markupPercent, setMarkupPercent] = useState('30');
  const [currency, setCurrency] = useState<'PHP' | 'USD' | 'EUR'>('PHP');
  const [exchangeRate, setExchangeRate] = useState('58');
  const [saving, setSaving] = useState(false);

  // Live fetcher state
  const [oneTimeApiKey, setOneTimeApiKey] = useState('');
  const [showOneTimeKey, setShowOneTimeKey] = useState(false);
  const [checkingBalanceId, setCheckingBalanceId] = useState<number | null>(null);
  const [providerBalanceMap, setProviderBalanceMap] = useState<Record<number, string>>({});
  const [fetchingId, setFetchingId] = useState<number | null>(null);

  const [fetchedMeta, setFetchedMeta] = useState<{
    providerId: number;
    providerName: string;
    currency: string;
    categories: string[];
  } | null>(null);
  const [fetchedServices, setFetchedServices] = useState<FetchedProviderService[]>([]);
  const [customPrices, setCustomPrices] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filterCategory, setFilterCategory] = useState('All');
  const [filterSearch, setFilterSearch] = useState('');
  const [updateExisting, setUpdateExisting] = useState(true);
  const [importing, setImporting] = useState(false);

  function resetForm() {
    setEditingId(null);
    setEditingKeyHint(null);
    setApiUrl('');
    setApiKey('');
    setShowApiKey(false);
    setMarkupPercent('30');
    setCurrency('PHP');
    setExchangeRate('58');
  }

  function startEdit(p: ProviderConfigItem) {
    setEditingId(p.id);
    setEditingKeyHint(p.hasApiKey ? (p.apiKeyHint || 'saved') : null);
    setApiUrl(p.apiUrl);
    setApiKey('');
    setShowApiKey(false);
    const curr: 'PHP' | 'USD' | 'EUR' =
      p.currency === 'USD' || p.currency === 'EUR' ? p.currency : 'PHP';
    setCurrency(curr);
    setExchangeRate(String(Number(p.exchangeRate) || (curr === 'EUR' ? 63 : 58)));
    setMarkupPercent(String(Number(p.markupPercent)));
  }

  function handleCurrencyChange(next: 'PHP' | 'USD' | 'EUR') {
    setCurrency(next);
    if (next === 'USD' && Number(exchangeRate) <= 1) setExchangeRate('58');
    if (next === 'EUR' && Number(exchangeRate) <= 1) setExchangeRate('63');
  }

  async function saveProvider(e: FormEvent) {
    e.preventDefault();
    const rawUrl = apiUrl.trim();
    const cleanedUrl =
      rawUrl && !/^[a-z][a-z0-9+.-]*:/i.test(rawUrl) ? `https://${rawUrl}` : rawUrl;
    const cleanedKey = apiKey.trim();

    if (!cleanedUrl) {
      onNotify('Enter the Provider URL.', true);
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        apiUrl: cleanedUrl,
        currency,
        exchangeRate: currency === 'PHP' ? 1 : Number(exchangeRate) || (currency === 'EUR' ? 63 : 58),
        markupPercent: Number(markupPercent) || 0,
      };
      if (cleanedKey) {
        payload['apiKey'] = cleanedKey;
      }

      if (editingId) {
        await apiRequest(`/api/admin/providers/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onNotify('Provider updated.');
      } else {
        await apiRequest('/api/admin/providers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('Provider saved securely.');
      }
      resetForm();
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save provider.', true);
    } finally {
      setSaving(false);
    }
  }

  async function deleteProvider(id: number) {
    try {
      await apiRequest(`/api/admin/providers/${id}`, { method: 'DELETE' });
      onNotify('Provider deleted.');
      if (fetchedMeta?.providerId === id) {
        setFetchedMeta(null);
        setFetchedServices([]);
      }
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete provider.', true);
    }
  }

  async function checkBalance(p: ProviderConfigItem) {
    setCheckingBalanceId(p.id);
    try {
      const res = await apiRequest<{ balance: { balance?: string; currency?: string } }>(
        `/api/admin/providers/${p.id}/balance`,
        {
          method: 'POST',
          body: JSON.stringify({
            apiKey: oneTimeApiKey.trim() || undefined,
          }),
        },
      );
      const balText = `${res.balance?.balance ?? '—'} ${res.balance?.currency ?? p.currency}`;
      setProviderBalanceMap((prev) => ({ ...prev, [p.id]: balText }));
      onNotify(`${p.name} balance: ${balText}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to fetch provider balance.', true);
    } finally {
      setCheckingBalanceId(null);
    }
  }

  async function fetchServicesFromProvider(p: ProviderConfigItem) {
    setFetchingId(p.id);
    try {
      const res = await apiRequest<{
        providerName: string;
        currency: string;
        categories: string[];
        services: FetchedProviderService[];
      }>(`/api/admin/providers/${p.id}/fetch-services`, {
        method: 'POST',
        body: JSON.stringify({
          apiKey: oneTimeApiKey.trim() || undefined,
        }),
      });
      setFetchedMeta({
        providerId: p.id,
        providerName: res.providerName,
        currency: res.currency,
        categories: res.categories,
      });
      setFetchedServices(res.services);
      const priceDefaults: Record<string, string> = {};
      for (const s of res.services) {
        priceDefaults[String(s.service)] = String(s.suggestedPhpRate);
      }
      setCustomPrices(priceDefaults);
      setSelectedIds(new Set());
      setFilterCategory('All');
      setFilterSearch('');
      onNotify(
        `Fetched ${res.services.length} services across ${res.categories.length} categories from ${res.providerName}.`,
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to fetch services from provider.', true);
    } finally {
      setFetchingId(null);
    }
  }

  const visibleFetched = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    return fetchedServices.filter((s) => {
      const okCat = filterCategory === 'All' || s.category === filterCategory;
      const okQ =
        !q ||
        String(s.service).includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q);
      return okCat && okQ;
    });
  }, [fetchedServices, filterCategory, filterSearch]);

  function toggleRow(svcId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(svcId)) next.delete(svcId);
      else next.add(svcId);
      return next;
    });
  }

  function selectAllVisible(onlyNew = false) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const s of visibleFetched) {
        if (onlyNew && s.alreadyImported) continue;
        next.add(String(s.service));
      }
      return next;
    });
  }

  async function importSelected() {
    if (!fetchedMeta || selectedIds.size === 0) return;
    setImporting(true);
    try {
      const items = fetchedServices
        .filter((s) => selectedIds.has(String(s.service)))
        .map((s) => {
          const override = Number(customPrices[String(s.service)]);
          const safeType: 'Default' | 'Custom Comments' | 'Package' =
            s.type === 'Custom Comments' || s.type === 'Package' ? s.type : 'Default';
          const safeName = s.name.trim() || `Service #${s.service}`;
          const safeCategory = s.category.trim() || 'General';
          return {
            service: String(s.service).trim(),
            name: safeName.slice(0, 200),
            category: safeCategory.slice(0, 120),
            type: safeType,
            phpRate:
              Number.isFinite(override) && override > 0
                ? override
                : Math.max(0.01, s.suggestedPhpRate || 0.01),
            min: Math.max(1, Math.floor(s.min || 1)),
            max: Math.max(1, Math.floor(s.max || 10000)),
            refill: s.refill,
            cancel: s.cancel,
          };
        });

      const CHUNK_SIZE = 250;
      let totalCreatedCategories = 0;
      let totalImportedServices = 0;
      let totalUpdatedServices = 0;

      for (let i = 0; i < items.length; i += CHUNK_SIZE) {
        const batch = items.slice(i, i + CHUNK_SIZE);
        const res = await apiRequest<{
          createdCategories: number;
          importedServices: number;
          updatedServices: number;
        }>(`/api/admin/providers/${fetchedMeta.providerId}/import-services`, {
          method: 'POST',
          body: JSON.stringify({ updateExisting, items: batch }),
        });
        totalCreatedCategories += res.createdCategories;
        totalImportedServices += res.importedServices;
        totalUpdatedServices += res.updatedServices;
      }

      onNotify(
        `Imported ${totalImportedServices} new service(s), updated ${totalUpdatedServices}, created ${totalCreatedCategories} new categories.`,
      );
      setSelectedIds(new Set());
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Import failed.', true);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Simple Add / Edit Provider Form */}
      <form
        onSubmit={saveProvider}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Plus className="h-4 w-4 text-blue-600" />
            <span>{editingId ? 'Edit Provider' : 'Add Provider (API v2)'}</span>
          </div>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs text-slate-500 hover:underline">
              Cancel edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-slate-500 mb-1">Provider URL</label>
            <input
              type="text"
              inputMode="url"
              required
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="https://provider-domain.com/api/v2"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-500 mb-1">
              Provider API Key <span className="text-slate-400">(optional)</span>
            </label>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="new-password"
                placeholder={
                  editingId && editingKeyHint
                    ? `Saved (${editingKeyHint}) — leave blank to keep`
                    : 'Optional — or paste in One-time box below'
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-500 mb-1">Markup %</label>
              <input
                type="number"
                step="0.5"
                min={0}
                required
                value={markupPercent}
                onChange={(e) => setMarkupPercent(e.target.value)}
                placeholder="30"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value as 'PHP' | 'USD' | 'EUR')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2"
              >
                <option value="PHP">PHP</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>
          </div>

          <div className="flex items-end gap-2">
            {currency !== 'PHP' && (
              <div className="flex-1">
                <label className="block text-slate-500 mb-1">1 {currency} → PHP</label>
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  required
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={saving}
              className={`rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap disabled:opacity-60 ${
                currency === 'PHP' ? 'w-full sm:w-auto' : ''
              }`}
            >
              {saving ? 'Saving...' : editingId ? 'Update Provider' : 'Save Provider'}
            </button>
          </div>
        </div>
      </form>

      {/* Saved Providers List */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            Connected Providers ({providers.length})
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">One-time API key (paste here to fetch now, not saved):</span>
            <div className="relative">
              <input
                type={showOneTimeKey ? 'text' : 'password'}
                value={oneTimeApiKey}
                onChange={(e) => setOneTimeApiKey(e.target.value)}
                autoComplete="off"
                placeholder="Paste provider API key"
                className="w-56 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-2.5 pr-8 py-1.5 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => setShowOneTimeKey((v) => !v)}
                aria-label={showOneTimeKey ? 'Hide one-time API key' : 'Show one-time API key'}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showOneTimeKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>

        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">Provider</th>
              <th className="py-3 px-4">URL & API Key</th>
              <th className="py-3 px-4 text-right">Currency / %</th>
              <th className="py-3 px-4 text-right">Balance</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {providers.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-500">
                  Add a provider above to check balance and fetch live services.
                </td>
              </tr>
            ) : (
              providers.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.lastSyncedAt
                        ? `Last synced ${new Date(p.lastSyncedAt).toLocaleDateString('en-PH')}`
                        : 'Never synced'}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px]">
                    <div className="truncate max-w-[260px]">{p.apiUrl}</div>
                    <div className="mt-0.5 inline-flex items-center gap-1 text-slate-500">
                      <KeyRound className="h-3 w-3" />
                      {p.hasApiKey ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Key saved {p.apiKeyHint ? `(${p.apiKeyHint})` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          Use One-time key box (or Edit)
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {p.currency === 'PHP'
                      ? `PHP · +${Number(p.markupPercent)}%`
                      : `${p.currency} ×${Number(p.exchangeRate).toFixed(2)} · +${Number(p.markupPercent)}%`}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {providerBalanceMap[p.id] ?? '—'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void checkBalance(p)}
                        disabled={checkingBalanceId === p.id}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {checkingBalanceId === p.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Wallet className="h-3.5 w-3.5" />
                        )}
                        <span>Balance</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void fetchServicesFromProvider(p)}
                        disabled={fetchingId === p.id}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 font-semibold text-white hover:bg-blue-700"
                      >
                        {fetchingId === p.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CloudDownload className="h-3.5 w-3.5" />
                        )}
                        <span>Fetch Services</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(p)}
                        aria-label={`Edit ${p.name}`}
                        className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteProvider(p.id)}
                        aria-label={`Delete ${p.name}`}
                        className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Interactive Provider Services & Category Import Browser */}
      {fetchedMeta && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {fetchedMeta.providerName} — Live Services Browser
              </h3>
              <p className="text-xs text-slate-500">
                {fetchedServices.length} services · {fetchedMeta.categories.length} categories ·{' '}
                {selectedIds.size} selected for import
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="inline-flex items-center gap-1.5 mr-2">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                />
                <span>Update existing prices</span>
              </label>
              <button
                type="button"
                onClick={() => selectAllVisible(true)}
                className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium"
              >
                Select New
              </button>
              <button
                type="button"
                onClick={() => selectAllVisible(false)}
                className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium"
              >
                Select All Shown
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={importing || selectedIds.size === 0}
                onClick={() => void importSelected()}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Import Selected ({selectedIds.size})</span>
              </button>
            </div>
          </div>

          <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-wrap items-center gap-2">
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs max-w-xs"
            >
              <option value="All">All Fetched Categories ({fetchedMeta.categories.length})</option>
              {fetchedMeta.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
                placeholder="Filter fetched services by ID or keyword..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 w-10"></th>
                  <th className="py-2.5 px-3">ID</th>
                  <th className="py-2.5 px-3">Category & Service Name</th>
                  <th className="py-2.5 px-3 text-right">Provider Rate</th>
                  <th className="py-2.5 px-3 text-right">Your PHP Price / 1k</th>
                  <th className="py-2.5 px-3 text-right">Min / Max</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {visibleFetched.slice(0, 200).map((s) => {
                  const idKey = String(s.service);
                  const checked = selectedIds.has(idKey);
                  return (
                    <tr
                      key={idKey}
                      className={checked ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''}
                    >
                      <td className="py-2.5 px-3">
                        <button type="button" onClick={() => toggleRow(idKey)}>
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-blue-600" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-400" />
                          )}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">{s.service}</td>
                      <td className="py-2.5 px-3">
                        <div className="text-[11px] text-slate-500">
                          {s.category}
                          {s.alreadyImported ? ' · Already imported' : ''}
                        </div>
                        <div className="font-medium text-slate-900 dark:text-white">{s.name}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {s.rate} {fetchedMeta.currency}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <input
                          type="number"
                          step="0.01"
                          value={customPrices[idKey] ?? String(s.suggestedPhpRate)}
                          onChange={(e) =>
                            setCustomPrices((prev) => ({ ...prev, [idKey]: e.target.value }))
                          }
                          aria-label={`Selling price for ${s.name}`}
                          className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right font-mono text-xs"
                        />
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          est {formatRate(s.suggestedPhpRate)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {s.min.toLocaleString()} / {s.max.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visibleFetched.length > 200 && (
            <div className="px-4 py-2 text-xs text-slate-500 border-t border-slate-200 dark:border-slate-800">
              Showing first 200 of {visibleFetched.length} matching services. Filter by category to narrow results.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
