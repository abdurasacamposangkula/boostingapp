import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Trash2, Plus, Send, Loader2, Save, Lock, Palette, Check } from 'lucide-react';
import { apiRequest, formatPHP } from '../../lib/api-client.ts';
import {
  THEME_MODE_OPTIONS,
  THEME_PRESETS,
  applyThemePresetToDocument,
  normalizeThemeMode,
  normalizeThemePreset,
  type ThemeModePolicy,
  type ThemePresetId,
} from '../../lib/app-themes.ts';
import { StatusText } from '../StatusText.tsx';
import { AdminCaptionChat } from './AdminCaptionChat.tsx';
import type {
  AnnouncementItem,
  PaymentMethodItem,
  SiteSettings,
  TicketItem,
  TransactionItem,
} from '../../types.ts';

interface AdminPaymentsTabProps {
  transactions: TransactionItem[];
  paymentMethods: PaymentMethodItem[];
  isSuperAdmin: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminPaymentsTab({
  transactions,
  paymentMethods,
  isSuperAdmin,
  onRefresh,
  onNotify,
}: AdminPaymentsTabProps) {
  const [statusFilter, setStatusFilter] = useState('All');
  const [busyId, setBusyId] = useState<number | null>(null);

  // Payment method editor
  const [editingMethod, setEditingMethod] = useState<PaymentMethodItem | null>(null);
  const [pmName, setPmName] = useState('');
  const [pmAcctName, setPmAcctName] = useState('CHOCOPH Billing');
  const [pmDetails, setPmDetails] = useState('');
  const [pmInstructions, setPmInstructions] = useState('');
  const [pmMin, setPmMin] = useState('20');
  const [pmMax, setPmMax] = useState('100000');

  const deposits = transactions.filter((t) => {
    if (t.type !== 'deposit') return false;
    return statusFilter === 'All' || t.status === statusFilter;
  });

  async function decideDeposit(txId: number, decision: 'approve' | 'reject') {
    setBusyId(txId);
    try {
      await apiRequest(`/api/admin/deposits/${txId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      onNotify(`Deposit #${txId} ${decision === 'approve' ? 'approved and credited' : 'rejected'}.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to process deposit.', true);
    } finally {
      setBusyId(null);
    }
  }

  function startEditMethod(pm: PaymentMethodItem) {
    setEditingMethod(pm);
    setPmName(pm.name);
    setPmAcctName(pm.accountName);
    setPmDetails(pm.accountDetails);
    setPmInstructions(pm.instructions);
    setPmMin(String(Number(pm.minAmount)));
    setPmMax(String(Number(pm.maxAmount)));
  }

  function clearMethodForm() {
    setEditingMethod(null);
    setPmName('');
    setPmAcctName('CHOCOPH Billing');
    setPmDetails('');
    setPmInstructions('');
    setPmMin('20');
    setPmMax('100000');
  }

  async function saveMethod(e: FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        name: pmName.trim(),
        accountName: pmAcctName.trim(),
        accountDetails: pmDetails.trim(),
        instructions: pmInstructions.trim(),
        minAmount: Number(pmMin),
        maxAmount: Number(pmMax),
        isActive: editingMethod ? editingMethod.isActive : true,
      };
      if (editingMethod) {
        await apiRequest(`/api/admin/payment-methods/${editingMethod.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onNotify(`Payment method "${payload.name}" updated.`);
      } else {
        await apiRequest('/api/admin/payment-methods', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(`Payment method "${payload.name}" added.`);
      }
      clearMethodForm();
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save payment method.', true);
    }
  }

  async function toggleMethod(pm: PaymentMethodItem) {
    await apiRequest(`/api/admin/payment-methods/${pm.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !pm.isActive }),
    });
    onRefresh();
  }

