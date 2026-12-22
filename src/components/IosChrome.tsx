import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  PlusCircle,
  Wallet,
  ListOrdered,
  ShieldCheck,
  Sun,
  Moon,
  ArrowRight,
  Layers,
  MessageSquare,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { formatPHP, formatRate } from '../lib/api-client.ts';
import { isStaffAdmin } from '../lib/admin-permissions.ts';
import type {
  AdminOverviewResponse,
  DashboardResponse,
  NavTab,
  ServiceItem,
  UserProfile,
} from '../types.ts';

interface DynamicIslandProps {
  user: UserProfile;
  dashboard: DashboardResponse | null;
  adminOverview: AdminOverviewResponse | null;
  onNavigate: (tab: NavTab) => void;
}

export function DynamicIsland({
  user,
  dashboard,
  adminOverview,
  onNavigate,
}: DynamicIslandProps) {
  const [expanded, setExpanded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!expanded) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [expanded]);

  const isAdmin = isStaffAdmin(user);
  const activeOrders = dashboard
    ? dashboard.stats.counts.pending + dashboard.stats.counts.inProgress
    : 0;
  const adminPendingTotal = adminOverview
    ? adminOverview.metrics.pendingOrders + adminOverview.metrics.pendingDeposits
    : 0;

  return (
    <div ref={containerRef} className="relative hidden sm:flex justify-center">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="ios-island ios-press flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs text-white whitespace-nowrap"
      >
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        </span>
        {isAdmin && adminOverview ? (
          <span className="font-medium tabular-nums">
            {adminPendingTotal > 0
              ? `${adminPendingTotal} awaiting action`
              : `${adminOverview.metrics.totalServices.toLocaleString()} services live`}
          </span>
        ) : (
          <span className="font-medium tabular-nums">
            {activeOrders > 0 ? `${activeOrders} active order${activeOrders === 1 ? '' : 's'}` : 'Ready'}
            <span className="mx-1.5 text-white/35">·</span>
            <span className="font-mono text-sky-300">{formatPHP(user.balance)}</span>
          </span>
        )}
      </button>

      {expanded && (
        <div className="ios-island absolute top-11 left-1/2 -translate-x-1/2 z-50 w-80 rounded-[24px] p-4 text-white">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              <span className="text-xs font-semibold tracking-tight">
                {isAdmin ? 'Admin Live Pulse' : 'Account Live Activity'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {isAdmin && adminOverview ? (
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  onNavigate('admin');
                  setExpanded(false);
                }}
                className="rounded-2xl bg-white/10 hover:bg-white/15 p-2.5 text-left transition-colors"
              >
                <div className="text-white/60">Pending Orders</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums">
                  {adminOverview.metrics.pendingOrders}
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate('admin');
                  setExpanded(false);
                }}
                className="rounded-2xl bg-white/10 hover:bg-white/15 p-2.5 text-left transition-colors"
              >
                <div className="text-white/60">Pending Deposits</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums">
                  {adminOverview.metrics.pendingDeposits}
                </div>
              </button>
              <div className="rounded-2xl bg-white/5 p-2.5">
                <div className="text-white/60">Open Tickets</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums">
                  {adminOverview.metrics.openTickets}
                </div>
              </div>
              <div className="rounded-2xl bg-white/5 p-2.5">
                <div className="text-white/60">Refill Queue</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums">
                  {adminOverview.metrics.refillRequests}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-2xl bg-white/10 p-2.5">
                <div className="text-white/60">PHP Balance</div>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-sky-300">
                  {formatPHP(user.balance)}
                </div>
              </div>
              <div className="rounded-2xl bg-white/10 p-2.5">
                <div className="text-white/60">Active Orders</div>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums">
                  {activeOrders}
                </div>
              </div>
            </div>
          )}

          <div className="mt-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onNavigate('new-order');
                setExpanded(false);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-full bg-blue-500 hover:bg-blue-400 px-3 py-2 text-xs font-semibold text-white transition-colors"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Order</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate('wallet');
                setExpanded(false);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-medium text-white transition-colors"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>Funds</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  onNavigate('admin');
                  setExpanded(false);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-medium text-white transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Admin</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface SpotlightSearchProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: string;
  services: ServiceItem[];
  darkMode: boolean;
  onToggleTheme: () => void;
  onNavigate: (tab: NavTab) => void;
  onSelectService: (serviceId: number) => void;
}

