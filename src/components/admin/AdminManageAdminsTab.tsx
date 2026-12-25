import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ShieldCheck,
  UserPlus,
  CheckSquare,
  Square,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  Crown,
  X,
  KeyRound,
  ArrowRightLeft,
} from 'lucide-react';
import { apiRequest, setSessionToken } from '../../lib/api-client.ts';
import {
  ADMIN_PERMISSION_DEFS,
  type AdminPermission,
} from '../../lib/admin-permissions.ts';
import type { UserProfile } from '../../types.ts';

interface AdminManageAdminsTabProps {
  users: UserProfile[];
  currentUser: UserProfile;
  onCurrentUserUpdated: (next: UserProfile) => void;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const PRESETS: Array<{ label: string; perms: AdminPermission[] }> = [
  { label: 'Orders & Support', perms: ['orders', 'tickets'] },
  { label: 'Finance / Deposits', perms: ['deposits', 'transactions'] },
  { label: 'Catalog Manager', perms: ['services', 'categories', 'announcements'] },
];

export function AdminManageAdminsTab({
  users,
  currentUser,
  onCurrentUserUpdated,
  onRefresh,
  onNotify,
}: AdminManageAdminsTabProps) {
  const currentUserId = currentUser.id;
  const [mode, setMode] = useState<'create' | 'promote'>('create');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedPerms, setSelectedPerms] = useState<Set<AdminPermission>>(
    new Set(['orders', 'tickets']),
  );
  const [saving, setSaving] = useState(false);

