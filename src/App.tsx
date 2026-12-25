import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  LayoutDashboard,
  PlusCircle,
  Layers,
  ListOrdered,
  ShoppingBag,
  Wallet,
  MessageSquare,
  Code2,
  Smartphone,
  ShieldCheck,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  Search,
  RefreshCw,
} from 'lucide-react';
import { auth, logOutFirebase } from './lib/firebase.ts';
import { apiRequest, formatPHP, setSessionToken } from './lib/api-client.ts';
import { hasAdminPermission, isStaffAdmin } from './lib/admin-permissions.ts';
import {
  THEME_MODE_POLICY_KEY,
  THEME_STORAGE_KEY,
  applyThemePresetToDocument,
  normalizeThemeMode,
  normalizeThemePreset,
} from './lib/app-themes.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthModal, type AuthModalMode } from './components/AuthModal.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { DynamicIsland, SpotlightSearch } from './components/IosChrome.tsx';
import {
  MassOrderView,
  NewOrderView,
  OrdersView,
  ServicesView,
} from './components/OrdersViews.tsx';
import {
  AddFundsView,
  AndroidAppView,
  ApiDocsView,
  TicketsView,
} from './components/AccountViews.tsx';
import { AdminPanelView } from './components/AdminPanelView.tsx';
import { AppUpdateOverlay, triggerManualUpdateCheck } from './components/AppUpdateOverlay.tsx';
import { ThemeAnimationOverlay } from './components/ThemeAnimationOverlay.tsx';
import type {
  AdminOverviewResponse,
  AnnouncementItem,
  DashboardResponse,
  NavTab,
  OrderItem,
  PaymentMethodItem,
  ServiceCategory,
  ServiceItem,
  SiteSettings,
  TicketItem,
  TransactionItem,
  UserProfile,
} from './types.ts';

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  id: 1,
  siteName: 'CHOCOPH',
  siteTagline: 'Social Media Marketing Panel',
  supportEmail: 'support@proboostph.shop',
  allowRegistration: true,
  themePreset: 'ocean',
  themeMode: 'user',
};

