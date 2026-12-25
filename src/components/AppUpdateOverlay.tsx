import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import { resolveApiBase } from '../lib/api-client.ts';

interface AppVersionResponse {
  siteName?: string;
  buildId: string;
  builtAt?: string;
  assets?: string[];
  androidApkVersion?: string;
  androidApkUrl?: string;
  androidApkNotes?: string;
}

const BUILD_STORAGE_KEY = 'chocoph_installed_build_id';
const APK_VER_STORAGE_KEY = 'chocoph_installed_apk_version';
const CACHE_NAME = 'chocoph-app-cache-v1';
const MANUAL_CHECK_EVENT = 'chocoph:check-update';

function getEmbeddedBuildId(): string {
  if (typeof document === 'undefined') return '';
  const meta = document.querySelector('meta[name="app-build-id"]');
  return meta?.getAttribute('content')?.trim() ?? '';
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(/[^0-9]+/).filter(Boolean).map(Number);
  const pb = b.split(/[^0-9]+/).filter(Boolean).map(Number);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function getSafeHttpsUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function triggerManualUpdateCheck() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MANUAL_CHECK_EVENT));
  }
}

interface AppUpdateOverlayProps {
  siteName?: string;
}

export function AppUpdateOverlay({ siteName = 'CHOCOPH' }: AppUpdateOverlayProps) {
  const [open, setOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<AppVersionResponse | null>(null);
  const [hasNewBundle, setHasNewBundle] = useState(false);
  const [hasNewApkVersion, setHasNewApkVersion] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [completed, setCompleted] = useState(false);
  const [upToDateToast, setUpToDateToast] = useState<string | null>(null);

  const checkForUpdate = useCallback(async (manual = false) => {
    try {
      const apiBase = resolveApiBase();
      const res = await fetch(`${apiBase}/api/app-version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const remote = (await res.json()) as AppVersionResponse;
      if (!remote.buildId) return;

      const embeddedBuildId = getEmbeddedBuildId();
      const storedBuildId = localStorage.getItem(BUILD_STORAGE_KEY) ?? '';
      const storedApkVer = localStorage.getItem(APK_VER_STORAGE_KEY) ?? '';
      const remoteApkVer = (remote.androidApkVersion ?? '1.0.0').trim() || '1.0.0';

      // First visit: baseline the current installed build & APK version
      if (!storedBuildId && !manual) {
        localStorage.setItem(BUILD_STORAGE_KEY, embeddedBuildId || remote.buildId);
      }
      if (!storedApkVer && !manual) {
        localStorage.setItem(APK_VER_STORAGE_KEY, remoteApkVer);
      }

      const activeBuildId = embeddedBuildId || storedBuildId || remote.buildId;
      const bundleOutdated =
        !remote.buildId.startsWith('dev-') &&
        Boolean(activeBuildId) &&
        remote.buildId !== activeBuildId;
      const apkOutdated =
        Boolean(storedApkVer) &&
        compareVersions(remoteApkVer, storedApkVer) > 0;

      if (bundleOutdated || apkOutdated) {
        setUpdateInfo(remote);
        setHasNewBundle(bundleOutdated);
        setHasNewApkVersion(apkOutdated);
        setProgress(0);
        setCompleted(false);
        setStatusLabel('');
        setOpen(true);
      } else if (manual) {
        setUpToDateToast(`You are on the latest ${siteName} update (v${remoteApkVer}).`);
        setTimeout(() => setUpToDateToast(null), 2600);
      }
    } catch {
      if (manual) {
        setUpToDateToast('Could not check updates right now. Check your internet connection.');
        setTimeout(() => setUpToDateToast(null), 2600);
      }
    }
  }, [siteName]);

  useEffect(() => {
    void checkForUpdate(false);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate(false);
      }
    };
    const onManual = () => {
      void checkForUpdate(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(MANUAL_CHECK_EVENT, onManual);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(MANUAL_CHECK_EVENT, onManual);
    };
  }, [checkForUpdate]);

  async function runInAppUpdate() {
    if (!updateInfo || updating) return;
    setUpdating(true);
    setCompleted(false);
    setProgress(5);
    setStatusLabel('Connecting to update server...');

    const apiBase = resolveApiBase();
    const rawAssets = Array.isArray(updateInfo.assets) && updateInfo.assets.length > 0
      ? updateInfo.assets
      : ['/', '/manifest.json', '/chocoph-icon.jpg'];

    // Include live catalog refresh in the update step
    const targets = Array.from(new Set([...rawAssets, '/api/catalog']));
    const total = targets.length;
    let done = 0;

    try {
      // Clear old caches first so stale UI assets never stick around
      let cache: Cache | null = null;
      if (typeof caches !== 'undefined') {
        const names = await caches.keys();
        await Promise.all(
          names
            .filter((n) => n !== CACHE_NAME && n.startsWith('chocoph-'))
            .map((n) => caches.delete(n)),
        );
        cache = await caches.open(CACHE_NAME);
      }

      for (const relPath of targets) {
        const url = relPath.startsWith('http') ? relPath : `${apiBase}${relPath}`;
        const label =
          relPath === '/api/catalog'
            ? 'Refreshing services & settings...'
            : relPath === '/'
              ? 'Downloading latest app shell...'
              : `Updating ${relPath.split('/').pop() || 'assets'}...`;
        setStatusLabel(label);

        try {
          const resp = await fetch(url, { cache: 'reload' });
          if (resp.ok && cache && relPath !== '/api/catalog') {
            await cache.put(relPath, resp.clone());
          }
        } catch {
          // Non-fatal: continue updating remaining files
        }

        done += 1;
        const pct = Math.min(98, Math.max(8, Math.round((done / total) * 95)));
        setProgress(pct);
      }

      // Persist newly installed build & APK version markers
      localStorage.setItem(BUILD_STORAGE_KEY, updateInfo.buildId);
      if (updateInfo.androidApkVersion) {
        localStorage.setItem(APK_VER_STORAGE_KEY, updateInfo.androidApkVersion.trim());
      }

      setProgress(100);
      setStatusLabel('Update complete! Reloading...');
      setCompleted(true);

      setTimeout(() => {
        // Append cache-busting query momentarily only if needed, keeping clean path
        const url = new URL(window.location.href);
        url.searchParams.set('v', updateInfo.buildId);
        window.location.replace(url.toString());
      }, 450);
    } catch {
      setStatusLabel('Finishing update...');
      setProgress(100);
      setCompleted(true);
      setTimeout(() => {
        window.location.reload();
      }, 400);
    }
  }

  const apkUrl = getSafeHttpsUrl(updateInfo?.androidApkUrl);
  const displayVersion = (updateInfo?.androidApkVersion ?? '1.0.0').trim() || '1.0.0';
  const displayName = updateInfo?.siteName || siteName;

  return (
    <>
      {upToDateToast && !open && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-full bg-slate-900/92 dark:bg-white/95 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 shadow-lg backdrop-blur-md">
          {upToDateToast}
        </div>
      )}

      {open && updateInfo && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-update-title"
        >
          <div className="w-full max-w-sm rounded-[28px] border border-slate-200/80 dark:border-white/15 bg-white/95 dark:bg-[#0F172A]/95 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/chocoph-icon.jpg"
                  alt={`${displayName} icon`}
                  className="h-12 w-12 rounded-2xl object-cover shadow-md ring-1 ring-black/10 dark:ring-white/15"
                />
                <div>
                  <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Update Available · v{displayVersion}</span>
                  </div>
                  <h2
                    id="app-update-title"
                    className="text-lg font-bold tracking-tight text-slate-900 dark:text-white"
                  >
                    {displayName} Update
                  </h2>
                </div>
              </div>
              {!updating && (
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close update dialog"
                  className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {updateInfo.androidApkNotes?.trim() ||
                'New features and improvements are ready. Update straight inside the app — fast download, no need to uninstall.'}
            </p>

            {/* Real 1–100% progress bar */}
            {(updating || completed) && (
              <div className="space-y-2 rounded-2xl bg-slate-100/90 dark:bg-white/[0.06] p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 truncate">
                    {completed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    ) : (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 shrink-0" />
                    )}
                    <span className="truncate">{statusLabel || 'Updating app...'}</span>
                  </span>
                  <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 shrink-0 ml-2">
                    {progress}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ease-out ${
                      completed
                        ? 'bg-emerald-500'
                        : 'bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-500'
                    }`}
                    style={{ width: `${Math.max(2, progress)}%` }}
                  />
                </div>
              </div>
            )}

            {!updating && !completed && (
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => void runInAppUpdate()}
                  className="ios-press flex w-full items-center justify-center gap-2 rounded-full bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700 transition-colors"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>{hasNewBundle ? 'Update Now' : 'Sync & Update Now'}</span>
                </button>

                {hasNewApkVersion && apkUrl && (
                  <a
                    href={apkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ios-press flex w-full items-center justify-center gap-2 rounded-full border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download APK v{displayVersion} (Optional)</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-full py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Later
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
