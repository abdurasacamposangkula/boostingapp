import { useState } from 'react';
import {
  ArrowRight,
  Search,
  Smartphone,
  ShieldCheck,
  Wallet,
  Code2,
  HeadphonesIcon,
  Download,
  Monitor,
} from 'lucide-react';
import { formatRate } from '../lib/api-client.ts';
import type { AnnouncementItem, ServiceCategory, ServiceItem } from '../types.ts';

interface LandingPageProps {
  siteName?: string;
  siteTagline?: string;
  androidApkUrl?: string;
  androidApkVersion?: string;
  pcAppUrl?: string;
  pcAppVersion?: string;
  categories: ServiceCategory[];
  services: ServiceItem[];
  announcements: AnnouncementItem[];
  onOpenAuth: (mode: 'login' | 'register') => void;
}

const PLATFORMS = ['All', 'Instagram', 'TikTok', 'YouTube', 'Facebook', 'Twitter/X', 'Telegram', 'Shopee'];

export function LandingPage({
  siteName = 'CHOCOPH',
  siteTagline = 'Social Media Marketing Panel',
  androidApkUrl = '',
  androidApkVersion = '1.0.0',
  pcAppUrl = '',
  pcAppVersion = '1.0.0',
  categories,
  services,
  announcements,
  onOpenAuth,
}: LandingPageProps) {
  const [selectedPlatform, setSelectedPlatform] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredServices = services.filter((svc) => {
    const matchesPlatform =
      selectedPlatform === 'All' || svc.platform.toLowerCase() === selectedPlatform.toLowerCase();
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      svc.name.toLowerCase().includes(q) ||
      svc.platform.toLowerCase().includes(q) ||
      String(svc.id) === q;
    return matchesPlatform && matchesSearch;
  });

  const visibleServices = filteredServices.slice(0, 12);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <img
              src="/chocoph-icon.jpg"
              alt={`${siteName} app icon`}
              className="h-8 w-8 rounded-xl object-cover shadow-sm ring-1 ring-black/10 dark:ring-white/15 shrink-0"
            />
            <span>{siteName}</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#services" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Services
            </a>
            <a href="#payments" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Payments
            </a>
            <a href="#android" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Android App
            </a>
            <a href="#api" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Reseller API
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            Sign In
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="mx-auto max-w-6xl px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                Philippine Social Media Marketing Panel
              </p>
              <h1 className="mt-3 text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.1]">
                Grow every social channel from one unified dashboard.
              </h1>
              <p className="mt-5 text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
                Place single or mass orders across Instagram, TikTok, YouTube, Facebook, X, Telegram, and Shopee. Fund your PHP wallet with GCash or Maya and sync seamlessly with the Android APK and Reseller API.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  <span>Create Free Account</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#services"
                  className="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-3 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Browse Service Rates
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800">
                <img
                  src="/src/assets/images/hero_smm_dashboard_1797741016213.jpg"
                  alt="Digital marketing strategist managing social media campaigns on laptop and smartphone"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-center"
                />
              </div>
            </div>
          </div>

          {/* Full-width 4-column summary strip */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Active Services</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {services.length > 0 ? services.length : 24}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Service Categories</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {categories.length > 0 ? categories.length : 8}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Billing Currency</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                PHP (₱)
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Minimum Deposit</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                ₱20.00
              </p>
            </div>
          </div>
        </section>

        {/* Live Service Catalog Preview */}
        <section id="services" className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 py-16">
          <div className="mx-auto max-w-6xl px-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Live Service Rates
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Prices shown per 1,000 units in Philippine Pesos (₱). Sign in to place single or bulk orders.
                </p>
              </div>
              <div className="relative w-full md:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search service or ID..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            {/* Interactive Platform Filter Tabs */}
            <div className="mt-6 flex items-center gap-1 overflow-x-auto pb-1">
              {PLATFORMS.map((platform) => (
                <button
                  key={platform}
                  type="button"
                  onClick={() => setSelectedPlatform(platform)}
                  className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selectedPlatform === platform
                      ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {platform}
                </button>
              ))}
            </div>

            {/* Clean Density Table */}
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 w-16">ID</th>
                    <th className="py-3 px-4">Service</th>
                    <th className="py-3 px-4">Platform</th>
                    <th className="py-3 px-4 text-right">Rate / 1,000</th>
                    <th className="py-3 px-4 text-right">Min / Max</th>
                    <th className="py-3 px-4 text-right">Avg Time</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {visibleServices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                        No services match your filter. Try another platform or keyword.
                      </td>
                    </tr>
                  ) : (
                    visibleServices.map((svc) => (
                      <tr
                        key={svc.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {svc.id}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {svc.name}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {svc.refillAvailable ? 'Refill supported' : 'Standard delivery'}
                            {svc.cancelAvailable ? ' · Cancel supported' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {svc.platform}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                          {formatRate(svc.ratePer1000)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {svc.minQty.toLocaleString()} / {svc.maxQty.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {svc.avgTime}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenAuth('register')}
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            Order
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {filteredServices.length > 12 && (
              <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                <span>Showing 12 of {filteredServices.length} matching services</span>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Sign in to view full catalog
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Payments, Security & API Architecture */}
        <section id="payments" className="py-16">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Built for Filipino creators and agencies
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3 border-t border-slate-200 dark:border-slate-800 pt-8">
              <div>
                <Wallet className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
                  Local PHP Funding
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Submit deposits using GCash, Maya, BPI, BDO, PayPal, or USDT (TRC20) with clear reference verification and complete ledger tracking.
                </p>
              </div>
              <div id="api">
                <Code2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
                  Standard Reseller API v2
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Automate balance checks, service syncing, order placement, status polling, and refill requests via POST /api/v2 using your hashed API key.
                </p>
              </div>
              <div>
                <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
                  Atomic Wallet Protection
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Every order deducts funds inside a PostgreSQL transaction with server-side price calculation and automatic refunds when orders are canceled.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Android Capacitor Showcase */}
        <section id="android" className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 py-16">
          <div className="mx-auto max-w-6xl px-6">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-center">
              <div className="lg:col-span-6 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800">
                <img
                  src="/src/assets/images/mobile_app_showcase_1797741017366.jpg"
                  alt="Modern Android smartphone resting on minimalist stone surface"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover aspect-[4/3]"
                />
              </div>
              <div className="lg:col-span-6">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
                  <Smartphone className="h-4 w-4" />
                  <span>Capacitor Android APK Ready</span>
                </div>
                <h2 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Same backend across web and Android mobile.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {siteName} ships with Capacitor configuration and GitHub Actions CI/CD workflows to compile an installable Android APK connected directly to your deployed PostgreSQL backend and account wallet.
                </p>
                <div className="mt-6 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800 pt-5">
                  <p>Touch-friendly bottom tab navigation built for mobile viewports</p>
                  <p>Shared user accounts, balances, orders, and support tickets</p>
                  <p>Automated APK build workflow via GitHub Actions</p>
                </div>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  {androidApkUrl && /^https?:\/\//i.test(androidApkUrl.trim()) && (
                    <a
                      href={androidApkUrl.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
                    >
                      <Download className="h-4 w-4" />
                      <span>Download APK (v{androidApkVersion || '1.0.0'})</span>
                    </a>
                  )}
                  {pcAppUrl && /^https?:\/\//i.test(pcAppUrl.trim()) && (
                    <a
                      href={pcAppUrl.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
                    >
                      <Monitor className="h-4 w-4" />
                      <span>Download for PC (v{pcAppVersion || '1.0.0'})</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
                  >
                    <span>Open Panel</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Latest Updates */}
        {announcements.length > 0 && (
          <section className="py-16 border-t border-slate-200 dark:border-slate-800">
            <div className="mx-auto max-w-6xl px-6">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Latest Updates
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <HeadphonesIcon className="h-3.5 w-3.5" />
                  <span>Contact Support</span>
                </button>
              </div>
              <div className="mt-6 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
                {announcements.slice(0, 3).map((ann) => (
                  <div key={ann.id} className="py-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                    <div className="max-w-3xl">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {ann.category}
                      </span>
                      <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {ann.title}
                      </span>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{ann.body}</p>
                    </div>
                    <time className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {new Date(ann.createdAt).toLocaleDateString('en-PH', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </time>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] py-8">
        <div className="mx-auto max-w-6xl px-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{siteName} — {siteTagline}</span>
          <div className="flex items-center gap-5">
            <a href="#services" className="hover:text-slate-900 dark:hover:text-white">Services</a>
            <a href="#payments" className="hover:text-slate-900 dark:hover:text-white">Payments</a>
            <a href="#api" className="hover:text-slate-900 dark:hover:text-white">API v2</a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