  // Owner (Super Admin) self Gmail & password update
  const [ownerName, setOwnerName] = useState(currentUser.name);
  const [ownerEmail, setOwnerEmail] = useState(currentUser.email);
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showOwnerPassword, setShowOwnerPassword] = useState(false);
  const [savingOwner, setSavingOwner] = useState(false);

  useEffect(() => {
    setOwnerName(currentUser.name);
    setOwnerEmail(currentUser.email);
  }, [currentUser.name, currentUser.email]);

  // Edit existing sub-admin permissions
  const [editingAdmin, setEditingAdmin] = useState<UserProfile | null>(null);
  const [editPerms, setEditPerms] = useState<Set<AdminPermission>>(new Set());
  const [savingEdit, setSavingEdit] = useState(false);

  // Edit existing sub-admin Gmail / name / password
  const [credTarget, setCredTarget] = useState<UserProfile | null>(null);
  const [credName, setCredName] = useState('');
  const [credEmail, setCredEmail] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [showCredPassword, setShowCredPassword] = useState(false);
  const [savingCred, setSavingCred] = useState(false);

  // Transfer Ownership modal
  const [transferTarget, setTransferTarget] = useState<UserProfile | null>(null);
  const [transferConfirmEmail, setTransferConfirmEmail] = useState('');
  const [oldOwnerRole, setOldOwnerRole] = useState<'subadmin' | 'user'>('subadmin');
  const [transferring, setTransferring] = useState(false);

  const staffUsers = useMemo(
    () =>
      users
        .filter((u) => u.role === 'admin' || u.role === 'subadmin')
        .sort((a, b) => (a.role === b.role ? a.id - b.id : a.role === 'admin' ? -1 : 1)),
    [users],
  );

  const memberUsers = useMemo(
    () => users.filter((u) => u.role === 'user'),
    [users],
  );

  function togglePerm(perm: AdminPermission, isEdit = false) {
    const setter = isEdit ? setEditPerms : setSelectedPerms;
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(perm)) next.delete(perm);
      else next.add(perm);
      return next;
    });
  }

  function setAllPerms(perms: AdminPermission[], isEdit = false) {
    const setter = isEdit ? setEditPerms : setSelectedPerms;
    setter(new Set(perms));
  }

  async function handleSaveOwner(e: FormEvent) {
    e.preventDefault();
    setSavingOwner(true);
    try {
      const res = await apiRequest<{ user: UserProfile; token?: string }>(
        `/api/admin/users/${currentUser.id}/credentials`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: ownerName.trim(),
            email: ownerEmail.trim().toLowerCase(),
            password: ownerPassword,
          }),
        },
      );
      if (res.token) {
        setSessionToken(res.token);
      }
      onCurrentUserUpdated(res.user);
      setOwnerPassword('');
      setShowOwnerPassword(false);
      onNotify(
        `Owner account updated (${res.user.email}).${ownerPassword ? ' New password saved.' : ''}`,
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update owner account.', true);
    } finally {
      setSavingOwner(false);
    }
  }

  async function handleAddSubAdmin(e: FormEvent) {
    e.preventDefault();
    if (selectedPerms.size === 0) {
      onNotify('Select at least one admin section for this sub-admin.', true);
      return;
    }
    setSaving(true);
    try {
      const payload =
        mode === 'create'
          ? {
              mode: 'create',
              name: name.trim(),
              email: email.trim(),
              password,
              permissions: Array.from(selectedPerms),
            }
          : {
              mode: 'promote',
              email: email.trim(),
              permissions: Array.from(selectedPerms),
            };
      await apiRequest('/api/admin/admins', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onNotify(
        mode === 'create'
          ? `Sub-admin account created for ${email.trim()}.`
          : `${email.trim()} promoted to Sub-Admin.`,
      );
      setName('');
      setEmail('');
      setPassword('');
      setShowPassword(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to add sub-admin.', true);
    } finally {
      setSaving(false);
    }
  }

  function openEdit(u: UserProfile) {
    setEditingAdmin(u);
    const validKeys = new Set(ADMIN_PERMISSION_DEFS.map((d) => d.key));
    const current = (u.adminPermissions ?? []).filter((p): p is AdminPermission =>
      validKeys.has(p as AdminPermission),
    );
    setEditPerms(new Set(current));
  }

  function openCredEdit(u: UserProfile) {
    setCredTarget(u);
    setCredName(u.name);
    setCredEmail(u.email);
    setCredPassword('');
    setShowCredPassword(false);
  }

  async function saveCredEdit(e: FormEvent) {
    e.preventDefault();
    if (!credTarget) return;
    setSavingCred(true);
    try {
      const res = await apiRequest<{ user: UserProfile; token?: string }>(
        `/api/admin/users/${credTarget.id}/credentials`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: credName.trim(),
            email: credEmail.trim().toLowerCase(),
            password: credPassword,
          }),
        },
      );
      if (res.token && credTarget.id === currentUserId) {
        setSessionToken(res.token);
      }
      if (credTarget.id === currentUserId) {
        onCurrentUserUpdated(res.user);
      }
      onNotify(`Updated Gmail/login for ${res.user.email}.`);
      setCredTarget(null);
      setCredPassword('');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update login details.', true);
    } finally {
      setSavingCred(false);
    }
  }

  async function saveEditPermissions(e: FormEvent) {
    e.preventDefault();
    if (!editingAdmin) return;
    if (editPerms.size === 0) {
      onNotify('Select at least one admin section.', true);
      return;
    }
    setSavingEdit(true);
    try {
      await apiRequest(`/api/admin/admins/${editingAdmin.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions: Array.from(editPerms) }),
      });
      onNotify(`Updated access permissions for ${editingAdmin.email}.`);
      setEditingAdmin(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update permissions.', true);
    } finally {
      setSavingEdit(false);
    }
  }

  async function removeSubAdmin(u: UserProfile) {
    try {
      await apiRequest(`/api/admin/admins/${u.id}`, { method: 'DELETE' });
      onNotify(`Removed sub-admin access from ${u.email}.`);
      if (editingAdmin?.id === u.id) setEditingAdmin(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to remove sub-admin.', true);
    }
  }

  async function handleTransferOwner(e: FormEvent) {
    e.preventDefault();
    if (!transferTarget) return;
    setTransferring(true);
    try {
      const res = await apiRequest<{
        newOwner: UserProfile;
        previousOwner: UserProfile;
      }>(`/api/admin/admins/${transferTarget.id}/transfer-owner`, {
        method: 'POST',
        body: JSON.stringify({
          confirmEmail: transferConfirmEmail.trim().toLowerCase(),
          oldOwnerRole,
        }),
      });
      onCurrentUserUpdated(res.previousOwner);
      setTransferTarget(null);
      setTransferConfirmEmail('');
      onNotify(
        `Ownership transferred to ${res.newOwner.email}. Your account is now ${
          res.previousOwner.role === 'subadmin' ? 'Sub-Admin (full sections)' : 'Member'
        }.`,
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to transfer ownership.', true);
    } finally {
      setTransferring(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Owner Account Gmail & Password Card */}
      <form
        onSubmit={handleSaveOwner}
        className="ios-glass-card rounded-2xl p-5 space-y-4 border border-amber-300/60 dark:border-amber-500/30"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Crown className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Owner Account (Change Gmail & Password)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Update your Super Admin display name, Gmail login, or password. Changing Gmail or password signs out other old devices.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
            Super Admin Only
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-slate-500 mb-1">Owner Name</label>
            <input
              required
              minLength={2}
              maxLength={80}
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Owner Gmail / Email</label>
            <input
              type="email"
              required
              maxLength={160}
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">New Password (optional)</label>
            <div className="relative">
              <input
                type={showOwnerPassword ? 'text' : 'password'}
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={ownerPassword}
                onChange={(e) => setOwnerPassword(e.target.value)}
                placeholder="Leave blank to keep"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2"
              />
              <button
                type="button"
                onClick={() => setShowOwnerPassword((v) => !v)}
                aria-label={showOwnerPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showOwnerPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Note: If you sign in with Google, also update <code className="font-mono">ADMIN_EMAIL</code> in Secrets if configured.
          </p>
          <button
            type="submit"
            disabled={savingOwner}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {savingOwner ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
            <span>Save Owner Login</span>
          </button>
        </div>
      </form>

      {/* Add Sub-Admin Card */}
      <form
        onSubmit={handleAddSubAdmin}
        className="ios-glass-card rounded-2xl p-5 space-y-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Add Sub-Admin (Staff Access)
              </h3>
              <p className="text-[11px] text-slate-500">
                Select exactly which Admin Panel sections this admin can open.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/70 dark:bg-slate-900/60 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                mode === 'create'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Create New
            </button>
            <button
              type="button"
              onClick={() => setMode('promote')}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                mode === 'promote'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Promote Member
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {mode === 'create' ? (
            <>
              <div>
                <label className="block text-slate-500 mb-1">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Admin 1"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin1@example.com"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Password (min 8 chars)</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Select Existing Member</label>
                <select
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  <option value="">Choose a member ({memberUsers.length.toLocaleString()} total)...</option>
                  {memberUsers.slice(0, 100).map((m) => (
                    <option key={m.id} value={m.email}>
                      {m.name} ({m.email})
                    </option>
                  ))}
                </select>
                {memberUsers.length > 100 && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Showing newest 100 members. Type any Gmail address on the right to promote a specific user.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Or Enter Email Directly</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="member@example.com"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
            </div>
          )}
        </div>

        {/* Permissions Picker */}
        <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              Allowed Admin Sections ({selectedPerms.size}/{ADMIN_PERMISSION_DEFS.length})
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setAllPerms(preset.perms)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setAllPerms(ADMIN_PERMISSION_DEFS.map((d) => d.key))}
                className="rounded-lg border border-blue-300 dark:border-blue-800 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setAllPerms([])}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-500"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {ADMIN_PERMISSION_DEFS.map((def) => {
              const checked = selectedPerms.has(def.key);
              return (
                <button
                  key={def.key}
                  type="button"
                  onClick={() => togglePerm(def.key)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition-colors ${
                    checked
                      ? 'border-blue-500/70 bg-blue-50/80 dark:bg-blue-950/35 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-950/40 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="h-4 w-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <Square className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold">{def.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {def.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={saving || selectedPerms.size === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{mode === 'create' ? 'Create Sub-Admin' : 'Promote to Sub-Admin'}</span>
          </button>
        </div>
      </form>

      {/* Edit Sub-Admin Permissions Modal */}
      {editingAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
          <form
            onSubmit={saveEditPermissions}
            className="ios-glass-card w-full max-w-2xl rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Edit Access — {editingAdmin.name}
                </h3>
                <p className="text-xs text-slate-500">{editingAdmin.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAdmin(null)}
                className="rounded-full p-1.5 hover:bg-slate-200/70 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setAllPerms(ADMIN_PERMISSION_DEFS.map((d) => d.key), true)}
                className="rounded-lg border border-blue-300 dark:border-blue-800 px-2.5 py-1 font-medium text-blue-700 dark:text-blue-300"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setAllPerms([], true)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-500"
              >
                Clear
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ADMIN_PERMISSION_DEFS.map((def) => {
                const checked = editPerms.has(def.key);
                return (
                  <button
                    key={def.key}
                    type="button"
                    onClick={() => togglePerm(def.key, true)}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition-colors ${
                      checked
                        ? 'border-blue-500/70 bg-blue-50/80 dark:bg-blue-950/35 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-950/40 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="h-4 w-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                    ) : (
                      <Square className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" />
                    )}
                    <div>
                      <div className="font-semibold">{def.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{def.description}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setEditingAdmin(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit || editPerms.size === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Access</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Staff Gmail & Password Modal */}
      {credTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
          <form
            onSubmit={saveCredEdit}
            className="ios-glass-card w-full max-w-md rounded-2xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Edit Login — {credTarget.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Change display name, Gmail address, or set a new password.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCredTarget(null)}
                className="rounded-full p-1.5 hover:bg-slate-200/70 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-slate-500 mb-1">Full Name</label>
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={credName}
                  onChange={(e) => setCredName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Gmail / Email Address</label>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={credEmail}
                  onChange={(e) => setCredEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">New Password (leave blank to keep current)</label>
                <div className="relative">
                  <input
                    type={showCredPassword ? 'text' : 'password'}
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={credPassword}
                    onChange={(e) => setCredPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCredPassword((v) => !v)}
                    aria-label={showCredPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showCredPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCredTarget(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCred}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {savingCred && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Login</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer Ownership Modal */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <form
            onSubmit={handleTransferOwner}
            className="ios-glass-card w-full max-w-md rounded-2xl p-5 space-y-4 text-xs border border-amber-300/60 dark:border-amber-500/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="h-5 w-5 text-amber-500 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Transfer Ownership (Make Owner)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Hand over Super Admin ownership to <strong>{transferTarget.email}</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTransferTarget(null)}
                className="rounded-full p-1 hover:bg-slate-200/70 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 p-3 text-[11px] text-amber-900 dark:text-amber-200">
              Only the new Owner will be able to edit payment accounts and manage the Owner role after this transfer.
            </div>

            <div>
              <label className="block text-slate-500 mb-1">
                Your Role After Transfer
              </label>
              <select
                value={oldOwnerRole}
                onChange={(e) => setOldOwnerRole(e.target.value as 'subadmin' | 'user')}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value="subadmin">Keep me as Sub-Admin (all sections)</option>
                <option value="user">Change me to regular Member</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">
                Type <strong>{transferTarget.email}</strong> to confirm
              </label>
              <input
                type="email"
                required
                value={transferConfirmEmail}
                onChange={(e) => setTransferConfirmEmail(e.target.value)}
                placeholder={transferTarget.email}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setTransferTarget(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  transferring ||
                  transferConfirmEmail.trim().toLowerCase() !== transferTarget.email.toLowerCase()
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {transferring ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                )}
                <span>Confirm Transfer</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Active Admins & Sub-Admins List */}
      <div className="overflow-x-auto ios-glass-card rounded-2xl">
        <div className="px-5 py-3.5 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Admin Team ({staffUsers.length})</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Sub-admins only see and call APIs for their checked sections.
          </span>
        </div>

        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200/70 dark:border-white/10 text-slate-500">
              <th className="py-3 px-4">Account</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Allowed Sections</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
            {staffUsers.map((u) => {
              const isOwner = u.role === 'admin';
              const perms = u.adminPermissions ?? [];
              return (
                <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {u.name} {u.id === currentUserId ? '(You)' : ''}
                    </div>
                    <div className="text-[11px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {isOwner ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        <Crown className="h-3 w-3" />
                        Owner / Super Admin
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                        Sub-Admin
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {isOwner ? (
                      <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        Full Access (all sections + Manage Admins)
                      </span>
                    ) : perms.length === 0 ? (
                      <span className="text-[11px] text-rose-500">No sections assigned</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {perms.map((p) => {
                          const label = ADMIN_PERMISSION_DEFS.find((d) => d.key === p)?.label ?? p;
                          return (
                            <span
                              key={p}
                              className="rounded-md bg-slate-200/80 dark:bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-200"
                            >
                              {label}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {isOwner ? (
                      <button
                        type="button"
                        onClick={() => openCredEdit(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700 px-2.5 py-1.5 font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                      >
                        <KeyRound className="h-3 w-3" />
                        <span>Edit Login</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openCredEdit(u)}
                          title="Change Gmail or password"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1.5 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <KeyRound className="h-3 w-3" />
                          <span>Login</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1.5 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Access</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTransferTarget(u);
                            setTransferConfirmEmail('');
                            setOldOwnerRole('subadmin');
                          }}
                          title="Transfer Owner role to this account"
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700 px-2 py-1.5 font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                        >
                          <Crown className="h-3 w-3" />
                          <span>Make Owner</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeSubAdmin(u)}
                          aria-label={`Remove admin access from ${u.email}`}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