interface NavEntry {
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavEntry[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'new-order', label: 'New Order', icon: PlusCircle },
  { id: 'mass-order', label: 'Mass Order', icon: Layers },
  { id: 'orders', label: 'Orders', icon: ListOrdered },
  { id: 'services', label: 'Services', icon: ShoppingBag },
  { id: 'wallet', label: 'Add Funds', icon: Wallet },
  { id: 'tickets', label: 'Support', icon: MessageSquare },
  { id: 'api', label: 'API v2', icon: Code2 },
  { id: 'android', label: 'App Downloads', icon: Smartphone },
  { id: 'admin', label: 'Admin Panel', icon: ShieldCheck, adminOnly: true },
];

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Dashboard Overview',
  'new-order': 'New Order',
  'mass-order': 'Mass Order',
  orders: 'Order History',
  services: 'Services Catalog',
  wallet: 'Add Funds & Wallet',
  tickets: 'Support Tickets',
  api: 'Reseller API v2',
  android: 'Android & PC App Downloads',
  admin: 'Admin Console',
};

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('proboostph_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<AuthModalMode>('login');
  const [initialResetToken, setInitialResetToken] = useState('');

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [preselectedServiceId, setPreselectedServiceId] = useState<number | null>(null);

  // Shared live backend state
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [adminOverview, setAdminOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingView, setLoadingView] = useState(false);
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('proboostph_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      const cachedPreset = localStorage.getItem(THEME_STORAGE_KEY);
      if (cachedPreset) applyThemePresetToDocument(cachedPreset);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    applyThemePresetToDocument(normalizeThemePreset(siteSettings.themePreset));
    const policy = normalizeThemeMode(siteSettings.themeMode);
    try {
      const lastPolicy = localStorage.getItem(THEME_MODE_POLICY_KEY);
      if (policy !== 'user' && lastPolicy !== policy) {
        setDarkMode(policy === 'dark');
        localStorage.setItem(THEME_MODE_POLICY_KEY, policy);
      } else if (policy === 'user' && lastPolicy !== 'user') {
        localStorage.setItem(THEME_MODE_POLICY_KEY, 'user');
      }
    } catch {
      // Ignore storage errors
    }
  }, [siteSettings.themePreset, siteSettings.themeMode]);

  useEffect(() => {
    document.title = `${siteSettings.siteName} — ${siteSettings.siteTagline}`;
  }, [siteSettings.siteName, siteSettings.siteTagline]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSpotlightOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSpotlightOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await apiRequest<{
        categories: ServiceCategory[];
        services: ServiceItem[];
        announcements: AnnouncementItem[];
        settings?: SiteSettings;
      }>('/api/catalog', { skipAuth: true });
      setCategories(res.categories);
      setServices(res.services);
      setAnnouncements(res.announcements);
      if (res.settings) setSiteSettings(res.settings);
      setGlobalError((prev) => (prev.startsWith('Unable to reach server') ? '' : prev));
    } catch (err) {
      console.warn('Catalog load failed:', err);
      setGlobalError('Unable to reach server to load catalog. Please refresh in a moment.');
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoadingView(true);
    setGlobalError('');
    try {
      const res = await apiRequest<DashboardResponse>('/api/dashboard');
      setDashboard(res);
      setUser(res.user);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoadingView(false);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    setLoadingView(true);
    try {
      const res = await apiRequest<{ orders: OrderItem[] }>('/api/orders');
      setOrders(res.orders);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      setLoadingView(false);
    }
  }, []);

  const loadWallet = useCallback(async () => {
    setLoadingView(true);
    try {
      const res = await apiRequest<{
        balance: string;
        totalSpent: string;
        transactions: TransactionItem[];
        paymentMethods?: PaymentMethodItem[];
      }>('/api/wallet');
      setTransactions(res.transactions);
      if (res.paymentMethods) setPaymentMethods(res.paymentMethods);
      setUser((prev) =>
        prev ? { ...prev, balance: res.balance, totalSpent: res.totalSpent } : prev,
      );
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load wallet.');
    } finally {
      setLoadingView(false);
    }
  }, []);

  const loadTickets = useCallback(async (isAdmin: boolean) => {
    setLoadingView(true);
    try {
      const res = await apiRequest<{ tickets: TicketItem[] }>(
        isAdmin ? '/api/tickets?scope=all' : '/api/tickets',
      );
      setTickets(res.tickets);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load tickets.');
    } finally {
      setLoadingView(false);
    }
  }, []);

  const loadAdmin = useCallback(async () => {
    setLoadingView(true);
    try {
      const res = await apiRequest<AdminOverviewResponse>('/api/admin/overview');
      setAdminOverview(res);
      if (res.settings) setSiteSettings(res.settings);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoadingView(false);
    }
  }, []);

  // Boot: load public catalog + check existing session (cookie or Firebase) + reset link
  useEffect(() => {
    let active = true;
    loadCatalog();

    try {
      const params = new URLSearchParams(window.location.search);
      const tokenFromUrl = params.get('resetToken')?.trim();
      if (tokenFromUrl && tokenFromUrl.startsWith('pb_rst_')) {
        setInitialResetToken(tokenFromUrl);
        setAuthInitialMode('reset');
        setAuthModalOpen(true);
        params.delete('resetToken');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore URL parsing issues
    }

    const checkSession = async () => {
      try {
        const res = await apiRequest<{ user: UserProfile }>('/api/me');
        if (active) setUser(res.user);
      } catch {
        // Not signed in yet
      } finally {
        if (active) setBooting(false);
      }
    };

    const unsubscribe = onAuthStateChanged(auth, async () => {
      if (active) {
        await checkSession();
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadCatalog]);

  // Fetch tab-specific data whenever tab or signed-in user changes
  useEffect(() => {
    if (!user) return;
    setGlobalError('');
    if (activeTab === 'overview') void loadDashboard();
    else if (activeTab === 'orders') void loadOrders();
    else if (activeTab === 'wallet') void loadWallet();
    else if (activeTab === 'tickets') void loadTickets(hasAdminPermission(user, 'tickets'));
    else if (activeTab === 'admin' && isStaffAdmin(user)) void loadAdmin();
    else if (activeTab === 'services' || activeTab === 'new-order' || activeTab === 'mass-order') {
      void loadCatalog();
    }
  }, [activeTab, user?.id, user?.role, loadDashboard, loadOrders, loadWallet, loadTickets, loadAdmin, loadCatalog]);

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network error on logout
    }
    setSessionToken(null);
    try {
      await logOutFirebase();
    } catch {
      // Ignore if not Firebase session
    }
    setUser(null);
    setDashboard(null);
    setOrders([]);
    setTransactions([]);
    setTickets([]);
    setAdminOverview(null);
    setActiveTab('overview');
  }

  const openAuth = (mode: AuthModalMode) => {
    setInitialResetToken('');
    setAuthInitialMode(mode);
    setAuthModalOpen(true);
  };

  const navigate = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || isStaffAdmin(user),
  );

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120]">
        <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Loading {siteSettings.siteName}...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LandingPage
          siteName={siteSettings.siteName}
          siteTagline={siteSettings.siteTagline}
          androidApkUrl={siteSettings.androidApkUrl}
          androidApkVersion={siteSettings.androidApkVersion}
          pcAppUrl={siteSettings.pcAppUrl}
          pcAppVersion={siteSettings.pcAppVersion}
          categories={categories}
          services={services}
          announcements={announcements}
          onOpenAuth={openAuth}
        />
        <AuthModal
          isOpen={authModalOpen}
          siteName={siteSettings.siteName}
          initialMode={authInitialMode}
          initialResetToken={initialResetToken}
          onClose={() => {
            setAuthModalOpen(false);
            setInitialResetToken('');
          }}
          onAuthenticated={(authenticatedUser) => {
            setUser(authenticatedUser);
            setInitialResetToken('');
            setActiveTab('overview');
          }}
        />
        <AppUpdateOverlay siteName={siteSettings.siteName} />
        <ThemeAnimationOverlay theme={siteSettings.themePreset} />
      </>
    );
  }

  return (
    <div className="min-h-screen ios-canvas bg-slate-100/80 dark:bg-[#070B14] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Frosted Glass Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r ios-glass-chrome">
        <div className="flex h-16 items-center px-6 border-b border-slate-200/60 dark:border-white/10">
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate"
          >
            <img
              src="/chocoph-icon.jpg"
              alt={`${siteSettings.siteName} app icon`}
              className="h-8 w-8 rounded-xl object-cover shadow-sm ring-1 ring-black/10 dark:ring-white/15 shrink-0"
            />
            <span className="truncate">{siteSettings.siteName}</span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`ios-press flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200/60 dark:border-white/10 p-4 space-y-3">
          <div className="flex items-center gap-3 rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.05] p-2.5">
            <img
              src="/src/assets/images/avatar_admin_strategist_1797741017658.jpg"
              alt={user.name}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full object-cover border border-white/60 dark:border-white/15 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {user.name}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate capitalize">
                {user.role}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => triggerManualUpdateCheck()}
            className="ios-press flex w-full items-center justify-center gap-2 rounded-2xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-500/20"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Check Update</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="ios-press flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-68 max-w-[82vw] flex-col ios-glass-chrome border-r">
            <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200/60 dark:border-white/10">
              <span className="flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                <img
                  src="/chocoph-icon.jpg"
                  alt={`${siteSettings.siteName} app icon`}
                  className="h-8 w-8 rounded-xl object-cover shadow-sm ring-1 ring-black/10 dark:ring-white/15 shrink-0"
                />
                <span className="truncate">{siteSettings.siteName}</span>
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="ios-press rounded-full p-1.5 text-slate-500 hover:bg-slate-900/5 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`ios-press flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200/60 dark:border-white/10 p-4 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  triggerManualUpdateCheck();
                }}
                className="ios-press flex w-full items-center justify-center gap-2 rounded-2xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-500/20"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Check Update</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="ios-press flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200/80 dark:border-white/10 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        <header className="sticky top-0 z-30 h-16 border-b ios-glass-chrome px-4 sm:px-6 flex items-center justify-between gap-3 pt-safe">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(true)}
              className="ios-press lg:hidden rounded-full p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          {/* Interactive iPhone 18 Dynamic Island Live Activity */}
          <DynamicIsland
            user={user}
            dashboard={dashboard}
            adminOverview={adminOverview}
            onNavigate={navigate}
          />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSpotlightOpen(true)}
              aria-label="Open Spotlight search"
              className="ios-press inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-white/5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Search</span>
              <span className="hidden xl:inline font-mono text-[10px] text-slate-400">⌘K</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('wallet')}
              className="ios-press inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 dark:border-white/10 bg-white/75 dark:bg-white/5 px-3 py-1.5 text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-white hover:border-blue-500/60 whitespace-nowrap"
            >
              <Wallet className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{formatPHP(user.balance)}</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="ios-press rounded-full border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-white/5 p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {globalError && (
            <div className="mb-5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
              {globalError}
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewView
              data={dashboard}
              loading={loadingView}
              onNavigate={navigate}
            />
          )}

          {activeTab === 'new-order' && (
            <NewOrderView
              categories={categories}
              services={services}
              walletBalance={user.balance}
              initialServiceId={preselectedServiceId}
              onOrderCreated={(newBalance, newTotalSpent) => {
                setUser((prev) =>
                  prev ? { ...prev, balance: newBalance, totalSpent: newTotalSpent } : prev,
                );
              }}
              onGoToWallet={() => navigate('wallet')}
            />
          )}

          {activeTab === 'mass-order' && (
            <MassOrderView
              services={services}
              onCompleted={(newBalance, newTotalSpent) => {
                setUser((prev) =>
                  prev ? { ...prev, balance: newBalance, totalSpent: newTotalSpent } : prev,
                );
              }}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              orders={orders}
              loading={loadingView}
              onRefresh={() => void loadOrders()}
            />
          )}

          {activeTab === 'services' && (
            <ServicesView
              categories={categories}
              services={services}
              onSelectService={(serviceId) => {
                setPreselectedServiceId(serviceId);
                navigate('new-order');
              }}
            />
          )}

          {activeTab === 'wallet' && (
            <AddFundsView
              balance={user.balance}
              transactions={transactions}
              paymentMethods={paymentMethods}
              onSubmitted={() => void loadWallet()}
            />
          )}

          {activeTab === 'tickets' && (
            <TicketsView
              tickets={tickets}
              onRefresh={() => void loadTickets(hasAdminPermission(user, 'tickets'))}
            />
          )}

          {activeTab === 'api' && (
            <ApiDocsView
              user={user}
              onKeyRotated={(prefix) =>
                setUser((prev) => (prev ? { ...prev, apiKeyPrefix: prefix } : prev))
              }
            />
          )}

          {activeTab === 'android' && (
            <AndroidAppView
              siteSettings={siteSettings}
              isAdmin={hasAdminPermission(user, 'settings')}
              onGoToAdminSettings={() => navigate('admin')}
            />
          )}

          {activeTab === 'admin' && isStaffAdmin(user) && (
            <AdminPanelView
              currentUser={user}
              overview={adminOverview}
              loading={loadingView}
              siteSettings={siteSettings}
              onSettingsChanged={(next) => setSiteSettings(next)}
              onCurrentUserUpdated={(next) => setUser(next)}
              onRefresh={() => void loadAdmin()}
            />
          )}
        </main>

        {/* Floating Liquid Glass Mobile Dock (iPhone 18 style) */}
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 px-3 pb-safe pointer-events-none">
          <nav
            aria-label="Mobile navigation"
            className="pointer-events-auto ios-glass-card mx-auto max-w-md rounded-full px-2 py-1.5"
          >
            <div className="grid grid-cols-5">
              {(
                [
                  { id: 'overview' as NavTab, label: 'Home', Icon: LayoutDashboard },
                  { id: 'new-order' as NavTab, label: 'Order', Icon: PlusCircle },
                  { id: 'orders' as NavTab, label: 'Orders', Icon: ListOrdered },
                  { id: 'wallet' as NavTab, label: 'Funds', Icon: Wallet },
                  isStaffAdmin(user)
                    ? { id: 'admin' as NavTab, label: 'Admin', Icon: ShieldCheck }
                    : { id: 'services' as NavTab, label: 'Rates', Icon: ShoppingBag },
                ]
              ).map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(id)}
                    className={`ios-press flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold transition-colors ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>

        <SpotlightSearch
          isOpen={spotlightOpen}
          onClose={() => setSpotlightOpen(false)}
          userRole={user.role}
          services={services}
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((prev) => !prev)}
          onNavigate={navigate}
          onSelectService={(serviceId) => {
            setPreselectedServiceId(serviceId);
            navigate('new-order');
          }}
        />
        <AppUpdateOverlay siteName={siteSettings.siteName} />
        <ThemeAnimationOverlay theme={siteSettings.themePreset} />
      </div>
    </div>
  );
}
