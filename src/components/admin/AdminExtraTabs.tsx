import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FolderSync,
  KeyRound,
  Layers,
  Loader2,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { apiRequest, formatPHP } from '../../lib/api-client.ts';
import { downloadCsv } from '../../lib/csv-export.ts';
import { StatusText } from '../StatusText.tsx';
import type { ServiceCategory, ServiceItem, TransactionItem } from '../../types.ts';

interface AdminTransactionsTabProps {
  transactions: TransactionItem[];
  onNotify: (msg: string, isError?: boolean) => void;
}

const TX_PAGE_SIZE = 50;

export function AdminTransactionsTab({ transactions, onNotify }: AdminTransactionsTabProps) {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);

  const totals = useMemo(() => {
    let deposits = 0;
    let spent = 0;
    let refunds = 0;
    let adjustments = 0;
    for (const t of transactions) {
      const amt = Math.abs(Number(t.amount) || 0);
      if (t.type === 'deposit' && t.status === 'Completed') deposits += amt;
      else if (t.type === 'order') spent += amt;
      else if (t.type === 'refund') refunds += amt;
      else if (t.type === 'admin_adjustment') adjustments += Number(t.amount) || 0;
    }
    return { deposits, spent, refunds, adjustments };
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      const okType = typeFilter === 'All' || t.type === typeFilter;
      const okStatus = statusFilter === 'All' || t.status === statusFilter;
      const okQ =
        !q ||
        String(t.id).includes(q) ||
        (t.userEmail ?? '').toLowerCase().includes(q) ||
        (t.userName ?? '').toLowerCase().includes(q) ||
        (t.referenceNo ?? '').toLowerCase().includes(q) ||
        (t.paymentMethod ?? '').toLowerCase().includes(q) ||
        (t.notes ?? '').toLowerCase().includes(q);
      return okType && okStatus && okQ;
    });
  }, [transactions, deferredSearch, typeFilter, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [deferredSearch, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / TX_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * TX_PAGE_SIZE;
  const pageItems = filtered.slice(startIdx, startIdx + TX_PAGE_SIZE);

  function exportCsv() {
    downloadCsv(
      `transactions-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ID', 'Date', 'User', 'Email', 'Type', 'Method', 'Reference', 'Amount PHP', 'Balance After', 'Status', 'Notes'],
      filtered.map((t) => [
        t.id,
        t.createdAt,
        t.userName ?? '',
        t.userEmail ?? '',
        t.type,
        t.paymentMethod,
        t.referenceNo ?? '',
        t.amount,
        t.balanceAfter,
        t.status,
        t.notes ?? '',
      ]),
    );
    onNotify(`Exported ${filtered.length.toLocaleString()} transaction(s) to CSV.`);
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="ios-glass-card rounded-[22px] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Approved Deposits</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatPHP(totals.deposits)}
          </p>
        </div>
        <div className="ios-glass-card rounded-[22px] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Order Spend</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatPHP(totals.spent)}
          </p>
        </div>
        <div className="ios-glass-card rounded-[22px] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Refunds Issued</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {formatPHP(totals.refunds)}
          </p>
        </div>
        <div className="ios-glass-card rounded-[22px] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Net Adjustments</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {formatPHP(totals.adjustments)}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, ref, note..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2 pl-8 pr-3 text-xs"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            <option value="All">All Types</option>
            <option value="deposit">Deposits</option>
            <option value="order">Orders</option>
            <option value="refund">Refunds</option>
            <option value="admin_adjustment">Adjustments</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            <option value="All">All Status</option>
            <option value="Completed">Completed</option>
            <option value="Pending">Pending</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="ios-press inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="overflow-x-auto ios-glass-card rounded-[22px]">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200/70 dark:border-white/10 text-slate-500">
              <th className="py-3 px-4">ID</th>
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-4">Type & Method</th>
              <th className="py-3 px-4">Ref / Note</th>
              <th className="py-3 px-4 text-right">Amount</th>
              <th className="py-3 px-4 text-right">Bal After</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
            {pageItems.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-500">
                  No transactions match this filter.
                </td>
              </tr>
            ) : (
              pageItems.map((t) => {
                const amt = Number(t.amount) || 0;
                const positive = t.type === 'deposit' || t.type === 'refund' || amt > 0;
                return (
                  <tr key={t.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03]">
                    <td className="py-3 px-4 font-mono text-slate-500">#{t.id}</td>
                    <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(t.createdAt).toLocaleString('en-PH', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-white">{t.userName ?? '—'}</div>
                      <div className="text-slate-400">{t.userEmail ?? ''}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold capitalize">{t.type.replace('_', ' ')}</span>
                      <div className="text-[11px] text-slate-500">{t.paymentMethod}</div>
                    </td>
                    <td className="py-3 px-4 max-w-[220px] truncate text-slate-600 dark:text-slate-300">
                      {t.referenceNo || t.notes || '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatPHP(t.amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatPHP(t.balanceAfter)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={t.status} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {filtered.length > TX_PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 dark:border-white/10 px-4 py-3 text-xs text-slate-500">
            <span className="tabular-nums">
              Showing {startIdx + 1}–{Math.min(startIdx + TX_PAGE_SIZE, filtered.length)} of {filtered.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-2 font-mono">{safePage} / {totalPages}</span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 disabled:opacity-40"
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

interface AdminToolsTabProps {
  categories: ServiceCategory[];
  services: ServiceItem[];
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminToolsTab({
  categories,
  services,
  onRefresh,
  onNotify,
}: AdminToolsTabProps) {
  const [busyTool, setBusyTool] = useState<string | null>(null);

  const insights = useMemo(() => {
    const generalCat = categories.find((c) => c.name.trim().toLowerCase() === 'general');
    const inGeneral = generalCat
      ? services.filter((s) => s.categoryId === generalCat.id).length
      : 0;
    const usedCatIds = new Set(services.map((s) => s.categoryId));
    const emptyCats = categories.filter((c) => !usedCatIds.has(c.id)).length;
    const invalidSvcs = services.filter(
      (s) => s.isActive && (Number(s.ratePer1000) <= 0 || s.minQty > s.maxQty),
    ).length;

    const seen = new Set<string>();
    let dupCount = 0;
    for (const s of services) {
      if (!s.isActive) continue;
      const key = `${s.providerName.trim().toLowerCase()}|${s.categoryId}|${s.name.trim().toLowerCase()}`;
      if (seen.has(key)) dupCount += 1;
      else seen.add(key);
    }

    return { inGeneral, emptyCats, invalidSvcs, dupCount };
  }, [categories, services]);

  async function runTool(
    key: string,
    endpoint: string,
    formatMessage: (res: Record<string, number>) => string,
  ) {
    setBusyTool(key);
    try {
      const res = await apiRequest<Record<string, number>>(endpoint, { method: 'POST' });
      onNotify(formatMessage(res));
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Tool execution failed.', true);
    } finally {
      setBusyTool(null);
    }
  }

  const tools = [
    {
      key: 'auto-cat',
      title: 'Auto-Categorize "General" Services',
      desc: 'Sorts services dumped into General into clean platform categories (Instagram, TikTok, YouTube, Facebook, Telegram, Shopee, etc.) using their name.',
      stat: `${insights.inGeneral.toLocaleString()} currently in General`,
      actionLabel: 'Auto-Sort Now',
      icon: FolderSync,
      accent: 'text-blue-600 dark:text-blue-400',
      onClick: () =>
        void runTool(
          'auto-cat',
          '/api/admin/tools/auto-categorize-general',
          (r) => `Moved ${(r.movedCount ?? 0).toLocaleString()} service(s) across ${(r.createdCategories ?? 0)} new category(ies).`,
        ),
    },
    {
      key: 'dup-svcs',
      title: 'Disable Duplicate Services',
      desc: 'Keeps the lowest-ID active service and disables duplicate active entries with the exact same provider, category, and name.',
      stat: `${insights.dupCount.toLocaleString()} active duplicate(s) detected`,
      actionLabel: 'Disable Duplicates',
      icon: Layers,
      accent: 'text-amber-600 dark:text-amber-400',
      onClick: () =>
        void runTool(
          'dup-svcs',
          '/api/admin/tools/disable-duplicate-services',
          (r) => `Disabled ${(r.disabledCount ?? 0).toLocaleString()} duplicate service(s).`,
        ),
    },
    {
      key: 'invalid-svcs',
      title: 'Disable Broken Services',
      desc: 'Finds active services where the PHP rate is ₱0 or below, or where minimum quantity exceeds maximum quantity, and safely disables them.',
      stat: `${insights.invalidSvcs.toLocaleString()} broken service(s) detected`,
      actionLabel: 'Disable Broken',
      icon: ShieldAlert,
      accent: 'text-rose-600 dark:text-rose-400',
      onClick: () =>
        void runTool(
          'invalid-svcs',
          '/api/admin/tools/disable-invalid-services',
          (r) => `Disabled ${(r.disabledCount ?? 0).toLocaleString()} invalid service(s).`,
        ),
    },
    {
      key: 'empty-cats',
      title: 'Delete Empty Categories',
      desc: 'Removes service categories that currently have zero services assigned so client dropdowns stay clean and focused.',
      stat: `${insights.emptyCats.toLocaleString()} empty category(ies)`,
      actionLabel: 'Clean Categories',
      icon: Trash2,
      accent: 'text-slate-700 dark:text-slate-300',
      onClick: () =>
        void runTool(
          'empty-cats',
          '/api/admin/tools/delete-empty-categories',
          (r) => `Deleted ${(r.deletedCount ?? 0).toLocaleString()} empty category(ies).`,
        ),
    },
    {
      key: 'reset-tokens',
      title: 'Purge Expired Reset Tokens',
      desc: 'Clears already-used or expired password reset tokens from the PostgreSQL database to keep authentication tables lean.',
      stat: 'Security & database hygiene',
      actionLabel: 'Purge Tokens',
      icon: KeyRound,
      accent: 'text-emerald-600 dark:text-emerald-400',
      onClick: () =>
        void runTool(
          'reset-tokens',
          '/api/admin/tools/purge-reset-tokens',
          (r) => `Purged ${(r.purgedCount ?? 0).toLocaleString()} expired/used reset token(s).`,
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          System Cleanup & Automation Tools
        </h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          One-click maintenance actions that run directly against your PostgreSQL catalog and security tables.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {tools.map((tool) => {
          const Icon = tool.icon;
          const isBusy = busyTool === tool.key;
          return (
            <div key={tool.key} className="ios-glass-card rounded-[24px] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className={`flex h-9 w-9 items-center justify-center rounded-2xl bg-slate-900/5 dark:bg-white/10 ${tool.accent} shrink-0`}>
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">{tool.title}</h4>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {tool.desc}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/60 dark:border-white/10">
                <span className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                  {tool.stat}
                </span>
                <button
                  type="button"
                  disabled={busyTool !== null}
                  onClick={tool.onClick}
                  className="ios-press inline-flex items-center gap-1.5 rounded-full bg-slate-900 dark:bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                >
                  {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{tool.actionLabel}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
