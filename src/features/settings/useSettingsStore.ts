import { create } from 'zustand';
import type { AppSettings } from '@/shared/types/domain';
import { DEFAULT_APP_SETTINGS } from '@/features/theme/themeConfig';
import { getPersistenceAdapter } from '@/features/persistence/persistenceService';
import { createDebouncedAsync } from '@/shared/utils/id';

const debouncedSettingsSave = createDebouncedAsync(async (settings: AppSettings) => {
  await getPersistenceAdapter().saveSettings(JSON.stringify(settings));
}, 300);

export function applySettingsToDom(settings: AppSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', settings.theme);
  root.setAttribute('data-accent', settings.accentPreset);
  root.setAttribute('data-reduce-motion', String(settings.reduceMotion));
  root.setAttribute('data-compact', String(settings.compactMode));
  const compactFactor = settings.compactMode ? 0.93 : 1;
  const scaledPx =
    Math.round(((settings.fontSize * settings.uiScale) / 100) * compactFactor * 10) / 10;
  root.style.setProperty('--ef-font-size-base', `${scaledPx}px`);
  root.style.setProperty('--ef-ui-scale', String(settings.uiScale / 100));
}

interface SettingsState {
  settings: AppSettings;
  hydrateSettings: (settings: AppSettings) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetSettings: () => void;
  flushSettings: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: { ...DEFAULT_APP_SETTINGS },

  hydrateSettings: (settings) => {
    applySettingsToDom(settings);
    set({ settings });
  },

  updateSettings: (patch) => {
    const next: AppSettings = { ...get().settings, ...patch };
    applySettingsToDom(next);
    set({ settings: next });
    debouncedSettingsSave.schedule(next);
  },

  resetSettings: () => {
    const next = { ...DEFAULT_APP_SETTINGS };
    applySettingsToDom(next);
    set({ settings: next });
    debouncedSettingsSave.schedule(next);
  },

  flushSettings: async () => {
    await debouncedSettingsSave.flush();
  },
}));
