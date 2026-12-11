import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BookOpen } from 'lucide-react';
import SettingsForm from './SettingsForm';
import ThemeToggle from './ThemeToggle';
import { loadConfiguration } from './lib/settings';
import { applyTheme, loadTheme } from './lib/theme';
import type { Configuration } from './lib/types';
import './styles.css';

applyTheme(loadTheme());

function Options() {
  const [configuration, setConfiguration] = useState<Configuration>();
  const [error, setError] = useState('');
  useEffect(() => { loadConfiguration().then(setConfiguration).catch(() => setError('Could not load settings. Reload this page to try again.')); }, []);
  return <main className="options-page settings-dialog">
    <div className="options-header"><div className="brand"><BookOpen size={24} /><span>inpage<span className="brand-dot">.</span> AIssistant</span></div><ThemeToggle /></div>
    <h1>Your AI, your way.</h1>
    <p className="dialog-description">Choose a provider, paste your API key, and save. Your settings apply to every InPage side panel.</p>
    {error && <p className="error-message" role="alert">{error}</p>}
    {configuration ? <SettingsForm configuration={configuration} onSave={setConfiguration} /> : !error && <p role="status">Loading settings…</p>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Options />);
