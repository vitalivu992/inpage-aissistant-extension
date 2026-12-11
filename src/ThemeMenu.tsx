import { useEffect, useRef } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePreference } from './lib/theme';

const OPTIONS = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const satisfies readonly { value: ThemePreference; label: string; icon: typeof Sun }[];

export default function ThemeMenu() {
  const [theme, setTheme] = useTheme();
  const menu = useRef<HTMLDetailsElement>(null);
  const current = OPTIONS.find((option) => option.value === theme) ?? OPTIONS[0];

  useEffect(() => {
    const close = (event: Event) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const Icon = current.icon;
  return <details className="theme-menu" ref={menu} onKeyDown={(event) => { if (event.key === 'Escape' && menu.current?.open) { menu.current.open = false; menu.current.querySelector('summary')?.focus(); } }}>
    <summary className="icon-button" aria-label={`Theme: ${current.label}`} title={`Theme: ${current.label}`}><Icon size={17} /></summary>
    <div className="dropdown-container" role="group" aria-label="Theme">
      <p className="dropdown-heading">Theme</p>
      {OPTIONS.map(({ value, label, icon: ItemIcon }) => <button key={value} type="button" className="dropdown-item" aria-pressed={theme === value} onClick={() => { setTheme(value); if (menu.current) menu.current.open = false; }}>
        <ItemIcon size={15} /><span>{label}</span>{theme === value && <Check className="dropdown-check" size={14} />}
      </button>)}
    </div>
  </details>;
}
