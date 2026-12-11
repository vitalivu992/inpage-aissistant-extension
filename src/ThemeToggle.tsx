import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePreference } from './lib/theme';

const OPTIONS = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const satisfies readonly { value: ThemePreference; label: string; icon: typeof Sun }[];

// One button cycles System → Light → Dark.
export default function ThemeToggle() {
  const [theme, setTheme] = useTheme();
  const index = Math.max(0, OPTIONS.findIndex((option) => option.value === theme));
  const current = OPTIONS[index];
  const next = OPTIONS[(index + 1) % OPTIONS.length];
  const Icon = current.icon;
  return <button type="button" className="icon-button" aria-label={`Theme: ${current.label}`} title={`Theme: ${current.label} (click for ${next.label})`} onClick={() => setTheme(next.value)}><Icon size={16} /></button>;
}