export function SpotlightSearch({
  isOpen,
  onClose,
  userRole,
  services,
  darkMode,
  onToggleTheme,
  onNavigate,
  onSelectService,
}: SpotlightSearchProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  const quickActions = useMemo(() => {
    const items: Array<{ id: string; label: string; subtitle: string; icon: typeof PlusCircle; run: () => void }> = [
      { id: 'new-order', label: 'New Order', subtitle: 'Launch a single social campaign', icon: PlusCircle, run: () => onNavigate('new-order') },
      { id: 'mass-order', label: 'Mass Order', subtitle: 'Submit up to 50 orders in one batch', icon: Layers, run: () => onNavigate('mass-order') },
      { id: 'orders', label: 'Order History', subtitle: 'Track progress and request refills', icon: ListOrdered, run: () => onNavigate('orders') },
      { id: 'services', label: 'Services Catalog', subtitle: 'Browse PHP rates per 1,000', icon: ShoppingBag, run: () => onNavigate('services') },
      { id: 'wallet', label: 'Add Funds', subtitle: 'Deposit via GCash, Maya, or Bank', icon: Wallet, run: () => onNavigate('wallet') },
      { id: 'tickets', label: 'Support Tickets', subtitle: 'Message billing or order support', icon: MessageSquare, run: () => onNavigate('tickets') },
    ];
    if (userRole === 'admin') {
      items.push({
        id: 'admin',
        label: 'Admin Console',
        subtitle: 'Orders, services, providers, users & branding',
        icon: ShieldCheck,
        run: () => onNavigate('admin'),
      });
    }
    items.push({
      id: 'theme',
      label: darkMode ? 'Switch to Light Appearance' : 'Switch to Dark Appearance',
      subtitle: 'Toggle display theme',
      icon: darkMode ? Sun : Moon,
      run: onToggleTheme,
    });
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q),
    );
  }, [query, userRole, darkMode, onNavigate, onToggleTheme]);

  const matchingServices = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return services
      .filter(
        (s) =>
          String(s.id) === q ||
          s.name.toLowerCase().includes(q) ||
          s.platform.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [query, services]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 p-4 pt-16 sm:pt-24 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Spotlight Search"
      onClick={onClose}
    >
      <div
        className="ios-glass-card w-full max-w-xl rounded-[26px] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200/70 dark:border-white/10 px-4 py-3.5">
          <Search className="h-4.5 w-4.5 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages, actions, or service name / ID..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2.5 space-y-3">
          {quickActions.length > 0 && (
            <div>
              <p className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400">
                Quick Actions
              </p>
              <div className="space-y-0.5">
                {quickActions.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        item.run();
                        onClose();
                      }}
                      className="ios-press flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-slate-900/5 dark:hover:bg-white/10"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-blue-400/15 dark:text-blue-300 shrink-0">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {item.label}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchingServices.length > 0 && (
            <div>
              <p className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400">
                Services ({matchingServices.length})
              </p>
              <div className="space-y-0.5">
                {matchingServices.map((svc) => (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => {
                      onSelectService(svc.id);
                      onClose();
                    }}
                    className="ios-press flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-slate-900/5 dark:hover:bg-white/10"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        #{svc.id} · {svc.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {svc.platform} · Min {svc.minQty.toLocaleString()}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                      {formatRate(svc.ratePer1000)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {quickActions.length === 0 && matchingServices.length === 0 && (
            <p className="py-10 text-center text-xs text-slate-500">
              No matching pages or services found.
            </p>
          )}
        </div>

        <div className="border-t border-slate-200/70 dark:border-white/10 px-4 py-2 flex items-center justify-between text-[11px] text-slate-400">
          <span>Click any service to open it in New Order</span>
          <span className="font-mono">⌘K / Esc</span>
        </div>
      </div>
    </div>
  );
}
