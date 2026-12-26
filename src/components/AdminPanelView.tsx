import { useMemo, useState, type FormEvent } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from 'recharts';
import {
  RefreshCw,
  Search,
  Pencil,
  CheckSquare,
  Square,
  X,
  Loader2,
  Shield,
  UserCheck,
  UserX,
  KeyRound,
  Copy,
  Menu,
  BarChart3,
  ListOrdered,
  ShoppingBag,
  FolderTree,
  CloudDownload,
  Wallet,
  Users,
  MessageSquare,
  Megaphone,
  Settings,
  Download,
  ReceiptText,
  Wrench,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Ticket,
} from 'lucide-react';
import { apiRequest, formatPHP, setSessionToken } from '../lib/api-client.ts';
import { hasAdminPermission, isSuperAdmin, type AdminPermission } from '../lib/admin-permissions.ts';
import { downloadCsv } from '../lib/csv-export.ts';
import { StatusText } from './StatusText.tsx';
import { AdminCategoriesTab, AdminServicesTab } from './admin/AdminCatalogTabs.tsx';
import { AdminProviderFetcherTab } from './admin/AdminProviderFetcherTab.tsx';
import {
  AdminAnnouncementsTab,
  AdminPaymentsTab,
  AdminSettingsTab,
  AdminTicketsTab,
} from './admin/AdminOperationsTabs.tsx';
import { AdminToolsTab, AdminTransactionsTab } from './admin/AdminExtraTabs.tsx';
import { AdminManageAdminsTab } from './admin/AdminManageAdminsTab.tsx';
import { AdminVouchersTab } from './admin/AdminVouchersTab.tsx';
import type { AdminOverviewResponse, OrderItem, ServiceItem, SiteSettings, UserProfile } from '../types.ts';

interface AdminPanelViewProps {
  currentUser: UserProfile;
  overview: AdminOverviewResponse | null;
  loading: boolean;
  siteSettings: SiteSettings;
  onSettingsChanged: (next: SiteSettings) => void;
  onCurrentUserUpdated: (next: UserProfile) => void;
  onRefresh: () => void;
}

type AdminTab = AdminPermission | 'admins';

