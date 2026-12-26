import { useState, type FormEvent } from 'react';
import {
  Loader2,
  Copy,
  Check,
  KeyRound,
  Send,
  Smartphone,
  GitBranch,
  Server,
  Download,
  ExternalLink,
  ShieldCheck,
  Monitor,
  RefreshCw,
  Ticket,
} from 'lucide-react';
import { apiRequest, formatPHP } from '../lib/api-client.ts';
import { StatusText } from './StatusText.tsx';
import { triggerManualUpdateCheck } from './AppUpdateOverlay.tsx';
import type { SiteSettings, TicketItem, TransactionItem, UserProfile } from '../types.ts';

const PAYMENT_METHODS = [
  { name: 'GCash', account: 'Send to GCash: 09XX-XXX-XXXX (Configure in Admin)' },
  { name: 'Maya', account: 'Send to Maya Wallet: 09XX-XXX-XXXX (Configure in Admin)' },
  { name: 'BPI Bank Transfer', account: 'BPI Savings / InstaPay QRPH — Reference required' },
  { name: 'BDO Bank Transfer', account: 'BDO Unibank / InstaPay — Reference required' },
  { name: 'PayPal', account: 'PayPal Goods/Services or Friends & Family (PHP equivalent)' },
  { name: 'USDT (TRC20)', account: 'TRC20 network only — attach transaction hash as reference' },
] as const;

interface AddFundsViewProps {
  balance: string;
  transactions: TransactionItem[];
  paymentMethods: Array<{
    id: number;
    name: string;
    accountName: string;
    accountDetails: string;
    instructions: string;
    minAmount: string;
    maxAmount: string;
  }>;
  onSubmitted: () => void;
}

