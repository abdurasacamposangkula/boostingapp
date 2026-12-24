import { useDeferredValue, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Loader2,
  Search,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { apiRequest, formatPHP, formatRate } from '../lib/api-client.ts';
import { StatusText } from './StatusText.tsx';
import {
  CORE_SOCIAL_PLATFORMS,
  SocialPlatformIcon,
  getShortPlatformLabel,
  normalizePlatformKey,
} from './SocialPlatformIcon.tsx';
import type { OrderItem, ServiceCategory, ServiceItem } from '../types.ts';

interface NewOrderViewProps {
  categories: ServiceCategory[];
  services: ServiceItem[];
  walletBalance: string;
  initialServiceId?: number | null;
  onOrderCreated: (newBalance: string, newTotalSpent: string) => void;
  onGoToWallet: () => void;
}

export function NewOrderView({
  categories,
  services,
  walletBalance,
  initialServiceId,
  onOrderCreated,
  onGoToWallet,
}: NewOrderViewProps) {
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number>(0);
  const [selectedServiceId, setSelectedServiceId] = useState<number>(0);
  const [link, setLink] = useState('');
  const [quantity, setQuantity] = useState('');
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [serviceSearch, setServiceSearch] = useState('');
  const deferredServiceSearch = useDeferredValue(serviceSearch);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const platformCounts = useMemo(() => {
    const counts: Record<string, number> = { all: services.length };
    for (const s of services) {
      const k = normalizePlatformKey(s.platform);
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return counts;
  }, [services]);

  const platformOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ key: string; label: string; count: number }> = [];
    for (const p of CORE_SOCIAL_PLATFORMS) {
      const key = normalizePlatformKey(p);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        label: getShortPlatformLabel(p),
        count: platformCounts[key] ?? 0,
      });
    }
    for (const c of categories) {
      const key = normalizePlatformKey(c.platform);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        label: getShortPlatformLabel(c.platform),
        count: platformCounts[key] ?? 0,
      });
    }
    return list;
  }, [categories, platformCounts]);

  const filteredCategories = useMemo(() => {
    if (selectedPlatform === 'all') return categories;
    return categories.filter((c) => normalizePlatformKey(c.platform) === selectedPlatform);
  }, [categories, selectedPlatform]);

  useEffect(() => {
    if (initialServiceId) {
      const target = services.find((s) => s.id === initialServiceId);
      if (target) {
        setSelectedPlatform(normalizePlatformKey(target.platform));
        setSelectedCategoryId(target.categoryId);
        setSelectedServiceId(target.id);
        setQuantity(String(target.minQty));
        return;
      }
    }
    if (selectedCategoryId === 0 && categories.length > 0) {
      const firstCat = categories[0]!;
      setSelectedCategoryId(firstCat.id);
      const firstSvc = services.find((s) => s.categoryId === firstCat.id);
      if (firstSvc) {
        setSelectedServiceId(firstSvc.id);
        setQuantity(String(firstSvc.minQty));
      }
    }
  }, [categories, services, initialServiceId, selectedCategoryId]);

  function handleSelectPlatform(platformKey: string) {
    setSelectedPlatform(platformKey);
    const matchingCats =
      platformKey === 'all'
        ? categories
        : categories.filter((c) => normalizePlatformKey(c.platform) === platformKey);
    const nextCat = matchingCats[0];
    if (nextCat) {
      setSelectedCategoryId(nextCat.id);
      const firstSvc = services.find((s) => s.categoryId === nextCat.id);
      setSelectedServiceId(firstSvc?.id ?? 0);
      setQuantity(firstSvc ? String(firstSvc.minQty) : '');
    } else {
      setSelectedCategoryId(0);
      setSelectedServiceId(0);
      setQuantity('');
    }
    setServiceSearch('');
  }

  const categoryServices = useMemo(
    () => services.filter((s) => s.categoryId === selectedCategoryId),
    [services, selectedCategoryId],
  );

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId],
  );

  const activeService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) ?? categoryServices[0] ?? null,
    [services, selectedServiceId, categoryServices],
  );

  const visibleServiceOptions = useMemo(() => {
    const q = deferredServiceSearch.trim().toLowerCase();
    const matched = q
      ? categoryServices.filter(
          (s) =>
            String(s.id).includes(q) ||
            s.name.toLowerCase().includes(q) ||
            s.platform.toLowerCase().includes(q),
        )
      : categoryServices;
    const capped = matched.slice(0, 150);
    if (activeService && activeService.categoryId === selectedCategoryId && !capped.some((s) => s.id === activeService.id)) {
      return [activeService, ...capped];
    }
    return capped;
  }, [categoryServices, deferredServiceSearch, activeService, selectedCategoryId]);

  const hasMoreServiceOptions = categoryServices.length > 150 && !deferredServiceSearch.trim();

  const numericQty = Number(quantity) || 0;
  const computedCharge = activeService
    ? (Number(activeService.ratePer1000) * numericQty) / 1000
    : 0;
  const balanceNum = Number(walletBalance) || 0;
  const hasEnoughBalance = computedCharge <= balanceNum;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeService) return;
    setError('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: OrderItem; balance: string; totalSpent: string }>(
        '/api/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            serviceId: activeService.id,
            link: link.trim(),
            quantity: numericQty,
            comments: activeService.serviceType === 'Custom Comments' ? comments : undefined,
          }),
        },
      );
      onOrderCreated(res.balance, res.totalSpent);
      setSuccessMsg(`Order #${res.order.id} placed for ${formatPHP(res.order.charge)}.`);
      setLink('');
      setComments('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
      >
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Place a New Order
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Select a category and service, paste your public target URL, and enter the quantity.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Social Media App Icon Picker */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Choose Social Media App
            </label>
            <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
              {getShortPlatformLabel(selectedPlatform)}
            </span>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {platformOptions.map((p) => {
              const active = selectedPlatform === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handleSelectPlatform(p.key)}
                  className={`ios-press group flex flex-col items-center gap-1.5 rounded-2xl border px-1.5 py-2.5 text-center transition-all ${
                    active
                      ? 'border-blue-500 bg-blue-50/90 dark:bg-blue-500/15 ring-2 ring-blue-500/25 shadow-sm'
                      : 'border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.03] hover:bg-slate-100/80 dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <SocialPlatformIcon
                    platform={p.key}
                    size="md"
                    className={active ? 'scale-105 transition-transform' : 'group-hover:scale-105 transition-transform'}
                  />
                  <span
                    className={`w-full truncate text-[10px] font-semibold leading-tight ${
                      active ? 'text-blue-700 dark:text-blue-300' : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {p.label === 'All Apps' ? 'All' : p.label === 'Twitter / X' ? 'X' : p.label}
                  </span>
                  {p.count > 0 && (
                    <span className="font-mono text-[9px] leading-none text-slate-400 tabular-nums">
                      {p.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            <SocialPlatformIcon platform={activeCategory?.platform ?? selectedPlatform} size="sm" />
            <span>Category</span>
          </label>
          {filteredCategories.length === 0 ? (
            <div className="rounded-lg border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              No {getShortPlatformLabel(selectedPlatform)} categories added yet. Select <strong>All</strong> or import services in Admin Panel.
            </div>
          ) : (
            <select
              value={selectedCategoryId}
              onChange={(e) => {
                const nextCatId = Number(e.target.value);
                setSelectedCategoryId(nextCatId);
                const firstSvc = services.find((s) => s.categoryId === nextCatId);
                if (firstSvc) {
                  setSelectedServiceId(firstSvc.id);
                  setQuantity(String(firstSvc.minQty));
                } else {
                  setSelectedServiceId(0);
                  setQuantity('');
                }
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              {filteredCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Service ({categoryServices.length.toLocaleString()})
            </label>
            {hasMoreServiceOptions && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Showing first 150 — search below to find any ID/name
              </span>
            )}
          </div>
          {categoryServices.length > 25 && (
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                placeholder="Quick filter services in this category..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 py-2 pl-8 pr-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}
          <select
            value={activeService?.id ?? 0}
            onChange={(e) => {
              const svc = services.find((s) => s.id === Number(e.target.value));
              if (svc) {
                setSelectedServiceId(svc.id);
                setQuantity(String(svc.minQty));
              }
            }}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          >
            {visibleServiceOptions.map((svc) => (
              <option key={svc.id} value={svc.id}>
                #{svc.id} — {svc.name} ({formatRate(svc.ratePer1000)} / 1k)
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Target Link
          </label>
          <input
            type="url"
            required
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://instagram.com/yourhandle"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Quantity
            </label>
            {activeService && (
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Min {activeService.minQty.toLocaleString()} · Max {activeService.maxQty.toLocaleString()}
              </span>
            )}
          </div>
          <input
            type="number"
            required
            min={activeService?.minQty ?? 1}
            max={activeService?.maxQty ?? 1000000}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        {activeService?.serviceType === 'Custom Comments' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Custom Comments (one per line)
            </label>
            <textarea
              rows={4}
              value={comments}
              onChange={(e) => {
                setComments(e.target.value);
                const count = e.target.value.split(/\r?\n/).filter((l) => l.trim()).length;
                if (count > 0) setQuantity(String(count));
              }}
              placeholder="Great post!\nLove this product!"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
        )}

        {/* Charge summary */}
        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between border border-slate-200 dark:border-slate-700/80">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Estimated Charge</p>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatPHP(computedCharge)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500 dark:text-slate-400">Available Wallet</p>
            <p className={`font-mono text-sm font-semibold tabular-nums ${hasEnoughBalance ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
              {formatPHP(walletBalance)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={submitting || !activeService || !hasEnoughBalance}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Submit Order</span>
          </button>
          {!hasEnoughBalance && (
            <button
              type="button"
              onClick={onGoToWallet}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Add funds to complete this order
            </button>
          )}
        </div>
      </form>

      {/* Service Details Panel */}
      <div className="lg:col-span-5 space-y-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Service Specifications
          </h3>
          {activeService ? (
            <div className="mt-4 space-y-4">
              <div className="flex items-start gap-3">
                <SocialPlatformIcon platform={activeService.platform} size="lg" />
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    #{activeService.id} · {activeService.platform}
                  </p>
                  <p className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white">
                    {activeService.name}
                  </p>
                </div>
              </div>
              <div>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {activeService.description}
                </p>
              </div>
              <dl className="grid grid-cols-2 gap-4 border-t border-slate-200 dark:border-slate-800 pt-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Rate per 1,000</dt>
                  <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatRate(activeService.ratePer1000)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Average Time</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {activeService.avgTime}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Refill Coverage</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {activeService.refillAvailable ? 'Included' : 'Not included'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Cancel Button</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {activeService.cancelAvailable ? 'Supported' : 'Not supported'}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">Select a service to view its specifications.</p>
          )}
        </div>
      </div>
    </div>
  );
}

interface MassOrderViewProps {
  services: ServiceItem[];
  onCompleted: (newBalance: string, newTotalSpent: string) => void;
}

export function MassOrderView({ services, onCompleted }: MassOrderViewProps) {
  const [lines, setLines] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    succeeded: Array<{ line: number; orderId: number; charge: string }>;
    failed: Array<{ line: number; error: string }>;
  } | null>(null);

  const preview = useMemo(() => {
    const raw = lines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let estimated = 0;
    let validCount = 0;
    for (const row of raw) {
      const parts = row.split('|').map((p) => p.trim());
      if (parts.length !== 3) continue;
      const svc = services.find((s) => s.id === Number(parts[0]));
      const qty = Number(parts[2]);
      if (svc && Number.isInteger(qty) && qty >= svc.minQty && qty <= svc.maxQty) {
        validCount += 1;
        estimated += (Number(svc.ratePer1000) * qty) / 1000;
      }
    }
    return { totalLines: raw.length, validCount, estimated };
  }, [lines, services]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setResult(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        succeeded: Array<{ line: number; orderId: number; charge: string }>;
        failed: Array<{ line: number; error: string }>;
        balance: string;
        totalSpent: string;
      }>('/api/orders/mass', {
        method: 'POST',
        body: JSON.stringify({ lines }),
      });
      setResult({ succeeded: res.succeeded, failed: res.failed });
      onCompleted(res.balance, res.totalSpent);
      if (res.failed.length === 0) setLines('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit mass order batch.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          Mass Order Submission
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Enter up to 50 orders per batch using one order per line in the format:{' '}
          <code className="font-mono text-slate-800 dark:text-slate-200">
            service_id | link | quantity
          </code>
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <textarea
          rows={9}
          required
          value={lines}
          onChange={(e) => setLines(e.target.value)}
          placeholder={`1 | https://instagram.com/brandone | 500\n7 | https://tiktok.com/@creator | 1000`}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs leading-6 text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
        />

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 pt-4 text-xs text-slate-600 dark:text-slate-400">
          <div className="font-mono tabular-nums">
            {preview.validCount} of {preview.totalLines} valid · Est. {formatPHP(preview.estimated)}
          </div>
          <button
            type="submit"
            disabled={submitting || preview.totalLines === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Submit Batch</span>
          </button>
        </div>
      </form>

      {result && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
          <p className="font-semibold text-emerald-700 dark:text-emerald-400">
            {result.succeeded.length} order(s) placed successfully
          </p>
          {result.failed.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
              <p className="font-semibold text-rose-700 dark:text-rose-400">
                {result.failed.length} line(s) failed:
              </p>
              {result.failed.map((f) => (
                <p key={f.line} className="text-slate-600 dark:text-slate-400">
                  Line {f.line}: {f.error}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface OrdersViewProps {
  orders: OrderItem[];
  loading: boolean;
  onRefresh: () => void;
}

const ORDER_STATUSES = ['All', 'Pending', 'Processing', 'In Progress', 'Completed', 'Partial', 'Canceled'];

export function OrdersView({ orders, loading, onRefresh }: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [refillingId, setRefillingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const matchesStatus = statusFilter === 'All' || o.status === statusFilter;
      const matchesSearch =
        !q ||
        String(o.id).includes(q) ||
        o.serviceName.toLowerCase().includes(q) ||
        o.link.toLowerCase().includes(q) ||
        o.platform.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [orders, statusFilter, search]);

  async function requestRefill(orderId: number) {
    setRefillingId(orderId);
    setFeedback('');
    try {
      await apiRequest(`/api/orders/${orderId}/refill`, { method: 'POST' });
      setFeedback(`Refill requested for order #${orderId}.`);
      onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to request refill.');
    } finally {
      setRefillingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {ORDER_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 md:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, link, service..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh orders"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-950/30 px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-300">
          {feedback}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4">ID</th>
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Link & Service</th>
              <th className="py-3 px-4 text-right">Start</th>
              <th className="py-3 px-4 text-right">Qty</th>
              <th className="py-3 px-4 text-right">Remains</th>
              <th className="py-3 px-4 text-right">Charge</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  {loading ? 'Loading orders...' : 'No orders match the current filter.'}
                </td>
              </tr>
            ) : (
              filtered.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500">
                    #{o.id}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                    {new Date(o.createdAt).toLocaleDateString('en-PH', {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </td>
                  <td className="py-3 px-4 max-w-[260px]">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {o.serviceName}
                    </div>
                    <a
                      href={o.link}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline truncate max-w-full"
                    >
                      <span className="truncate">{o.link}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                    {o.startCount.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                    {o.quantity.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                    {o.remains.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                    {formatPHP(o.charge)}
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={o.status} />
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {o.refillRequested ? (
                      <span className="text-xs text-slate-400">Refill sent</span>
                    ) : o.status === 'Completed' || o.status === 'Partial' ? (
                      <button
                        type="button"
                        disabled={refillingId === o.id}
                        onClick={() => requestRefill(o.id)}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                      >
                        Refill
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface ServicesViewProps {
  categories: ServiceCategory[];
  services: ServiceItem[];
  onSelectService: (serviceId: number) => void;
}

const SERVICES_PAGE_SIZE = 50;

export function ServicesView({ categories, services, onSelectService }: ServicesViewProps) {
  const [platform, setPlatform] = useState('All');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [page, setPage] = useState(1);

  const platforms = useMemo(
    () => ['All', ...Array.from(new Set(categories.map((c) => c.platform)))],
    [categories],
  );

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return services.filter((s) => {
      const okPlat = platform === 'All' || s.platform === platform;
      const okQ =
        !q ||
        String(s.id).includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q);
      return okPlat && okQ;
    });
  }, [services, platform, deferredQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / SERVICES_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * SERVICES_PAGE_SIZE;
  const pageItems = useMemo(
    () => filtered.slice(startIdx, startIdx + SERVICES_PAGE_SIZE),
    [filtered, startIdx],
  );

  useEffect(() => {
    setPage(1);
  }, [platform, deferredQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar">
          {platforms.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatform(p)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                platform === p
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search service ID or name..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4">ID</th>
              <th className="py-3 px-4">Service</th>
              <th className="py-3 px-4">Platform</th>
              <th className="py-3 px-4 text-right">Rate / 1,000</th>
              <th className="py-3 px-4 text-right">Min / Max</th>
              <th className="py-3 px-4 text-right">Avg Time</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {pageItems.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  No services match your search.
                </td>
              </tr>
            ) : (
              pageItems.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500">
                    {s.id}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{s.name}</div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 max-w-xl">
                      {s.description}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {s.platform}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                    {formatRate(s.ratePer1000)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {s.minQty.toLocaleString()} / {s.maxQty.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {s.avgTime}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectService(s.id)}
                      className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                    >
                      Order
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {filtered.length > SERVICES_PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              Showing {(startIdx + 1).toLocaleString()}–{Math.min(startIdx + SERVICES_PAGE_SIZE, filtered.length).toLocaleString()} of {filtered.length.toLocaleString()} services
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
