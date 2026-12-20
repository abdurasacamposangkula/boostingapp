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
  ArrowRight,
  Plus,
  Wallet,
  Layers,
  MessageSquare,
  ShoppingBag,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { formatPHP } from '../lib/api-client.ts';
import { StatusText } from './StatusText.tsx';
import type { DashboardResponse, NavTab } from '../types.ts';

interface OverviewViewProps {
  data: DashboardResponse | null;
  loading: boolean;
  onNavigate: (tab: NavTab) => void;
}

export function OverviewView({ data, loading, onNavigate }: OverviewViewProps) {
  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="ios-glass-card h-28 rounded-[24px] animate-pulse"
            />
          ))}
        </div>
        <div className="ios-glass-card h-72 rounded-[24px] animate-pulse" />
      </div>
    );
  }

  const { user, stats, recentOrders } = data;
  const activeOrders = stats.counts.pending + stats.counts.inProgress;
  const completionPct =
    stats.counts.total > 0
      ? Math.round((stats.counts.completed / stats.counts.total) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* iPhone 18 Control Center Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(
          [
            ['new-order', 'New Order', 'Start a campaign', Plus, 'bg-blue-600 text-white'],
            ['mass-order', 'Mass Order', 'Batch up to 50', Layers, 'bg-slate-900 dark:bg-white/15 text-white'],
            ['wallet', 'Add Funds', 'GCash · Maya · Bank', Wallet, 'bg-emerald-600 text-white'],
            ['tickets', 'Support', `${stats.openTickets} open ticket${stats.openTickets === 1 ? '' : 's'}`, MessageSquare, 'bg-sky-600 text-white'],
          ] as const
        ).map(([target, label, hint, Icon, badgeClass]) => (
          <button
            key={target}
            type="button"
            onClick={() => onNavigate(target)}
            className="ios-glass-card ios-press flex items-center gap-3 rounded-[22px] p-3.5 text-left"
          >
            <span className={`flex h-10 w-10 items-center justify-center rounded-[14px] shrink-0 ${badgeClass}`}>
              <Icon className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {label}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {hint}
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* Bento KPI Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="ios-glass-card rounded-[24px] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Wallet Balance</p>
            <Wallet className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
            {formatPHP(user.balance)}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('wallet')}
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline w-fit"
          >
            <span>Top up wallet</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        <div className="ios-glass-card rounded-[24px] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Spent</p>
            <ShoppingBag className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
            {formatPHP(user.totalSpent)}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Lifetime campaign charges</p>
        </div>

        <div className="ios-glass-card rounded-[24px] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Orders</p>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
            {activeOrders.toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.counts.total.toLocaleString()} total orders placed
          </p>
        </div>

        <div className="ios-glass-card rounded-[24px] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Completion Rate</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
              {completionPct}%
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {stats.counts.completed} done
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Charts Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 ios-glass-card rounded-[24px] p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                7-Day Campaign Spend
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily confirmed PHP charges (excluding canceled orders)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('new-order')}
              className="ios-press inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Order</span>
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.trend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(val) => `₱${val}`}
                />
                <Tooltip
                  formatter={(value) => [formatPHP(Number(value ?? 0)), 'Spend']}
                  contentStyle={{
                    borderRadius: 16,
                    border: '1px solid rgba(148,163,184,0.25)',
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="spend"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#spendFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 ios-glass-card rounded-[24px] p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Spend by Platform
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Distribution of active and completed orders
          </p>
          {stats.platformBreakdown.length === 0 ? (
            <div className="flex h-52 flex-col items-center justify-center text-center px-4">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No platform activity yet. Place your first order to see channel distribution.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('new-order')}
                className="mt-3 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Place First Order
              </button>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.platformBreakdown}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" horizontal={false} />
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="platform"
                    width={78}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value) => [formatPHP(Number(value ?? 0)), 'Total']}
                    contentStyle={{ borderRadius: 16, border: '1px solid rgba(148,163,184,0.25)', fontSize: 12 }}
                  />
                  <Bar dataKey="spend" fill="#2563EB" radius={[0, 8, 8, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Orders + Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 ios-glass-card rounded-[24px] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70 dark:border-white/10">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Orders</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              View All
            </button>
          </div>
          {recentOrders.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                You have not placed any orders yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('new-order')}
                className="ios-press mt-3 rounded-full bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Place Your First Order
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-white/10 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">ID</th>
                    <th className="py-2.5 px-4">Service</th>
                    <th className="py-2.5 px-4 text-right">Qty</th>
                    <th className="py-2.5 px-4 text-right">Charge</th>
                    <th className="py-2.5 px-5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
                  {recentOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04]">
                      <td className="py-3 px-5 font-mono text-xs tabular-nums text-slate-500">
                        #{order.id}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100 max-w-[260px] truncate">
                          {order.serviceName}
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-[260px]">
                          {order.link}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {order.quantity.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-medium tabular-nums text-slate-900 dark:text-white">
                        {formatPHP(order.charge)}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <StatusText status={order.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 ios-glass-card rounded-[24px] p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Panel Notices
          </h2>
          <div className="divide-y divide-slate-200/60 dark:divide-white/[0.08]">
            {stats.announcements.map((ann) => (
              <div key={ann.id} className="py-3 first:pt-0 last:pb-0">
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  {ann.category}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                  {ann.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {ann.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
