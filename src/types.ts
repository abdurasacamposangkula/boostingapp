export type NavTab =
  | 'overview'
  | 'new-order'
  | 'mass-order'
  | 'orders'
  | 'services'
  | 'wallet'
  | 'tickets'
  | 'api'
  | 'android'
  | 'admin';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: 'user' | 'subadmin' | 'admin' | string;
  adminPermissions?: string[];
  balance: string;
  totalSpent: string;
  apiKeyPrefix: string | null;
  currency: string;
  status: string;
  createdAt: string;
}

export interface ServiceCategory {
  id: number;
  name: string;
  platform: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ServiceItem {
  id: number;
  categoryId: number;
  name: string;
  platform: string;
  description: string;
  ratePer1000: string;
  minQty: number;
  maxQty: number;
  avgTime: string;
  refillAvailable: boolean;
  cancelAvailable: boolean;
  serviceType: string;
  providerName: string;
  providerServiceId?: string | null;
  saleOriginalRate?: string | null;
  saleOriginalMinQty?: number | null;
  saleOriginalMaxQty?: number | null;
  isActive: boolean;
}

export interface OrderItem {
  id: number;
  userId: number;
  serviceId: number;
  serviceName: string;
  platform: string;
  link: string;
  quantity: number;
  charge: string;
  startCount: number;
  remains: number;
  status: string;
  comments: string | null;
  isMassOrder: boolean;
  refillRequested: boolean;
  providerName?: string | null;
  providerOrderId?: string | null;
  providerError?: string | null;
  createdAt: string;
  updatedAt: string;
  userEmail?: string;
  userName?: string;
}

export interface TransactionItem {
  id: number;
  userId: number;
  type: string;
  paymentMethod: string;
  referenceNo: string | null;
  amount: string;
  balanceAfter: string;
  status: string;
  notes: string | null;
  createdAt: string;
  userEmail?: string;
  userName?: string;
}

export interface TicketMessageItem {
  id: number;
  senderRole: string;
  senderName: string;
  message: string;
  createdAt: string;
}

export interface TicketItem {
  id: number;
  userId: number;
  subject: string;
  category: string;
  orderId: number | null;
  status: string;
  priority: string;
  createdAt: string;
  updatedAt: string;
  userName: string;
  userEmail: string;
  messages: TicketMessageItem[];
}

export interface AnnouncementItem {
  id: number;
  title: string;
  body: string;
  category: string;
  isPublished?: boolean;
  createdAt: string;
}

export interface PaymentMethodItem {
  id: number;
  name: string;
  accountName: string;
  accountDetails: string;
  instructions: string;
  minAmount: string;
  maxAmount: string;
  sortOrder: number;
  isActive: boolean;
}

export interface SiteSettings {
  id: number;
  siteName: string;
  siteTagline: string;
  supportEmail: string;
  allowRegistration: boolean;
  androidApkUrl?: string;
  androidApkVersion?: string;
  androidApkNotes?: string;
  pcAppUrl?: string;
  pcAppVersion?: string;
  pcAppNotes?: string;
  themePreset?: string;
  themeMode?: string;
  updatedAt?: string;
}

export interface VoucherItem {
  id: number;
  code: string;
  amount: string;
  status: 'unused' | 'used' | string;
  notes: string | null;
  createdByUserId: number | null;
  usedByUserId: number | null;
  usedByName: string | null;
  usedByEmail: string | null;
  usedAt: string | null;
  createdAt: string;
}

export interface DashboardResponse {
  user: UserProfile;
  stats: {
    counts: {
      total: number;
      pending: number;
      inProgress: number;
      completed: number;
      partial: number;
      canceled: number;
    };
    openTickets: number;
    trend: Array<{ label: string; spend: number; orders: number }>;
    platformBreakdown: Array<{ platform: string; spend: number }>;
    announcements: AnnouncementItem[];
  };
  recentOrders: OrderItem[];
}

export interface ProviderConfigItem {
  id: number;
  name: string;
  apiUrl: string;
  apiKeyEnvVar?: string;
  hasApiKey: boolean;
  keyReadable?: boolean;
  apiKeyHint: string | null;
  currency: string;
  exchangeRate: string;
  markupPercent: string;
  isActive: boolean;
  lastSyncedAt: string | null;
}

export interface FetchedProviderService {
  service: string | number;
  name: string;
  category: string;
  type: string;
  rate: number;
  min: number;
  max: number;
  refill: boolean;
  cancel: boolean;
  suggestedPhpRate: number;
  alreadyImported: boolean;
}

export interface AdminOverviewResponse {
  metrics: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalOrders: number;
    pendingOrders: number;
    inProgressOrders: number;
    completedOrders: number;
    refillRequests: number;
    pendingDeposits: number;
    openTickets: number;
    activeServices: number;
    totalServices: number;
    totalCategories: number;
    totalRevenue: number;
    totalDepositsApproved: number;
  };
  trend: Array<{ label: string; revenue: number; orders: number }>;
  platformBreakdown: Array<{ platform: string; revenue: number }>;
  users: UserProfile[];
  orders: OrderItem[];
  transactions: TransactionItem[];
  services: ServiceItem[];
  categories: ServiceCategory[];
  providers: ProviderConfigItem[];
  announcements: AnnouncementItem[];
  paymentMethods: PaymentMethodItem[];
  tickets: TicketItem[];
  settings?: SiteSettings;
}
