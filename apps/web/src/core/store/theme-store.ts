import { create } from 'zustand';

export type ThemeMode = 'dark' | 'light' | 'system';
export type AccentId = 'blue' | 'emerald' | 'violet' | 'coral' | 'slate' | 'terracotta' | 'teal' | 'petrol';

export interface AccentOption {
  id: AccentId;
  label: string;
  color: string;
}

export const accentOptions: AccentOption[] = [
  { id: 'blue', label: 'Azul', color: '#5B8FF7' },
  { id: 'emerald', label: 'Esmeralda', color: '#10B981' },
  { id: 'violet', label: 'Violeta', color: '#8B5CF6' },
  { id: 'coral', label: 'Coral', color: '#E07A5F' },
  { id: 'slate', label: 'Pizarra', color: '#334450' },
  { id: 'terracotta', label: 'Terracota', color: '#B5573C' },
  { id: 'teal', label: 'Teal', color: '#0F766E' },
  { id: 'petrol', label: 'Petróleo', color: '#2F6F7E' },
];

const ACCENT_IDS = new Set(accentOptions.map((o) => o.id));

function getDeviceBase(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolveBase(mode: ThemeMode): 'dark' | 'light' {
  return mode === 'system' ? getDeviceBase() : mode;
}

function getStoredRaw(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = localStorage.getItem(key);
    return val ? (JSON.parse(val) as string) : null;
  } catch {
    return null;
  }
}

function isAccentId(v: string | null): v is AccentId {
  return !!v && ACCENT_IDS.has(v as AccentId);
}

function legacyThemeToPrefs(id: string | null): { mode: ThemeMode; primary: AccentId; secondary: AccentId } | null {
  switch (id) {
    case 'premium-dark':
      return { mode: 'dark', primary: 'blue', secondary: 'coral' };
    case 'obsidian-emerald':
      return { mode: 'dark', primary: 'emerald', secondary: 'violet' };
    case 'nordic-light':
      return { mode: 'light', primary: 'slate', secondary: 'teal' };
    case 'warm-light':
      return { mode: 'light', primary: 'terracotta', secondary: 'petrol' };
    default:
      return null;
  }
}

function getInitialState(): { mode: ThemeMode; primary: AccentId; secondary: AccentId } {
  const legacy = legacyThemeToPrefs(getStoredRaw('theme'));
  const storedMode = getStoredRaw('theme-mode') as ThemeMode | null;
  const storedPrimary = getStoredRaw('theme-primary-accent');
  const storedSecondary = getStoredRaw('theme-secondary-accent');

  const mode: ThemeMode =
    storedMode === 'dark' || storedMode === 'light' || storedMode === 'system'
      ? storedMode
      : legacy?.mode ?? 'dark';
  const primary = isAccentId(storedPrimary) ? storedPrimary : legacy?.primary ?? 'blue';
  const secondary = isAccentId(storedSecondary) ? storedSecondary : legacy?.secondary ?? 'coral';
  return { mode, primary, secondary };
}

export function applyTheme(mode: ThemeMode, primary: AccentId, secondary: AccentId) {
  const base = resolveBase(mode);
  const root = document.documentElement;
  root.setAttribute('data-base', base);
  root.setAttribute('data-primary', primary);
  root.setAttribute('data-secondary', secondary);
  root.classList.toggle('dark', base === 'dark');
}

interface ThemeState {
  mode: ThemeMode;
  primary: AccentId;
  secondary: AccentId;
  setMode: (mode: ThemeMode) => void;
  setPrimary: (color: AccentId) => void;
  setSecondary: (color: AccentId) => void;
}

const initial = getInitialState();
applyTheme(initial.mode, initial.primary, initial.secondary);

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: initial.mode,
  primary: initial.primary,
  secondary: initial.secondary,

  setMode: (mode) => {
    localStorage.setItem('theme-mode', JSON.stringify(mode));
    const { primary, secondary } = get();
    applyTheme(mode, primary, secondary);
    set({ mode });
  },

  setPrimary: (primary) => {
    localStorage.setItem('theme-primary-accent', JSON.stringify(primary));
    const { mode, secondary } = get();
    applyTheme(mode, primary, secondary);
    set({ primary });
  },

  setSecondary: (secondary) => {
    localStorage.setItem('theme-secondary-accent', JSON.stringify(secondary));
    const { mode, primary } = get();
    applyTheme(mode, primary, secondary);
    set({ secondary });
  },
}));

if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const { mode, primary, secondary } = useThemeStore.getState();
    if (mode === 'system') {
      applyTheme('system', primary, secondary);
      useThemeStore.setState({});
    }
  });
}
