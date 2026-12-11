import { useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';

// localStorage is shared by the side panel and the options page (same extension origin),
// and is synchronous, so the theme applies before React renders.
const KEY = 'inpage-theme';

export function loadTheme(): ThemePreference {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch { return 'system'; }
}

export function applyTheme(preference: ThemePreference) {
  const root = document.documentElement;
  root.classList.toggle('light', preference === 'light');
  root.classList.toggle('dark', preference === 'dark');
}

export function saveTheme(preference: ThemePreference) {
  try {
    if (preference === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, preference);
  } catch { /* Storage unavailable: the choice lasts for this page only. */ }
  applyTheme(preference);
}

export function useTheme() {
  const [theme, setTheme] = useState(loadTheme);
  useEffect(() => {
    // Another extension page changed the theme.
    const changed = (event: StorageEvent) => {
      if (event.key !== KEY && event.key !== null) return;
      const next = loadTheme(); applyTheme(next); setTheme(next);
    };
    addEventListener('storage', changed);
    return () => removeEventListener('storage', changed);
  }, []);
  return [theme, (next: ThemePreference) => { saveTheme(next); setTheme(next); }] as const;
}
