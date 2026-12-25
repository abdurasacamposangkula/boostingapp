export type ThemePresetId =
  | 'ocean'
  | 'chocoph'
  | 'emerald'
  | 'violet'
  | 'rose'
  | 'cyan'
  | 'christmas'
  | 'spiderman';

export type ThemeModePolicy = 'user' | 'light' | 'dark';

export interface ThemePresetDefinition {
  id: ThemePresetId;
  name: string;
  description: string;
  primaryHex: string;
  secondaryHex: string;
  previewBg: string;
  swatches: [string, string, string];
  animated?: boolean;
}

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'ocean',
    name: 'Ocean Blue',
    description: 'Classic crisp blue dashboard',
    primaryHex: '#2563eb',
    secondaryHex: '#0ea5e9',
    previewBg: 'from-blue-600 to-sky-500',
    swatches: ['#2563eb', '#3b82f6', '#0ea5e9'],
  },
  {
    id: 'chocoph',
    name: 'Choco Gold',
    description: 'Warm signature CHOCOPH cocoa & gold',
    primaryHex: '#b45309',
    secondaryHex: '#d97706',
    previewBg: 'from-amber-700 to-yellow-600',
    swatches: ['#78350f', '#b45309', '#f59e0b'],
  },
  {
    id: 'emerald',
    name: 'Emerald Mint',
    description: 'Fresh green growth palette',
    primaryHex: '#059669',
    secondaryHex: '#10b981',
    previewBg: 'from-emerald-600 to-teal-500',
    swatches: ['#047857', '#059669', '#34d399'],
  },
  {
    id: 'violet',
    name: 'Royal Violet',
    description: 'Modern purple creator vibe',
    primaryHex: '#7c3aed',
    secondaryHex: '#a855f7',
    previewBg: 'from-violet-600 to-fuchsia-500',
    swatches: ['#6d28d9', '#7c3aed', '#a855f7'],
  },
  {
    id: 'rose',
    name: 'Crimson Rose',
    description: 'Bold energetic pink-red accent',
    primaryHex: '#e11d48',
    secondaryHex: '#fb7185',
    previewBg: 'from-rose-600 to-pink-500',
    swatches: ['#be123c', '#e11d48', '#fb7185'],
  },
  {
    id: 'cyan',
    name: 'Cyber Teal',
    description: 'Clean aqua & slate dashboard',
    primaryHex: '#0891b2',
    secondaryHex: '#06b6d4',
    previewBg: 'from-cyan-600 to-teal-500',
    swatches: ['#0e7490', '#0891b2', '#22d3ee'],
  },
  {
    id: 'christmas',
    name: 'Christmas',
    description: 'Animated falling snow & twinkling holiday lights',
    primaryHex: '#dc2626',
    secondaryHex: '#15803d',
    previewBg: 'from-red-600 to-emerald-700',
    swatches: ['#dc2626', '#16a34a', '#facc15'],
    animated: true,
  },
  {
    id: 'spiderman',
    name: 'Spider-Man',
    description: 'Animated corner webs & swinging hero vibe',
    primaryHex: '#dc2626',
    secondaryHex: '#1d4ed8',
    previewBg: 'from-red-600 to-blue-700',
    swatches: ['#dc2626', '#1d4ed8', '#0f172a'],
    animated: true,
  },
];

export const THEME_PRESET_IDS: readonly ThemePresetId[] = THEME_PRESETS.map((t) => t.id);

export const THEME_MODE_OPTIONS: Array<{
  id: ThemeModePolicy;
  label: string;
  description: string;
}> = [
  {
    id: 'user',
    label: 'User Choice',
    description: 'Members can toggle Light or Dark mode freely.',
  },
  {
    id: 'light',
    label: 'Default Light',
    description: 'Start user dashboards in clean Light mode.',
  },
  {
    id: 'dark',
    label: 'Default Dark',
    description: 'Start user dashboards in sleek Dark mode.',
  },
];

export function normalizeThemePreset(value?: string | null): ThemePresetId {
  if (value && THEME_PRESET_IDS.includes(value as ThemePresetId)) {
    return value as ThemePresetId;
  }
  return 'ocean';
}

export function normalizeThemeMode(value?: string | null): ThemeModePolicy {
  if (value === 'light' || value === 'dark' || value === 'user') {
    return value;
  }
  return 'user';
}

export const THEME_STORAGE_KEY = 'chocoph_theme_preset';
export const THEME_MODE_POLICY_KEY = 'chocoph_theme_mode_policy';

export function applyThemePresetToDocument(preset?: string | null) {
  if (typeof document === 'undefined') return;
  const normalized = normalizeThemePreset(preset);
  document.documentElement.setAttribute('data-theme', normalized);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage issues
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('chocoph:theme-preview', { detail: normalized }));
  }

  // Update mobile browser / PWA theme-color bar to match active theme
  const def = THEME_PRESETS.find((t) => t.id === normalized);
  if (def) {
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', def.primaryHex);
  }
}
