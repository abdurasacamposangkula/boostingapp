import { useDeferredValue, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Copy,
  Check,
  X,
  Search,
  Percent,
  ArrowUp,
  ArrowDown,
  Loader2,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Square,
  Download,
  Tag,
  RotateCcw,
} from 'lucide-react';
import { apiRequest, formatRate } from '../../lib/api-client.ts';
import { downloadCsv } from '../../lib/csv-export.ts';
import { StatusText } from '../StatusText.tsx';
import type { ServiceCategory, ServiceItem } from '../../types.ts';

interface AdminServicesTabProps {
  categories: ServiceCategory[];
  services: ServiceItem[];
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface ServiceDraft {
  id?: number;
  categoryId: number;
  name: string;
  platform: string;
  description: string;
  ratePer1000: string;
  minQty: string;
  maxQty: string;
  avgTime: string;
  serviceType: 'Default' | 'Custom Comments' | 'Package';
  refillAvailable: boolean;
  cancelAvailable: boolean;
  providerName: string;
  providerServiceId: string;
  isActive: boolean;
}

export function AdminServicesTab({
  categories,
  services,
  onRefresh,
  onNotify,
}: AdminServicesTabProps) {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [catFilter, setCatFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [inlinePriceId, setInlinePriceId] = useState<number | null>(null);
  const [inlinePriceVal, setInlinePriceVal] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  // Full Create / Edit modal
  const [draft, setDraft] = useState<ServiceDraft | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  // Bulk Price Adjuster
  const [showBulk, setShowBulk] = useState(false);
  const [bulkScope, setBulkScope] = useState<'all' | 'platform' | 'category' | 'provider'>('all');
  const [bulkTarget, setBulkTarget] = useState('');
  const [bulkMode, setBulkMode] = useState<'percent' | 'fixed'>('percent');
  const [bulkAmount, setBulkAmount] = useState('10');
  const [runningBulk, setRunningBulk] = useState(false);

  // Multi-select Bulk Actions
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [moveCategoryId, setMoveCategoryId] = useState<string>(String(categories[0]?.id ?? ''));
  const [runningBulkAction, setRunningBulkAction] = useState(false);

  // Reversible All-Services Flash Sale (e.g. ₱1.00 for 100 min / 100 max)
  const [salePricePhp, setSalePricePhp] = useState('1');
  const [saleMinQty, setSaleMinQty] = useState('100');
  const [saleMaxQty, setSaleMaxQty] = useState('100');
  const [runningSale, setRunningSale] = useState(false);

  const saleActiveCount = useMemo(
    () => services.filter((s) => s.saleOriginalRate != null).length,
    [services],
  );

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const platforms = useMemo(
    () => Array.from(new Set(services.map((s) => s.platform))).sort(),
    [services],
  );
  const providerNames = useMemo(
    () => Array.from(new Set(services.map((s) => s.providerName))).sort(),
    [services],
  );

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return services.filter((s) => {
      const okCat = catFilter === 'All' || s.categoryId === Number(catFilter);
      const okStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && s.isActive) ||
        (statusFilter === 'disabled' && !s.isActive);
      const okQ =
        !q ||
        String(s.id).includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.platform.toLowerCase().includes(q) ||
        s.providerName.toLowerCase().includes(q);
      return okCat && okStatus && okQ;
    });
  }, [services, deferredSearch, catFilter, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [deferredSearch, catFilter, statusFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageItems = useMemo(
    () => filtered.slice(startIdx, startIdx + pageSize),
    [filtered, startIdx, pageSize],
  );

  function openNewService() {
    const firstCat = categories[0];
    setDraft({
      categoryId: firstCat?.id ?? 1,
      name: '',
      platform: firstCat?.platform ?? 'Instagram',
      description: '',
      ratePer1000: '50.00',
      minQty: '50',
      maxQty: '50000',
      avgTime: '1 hour',
      serviceType: 'Default',
      refillAvailable: true,
      cancelAvailable: true,
      providerName: 'Direct',
      providerServiceId: '',
      isActive: true,
    });
  }

  function openEditService(svc: ServiceItem) {
    setDraft({
      id: svc.id,
      categoryId: svc.categoryId,
      name: svc.name,
      platform: svc.platform,
      description: svc.description,
      ratePer1000: String(Number(svc.ratePer1000)),
      minQty: String(svc.minQty),
      maxQty: String(svc.maxQty),
      avgTime: svc.avgTime,
      serviceType:
        svc.serviceType === 'Custom Comments' || svc.serviceType === 'Package'
          ? svc.serviceType
          : 'Default',
      refillAvailable: svc.refillAvailable,
      cancelAvailable: svc.cancelAvailable,
      providerName: svc.providerName,
      providerServiceId: '',
      isActive: svc.isActive,
    });
  }

  async function saveDraft(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setSavingDraft(true);
    try {
      const payload = {
        categoryId: Number(draft.categoryId),
        name: draft.name.trim(),
        platform: draft.platform.trim(),
        description: draft.description.trim(),
        ratePer1000: Number(draft.ratePer1000),
        minQty: Number(draft.minQty),
        maxQty: Number(draft.maxQty),
        avgTime: draft.avgTime.trim(),
        serviceType: draft.serviceType,
        refillAvailable: draft.refillAvailable,
        cancelAvailable: draft.cancelAvailable,
        providerName: draft.providerName.trim() || 'Direct',
        providerServiceId: draft.providerServiceId.trim() || null,
        isActive: draft.isActive,
      };
      if (draft.id) {
        await apiRequest(`/api/admin/services/${draft.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onNotify(`Service #${draft.id} updated.`);
      } else {
        await apiRequest('/api/admin/services', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('New service created.');
      }
      setDraft(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save service.', true);
    } finally {
      setSavingDraft(false);
    }
  }

  async function saveInlinePrice(svcId: number) {
    const val = Number(inlinePriceVal);
    if (!Number.isFinite(val) || val <= 0) {
      onNotify('Enter a valid positive PHP rate.', true);
      return;
    }
    setBusyId(svcId);
    try {
      await apiRequest(`/api/admin/services/${svcId}`, {
        method: 'PATCH',
        body: JSON.stringify({ ratePer1000: val }),
      });
      setInlinePriceId(null);
      onNotify(`Service #${svcId} rate updated to ${formatRate(val)}.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update price.', true);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleActive(svc: ServiceItem) {
    setBusyId(svc.id);
    try {
      await apiRequest(`/api/admin/services/${svc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !svc.isActive }),
      });
      onNotify(`Service #${svc.id} ${svc.isActive ? 'disabled' : 'enabled'}.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to toggle service.', true);
    } finally {
      setBusyId(null);
    }
  }

  async function duplicateService(svcId: number) {
    setBusyId(svcId);
    try {
      await apiRequest(`/api/admin/services/${svcId}/duplicate`, { method: 'POST' });
      onNotify(`Service #${svcId} duplicated (set to Disabled for review).`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to duplicate.', true);
    } finally {
      setBusyId(null);
    }
  }

  async function deleteService(svcId: number) {
    setBusyId(svcId);
    try {
      await apiRequest(`/api/admin/services/${svcId}`, { method: 'DELETE' });
      onNotify(`Service #${svcId} deleted.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cannot delete service.', true);
    } finally {
      setBusyId(null);
    }
  }

  async function runBulkPrice(e: FormEvent) {
    e.preventDefault();
    setRunningBulk(true);
    try {
      const res = await apiRequest<{ updatedCount: number }>('/api/admin/services/bulk-price', {
        method: 'POST',
        body: JSON.stringify({
          scope: bulkScope,
          targetValue: bulkScope === 'all' ? undefined : bulkTarget,
          mode: bulkMode,
          amount: Number(bulkAmount),
        }),
      });
      onNotify(`Bulk price updated on ${res.updatedCount} service(s).`);
      setShowBulk(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk price update failed.', true);
    } finally {
      setRunningBulk(false);
    }
  }

  async function activateFlashSale(e: FormEvent) {
    e.preventDefault();
    const price = Number(salePricePhp);
    const minQ = Number(saleMinQty);
    const maxQ = Number(saleMaxQty);
    if (!Number.isFinite(price) || price <= 0) {
      onNotify('Enter a valid positive sale price (e.g. 1).', true);
      return;
    }
    if (!Number.isInteger(minQ) || minQ < 1 || !Number.isInteger(maxQ) || maxQ < minQ) {
      onNotify('Min/Max quantity must be valid whole numbers with Max >= Min.', true);
      return;
    }
    setRunningSale(true);
    try {
      const res = await apiRequest<{
        updatedCount: number;
        backedUpCount: number;
        ratePer1000: string;
        pricePhp: number;
        minQty: number;
        maxQty: number;
      }>('/api/admin/services/flash-sale', {
        method: 'POST',
        body: JSON.stringify({ pricePhp: price, minQty: minQ, maxQty: maxQ }),
      });
      onNotify(
        `₱${res.pricePhp.toFixed(2)} Sale activated on ${res.updatedCount.toLocaleString()} services (Min ${res.minQty} / Max ${res.maxQty}). Original prices safely backed up!`,
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to activate sale.', true);
    } finally {
      setRunningSale(false);
    }
  }

  async function restoreOriginalPrices() {
    setRunningSale(true);
    try {
      const res = await apiRequest<{ restoredCount: number }>('/api/admin/services/flash-sale/restore', {
        method: 'POST',
      });
      onNotify(
        res.restoredCount > 0
          ? `Sale removed! Restored original prices, min & max on ${res.restoredCount.toLocaleString()} service(s).`
          : 'No sale backup found — prices are already at regular rates.',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to restore original prices.', true);
    } finally {
      setRunningSale(false);
    }
  }

  async function runBulkAction(action: 'enable' | 'disable' | 'delete' | 'move_category') {
    if (selectedIds.size === 0) return;
    setRunningBulkAction(true);
    try {
      const payload: {
        serviceIds: number[];
        action: 'enable' | 'disable' | 'delete' | 'move_category';
        categoryId?: number;
      } = {
        serviceIds: Array.from(selectedIds).slice(0, 2500),
        action,
      };
      if (action === 'move_category') {
        payload.categoryId = Number(moveCategoryId);
      }
      const res = await apiRequest<{ updatedCount: number; skippedCount: number }>(
        '/api/admin/services/bulk-action',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      const verb =
        action === 'enable'
          ? 'enabled'
          : action === 'disable'
            ? 'disabled'
            : action === 'delete'
              ? 'deleted'
              : 'moved';
      const skipNote = res.skippedCount > 0 ? ` (${res.skippedCount} skipped because orders exist)` : '';
      onNotify(`${res.updatedCount.toLocaleString()} service(s) ${verb}${skipNote}.`);
      setSelectedIds(new Set());
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk action failed.', true);
    } finally {
      setRunningBulkAction(false);
    }
  }

  function exportServicesCsv() {
    downloadCsv(
      `services-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ID', 'Name', 'Category', 'Platform', 'Provider', 'Rate PHP / 1k', 'Min Qty', 'Max Qty', 'Type', 'Active'],
      filtered.map((s) => [
        s.id,
        s.name,
        catMap.get(s.categoryId) ?? '',
        s.platform,
        s.providerName,
        s.ratePer1000,
        s.minQty,
        s.maxQty,
        s.serviceType,
        s.isActive ? 'Yes' : 'No',
      ]),
    );
    onNotify(`Exported ${filtered.length.toLocaleString()} service(s) to CSV.`);
  }

  const allPageSelected =
    pageItems.length > 0 && pageItems.every((s) => selectedIds.has(s.id));

  const previewPriceNum = Number(salePricePhp) || 0;
  const previewMinNum = Math.max(1, Number(saleMinQty) || 100);
  const previewMaxNum = Math.max(previewMinNum, Number(saleMaxQty) || previewMinNum);
  const previewRatePer1k = previewPriceNum > 0 ? (previewPriceNum * 1000) / previewMinNum : 0;

  return (
    <div className="space-y-4">
      {/* Reversible All-Services ₱1 Flash Sale Box */}
      <form
        onSubmit={activateFlashSale}
        className={`ios-glass-card rounded-2xl p-4 space-y-3 border ${
          saleActiveCount > 0
            ? 'border-amber-400/70 bg-amber-50/70 dark:bg-amber-950/25'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Tag className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  All-Services ₱1 Sale (Reversible)
                </h4>
                {saleActiveCount > 0 ? (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                    SALE ON · {saleActiveCount.toLocaleString()} services backed up
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-200/70 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    Regular Prices
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Set all {services.length.toLocaleString()} services to sale price with fixed min/max. Your original rates are saved automatically so you can restore anytime.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={runningSale || saleActiveCount === 0}
              onClick={() => void restoreOriginalPrices()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Remove Sale & Restore</span>
            </button>
            <button
              type="submit"
              disabled={runningSale || services.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {runningSale ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Tag className="h-3.5 w-3.5" />}
              <span>Apply ₱{previewPriceNum || 1} Sale to All</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs items-end">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Sale Price (PHP)</label>
            <input
              type="number"
              min="0.01"
              max="10000"
              step="0.01"
              required
              value={salePricePhp}
              onChange={(e) => setSalePricePhp(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Minimum Qty</label>
            <input
              type="number"
              min="1"
              max="1000000"
              step="1"
              required
              value={saleMinQty}
              onChange={(e) => setSaleMinQty(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Maximum Qty</label>
            <input
              type="number"
              min="1"
              max="10000000"
              step="1"
              required
              value={saleMaxQty}
              onChange={(e) => setSaleMaxQty(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
            />
          </div>
          <div className="rounded-lg bg-slate-900/[0.04] dark:bg-white/[0.06] px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300 font-mono">
            {previewMinNum === previewMaxNum ? (
              <span>
                {previewMinNum} qty = <strong>₱{previewPriceNum.toFixed(2)}</strong>
              </span>
            ) : (
              <span>
                {previewMinNum} qty = <strong>₱{previewPriceNum.toFixed(2)}</strong> · {previewRatePer1k.toFixed(2)}/1k
              </span>
            )}
          </div>
        </div>
      </form>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, name, provider..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2 pl-8 pr-3 text-xs"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            <option value="All">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'disabled')}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportServicesCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowBulk((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Percent className="h-3.5 w-3.5" />
            <span>Bulk Price Edit</span>
          </button>
          <button
            type="button"
            onClick={openNewService}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Service</span>
          </button>
        </div>
      </div>

      {/* Multi-Select Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="ios-glass-card rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900 dark:text-white">
              {selectedIds.size.toLocaleString()} selected
            </span>
            {filtered.length > pageItems.length && selectedIds.size < Math.min(filtered.length, 2500) && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set(filtered.slice(0, 2500).map((s) => s.id)))}
                className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
              >
                Select all {Math.min(filtered.length, 2500).toLocaleString()} matching
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-slate-500 hover:underline"
            >
              Clear
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={runningBulkAction}
              onClick={() => void runBulkAction('enable')}
              className="rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              Enable
            </button>
            <button
              type="button"
              disabled={runningBulkAction}
              onClick={() => void runBulkAction('disable')}
              className="rounded-lg bg-amber-600 px-2.5 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              Disable
            </button>
            <div className="flex items-center gap-1">
              <select
                value={moveCategoryId}
                onChange={(e) => setMoveCategoryId(e.target.value)}
                aria-label="Target category"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 max-w-[160px]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={runningBulkAction || !moveCategoryId}
                onClick={() => void runBulkAction('move_category')}
                className="rounded-lg bg-blue-600 px-2.5 py-1.5 font-semibold text-white disabled:opacity-50"
              >
                Move
              </button>
            </div>
            <button
              type="button"
              disabled={runningBulkAction}
              onClick={() => void runBulkAction('delete')}
              className="rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Bulk Price Adjustment Panel */}
      {showBulk && (
        <form
          onSubmit={runBulkPrice}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label className="block text-xs text-slate-500 mb-1">Apply To</label>
            <select
              value={bulkScope}
              onChange={(e) => {
                const next = e.target.value as 'all' | 'platform' | 'category' | 'provider';
                setBulkScope(next);
                if (next === 'platform') setBulkTarget(platforms[0] ?? '');
                else if (next === 'category') setBulkTarget(String(categories[0]?.id ?? ''));
                else if (next === 'provider') setBulkTarget(providerNames[0] ?? '');
                else setBulkTarget('');
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="all">All Services</option>
              <option value="platform">Specific Platform</option>
              <option value="category">Specific Category</option>
              <option value="provider">Specific Provider</option>
            </select>
          </div>

          {bulkScope !== 'all' && (
            <div>
              <label className="block text-xs text-slate-500 mb-1">Target</label>
              <select
                value={bulkTarget}
                onChange={(e) => setBulkTarget(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {bulkScope === 'platform' &&
                  platforms.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                {bulkScope === 'category' &&
                  categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                {bulkScope === 'provider' &&
                  providerNames.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-500 mb-1">Adjustment Type</label>
            <select
              value={bulkMode}
              onChange={(e) => setBulkMode(e.target.value as 'percent' | 'fixed')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="percent">Percentage (%)</option>
              <option value="fixed">Fixed PHP (₱)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">
              Amount (negative to reduce)
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={bulkAmount}
              onChange={(e) => setBulkAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={runningBulk}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
          >
            {runningBulk && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Apply Prices</span>
          </button>
        </form>
      )}

      {/* Services Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-3 w-10">
                <button
                  type="button"
                  aria-label="Select visible services"
                  onClick={() => {
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      if (allPageSelected) {
                        for (const s of pageItems) next.delete(s.id);
                      } else {
                        for (const s of pageItems) next.add(s.id);
                      }
                      return next;
                    });
                  }}
                >
                  {allPageSelected ? (
                    <CheckSquare className="h-4 w-4 text-blue-600" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-400" />
                  )}
                </button>
              </th>
              <th className="py-3 px-4">ID</th>
              <th className="py-3 px-4">Service</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Provider</th>
              <th className="py-3 px-4 text-right">Rate / 1k (PHP)</th>
              <th className="py-3 px-4 text-right">Min / Max</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {pageItems.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-slate-500">
                  No services match your filter.
                </td>
              </tr>
            ) : (
              pageItems.map((s) => (
                <tr
                  key={s.id}
                  className={
                    selectedIds.has(s.id)
                      ? 'bg-blue-50/50 dark:bg-blue-950/20'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }
                >
                  <td className="py-3 px-3">
                    <button
                      type="button"
                      aria-label={`Select service ${s.id}`}
                      onClick={() => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(s.id)) next.delete(s.id);
                          else next.add(s.id);
                          return next;
                        });
                      }}
                    >
                      {selectedIds.has(s.id) ? (
                        <CheckSquare className="h-4 w-4 text-blue-600" />
                      ) : (
                        <Square className="h-4 w-4 text-slate-400" />
                      )}
                    </button>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500">#{s.id}</td>
                  <td className="py-3 px-4 max-w-[260px]">
                    <div className="font-medium text-slate-900 dark:text-white truncate">{s.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {s.platform} · {s.serviceType}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-[160px] truncate">
                    {catMap.get(s.categoryId) ?? '—'}
                  </td>
                  <td className="py-3 px-4 text-slate-500">{s.providerName}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {inlinePriceId === s.id ? (
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={inlinePriceVal}
                          onChange={(e) => setInlinePriceVal(e.target.value)}
                          className="w-20 rounded border border-blue-500 bg-white dark:bg-slate-950 px-1.5 py-1 text-right font-mono text-xs"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => void saveInlinePrice(s.id)}
                          aria-label="Save price"
                          className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setInlinePriceId(null)}
                          aria-label="Cancel price edit"
                          className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setInlinePriceId(s.id);
                          setInlinePriceVal(String(Number(s.ratePer1000)));
                        }}
                        title="Click to edit price inline"
                        className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 hover:underline"
                      >
                        {formatRate(s.ratePer1000)}
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {s.minQty.toLocaleString()} / {s.maxQty.toLocaleString()}
                  </td>
                  <td className="py-3 px-4">
                    <button type="button" onClick={() => void toggleActive(s)} disabled={busyId === s.id}>
                      <StatusText status={s.isActive ? 'Active' : 'Suspended'} />
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditService(s)}
                        title="Edit full service"
                        className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void duplicateService(s.id)}
                        disabled={busyId === s.id}
                        title="Duplicate service"
                        className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteService(s.id)}
                        disabled={busyId === s.id}
                        title="Delete service"
                        className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400"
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

        {filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-3">
              <span className="tabular-nums">
                Showing {(startIdx + 1).toLocaleString()}–{Math.min(startIdx + pageSize, filtered.length).toLocaleString()} of {filtered.length.toLocaleString()} services
              </span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="Rows per page"
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
              >
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
                <option value={200}>200 / page</option>
              </select>
            </div>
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

      {/* Create / Edit Service Modal */}
      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={saveDraft}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {draft.id ? `Edit Service #${draft.id}` : 'Create New Service'}
              </h3>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">Service Name</label>
                <input
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Category</label>
                <select
                  value={draft.categoryId}
                  onChange={(e) => setDraft({ ...draft, categoryId: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Platform</label>
                <input
                  required
                  value={draft.platform}
                  onChange={(e) => setDraft({ ...draft, platform: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Rate per 1,000 (PHP)</label>
                <input
                  type="number"
                  step="0.0001"
                  required
                  value={draft.ratePer1000}
                  onChange={(e) => setDraft({ ...draft, ratePer1000: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Service Type</label>
                <select
                  value={draft.serviceType}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      serviceType: e.target.value as 'Default' | 'Custom Comments' | 'Package',
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  <option value="Default">Default</option>
                  <option value="Custom Comments">Custom Comments</option>
                  <option value="Package">Package</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Min Quantity</label>
                <input
                  type="number"
                  required
                  value={draft.minQty}
                  onChange={(e) => setDraft({ ...draft, minQty: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Max Quantity</label>
                <input
                  type="number"
                  required
                  value={draft.maxQty}
                  onChange={(e) => setDraft({ ...draft, maxQty: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Average Completion Time</label>
                <input
                  required
                  value={draft.avgTime}
                  onChange={(e) => setDraft({ ...draft, avgTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Provider Name</label>
                <input
                  value={draft.providerName}
                  onChange={(e) => setDraft({ ...draft, providerName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">Description</label>
                <textarea
                  rows={3}
                  required
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap gap-5 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.refillAvailable}
                    onChange={(e) => setDraft({ ...draft, refillAvailable: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  <span>Refill Available</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.cancelAvailable}
                    onChange={(e) => setDraft({ ...draft, cancelAvailable: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  <span>Cancel Available</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.isActive}
                    onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  <span>Active (visible to users)</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDraft}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                {savingDraft && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{draft.id ? 'Save Changes' : 'Create Service'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

interface AdminCategoriesTabProps {
  categories: ServiceCategory[];
  services: ServiceItem[];
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminCategoriesTab({
  categories,
  services,
  onRefresh,
  onNotify,
}: AdminCategoriesTabProps) {
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState('Instagram');
  const [sortOrder, setSortOrder] = useState('1');
  const [editing, setEditing] = useState<ServiceCategory | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const countByCat = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of services) {
      map.set(s.categoryId, (map.get(s.categoryId) ?? 0) + 1);
    }
    return map;
  }, [services]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await apiRequest(`/api/admin/categories/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: editing.name,
            platform: editing.platform,
            sortOrder: editing.sortOrder,
            isActive: editing.isActive,
          }),
        });
        onNotify(`Category "${editing.name}" updated.`);
        setEditing(null);
      } else {
        await apiRequest('/api/admin/categories', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            platform: platform.trim(),
            sortOrder: Number(sortOrder) || 0,
            isActive: true,
          }),
        });
        onNotify(`Category "${name.trim()}" created.`);
        setName('');
      }
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save category.', true);
    }
  }

  async function bumpSort(cat: ServiceCategory, delta: number) {
    setBusyId(cat.id);
    try {
      await apiRequest(`/api/admin/categories/${cat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ sortOrder: Math.max(0, cat.sortOrder + delta) }),
      });
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function deleteCat(cat: ServiceCategory) {
    setBusyId(cat.id);
    try {
      await apiRequest(`/api/admin/categories/${cat.id}`, { method: 'DELETE' });
      onNotify(`Category "${cat.name}" deleted.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete category.', true);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <div className="sm:col-span-4 text-sm font-semibold text-slate-900 dark:text-white">
          {editing ? `Edit Category #${editing.id}` : 'Create Service Category'}
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Category Name</label>
          <input
            required
            value={editing ? editing.name : name}
            onChange={(e) =>
              editing ? setEditing({ ...editing, name: e.target.value }) : setName(e.target.value)
            }
            placeholder="e.g. TikTok Live Viewers"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Platform</label>
          <input
            required
            value={editing ? editing.platform : platform}
            onChange={(e) =>
              editing
                ? setEditing({ ...editing, platform: e.target.value })
                : setPlatform(e.target.value)
            }
            placeholder="Instagram / TikTok / YouTube"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Sort Order</label>
          <input
            type="number"
            min={0}
            value={editing ? editing.sortOrder : sortOrder}
            onChange={(e) =>
              editing
                ? setEditing({ ...editing, sortOrder: Number(e.target.value) })
                : setSortOrder(e.target.value)
            }
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            {editing ? 'Update' : 'Add Category'}
          </button>
          {editing && (
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">Order</th>
              <th className="py-3 px-4">Category Name</th>
              <th className="py-3 px-4">Platform</th>
              <th className="py-3 px-4 text-right">Services</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {categories.map((cat) => (
              <tr key={cat.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    <span>{cat.sortOrder}</span>
                    <button
                      type="button"
                      disabled={busyId === cat.id}
                      onClick={() => void bumpSort(cat, -1)}
                      className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === cat.id}
                      onClick={() => void bumpSort(cat, 1)}
                      className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                </td>
                <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{cat.name}</td>
                <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{cat.platform}</td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {countByCat.get(cat.id) ?? 0}
                </td>
                <td className="py-3 px-4">
                  <StatusText status={cat.isActive ? 'Active' : 'Suspended'} />
                </td>
                <td className="py-3 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditing(cat)}
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === cat.id}
                      onClick={() => void deleteCat(cat)}
                      className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
