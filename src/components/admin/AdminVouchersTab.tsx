import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Ticket,
  Trash2,
} from 'lucide-react';
import { apiRequest, formatPHP } from '../../lib/api-client.ts';
import { downloadCsv } from '../../lib/csv-export.ts';
import type { VoucherItem } from '../../types.ts';

interface VoucherSummary {
  total: number;
  unusedCount: number;
  usedCount: number;
  unusedTotal: number;
  usedTotal: number;
}

interface AdminVouchersTabProps {
  onNotify: (msg: string, isError?: boolean) => void;
}

const EMPTY_SUMMARY: VoucherSummary = {
  total: 0,
  unusedCount: 0,
  usedCount: 0,
  unusedTotal: 0,
  usedTotal: 0,
};

export function AdminVouchersTab({ onNotify }: AdminVouchersTabProps) {
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [summary, setSummary] = useState<VoucherSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  // Generator form state
  const [amount, setAmount] = useState('100');
  const [count, setCount] = useState('1');
  const [prefix, setPrefix] = useState('CHOCO');
  const [customCode, setCustomCode] = useState('');
  const [notes, setNotes] = useState('');
  const [lastCreatedCodes, setLastCreatedCodes] = useState<string[]>([]);

  // Sheet filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unused' | 'used'>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadVouchers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ vouchers: VoucherItem[]; summary: VoucherSummary }>(
        '/api/admin/vouchers',
      );
      setVouchers(res.vouchers);
      setSummary(res.summary);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load vouchers.', true);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadVouchers();
  }, [loadVouchers]);

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      onNotify('Enter a valid amount greater than ₱0.', true);
      return;
    }

    setGenerating(true);
    try {
      const res = await apiRequest<{
        created: VoucherItem[];
        vouchers: VoucherItem[];
        summary: VoucherSummary;
      }>('/api/admin/vouchers/generate', {
        method: 'POST',
        body: JSON.stringify({
          amount: numericAmount,
          count: customCode.trim() ? 1 : Number(count) || 1,
          prefix: prefix.trim() || 'CHOCO',
          customCode: customCode.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      setVouchers(res.vouchers);
      setSummary(res.summary);
      setLastCreatedCodes(res.created.map((c) => c.code));
      setCustomCode('');
      setNotes('');
      onNotify(
        `Generated ${res.created.length} unique voucher${res.created.length === 1 ? '' : 's'} worth ${formatPHP(numericAmount)} each.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to generate vouchers.', true);
    } finally {
      setGenerating(false);
    }
  }

  async function handleDelete(v: VoucherItem) {
    try {
      await apiRequest(`/api/admin/vouchers/${v.id}`, { method: 'DELETE' });
      onNotify(`Deleted unused voucher ${v.code}.`);
      await loadVouchers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete voucher.', true);
    }
  }

  async function copyText(text: string, key: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(`${label} copied.`);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      onNotify('Unable to copy automatically.', true);
    }
  }

  const filteredVouchers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vouchers.filter((v) => {
      const okStatus = statusFilter === 'all' || v.status === statusFilter;
      const okQ =
        !q ||
        v.code.toLowerCase().includes(q) ||
        (v.usedByEmail ?? '').toLowerCase().includes(q) ||
        (v.usedByName ?? '').toLowerCase().includes(q) ||
        (v.notes ?? '').toLowerCase().includes(q);
      return okStatus && okQ;
    });
  }, [vouchers, search, statusFilter]);

  function exportSheetCsv() {
    downloadCsv(
      `chocoph-vouchers-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Row', 'Voucher Code', 'Amount PHP', 'Status', 'Notes', 'Created Date', 'Used By', 'Used Gmail', 'Used Date'],
      filteredVouchers.map((v, idx) => [
        idx + 1,
        v.code,
        Number(v.amount).toFixed(2),
        v.status === 'used' ? 'USED' : 'UNUSED',
        v.notes ?? '',
        new Date(v.createdAt).toLocaleString('en-PH'),
        v.usedByName ?? '',
        v.usedByEmail ?? '',
        v.usedAt ? new Date(v.usedAt).toLocaleString('en-PH') : '',
      ]),
    );
    onNotify(`Exported ${filteredVouchers.length} voucher(s) to CSV (ready for Google Sheets).`);
  }

  return (
    <div className="space-y-5">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Vouchers</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {summary.total.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">All unique single-use codes</p>
        </div>
        <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Unused (Available)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {summary.unusedCount.toLocaleString()}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-emerald-600/80 dark:text-emerald-400/80">
            Value: {formatPHP(summary.unusedTotal)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Used (Redeemed)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {summary.usedCount.toLocaleString()}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            Redeemed: {formatPHP(summary.usedTotal)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Face Value</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {formatPHP(summary.unusedTotal + summary.usedTotal)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Unused + Redeemed PHP</p>
        </div>
      </div>

      {/* Generate Voucher Form */}
      <form
        onSubmit={handleGenerate}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Ticket className="h-4 w-4 text-blue-600" />
            <span>Generate Voucher Codes</span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Duplicate codes blocked automatically · Single-use only
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block text-slate-500 mb-1">Amount (PHP)</label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Quantity (1–200)</label>
            <input
              type="number"
              min="1"
              max="200"
              disabled={Boolean(customCode.trim())}
              value={customCode.trim() ? '1' : count}
              onChange={(e) => setCount(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono disabled:opacity-50"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Prefix (optional)</label>
            <input
              type="text"
              maxLength={10}
              disabled={Boolean(customCode.trim())}
              value={prefix}
              onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              placeholder="CHOCO"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono uppercase disabled:opacity-50"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Custom Code (optional)</label>
            <input
              type="text"
              maxLength={40}
              value={customCode}
              onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
              placeholder="e.g. WELCOME50"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono uppercase"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Notes (optional)</label>
            <input
              type="text"
              maxLength={200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Buyer name or promo"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{customCode.trim() ? 'Create Custom Voucher' : `Generate ${Number(count) || 1} Voucher(s)`}</span>
          </button>

          {lastCreatedCodes.length > 0 && (
            <button
              type="button"
              onClick={() =>
                void copyText(
                  lastCreatedCodes.join('\n'),
                  'last-batch',
                  `${lastCreatedCodes.length} new voucher code(s)`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            >
              {copiedKey === 'last-batch' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>Copy Last Batch ({lastCreatedCodes.length})</span>
            </button>
          )}
        </div>

        {lastCreatedCodes.length > 0 && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300 mb-1">
              Newly Generated Codes:
            </p>
            <p className="font-mono text-[11px] text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap break-all">
              {lastCreatedCodes.join('  •  ')}
            </p>
          </div>
        )}
      </form>

      {/* Google Sheet-Style Voucher Spreadsheet Table */}
      <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, user, Gmail..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-1.5 pl-8 pr-2.5 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'unused' | 'used')}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Status ({summary.total})</option>
              <option value="unused">Unused ({summary.unusedCount})</option>
              <option value="used">Used ({summary.usedCount})</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadVouchers()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={filteredVouchers.length === 0}
              onClick={exportSheetCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Sheet (CSV)</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800/80 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                <th className="border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-center w-10">#</th>
                <th className="border border-slate-300 dark:border-slate-700 px-3 py-2">A · Voucher Code</th>
                <th className="border border-slate-300 dark:border-slate-700 px-3 py-2 text-right">B · Amount</th>
                <th className="border border-slate-300 dark:border-slate-700 px-3 py-2 text-center">C · Status</th>
                <th className="border border-slate-300 dark:border-slate-700 px-3 py-2">D · Used By</th>
                <th className="border border-slate-300 dark:border-slate-700 px-3 py-2">E · Notes</th>
                <th className="border border-slate-300 dark:border-slate-700 px-3 py-2">F · Created</th>
                <th className="border border-slate-300 dark:border-slate-700 px-3 py-2">G · Used Date</th>
                <th className="border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && vouchers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Loading voucher sheet...
                  </td>
                </tr>
              ) : filteredVouchers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No vouchers yet. Generate your first voucher code above.
                  </td>
                </tr>
              ) : (
                filteredVouchers.map((v, idx) => {
                  const isUsed = v.status === 'used';
                  return (
                    <tr
                      key={v.id}
                      className={
                        isUsed
                          ? 'bg-slate-50/80 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400'
                          : 'bg-white dark:bg-slate-900 hover:bg-blue-50/40 dark:hover:bg-blue-950/20'
                      }
                    >
                      <td className="border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-center font-mono text-[11px] bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-800 px-3 py-2 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {v.code}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-800 px-3 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-slate-900 dark:text-white">
                        {formatPHP(v.amount)}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-800 px-3 py-2 text-center whitespace-nowrap">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            isUsed
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          }`}
                        >
                          {isUsed ? 'USED' : 'UNUSED'}
                        </span>
                      </td>
                      <td className="border border-slate-200 dark:border-slate-800 px-3 py-2 whitespace-nowrap">
                        {isUsed ? (
                          <div>
                            <div className="font-medium text-slate-700 dark:text-slate-200">
                              {v.usedByName ?? 'Member'}
                            </div>
                            <div className="text-[11px] text-slate-500">{v.usedByEmail ?? '—'}</div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-800 px-3 py-2 max-w-[180px] truncate">
                        {v.notes ?? '—'}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-800 px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                        {new Date(v.createdAt).toLocaleString('en-PH', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-800 px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                        {v.usedAt
                          ? new Date(v.usedAt).toLocaleString('en-PH', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          title="Copy voucher code"
                          onClick={() => void copyText(v.code, `row-${v.id}`, v.code)}
                          className="inline-flex items-center p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                        >
                          {copiedKey === `row-${v.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {!isUsed && (
                          <button
                            type="button"
                            title="Delete unused voucher"
                            onClick={() => void handleDelete(v)}
                            className="inline-flex items-center p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
