export const ADMIN_PERMISSION_DEFS = [
  { key: 'analytics', label: 'Analytics', description: 'KPI dashboard, charts & trends' },
  { key: 'orders', label: 'Orders', description: 'View, edit & bulk-update orders' },
  { key: 'services', label: 'Services', description: 'Add, edit, bulk-price & manage services' },
  { key: 'categories', label: 'Categories', description: 'Create, edit & reorder categories' },
  { key: 'providers', label: 'API Providers', description: 'Manage providers, balance & fetch services' },
  { key: 'deposits', label: 'Deposits', description: 'Approve/reject deposits (payment accounts: Super Admin only)' },
  { key: 'vouchers', label: 'Vouchers', description: 'Generate unique single-use vouchers & track used/unused sheet' },
  { key: 'transactions', label: 'Ledger', description: 'View full transaction history & CSV export' },
  { key: 'users', label: 'Users', description: 'View members, wallet credits & reset links' },
  { key: 'tickets', label: 'Tickets', description: 'Read and reply to support tickets' },
  { key: 'announcements', label: 'Notices', description: 'Post, notices & AI caption chat' },
  { key: 'tools', label: 'Cleanup Tools', description: 'Run database cleanup actions' },
  { key: 'settings', label: 'Settings & APK', description: 'Branding, registration & Android APK link' },
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSION_DEFS)[number]['key'];

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = ADMIN_PERMISSION_DEFS.map((d) => d.key);

const PERMISSION_SET = new Set<string>(ALL_ADMIN_PERMISSIONS);

export function parseAdminPermissions(raw: unknown): AdminPermission[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(raw.filter((item): item is AdminPermission => typeof item === 'string' && PERMISSION_SET.has(item))),
    );
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from(
          new Set(
            parsed.filter((item): item is AdminPermission => typeof item === 'string' && PERMISSION_SET.has(item)),
          ),
        );
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function isSuperAdmin(user: { role?: string } | null | undefined): boolean {
  return user?.role === 'admin';
}

export function isStaffAdmin(user: { role?: string } | null | undefined): boolean {
  return user?.role === 'admin' || user?.role === 'subadmin';
}

export function hasAdminPermission(
  user: { role?: string; adminPermissions?: string[] | null } | null | undefined,
  permission: AdminPermission,
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'subadmin') {
    return Array.isArray(user.adminPermissions) && user.adminPermissions.includes(permission);
  }
  return false;
}