  async function deleteMethod(id: number) {
    await apiRequest(`/api/admin/payment-methods/${id}`, { method: 'DELETE' });
    onNotify('Payment method deleted.');
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Deposit Verification Queue
          </h3>
          <div className="flex gap-1">
            {['All', 'Pending', 'Completed', 'Rejected'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Method & Reference</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {deposits.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No deposit requests matching this filter.
                  </td>
                </tr>
              ) : (
                deposits.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 px-4 font-mono">#{tx.id}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-white">{tx.userName}</div>
                      <div className="text-slate-400">{tx.userEmail}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-medium">{tx.paymentMethod}</span> ·{' '}
                      <span className="font-mono">{tx.referenceNo}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatPHP(tx.amount)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={tx.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {tx.status === 'Pending' ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={() => void decideDeposit(tx.id, 'approve')}
                            className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={() => void decideDeposit(tx.id, 'reject')}
                            className="font-semibold text-rose-700 dark:text-rose-400 hover:underline"
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-slate-400">Processed</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Methods Configuration (Super Admin Only) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {isSuperAdmin && editingMethod
                ? `Edit Payment Account: ${editingMethod.name}`
                : 'Configure Payment Accounts (Shown on Add Funds)'}
            </h3>
            {!isSuperAdmin && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                <Lock className="h-3 w-3" />
                <span>Super Admin Only</span>
              </span>
            )}
          </div>
          {isSuperAdmin && editingMethod && (
            <button type="button" onClick={clearMethodForm} className="text-xs text-slate-500 hover:underline">
              Cancel edit
            </button>
          )}
        </div>

        {isSuperAdmin ? (
          <form onSubmit={saveMethod} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <input
              required
              value={pmName}
              onChange={(e) => setPmName(e.target.value)}
              placeholder="Method (e.g. GCash, Maya, GoTyme)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
            <input
              required
              value={pmAcctName}
              onChange={(e) => setPmAcctName(e.target.value)}
              placeholder="Account Name"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
            <input
              required
              value={pmDetails}
              onChange={(e) => setPmDetails(e.target.value)}
              placeholder="Mobile / Bank Account No."
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                required
                value={pmMin}
                onChange={(e) => setPmMin(e.target.value)}
                placeholder="Min ₱"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono"
              />
              <input
                type="number"
                required
                value={pmMax}
                onChange={(e) => setPmMax(e.target.value)}
                placeholder="Max ₱"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono"
              />
            </div>
            <input
              required
              value={pmInstructions}
              onChange={(e) => setPmInstructions(e.target.value)}
              placeholder="Instructions shown to users when funding wallet"
              className="sm:col-span-2 lg:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {editingMethod ? 'Update Method' : 'Add Method'}
            </button>
          </form>
        ) : (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
            <Lock className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Only the <strong>Super Admin</strong> can add, edit, disable, or delete payment accounts. Sub-admins can view accounts below and verify deposits above.
            </span>
          </div>
        )}

        <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-3">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 pr-3">Method</th>
                <th className="py-2 pr-3">Account</th>
                <th className="py-2 pr-3 text-right">Limits</th>
                <th className="py-2 pr-3">Status</th>
                {isSuperAdmin && <th className="py-2 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {paymentMethods.map((pm) => (
                <tr key={pm.id}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">{pm.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px]">
                    {pm.accountName} · {pm.accountDetails}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                    ₱{Number(pm.minAmount).toLocaleString()}–₱{Number(pm.maxAmount).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-3">
                    {isSuperAdmin ? (
                      <button type="button" onClick={() => void toggleMethod(pm)}>
                        <StatusText status={pm.isActive ? 'Active' : 'Suspended'} />
                      </button>
                    ) : (
                      <StatusText status={pm.isActive ? 'Active' : 'Suspended'} />
                    )}
                  </td>
                  {isSuperAdmin && (
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => startEditMethod(pm)}
                        className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteMethod(pm.id)}
                        className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface AdminTicketsTabProps {
  tickets: TicketItem[];
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminTicketsTab({ tickets, onRefresh, onNotify }: AdminTicketsTabProps) {
  const [filter, setFilter] = useState('All');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  const visible = tickets.filter((t) => filter === 'All' || t.status === filter);
  const active = visible.find((t) => t.id === selectedId) ?? visible[0] ?? null;

  async function sendReply(e: FormEvent) {
    e.preventDefault();
    if (!active || !reply.trim()) return;
    setSending(true);
    try {
      await apiRequest(`/api/tickets/${active.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message: reply.trim() }),
      });
      setReply('');
      onNotify(`Reply sent to ticket #${active.id}.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to send reply.', true);
    } finally {
      setSending(false);
    }
  }

  async function updateTicket(id: number, payload: { status?: string; priority?: string }) {
    await apiRequest(`/api/admin/tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    onRefresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-1">
        {['All', 'Open', 'Answered', 'Closed'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilter(st)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              filter === st
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[420px]">
        <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
          {visible.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No tickets found.</div>
          ) : (
            visible.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={`w-full text-left p-4 ${
                  active?.id === t.id
                    ? 'bg-blue-50/70 dark:bg-blue-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-slate-500">#{t.id}</span>
                  <StatusText status={t.status} />
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {t.subject}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {t.userName} · {t.priority}
                </p>
              </button>
            ))
          )}
        </div>

        <div className="md:col-span-8 flex flex-col">
          {active ? (
            <>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {active.subject}
                  </p>
                  <p className="text-xs text-slate-500">
                    {active.userName} ({active.userEmail}) · {active.category}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <select
                    value={active.priority}
                    onChange={(e) => void updateTicket(active.id, { priority: e.target.value })}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                  >
                    <option>Low</option>
                    <option>Normal</option>
                    <option>High</option>
                  </select>
                  <select
                    value={active.status}
                    onChange={(e) => void updateTicket(active.id, { status: e.target.value })}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                  >
                    <option>Open</option>
                    <option>Answered</option>
                    <option>Closed</option>
                  </select>
                </div>
              </div>
              <div className="flex-1 p-4 space-y-3 max-h-80 overflow-y-auto">
                {active.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg p-3 text-xs ${
                      m.senderRole === 'admin'
                        ? 'bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50'
                        : 'bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex justify-between text-slate-500 mb-1">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {m.senderName} ({m.senderRole})
                      </span>
                      <span className="font-mono">
                        {new Date(m.createdAt).toLocaleString('en-PH', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{m.message}</p>
                  </div>
                ))}
              </div>
              <form
                onSubmit={sendReply}
                className="border-t border-slate-200 dark:border-slate-800 p-3 flex gap-2"
              >
                <input
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Write administrator reply..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={sending || !reply.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  <span>Reply</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
              Select a ticket to read and respond.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface AdminAnnouncementsTabProps {
  announcements: AnnouncementItem[];
  siteName?: string;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminAnnouncementsTab({
  announcements,
  siteName,
  onRefresh,
  onNotify,
}: AdminAnnouncementsTabProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Service Update');
  const [body, setBody] = useState('');

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category: category.trim(),
          body: body.trim(),
          isPublished: true,
        }),
      });
      setTitle('');
      setBody('');
      onNotify('Announcement published.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to publish announcement.', true);
    }
  }

  async function togglePublish(ann: AnnouncementItem) {
    await apiRequest(`/api/admin/announcements/${ann.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPublished: !(ann.isPublished ?? true) }),
    });
    onRefresh();
  }

  async function deleteAnn(id: number) {
    await apiRequest(`/api/admin/announcements/${id}`, { method: 'DELETE' });
    onNotify('Announcement deleted.');
    onRefresh();
  }

  return (
    <div className="space-y-5">
      <AdminCaptionChat
        siteName={siteName}
        onUseForNotice={(suggestedTitle, suggestedBody) => {
          setTitle(suggestedTitle);
          setBody(suggestedBody);
        }}
        onNotify={onNotify}
      />

      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Plus className="h-4 w-4 text-blue-600" />
          <span>Publish Panel Announcement</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Headline"
            className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          >
            <option>Service Update</option>
            <option>Payments</option>
            <option>API Update</option>
            <option>Promo</option>
            <option>Maintenance</option>
          </select>
          <textarea
            rows={2}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Details visible on landing page and member dashboard..."
            className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Publish Notice
        </button>
      </form>

      <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {announcements.map((a) => (
          <div key={a.id} className="p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <div className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                {a.category} · {(a.isPublished ?? true) ? 'Published' : 'Hidden'}
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{a.title}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{a.body}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0 text-xs">
              <button
                type="button"
                onClick={() => void togglePublish(a)}
                className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium"
              >
                {(a.isPublished ?? true) ? 'Hide' : 'Publish'}
              </button>
              <button
                type="button"
                onClick={() => void deleteAnn(a.id)}
                className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface AdminSettingsTabProps {
  settings: SiteSettings;
  onUpdated: (next: SiteSettings) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminSettingsTab({ settings, onUpdated, onNotify }: AdminSettingsTabProps) {
  const [siteName, setSiteName] = useState(settings.siteName);
  const [siteTagline, setSiteTagline] = useState(settings.siteTagline);
  const [supportEmail, setSupportEmail] = useState(settings.supportEmail);
  const [allowRegistration, setAllowRegistration] = useState(settings.allowRegistration);
  const [androidApkUrl, setAndroidApkUrl] = useState(settings.androidApkUrl ?? '');
  const [androidApkVersion, setAndroidApkVersion] = useState(settings.androidApkVersion ?? '1.0.0');
  const [androidApkNotes, setAndroidApkNotes] = useState(settings.androidApkNotes ?? '');
  const [pcAppUrl, setPcAppUrl] = useState(settings.pcAppUrl ?? '');
  const [pcAppVersion, setPcAppVersion] = useState(settings.pcAppVersion ?? '1.0.0');
  const [pcAppNotes, setPcAppNotes] = useState(settings.pcAppNotes ?? '');
  const [themePreset, setThemePreset] = useState<ThemePresetId>(
    normalizeThemePreset(settings.themePreset),
  );
  const [themeMode, setThemeMode] = useState<ThemeModePolicy>(
    normalizeThemeMode(settings.themeMode),
  );
  const [savingTheme, setSavingTheme] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSiteName(settings.siteName);
    setSiteTagline(settings.siteTagline);
    setSupportEmail(settings.supportEmail);
    setAllowRegistration(settings.allowRegistration);
    setAndroidApkUrl(settings.androidApkUrl ?? '');
    setAndroidApkVersion(settings.androidApkVersion ?? '1.0.0');
    setAndroidApkNotes(settings.androidApkNotes ?? '');
    setPcAppUrl(settings.pcAppUrl ?? '');
    setPcAppVersion(settings.pcAppVersion ?? '1.0.0');
    setPcAppNotes(settings.pcAppNotes ?? '');
    setThemePreset(normalizeThemePreset(settings.themePreset));
    setThemeMode(normalizeThemeMode(settings.themeMode));
  }, [
    settings.siteName,
    settings.siteTagline,
    settings.supportEmail,
    settings.allowRegistration,
    settings.androidApkUrl,
    settings.androidApkVersion,
    settings.androidApkNotes,
    settings.pcAppUrl,
    settings.pcAppVersion,
    settings.pcAppNotes,
    settings.themePreset,
    settings.themeMode,
  ]);

  function previewTheme(nextPreset: ThemePresetId) {
    setThemePreset(nextPreset);
    applyThemePresetToDocument(nextPreset);
  }

  async function saveThemeNow(overridePreset?: ThemePresetId, overrideMode?: ThemeModePolicy) {
    const nextPreset = overridePreset ?? themePreset;
    const nextMode = overrideMode ?? themeMode;
    setSavingTheme(true);
    try {
      const res = await apiRequest<{ settings: SiteSettings }>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          siteName: siteName.trim() || settings.siteName,
          siteTagline: siteTagline.trim() || settings.siteTagline,
          supportEmail: supportEmail.trim(),
          allowRegistration,
          androidApkUrl: androidApkUrl.trim(),
          androidApkVersion: androidApkVersion.trim() || '1.0.0',
          androidApkNotes: androidApkNotes.trim(),
          pcAppUrl: pcAppUrl.trim(),
          pcAppVersion: pcAppVersion.trim() || '1.0.0',
          pcAppNotes: pcAppNotes.trim(),
          themePreset: nextPreset,
          themeMode: nextMode,
        }),
      });
      onUpdated(res.settings);
      applyThemePresetToDocument(res.settings.themePreset);
      const label = THEME_PRESETS.find((t) => t.id === nextPreset)?.name ?? nextPreset;
      onNotify(`Theme "${label}" applied to all user dashboards.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save theme.', true);
    } finally {
      setSavingTheme(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ settings: SiteSettings }>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          siteName: siteName.trim(),
          siteTagline: siteTagline.trim(),
          supportEmail: supportEmail.trim(),
          allowRegistration,
          androidApkUrl: androidApkUrl.trim(),
          androidApkVersion: androidApkVersion.trim() || '1.0.0',
          androidApkNotes: androidApkNotes.trim(),
          pcAppUrl: pcAppUrl.trim(),
          pcAppVersion: pcAppVersion.trim() || '1.0.0',
          pcAppNotes: pcAppNotes.trim(),
          themePreset,
          themeMode,
        }),
      });
      onUpdated(res.settings);
      applyThemePresetToDocument(res.settings.themePreset);
      onNotify(`Saved branding, theme & app download settings for "${res.settings.siteName}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save site settings.', true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Website, User Dashboard Theme & App Downloads
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Changes apply immediately across the user dashboard, landing page, sidebar, App Downloads page, and mobile app.
        </p>
      </div>

      {/* Global User Dashboard Theme Picker */}
      <div className="ios-glass-card rounded-[24px] p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600/12 text-blue-600 dark:text-blue-400">
              <Palette className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                User Dashboard Theme
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Choose a color theme here — it automatically updates all member dashboards.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={savingTheme}
            onClick={() => void saveThemeNow()}
            className="ios-press inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
          >
            {savingTheme ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            <span>Apply to All Users</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {THEME_PRESETS.map((preset) => {
            const active = themePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => previewTheme(preset.id)}
                className={`ios-press text-left rounded-2xl border p-3 transition-all ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 ring-2 ring-blue-600/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center -space-x-1">
                    {preset.swatches.map((hex) => (
                      <span
                        key={hex}
                        className="h-5 w-5 rounded-full ring-2 ring-white dark:ring-slate-900"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  {active && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{preset.name}</p>
                  {preset.animated && (
                    <span className="rounded-full bg-blue-600/12 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                      Animated
                    </span>
                  )}
                </div>
                <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 mt-0.5">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-2">
          <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Default Light / Dark Mode for Users
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {THEME_MODE_OPTIONS.map((opt) => {
              const selected = themeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThemeMode(opt.id)}
                  className={`ios-press text-left rounded-xl border px-3 py-2 transition-colors ${
                    selected
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-950/40 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="text-[10px] opacity-80 mt-0.5">{opt.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="ios-glass-card rounded-[24px] p-5 space-y-4 text-xs"
      >
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Website / App Name
          </label>
          <input
            required
            minLength={2}
            maxLength={60}
            value={siteName}
            onChange={(e) => setSiteName(e.target.value)}
            placeholder="e.g. PROBOOSTPH"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Tagline / Subtitle
          </label>
          <input
            required
            minLength={2}
            maxLength={120}
            value={siteTagline}
            onChange={(e) => setSiteTagline(e.target.value)}
            placeholder="Social Media Marketing Panel"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Support Email
          </label>
          <input
            type="email"
            maxLength={160}
            value={supportEmail}
            onChange={(e) => setSupportEmail(e.target.value)}
            placeholder="support@yourdomain.com"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <label className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 cursor-pointer">
          <input
            type="checkbox"
            checked={allowRegistration}
            onChange={(e) => setAllowRegistration(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">
              Allow New Account Registration (Instant Login — No Email OTP)
            </p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
              When enabled, newly registered users skip email verification / OTP and are signed in automatically straight to their dashboard.
            </p>
          </div>
        </label>

        {/* Android APK Download Section */}
        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-3">
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">
              Android APK for Download (User Dashboard)
            </h4>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Paste your direct HTTPS APK link (GitHub Releases, Google Drive, MediaFire, or server URL) so users can download your app right from their dashboard.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                APK Download Link (HTTPS)
              </label>
              <input
                type="url"
                maxLength={500}
                value={androidApkUrl}
                onChange={(e) => setAndroidApkUrl(e.target.value)}
                placeholder="https://github.com/you/repo/releases/latest/download/app-debug.apk"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                App Version
              </label>
              <input
                maxLength={40}
                value={androidApkVersion}
                onChange={(e) => setAndroidApkVersion(e.target.value)}
                placeholder="1.0.0"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Download Note / Release Info (optional)
            </label>
            <input
              maxLength={500}
              value={androidApkNotes}
              onChange={(e) => setAndroidApkNotes(e.target.value)}
              placeholder="e.g. Works on Android 8.0+. Fast order tracking & instant balance sync."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
        </div>

        {/* PC / Computer App Download Section */}
        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-3">
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">
              PC / Computer App for Download (Windows / Desktop)
            </h4>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Paste a direct HTTPS link for your PC installer (.exe, .msi, .zip, GitHub Releases, Google Drive, or MediaFire). Computers cannot natively open .apk files without an Android emulator.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                PC Installer Link (HTTPS)
              </label>
              <input
                type="url"
                maxLength={500}
                value={pcAppUrl}
                onChange={(e) => setPcAppUrl(e.target.value)}
                placeholder="https://github.com/you/repo/releases/latest/download/setup.exe"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                PC Version
              </label>
              <input
                maxLength={40}
                value={pcAppVersion}
                onChange={(e) => setPcAppVersion(e.target.value)}
                placeholder="1.0.0"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              PC Release Note (optional)
            </label>
            <input
              maxLength={500}
              value={pcAppNotes}
              onChange={(e) => setPcAppNotes(e.target.value)}
              placeholder="e.g. Windows 10/11 64-bit installer. Fast dashboard & full admin/order access."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Live Header Preview</span>
          <span className="font-display text-sm font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
            {siteName.trim() || 'PROBOOSTPH'}
          </span>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={saving}
            className="ios-press inline-flex items-center gap-2 rounded-full bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>Save Branding & App Settings</span>
          </button>
        </div>
      </form>
    </div>
  );
}