export function AddFundsView({
  balance,
  transactions,
  paymentMethods,
  onSubmitted,
}: AddFundsViewProps) {
  const activeMethods =
    paymentMethods.length > 0
      ? paymentMethods
      : PAYMENT_METHODS.map((m, idx) => ({
          id: idx + 1,
          name: m.name,
          accountName: 'PROBOOSTPH',
          accountDetails: m.account,
          instructions: 'Attach your payment reference number for verification.',
          minAmount: '20',
          maxAmount: '250000',
        }));

  const [paymentMethod, setPaymentMethod] = useState<string>(activeMethods[0]?.name ?? 'GCash');
  const [amount, setAmount] = useState('500');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Voucher redeem state
  const [voucherCode, setVoucherCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [voucherError, setVoucherError] = useState('');
  const [voucherSuccess, setVoucherSuccess] = useState('');

  const selectedMethod =
    activeMethods.find((m) => m.name === paymentMethod) ?? activeMethods[0];

  async function handleRedeemVoucher(e: FormEvent) {
    e.preventDefault();
    const cleaned = voucherCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleaned) return;
    setVoucherError('');
    setVoucherSuccess('');
    setRedeeming(true);
    try {
      const res = await apiRequest<{
        voucher: { code: string; amount: string };
        balance: string;
      }>('/api/wallet/redeem-voucher', {
        method: 'POST',
        body: JSON.stringify({ code: cleaned }),
      });
      setVoucherSuccess(
        `Voucher ${res.voucher.code} redeemed! Added ${formatPHP(res.voucher.amount)} to your wallet (New balance: ${formatPHP(res.balance)}).`,
      );
      setVoucherCode('');
      onSubmitted();
    } catch (err) {
      setVoucherError(err instanceof Error ? err.message : 'Unable to redeem voucher code.');
    } finally {
      setRedeeming(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await apiRequest('/api/wallet/deposit', {
        method: 'POST',
        body: JSON.stringify({
          paymentMethod: selectedMethod?.name ?? paymentMethod,
          amount: Number(amount),
          referenceNo: referenceNo.trim(),
          notes: notes.trim() || undefined,
        }),
      });
      setSuccess(
        'Deposit submitted for verification. Your wallet will be credited once approved by billing.',
      );
      setReferenceNo('');
      setNotes('');
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit deposit.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Add Funds (PHP)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Minimum ₱{Number(selectedMethod?.minAmount ?? 20).toFixed(2)} · Include the exact reference number from your receipt.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {success}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Payment Method
            </label>
            <select
              value={selectedMethod?.name ?? paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
            >
              {activeMethods.map((m) => (
                <option key={m.id} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
            {selectedMethod && (
              <div className="mt-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {selectedMethod.accountName} · <span className="font-mono">{selectedMethod.accountDetails}</span>
                </p>
                <p>{selectedMethod.instructions}</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Amount (PHP)
              </label>
              <input
                type="number"
                required
                min={Number(selectedMethod?.minAmount ?? 1)}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Reference Number
              </label>
              <input
                type="text"
                required
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="e.g. 901234567890"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Notes (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Sender name or timestamp"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Submit Deposit Request</span>
          </button>
        </form>

        <div className="lg:col-span-6 space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Current PHP Wallet Balance
              </p>
              <p className="mt-2 font-mono text-4xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatPHP(balance)}
              </p>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Every deposit, voucher credit, order debit, refund, and admin balance adjustment is permanently logged inside PostgreSQL so your balance stays accurate across both web and Android.
              </p>
            </div>
            <div className="mt-6 border-t border-slate-200 dark:border-slate-800 pt-4 text-xs text-slate-500 dark:text-slate-400">
              Admin users can approve or reject pending deposit requests inside the Admin Console.
            </div>
          </div>

          <form
            onSubmit={handleRedeemVoucher}
            className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-white dark:bg-slate-900 p-6 space-y-3"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                <Ticket className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Redeem Voucher Code
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter a one-time voucher code to instantly credit your PHP wallet.
                </p>
              </div>
            </div>

            {voucherError && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                {voucherError}
              </div>
            )}
            {voucherSuccess && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {voucherSuccess}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <input
                type="text"
                required
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                placeholder="e.g. CHOCO-A7K9-M2P4"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider text-slate-900 dark:text-white placeholder:normal-case placeholder:tracking-normal focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={redeeming || voucherCode.trim().length < 3}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors shrink-0"
              >
                {redeeming && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Redeem Voucher</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Each voucher code can only be redeemed once and cannot be reused.
            </p>
          </form>
        </div>
      </div>

      {/* Transaction History */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Wallet Ledger & Deposit History
          </h3>
        </div>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Method & Reference</th>
              <th className="py-3 px-4 text-right">Amount</th>
              <th className="py-3 px-4 text-right">Balance After</th>
              <th className="py-3 px-4 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                  No transactions recorded yet.
                </td>
              </tr>
            ) : (
              transactions.map((tx) => {
                const amt = Number(tx.amount);
                return (
                  <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(tx.createdAt).toLocaleDateString('en-PH', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="py-3 px-4 text-xs capitalize text-slate-700 dark:text-slate-300">
                      {tx.type.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                        {tx.paymentMethod}
                        {tx.referenceNo ? ` · ${tx.referenceNo}` : ''}
                      </div>
                      {tx.notes && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                          {tx.notes}
                        </div>
                      )}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        amt >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {amt >= 0 ? `+${formatPHP(amt)}` : formatPHP(amt)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatPHP(tx.balanceAfter)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <StatusText status={tx.status} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface TicketsViewProps {
  tickets: TicketItem[];
  onRefresh: () => void;
}

export function TicketsView({ tickets, onRefresh }: TicketsViewProps) {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Order Issue');
  const [orderId, setOrderId] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState('');

  const activeTicket =
    tickets.find((t) => t.id === selectedTicketId) ?? tickets[0] ?? null;

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiRequest('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          subject: subject.trim(),
          category,
          orderId: orderId ? Number(orderId) : null,
          message: message.trim(),
        }),
      });
      setSubject('');
      setOrderId('');
      setMessage('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create ticket.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReply(e: FormEvent) {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    setReplying(true);
    try {
      await apiRequest(`/api/tickets/${activeTicket.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message: replyText.trim() }),
      });
      setReplyText('');
      onRefresh();
    } finally {
      setReplying(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleCreate}
        className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 h-fit"
      >
        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          Open Support Ticket
        </h2>
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Subject
          </label>
          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Refill inquiry for recent order"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option>Order Issue</option>
              <option>Payment / Deposit</option>
              <option>Refill Request</option>
              <option>API Support</option>
              <option>General</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Order ID (optional)
            </label>
            <input
              type="number"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder="#123"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Message
          </label>
          <textarea
            rows={4}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Describe your request clearly..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Submit Ticket</span>
        </button>
      </form>

      <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
        {tickets.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No support tickets yet. Use the form on the left if you need help with an order or deposit.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 min-h-[420px]">
            <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
              {tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTicketId(t.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    activeTicket?.id === t.id
                      ? 'bg-blue-50/70 dark:bg-blue-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-500">#{t.id}</span>
                    <StatusText status={t.status} />
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {t.subject}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 truncate">
                    {t.category} · {t.userName}
                  </p>
                </button>
              ))}
            </div>

            <div className="md:col-span-7 flex flex-col">
              {activeTicket && (
                <>
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {activeTicket.subject}
                    </p>
                    <p className="text-xs text-slate-500">
                      Ticket #{activeTicket.id} · {activeTicket.category}
                      {activeTicket.orderId ? ` · Order #${activeTicket.orderId}` : ''}
                    </p>
                  </div>
                  <div className="flex-1 space-y-3 overflow-y-auto p-4 max-h-80">
                    {activeTicket.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-lg p-3 text-sm ${
                          m.senderRole === 'admin'
                            ? 'bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-900/50'
                            : 'bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {m.senderName} {m.senderRole === 'admin' ? '(Support)' : ''}
                          </span>
                          <span className="font-mono tabular-nums">
                            {new Date(m.createdAt).toLocaleTimeString('en-PH', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                          {m.message}
                        </p>
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={handleReply}
                    className="border-t border-slate-200 dark:border-slate-800 p-3 flex gap-2"
                  >
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={replying || !replyText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Send</span>
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface ApiDocsViewProps {
  user: UserProfile;
  onKeyRotated: (prefix: string) => void;
}

export function ApiDocsView({ user, onKeyRotated }: ApiDocsViewProps) {
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);

  const apiEndpoint =
    typeof window !== 'undefined' ? `${window.location.origin}/api/v2` : 'https://your-domain.com/api/v2';

  async function handleGenerateKey() {
    setRotating(true);
    try {
      const res = await apiRequest<{ apiKey: string; apiKeyPrefix: string }>('/api/me/api-key', {
        method: 'POST',
      });
      setFreshKey(res.apiKey);
      onKeyRotated(res.apiKeyPrefix);
    } finally {
      setRotating(false);
    }
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  }

  const curlSample = `curl -X POST ${apiEndpoint} \\
  -H "Content-Type: application/json" \\
  -d '{"key":"${freshKey ?? 'YOUR_API_KEY'}","action":"add","service":1,"link":"https://instagram.com/handle","quantity":500}'`;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Reseller API v2 Key
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              API keys are stored securely as SHA-256 hashes. Rotate anytime to revoke old credentials.
            </p>
          </div>
          <button
            type="button"
            disabled={rotating}
            onClick={handleGenerateKey}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{user.apiKeyPrefix ? 'Rotate API Key' : 'Generate API Key'}</span>
          </button>
        </div>

        <div className="mt-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4">
          {freshKey ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Copy this key now — it will not be displayed again:
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 break-all font-mono text-xs text-slate-900 dark:text-white">
                  {freshKey}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(freshKey)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Current active key</span>
              <code className="font-mono text-slate-900 dark:text-slate-200">
                {user.apiKeyPrefix ?? 'Not generated yet'}
              </code>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Endpoint & Actions
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Parameters</th>
                <th className="py-2">Response</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
              <tr>
                <td className="py-2.5 pr-4 text-blue-600 dark:text-blue-400">balance</td>
                <td className="py-2.5 pr-4">key, action</td>
                <td className="py-2.5">{`{ balance, currency }`}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-blue-600 dark:text-blue-400">services</td>
                <td className="py-2.5 pr-4">key, action</td>
                <td className="py-2.5">{`[{ service, name, rate, min, max }]`}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-blue-600 dark:text-blue-400">add</td>
                <td className="py-2.5 pr-4">key, action, service, link, quantity</td>
                <td className="py-2.5">{`{ order }`}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-blue-600 dark:text-blue-400">status</td>
                <td className="py-2.5 pr-4">key, action, order</td>
                <td className="py-2.5">{`{ charge, start_count, status, remains }`}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-blue-600 dark:text-blue-400">refill</td>
                <td className="py-2.5 pr-4">key, action, order</td>
                <td className="py-2.5">{`{ refill }`}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <pre className="overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
          {curlSample}
        </pre>
      </div>
    </div>
  );
}

interface AndroidAppViewProps {
  siteSettings: SiteSettings;
  isAdmin: boolean;
  onGoToAdminSettings?: () => void;
}

function getSafeDownloadUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function AndroidAppView({
  siteSettings,
  isAdmin,
  onGoToAdminSettings,
}: AndroidAppViewProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPcLink, setCopiedPcLink] = useState(false);
  const apkUrl = getSafeDownloadUrl(siteSettings.androidApkUrl);
  const apkVersion = (siteSettings.androidApkVersion ?? '1.0.0').trim() || '1.0.0';
  const apkNotes = (siteSettings.androidApkNotes ?? '').trim();
  const pcAppUrl = getSafeDownloadUrl(siteSettings.pcAppUrl);
  const pcAppVersion = (siteSettings.pcAppVersion ?? '1.0.0').trim() || '1.0.0';
  const pcAppNotes = (siteSettings.pcAppNotes ?? '').trim();
  const backendOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-production-domain.com';

  function copyApkLink() {
    if (!apkUrl) return;
    void navigator.clipboard?.writeText(apkUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  }

  function copyPcLink() {
    if (!pcAppUrl) return;
    void navigator.clipboard?.writeText(pcAppUrl);
    setCopiedPcLink(true);
    setTimeout(() => setCopiedPcLink(false), 1800);
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Main User-Facing Android APK Download Card */}
      <div className="ios-glass-card rounded-[26px] overflow-hidden grid grid-cols-1 md:grid-cols-12">
        <div className="md:col-span-5">
          <img
            src="/src/assets/images/mobile_app_showcase_1797741017366.jpg"
            alt={`${siteSettings.siteName} Android app showcase`}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover min-h-[220px]"
          />
        </div>
        <div className="md:col-span-7 p-6 sm:p-7 flex flex-col justify-center space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <Smartphone className="h-4 w-4" />
              <span>Android APK for Download</span>
              <span className="rounded-full bg-blue-600/10 dark:bg-blue-400/15 px-2.5 py-0.5 font-mono text-[11px] tabular-nums">
                v{apkVersion}
              </span>
            </div>
            <button
              type="button"
              onClick={() => triggerManualUpdateCheck()}
              className="ios-press inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-500/30 bg-blue-50/80 dark:bg-blue-500/10 px-3 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Check for Updates</span>
            </button>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Download {siteSettings.siteName} for Android
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {apkNotes ||
                'Install the official Android app to place orders, track live delivery status, top up your PHP wallet, and message support directly from your phone.'}
            </p>
          </div>

          {apkUrl ? (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ios-press inline-flex items-center justify-center gap-2 rounded-full bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-600/30 hover:bg-blue-700 transition-colors"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Android APK</span>
                </a>
                <button
                  type="button"
                  onClick={copyApkLink}
                  className="ios-press inline-flex items-center gap-1.5 rounded-full border border-slate-300 dark:border-white/15 bg-white/70 dark:bg-white/5 px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
                </button>
              </div>

              <div className="rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <a
                  href={apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-[11px] text-blue-600 dark:text-blue-400 hover:underline truncate"
                >
                  {apkUrl}
                </a>
                <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-200 space-y-2">
              <p className="font-semibold">Android APK link is not set yet.</p>
              <p className="opacity-90">
                {isAdmin
                  ? 'Add your direct APK download URL inside Admin Panel → Settings so members can download the app immediately.'
                  : 'Please check back soon or contact support for the latest Android installer link.'}
              </p>
              {isAdmin && onGoToAdminSettings && (
                <button
                  type="button"
                  onClick={onGoToAdminSettings}
                  className="ios-press inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Set APK Link in Admin</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* PC / Computer App Download Card */}
      <div className="ios-glass-card rounded-[26px] p-6 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
            <Monitor className="h-4 w-4" />
            <span>PC / Computer App for Download</span>
            <span className="rounded-full bg-indigo-600/10 dark:bg-indigo-400/15 px-2.5 py-0.5 font-mono text-[11px] tabular-nums">
              v{pcAppVersion}
            </span>
          </div>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Windows · Mac · Desktop Browser
          </span>
        </div>

        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Use {siteSettings.siteName} on Your Computer
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {pcAppNotes ||
              'Download the desktop installer if available, install directly as a Desktop Web App in Chrome/Edge, or run the Android APK on PC using an emulator.'}
          </p>
        </div>

        {pcAppUrl ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={pcAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ios-press inline-flex items-center justify-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/30 hover:bg-indigo-700 transition-colors"
              >
                <Download className="h-4 w-4" />
                <span>Download for PC</span>
              </a>
              <button
                type="button"
                onClick={copyPcLink}
                className="ios-press inline-flex items-center gap-1.5 rounded-full border border-slate-300 dark:border-white/15 bg-white/70 dark:bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                {copiedPcLink ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedPcLink ? 'Link Copied' : 'Copy PC Link'}</span>
              </button>
            </div>

            <div className="rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <a
                href={pcAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline truncate"
              >
                {pcAppUrl}
              </a>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] p-4 text-xs text-slate-700 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="font-semibold">No standalone PC installer (.exe / .msi) linked yet.</p>
              <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                {isAdmin
                  ? 'Add a direct PC installer link inside Admin Panel → Settings, or let users install via Chrome/Edge or BlueStacks below.'
                  : 'You can still use the full app on Windows/Mac using Chrome/Edge or run the Android APK in an emulator below.'}
              </p>
            </div>
            {isAdmin && onGoToAdminSettings && (
              <button
                type="button"
                onClick={onGoToAdminSettings}
                className="ios-press inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Set PC Link in Admin</span>
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.04] p-4 space-y-1">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">Option A · Desktop Web App (No Emulator)</h3>
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
              Open this site in Chrome or Edge on PC, click the <strong className="font-semibold">Install app</strong> icon in the address bar (or Menu → Save and share → Install), and launch it like a native Windows/Mac app.
            </p>
          </div>
          <div className="rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.04] p-4 space-y-1">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">Option B · Run Android .APK on PC</h3>
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
              PCs cannot run <code className="font-mono">.apk</code> files natively. Install an Android emulator like <strong className="font-semibold">BlueStacks</strong> or <strong className="font-semibold">LDPlayer</strong>, then double-click the downloaded APK file above to open it on your computer.
            </p>
          </div>
        </div>
      </div>

      {/* Simple 3-Step Install Guide for Users */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="ios-glass-card rounded-[22px] p-5 space-y-1.5">
          <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">01</span>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Download the APK</h3>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Tap the Download Android APK button above using Chrome or your Android browser to save the installer.
          </p>
        </div>
        <div className="ios-glass-card rounded-[22px] p-5 space-y-1.5">
          <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">02</span>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Allow & Install</h3>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Open the downloaded file. If prompted, allow your browser to install apps from this source, then tap Install.
          </p>
        </div>
        <div className="ios-glass-card rounded-[22px] p-5 space-y-1.5">
          <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">03</span>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Sign In & Boost</h3>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Log in with the same email and password you use on the website—your wallet balance and orders sync automatically.
          </p>
        </div>
      </div>

      {/* Developer Setup Info (Visible to Admins Only) */}
      {isAdmin && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="ios-glass-card rounded-[22px] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Server className="h-4 w-4 text-blue-600" />
              <span>Admin · Shared Backend URL</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Set <code className="font-mono">VITE_API_BASE_URL</code> in GitHub Actions secrets when building your APK:
            </p>
            <pre className="rounded-xl bg-slate-950 p-3 font-mono text-xs text-slate-100 overflow-x-auto">
              {`VITE_API_BASE_URL=${backendOrigin}`}
            </pre>
          </div>

          <div className="ios-glass-card rounded-[22px] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <GitBranch className="h-4 w-4 text-blue-600" />
              <span>Admin · Build Pipeline</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Run <code className="font-mono">Build PROBOOSTPH Android APK</code> in GitHub Actions, upload the APK file, and paste its download link in Admin Panel → Settings.
            </p>
            <pre className="rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100 overflow-x-auto">
{`npm run build && npx cap sync android
cd android && ./gradlew assembleDebug`}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