export function AdminPanelView({
  currentUser,
  overview,
  loading,
  siteSettings,
  onSettingsChanged,
  onCurrentUserUpdated,
  onRefresh,
}: AdminPanelViewProps) {
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null);

  // Orders manager state
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('All');
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<number>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<'Processing' | 'In Progress' | 'Completed' | 'Canceled'>('Processing');
  const [runningBulkOrders, setRunningBulkOrders] = useState(false);
  const [sendingOrderId, setSendingOrderId] = useState<number | null>(null);
  const [syncingOrderId, setSyncingOrderId] = useState<number | null>(null);
  const [editingOrder, setEditingOrder] = useState<{
    id: number;
    status: string;
    startCount: string;
    remains: string;
    link: string;
    issuePartialRefund: boolean;
    refillRequested: boolean;
  } | null>(null);

  // Users manager state
  const USERS_PER_PAGE = 50;
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('All');
  const [userPage, setUserPage] = useState(1);
  const [adjustUser, setAdjustUser] = useState<UserProfile | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('500');
  const [adjustReason, setAdjustReason] = useState('Manual balance credit');
  const [resetLinkResult, setResetLinkResult] = useState<{
    email: string;
    resetUrl: string;
    expiresAt: string;
  } | null>(null);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserPassword, setEditUserPassword] = useState('');
  const [showEditUserPassword, setShowEditUserPassword] = useState(false);
  const [savingUserCreds, setSavingUserCreds] = useState(false);

  const notify = (text: string, isError = false) => setFeedback({ text, isError });

  const filteredOrders = useMemo(() => {
    if (!overview) return [];
    const q = orderSearch.trim().toLowerCase();
    return overview.orders.filter((o) => {
      const okStatus =
        orderStatusFilter === 'All' ||
        (orderStatusFilter === 'Refill' ? o.refillRequested : o.status === orderStatusFilter);
      const okQ =
        !q ||
        String(o.id).includes(q) ||
        o.serviceName.toLowerCase().includes(q) ||
        o.link.toLowerCase().includes(q) ||
        (o.userEmail ?? '').toLowerCase().includes(q) ||
        (o.userName ?? '').toLowerCase().includes(q);
      return okStatus && okQ;
    });
  }, [overview, orderSearch, orderStatusFilter]);

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const rawQ = userSearch.trim().toLowerCase();
    const q = rawQ.startsWith('@') ? rawQ.slice(1) : rawQ;
    return overview.users.filter((u) => {
      const okRole = userRoleFilter === 'All' || u.role === userRoleFilter;
      const username = (u.email.split('@')[0] ?? '').toLowerCase();
      const okQ =
        !q ||
        String(u.id).includes(q) ||
        username.includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q);
      return okRole && okQ;
    });
  }, [overview, userSearch, userRoleFilter]);

  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / USERS_PER_PAGE));
  const safeUserPage = Math.min(userPage, totalUserPages);
  const pagedUsers = useMemo(() => {
    const start = (safeUserPage - 1) * USERS_PER_PAGE;
    return filteredUsers.slice(start, start + USERS_PER_PAGE);
  }, [filteredUsers, safeUserPage]);

  const serviceById = useMemo(() => {
    const map = new Map<number, ServiceItem>();
    if (overview) {
      for (const s of overview.services) map.set(s.id, s);
    }
    return map;
  }, [overview]);

  const unreadableProviders = useMemo(() => {
    if (!overview) return [];
    return overview.providers.filter((p) => p.isActive && p.keyReadable === false);
  }, [overview]);

  if (loading && !overview) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        Loading administrator console...
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
        Admin data could not be loaded. Confirm your account has administrator access.
      </div>
    );
  }

  function openOrderEditor(o: OrderItem) {
    setEditingOrder({
      id: o.id,
      status: o.status,
      startCount: String(o.startCount),
      remains: String(o.remains),
      link: o.link,
      issuePartialRefund: true,
      refillRequested: o.refillRequested,
    });
  }

  async function saveOrderEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingOrder) return;
    try {
      await apiRequest(`/api/admin/orders/${editingOrder.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editingOrder.status,
          startCount: Number(editingOrder.startCount) || 0,
          remains: Number(editingOrder.remains) || 0,
          link: editingOrder.link.trim(),
          refillRequested: editingOrder.refillRequested,
          issuePartialRefund: editingOrder.issuePartialRefund,
        }),
      });
      notify(`Order #${editingOrder.id} updated.`);
      setEditingOrder(null);
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update order.', true);
    }
  }

  async function applyBulkOrders() {
    if (selectedOrderIds.size === 0) return;
    setRunningBulkOrders(true);
    try {
      const res = await apiRequest<{ updatedCount: number }>('/api/admin/orders/bulk', {
        method: 'POST',
        body: JSON.stringify({
          orderIds: Array.from(selectedOrderIds),
          status: bulkStatus,
        }),
      });
      notify(`Updated ${res.updatedCount} selected order(s) to ${bulkStatus}.`);
      setSelectedOrderIds(new Set());
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk order update failed.', true);
    } finally {
      setRunningBulkOrders(false);
    }
  }

  async function sendOrderToProvider(orderId: number) {
    setSendingOrderId(orderId);
    try {
      const res = await apiRequest<{ order: OrderItem }>(`/api/admin/orders/${orderId}/send-provider`, {
        method: 'POST',
      });
      notify(`Order #${orderId} sent to ${res.order.providerName ?? 'provider'} (Remote #${res.order.providerOrderId}).`);
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to send order to provider.', true);
      onRefresh();
    } finally {
      setSendingOrderId(null);
    }
  }

  async function syncOrderStatus(orderId: number) {
    setSyncingOrderId(orderId);
    try {
      const res = await apiRequest<{ order: OrderItem }>(`/api/admin/orders/${orderId}/sync-status`, {
        method: 'POST',
      });
      notify(`Order #${orderId} synced: ${res.order.status} (Remains: ${res.order.remains}).`);
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to sync order status.', true);
    } finally {
      setSyncingOrderId(null);
    }
  }

  async function submitBalanceAdjust(e: FormEvent) {
    e.preventDefault();
    if (!adjustUser) return;
    try {
      await apiRequest(`/api/admin/users/${adjustUser.id}/balance`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(adjustAmount),
          reason: adjustReason.trim(),
        }),
      });
      notify(`Balance updated for ${adjustUser.email}.`);
      setAdjustUser(null);
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to adjust balance.', true);
    }
  }

  async function patchUser(u: UserProfile, payload: { role?: string; status?: string }) {
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      notify(`Updated ${u.email}.`);
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update user.', true);
    }
  }

  async function generateResetLink(u: UserProfile) {
    try {
      const res = await apiRequest<{
        email: string;
        token: string;
        resetUrl: string;
        expiresAt: string;
      }>(`/api/admin/users/${u.id}/reset-token`, { method: 'POST' });
      setResetLinkResult({
        email: res.email,
        resetUrl: res.resetUrl,
        expiresAt: res.expiresAt,
      });
      notify(`Generated 30-minute single-use reset link for ${res.email}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to generate reset link.', true);
    }
  }

  function openUserEditor(u: UserProfile) {
    setEditingUser(u);
    setEditUserName(u.name);
    setEditUserEmail(u.email);
    setEditUserPassword('');
    setShowEditUserPassword(false);
  }

  async function saveUserCredentials(e: FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUserCreds(true);
    try {
      const res = await apiRequest<{ user: UserProfile; token?: string }>(
        `/api/admin/users/${editingUser.id}/credentials`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: editUserName.trim(),
            email: editUserEmail.trim().toLowerCase(),
            password: editUserPassword,
          }),
        },
      );
      if (res.token && editingUser.id === currentUser.id) {
        setSessionToken(res.token);
      }
      if (editingUser.id === currentUser.id) {
        onCurrentUserUpdated(res.user);
      }
      notify(
        `Updated login for ${res.user.email}.${editUserPassword ? ' New password saved.' : ''}`,
      );
      setEditingUser(null);
      setEditUserPassword('');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update user login.', true);
    } finally {
      setSavingUserCreds(false);
    }
  }

  const m = overview.metrics;
  const owner = isSuperAdmin(currentUser);

  const allTabs: Array<{
    id: AdminTab;
    label: string;
    badge?: number;
    icon: typeof BarChart3;
  }> = [
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'orders', label: 'Orders', badge: m.pendingOrders, icon: ListOrdered },
    { id: 'services', label: 'Services', badge: m.totalServices, icon: ShoppingBag },
    { id: 'categories', label: 'Categories', badge: m.totalCategories, icon: FolderTree },
    { id: 'providers', label: 'API Providers', icon: CloudDownload },
    { id: 'deposits', label: 'Deposits', badge: m.pendingDeposits, icon: Wallet },
    { id: 'vouchers', label: 'Vouchers', icon: Ticket },
    { id: 'transactions', label: 'Ledger', badge: overview.transactions.length, icon: ReceiptText },
    { id: 'users', label: 'Users', badge: m.totalUsers, icon: Users },
    { id: 'tickets', label: 'Tickets', badge: m.openTickets, icon: MessageSquare },
    { id: 'announcements', label: 'Notices', icon: Megaphone },
    { id: 'tools', label: 'Cleanup Tools', icon: Wrench },
    { id: 'settings', label: 'Settings', icon: Settings },
    ...(owner
      ? [
          {
            id: 'admins' as AdminTab,
            label: 'Manage Admins',
            badge: overview.users.filter((u) => u.role === 'admin' || u.role === 'subadmin').length,
            icon: ShieldCheck,
          },
        ]
      : []),
  ];

  const tabs = allTabs.filter((t) =>
    t.id === 'admins' ? owner : hasAdminPermission(currentUser, t.id),
  );

  if (tabs.length === 0) {
    return (
      <div className="ios-glass-card rounded-2xl p-8 text-center text-sm text-slate-500">
        No admin sections are assigned to your account yet. Contact the Super Admin.
      </div>
    );
  }

  const effectiveTab: AdminTab = tabs.some((t) => t.id === tab) ? tab : tabs[0]!.id;
  const activeTabItem = tabs.find((t) => t.id === effectiveTab) ?? tabs[0]!;
  const ActiveTabIcon = activeTabItem.icon;

  return (
    <div className="space-y-5">
      {/* Admin Panel Header Bar with Hamburger Menu Button */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setAdminMenuOpen(true)}
            aria-label="Open admin sections menu"
            aria-expanded={adminMenuOpen}
            className="ios-glass-card ios-press inline-flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-white shrink-0"
          >
            <Menu className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">{activeTabItem.label}</span>
            {typeof activeTabItem.badge === 'number' && (
              <span className="rounded-full bg-slate-900/10 dark:bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                {activeTabItem.badge.toLocaleString()}
              </span>
            )}
          </button>

          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
            <ActiveTabIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Tap menu to switch admin section</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="ios-glass-card ios-press inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Liquid Glass Admin Sections Slide-Over Drawer */}
      {adminMenuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm"
            onClick={() => setAdminMenuOpen(false)}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Admin sections"
            className="relative z-10 flex w-72 max-w-[85vw] flex-col ios-glass-chrome border-r shadow-2xl"
          >
            <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200/60 dark:border-white/10">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Admin Menu</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tabs.length} management sections
                </p>
              </div>
              <button
                type="button"
                aria-label="Close admin menu"
                onClick={() => setAdminMenuOpen(false)}
                className="ios-press rounded-full p-1.5 text-slate-500 hover:bg-slate-900/5 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {tabs.map((t) => {
                const Icon = t.icon;
                const isActive = effectiveTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTab(t.id);
                      setAdminMenuOpen(false);
                    }}
                    className={`ios-press flex w-full items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </span>
                    {typeof t.badge === 'number' && (
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {t.badge.toLocaleString()}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Floating iOS Notification Banner */}
      {feedback && (
        <div
          className={`ios-glass-card flex items-center justify-between rounded-2xl px-4 py-3 text-xs font-semibold ${
            feedback.isError
              ? 'border-rose-300/70 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
              : 'border-emerald-300/70 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="ml-3 opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 1. Analytics — iPhone 18 Pro Command Center */}
      {effectiveTab === 'analytics' && (
        <div className="space-y-5">
          {/* Interactive Priority Queue Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => setTab('deposits')}
              className="ios-glass-card ios-press rounded-[24px] p-5 text-left"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Gross Revenue</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                {formatPHP(m.totalRevenue)}
              </p>
              <p className="mt-1.5 text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatPHP(m.totalDepositsApproved)} approved deposits
              </p>
            </button>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className="ios-glass-card ios-press rounded-[24px] p-5 text-left"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Orders Queue</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                {m.pendingOrders}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {m.inProgressOrders} running · {m.refillRequests} refills
              </p>
            </button>
            <button
              type="button"
              onClick={() => setTab(m.pendingDeposits > 0 ? 'deposits' : 'tickets')}
              className="ios-glass-card ios-press rounded-[24px] p-5 text-left"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Pending Actions</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                {m.pendingDeposits + m.openTickets}
              </p>
              <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400 tabular-nums">
                {m.pendingDeposits} deposits · {m.openTickets} tickets
              </p>
            </button>
            <button
              type="button"
              onClick={() => setTab('services')}
              className="ios-glass-card ios-press rounded-[24px] p-5 text-left"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Catalog & Users</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                {m.activeServices}/{m.totalServices}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {m.activeUsers} active · {m.suspendedUsers} suspended
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 ios-glass-card rounded-[24px] p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
                7-Day Panel Revenue
              </h3>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={overview.trend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="adminRevFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₱${v}`} />
                    <Tooltip formatter={(val) => [formatPHP(Number(val ?? 0)), 'Revenue']} />
                    <Area type="monotone" dataKey="revenue" stroke="#2563EB" strokeWidth={2} fill="url(#adminRevFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 ios-glass-card rounded-[24px] p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
                Top Platforms
              </h3>
              {overview.platformBreakdown.length === 0 ? (
                <p className="py-16 text-center text-xs text-slate-500">No order revenue yet.</p>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.platformBreakdown} layout="vertical" margin={{ left: 0, right: 12 }}>
                      <XAxis type="number" hide />
                      <YAxis type="category" dataKey="platform" width={78} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(val) => [formatPHP(Number(val ?? 0)), 'Revenue']} />
                      <Bar dataKey="revenue" fill="#2563EB" radius={[0, 4, 4, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {hasAdminPermission(currentUser, 'providers') && (
              <button
                type="button"
                onClick={() => setTab('providers')}
                className="ios-glass-card ios-press rounded-[22px] p-4 text-left hover:border-blue-500/50 transition-colors"
              >
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">Provider Sync</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                  Fetch Services & Categories
                </p>
              </button>
            )}
            {hasAdminPermission(currentUser, 'services') && (
              <button
                type="button"
                onClick={() => setTab('services')}
                className="ios-glass-card ios-press rounded-[22px] p-4 text-left hover:border-blue-500/50 transition-colors"
              >
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">Catalog Pricing</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                  Inline & Bulk Price Editor
                </p>
              </button>
            )}
            {hasAdminPermission(currentUser, 'deposits') && (
              <button
                type="button"
                onClick={() => setTab('deposits')}
                className="ios-glass-card ios-press rounded-[22px] p-4 text-left hover:border-blue-500/50 transition-colors"
              >
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">Billing</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                  Verify {m.pendingDeposits} Deposit(s)
                </p>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. Orders Manager */}
      {effectiveTab === 'orders' && (
        <div className="space-y-4">
          {unreadableProviders.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
              <span>
                <strong>API key needs re-save:</strong>{' '}
                {unreadableProviders.map((p) => p.name).join(', ')} — orders cannot be forwarded automatically until you re-paste the active API key and click Update Provider.
              </span>
              {hasAdminPermission(currentUser, 'providers') && (
                <button
                  type="button"
                  onClick={() => setTab('providers')}
                  className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                >
                  Open API Providers
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Order ID, email, link..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2 pl-8 pr-3 text-xs"
                />
              </div>
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              >
                <option value="All">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Processing">Processing</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Partial">Partial</option>
                <option value="Canceled">Canceled</option>
                <option value="Refill">Refill Requested</option>
              </select>
              <button
                type="button"
                disabled={filteredOrders.length === 0}
                onClick={() => {
                  downloadCsv(
                    `orders-${new Date().toISOString().slice(0, 10)}.csv`,
                    ['ID', 'Date', 'User', 'Email', 'Service', 'Platform', 'Link', 'Start', 'Qty', 'Remains', 'Charge PHP', 'Status'],
                    filteredOrders.map((o) => [
                      o.id,
                      o.createdAt,
                      o.userName ?? '',
                      o.userEmail ?? '',
                      o.serviceName,
                      o.platform,
                      o.link,
                      o.startCount,
                      o.quantity,
                      o.remains,
                      o.charge,
                      o.status,
                    ]),
                  );
                  notify(`Exported ${filteredOrders.length.toLocaleString()} order(s) to CSV.`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
            </div>

            {selectedOrderIds.size > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  {selectedOrderIds.size} selected →
                </span>
                <select
                  value={bulkStatus}
                  onChange={(e) => setBulkStatus(e.target.value as typeof bulkStatus)}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                >
                  <option value="Processing">Processing</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                  <option value="Canceled">Canceled (Refund)</option>
                </select>
                <button
                  type="button"
                  disabled={runningBulkOrders}
                  onClick={() => void applyBulkOrders()}
                  className="rounded-md bg-blue-600 px-3 py-1.5 font-semibold text-white"
                >
                  {runningBulkOrders ? 'Updating...' : 'Apply'}
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-3 w-10">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedOrderIds.size === filteredOrders.length) {
                          setSelectedOrderIds(new Set());
                        } else {
                          setSelectedOrderIds(new Set(filteredOrders.map((o) => o.id)));
                        }
                      }}
                    >
                      {filteredOrders.length > 0 && selectedOrderIds.size === filteredOrders.length ? (
                        <CheckSquare className="h-4 w-4 text-blue-600" />
                      ) : (
                        <Square className="h-4 w-4 text-slate-400" />
                      )}
                    </button>
                  </th>
                  <th className="py-3 px-3">ID</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">Service & Link</th>
                  <th className="py-3 px-3 text-right">Start / Qty / Remains</th>
                  <th className="py-3 px-3 text-right">Charge</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      No orders matching your filter.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => {
                    const checked = selectedOrderIds.has(o.id);
                    const liveSvc = serviceById.get(o.serviceId);
                    const linkedProviderName =
                      liveSvc && liveSvc.providerName && liveSvc.providerName !== 'Direct'
                        ? liveSvc.providerName
                        : o.providerName && o.providerName !== 'Direct'
                          ? o.providerName
                          : null;
                    const hasLinkedProvider = Boolean(
                      linkedProviderName &&
                        (!liveSvc || (liveSvc.providerName !== 'Direct' && liveSvc.providerServiceId)),
                    );
                    return (
                      <tr key={o.id} className={checked ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''}>
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrderIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(o.id)) next.delete(o.id);
                                else next.add(o.id);
                                return next;
                              });
                            }}
                          >
                            {checked ? (
                              <CheckSquare className="h-4 w-4 text-blue-600" />
                            ) : (
                              <Square className="h-4 w-4 text-slate-400" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-500">
                          <div>#{o.id}</div>
                          {o.providerOrderId ? (
                            <div className="text-[10px] text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                              {o.providerName || 'API'} #{o.providerOrderId}
                            </div>
                          ) : hasLinkedProvider ? (
                            <div className="text-[10px] text-amber-600 dark:text-amber-400 whitespace-nowrap">
                              Not sent ({linkedProviderName})
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900 dark:text-white">{o.userName}</div>
                          <div className="text-slate-400">{o.userEmail}</div>
                        </td>
                        <td className="py-3 px-3 max-w-[260px]">
                          <div className="font-medium truncate">{o.serviceName}</div>
                          <div className="text-slate-500 truncate">{o.link}</div>
                          {o.refillRequested && (
                            <div className="text-amber-700 dark:text-amber-400 font-medium">
                              Refill requested
                            </div>
                          )}
                          {o.providerError && (
                            <div className="mt-0.5 text-[10px] text-rose-600 dark:text-rose-400 whitespace-normal break-words leading-snug">
                              {o.providerError}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {o.startCount} / {o.quantity} / {o.remains}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {formatPHP(o.charge)}
                        </td>
                        <td className="py-3 px-3">
                          <StatusText status={o.status} />
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                          {o.providerOrderId ? (
                            <button
                              type="button"
                              disabled={syncingOrderId === o.id}
                              onClick={() => void syncOrderStatus(o.id)}
                              title="Sync status from provider"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                            >
                              {syncingOrderId === o.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3 w-3" />
                              )}
                              <span>Sync</span>
                            </button>
                          ) : o.status !== 'Canceled' && hasLinkedProvider ? (
                            <button
                              type="button"
                              disabled={sendingOrderId === o.id}
                              onClick={() => void sendOrderToProvider(o.id)}
                              title={o.providerError ? 'Retry sending order to API provider' : 'Send order to API provider'}
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold text-white disabled:opacity-50 ${
                                o.providerError
                                  ? 'bg-amber-600 hover:bg-amber-700'
                                  : 'bg-blue-600 hover:bg-blue-700'
                              }`}
                            >
                              {sendingOrderId === o.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <CloudDownload className="h-3 w-3" />
                              )}
                              <span>{o.providerError ? 'Retry' : 'Send'}</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => openOrderEditor(o)}
                            className="inline-flex items-center p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Services */}
      {effectiveTab === 'services' && (
        <AdminServicesTab
          categories={overview.categories}
          services={overview.services}
          onRefresh={onRefresh}
          onNotify={notify}
        />
      )}

      {/* 4. Categories */}
      {effectiveTab === 'categories' && (
        <AdminCategoriesTab
          categories={overview.categories}
          services={overview.services}
          onRefresh={onRefresh}
          onNotify={notify}
        />
      )}

      {/* 5. API Providers & Live Fetcher */}
      {effectiveTab === 'providers' && (
        <AdminProviderFetcherTab
          providers={overview.providers}
          onRefresh={onRefresh}
          onNotify={notify}
        />
      )}

      {/* 6. Deposits & Payment Methods */}
      {effectiveTab === 'deposits' && (
        <AdminPaymentsTab
          transactions={overview.transactions}
          paymentMethods={overview.paymentMethods}
          isSuperAdmin={owner}
          onRefresh={onRefresh}
          onNotify={notify}
        />
      )}

      {/* 6b. Vouchers Generator & Sheet */}
      {effectiveTab === 'vouchers' && (
        <AdminVouchersTab onNotify={notify} />
      )}

      {/* 7. Users Manager */}
      {effectiveTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-64 sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setUserPage(1);
                  }}
                  placeholder="Search @username, Gmail, name, ID..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2 pl-8 pr-8 text-xs"
                />
                {userSearch && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setUserSearch('');
                      setUserPage(1);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <select
                value={userRoleFilter}
                onChange={(e) => {
                  setUserRoleFilter(e.target.value);
                  setUserPage(1);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              >
                <option value="All">All Roles ({overview.users.length.toLocaleString()})</option>
                <option value="user">Members ({overview.users.filter((u) => u.role === 'user').length.toLocaleString()})</option>
                <option value="subadmin">Sub-Admins ({overview.users.filter((u) => u.role === 'subadmin').length.toLocaleString()})</option>
                <option value="admin">Super Admins ({overview.users.filter((u) => u.role === 'admin').length.toLocaleString()})</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="ios-glass-card rounded-full px-3 py-1.5 font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                {filteredUsers.length.toLocaleString()} {filteredUsers.length === 1 ? 'user' : 'users'}
              </span>
              <span className="ios-glass-card rounded-full px-3 py-1.5 font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                Wallet Liability: {formatPHP(overview.users.reduce((acc, u) => acc + (Number(u.balance) || 0), 0))}
              </span>
              <button
                type="button"
                disabled={filteredUsers.length === 0}
                onClick={() => {
                  downloadCsv(
                    `users-${new Date().toISOString().slice(0, 10)}.csv`,
                    ['ID', 'Name', 'Email', 'Role', 'Status', 'Balance PHP', 'Total Spent PHP', 'Joined'],
                    filteredUsers.map((u) => [
                      u.id,
                      u.name,
                      u.email,
                      u.role,
                      u.status,
                      u.balance,
                      u.totalSpent,
                      u.createdAt,
                    ]),
                  );
                  notify(`Exported ${filteredUsers.length.toLocaleString()} user(s) to CSV.`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          {adjustUser && (
            <form
              onSubmit={submitBalanceAdjust}
              className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end gap-3 text-xs"
            >
              <div>
                <label className="block text-slate-500 mb-1">
                  Adjust PHP balance for {adjustUser.email} (negative to debit)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono"
                />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-slate-500 mb-1">Reason</label>
                <input
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                />
              </div>
              <button type="submit" className="rounded-lg bg-blue-600 px-3.5 py-1.5 font-semibold text-white">
                Apply
              </button>
              <button
                type="button"
                onClick={() => setAdjustUser(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5"
              >
                Cancel
              </button>
            </form>
          )}

          {resetLinkResult && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    Single-use reset link for {resetLinkResult.email}
                  </p>
                  <p className="text-amber-800/80 dark:text-amber-300/80">
                    Expires at {new Date(resetLinkResult.expiresAt).toLocaleTimeString('en-PH')}. Share securely with the account owner.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setResetLinkResult(null)}
                  className="rounded p-1 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  readOnly
                  value={resetLinkResult.resetUrl}
                  className="flex-1 min-w-[220px] rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(resetLinkResult.resetUrl);
                    notify('Reset link copied to clipboard.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Link</span>
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4 text-right">Spent</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {pagedUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-slate-500">
                      No users matched &ldquo;{userSearch}&rdquo;. Try another username or Gmail address.
                    </td>
                  </tr>
                ) : (
                  pagedUsers.map((u) => {
                    const username = u.email.split('@')[0] ?? u.name;
                    return (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-mono">#{u.id}</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-900 dark:text-white">{u.name}</span>
                        <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                          @{username}
                        </span>
                      </div>
                      <div className="text-slate-400">{u.email}</div>
                    </td>
                    <td className="py-3 px-4 capitalize">{u.role}</td>
                    <td className="py-3 px-4">
                      <StatusText status={u.status === 'active' ? 'Active' : 'Suspended'} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatPHP(u.balance)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatPHP(u.totalSpent)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setAdjustUser(u)}
                        className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Balance
                      </button>
                      {(owner || (u.role !== 'admin' && u.role !== 'subadmin')) && (
                        <button
                          type="button"
                          title="Edit name, Gmail, or password"
                          onClick={() => openUserEditor(u)}
                          className="inline-flex items-center p-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Generate password reset link"
                        onClick={() => void generateResetLink(u)}
                        className="inline-flex items-center p-1 rounded text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                      {owner && u.role !== 'admin' && (
                        <button
                          type="button"
                          title={u.role === 'subadmin' ? 'Remove Sub-Admin role' : 'Promote to Full Admin'}
                          onClick={() =>
                            void patchUser(u, { role: u.role === 'subadmin' ? 'user' : 'admin' })
                          }
                          className="inline-flex items-center p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Shield className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {(owner || (u.role !== 'admin' && u.role !== 'subadmin')) && (
                        <button
                          type="button"
                          title={u.status === 'active' ? 'Suspend account' : 'Activate account'}
                          onClick={() =>
                            void patchUser(u, {
                              status: u.status === 'active' ? 'suspended' : 'active',
                            })
                          }
                          className={`inline-flex items-center p-1 rounded ${
                            u.status === 'active'
                              ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                              : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                          }`}
                        >
                          {u.status === 'active' ? (
                            <UserX className="h-3.5 w-3.5" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5" />
                          )}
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

          {filteredUsers.length > USERS_PER_PAGE && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
              <span>
                Showing{' '}
                <strong className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {((safeUserPage - 1) * USERS_PER_PAGE + 1).toLocaleString()}–
                  {Math.min(safeUserPage * USERS_PER_PAGE, filteredUsers.length).toLocaleString()}
                </strong>{' '}
                of{' '}
                <strong className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {filteredUsers.length.toLocaleString()}
                </strong>{' '}
                users
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeUserPage <= 1}
                  onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>
                <span className="font-mono tabular-nums px-1.5">
                  Page {safeUserPage} / {totalUserPages}
                </span>
                <button
                  type="button"
                  disabled={safeUserPage >= totalUserPages}
                  onClick={() => setUserPage((p) => Math.min(totalUserPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 8. Support Tickets */}
      {effectiveTab === 'tickets' && (
        <AdminTicketsTab
          tickets={overview.tickets}
          onRefresh={onRefresh}
          onNotify={notify}
        />
      )}

      {/* 9. Announcements */}
      {effectiveTab === 'announcements' && (
        <AdminAnnouncementsTab
          announcements={overview.announcements}
          siteName={(overview.settings ?? siteSettings).siteName}
          onRefresh={onRefresh}
          onNotify={notify}
        />
      )}

      {/* 9b. Full Transactions Ledger */}
      {effectiveTab === 'transactions' && (
        <AdminTransactionsTab
          transactions={overview.transactions}
          onNotify={notify}
        />
      )}

      {/* 9c. System Cleanup & Maintenance Tools */}
      {effectiveTab === 'tools' && (
        <AdminToolsTab
          categories={overview.categories}
          services={overview.services}
          onRefresh={onRefresh}
          onNotify={notify}
        />
      )}

      {/* 10. Site Branding & Registration Settings */}
      {effectiveTab === 'settings' && (
        <AdminSettingsTab
          settings={overview.settings ?? siteSettings}
          onUpdated={(next) => {
            onSettingsChanged(next);
            onRefresh();
          }}
          onNotify={notify}
        />
      )}

      {/* 11. Super Admin-Only: Manage Sub-Admins & Section Access */}
      {effectiveTab === 'admins' && owner && (
        <AdminManageAdminsTab
          users={overview.users}
          currentUser={currentUser}
          onCurrentUserUpdated={onCurrentUserUpdated}
          onRefresh={onRefresh}
          onNotify={notify}
        />
      )}

      {/* Full Order Edit Modal */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={saveOrderEdit}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Order #{editingOrder.id}
              </h3>
              <button type="button" onClick={() => setEditingOrder(null)} className="p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Status</label>
              <select
                value={editingOrder.status}
                onChange={(e) => setEditingOrder({ ...editingOrder, status: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option>Pending</option>
                <option>Processing</option>
                <option>In Progress</option>
                <option>Completed</option>
                <option>Partial</option>
                <option>Canceled</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Target Link</label>
              <input
                type="url"
                required
                value={editingOrder.link}
                onChange={(e) => setEditingOrder({ ...editingOrder, link: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Start Count</label>
                <input
                  type="number"
                  min={0}
                  value={editingOrder.startCount}
                  onChange={(e) => setEditingOrder({ ...editingOrder, startCount: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Remains</label>
                <input
                  type="number"
                  min={0}
                  value={editingOrder.remains}
                  onChange={(e) => setEditingOrder({ ...editingOrder, remains: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
            </div>

            {editingOrder.status === 'Partial' && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingOrder.issuePartialRefund}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, issuePartialRefund: e.target.checked })
                  }
                />
                <span>Issue proportional wallet refund for undelivered remains</span>
              </label>
            )}

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editingOrder.refillRequested}
                onChange={(e) =>
                  setEditingOrder({ ...editingOrder, refillRequested: e.target.checked })
                }
              />
              <span>Keep refill flag active</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white"
              >
                <Loader2 className="hidden" />
                <span>Save Order</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit User Gmail & Password Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={saveUserCredentials}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Edit Account #{editingUser.id}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Change name, Gmail / email, or set a new password.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Full Name</label>
              <input
                required
                minLength={2}
                maxLength={80}
                value={editUserName}
                onChange={(e) => setEditUserName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Gmail / Email Address</label>
              <input
                type="email"
                required
                maxLength={160}
                value={editUserEmail}
                onChange={(e) => setEditUserEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1">
                New Password (leave blank to keep current)
              </label>
              <div className="relative">
                <input
                  type={showEditUserPassword ? 'text' : 'password'}
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={editUserPassword}
                  onChange={(e) => setEditUserPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2"
                />
                <button
                  type="button"
                  onClick={() => setShowEditUserPassword((v) => !v)}
                  aria-label={showEditUserPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showEditUserPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingUserCreds}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {savingUserCreds && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Changes</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
