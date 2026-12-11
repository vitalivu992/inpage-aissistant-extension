import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, ExternalLink, ShieldCheck } from 'lucide-react';
import { listModels } from './lib/ai';
import { connectionFor, destination, isExtension, PROVIDERS, requestApiAccess, saveConfiguration, validateSettings } from './lib/settings';
import type { Configuration, ProviderId } from './lib/types';

export default function SettingsForm({ configuration, onSave }: { configuration: Configuration; onSave: (configuration: Configuration) => void }) {
  const [draft, setDraft] = useState(configuration);
  const [models, setModels] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const settings = connectionFor(draft);
  const provider = PROVIDERS[draft.provider];
  const editableUrl = ['ollama', 'lmstudio', 'custom'].includes(draft.provider);

  useEffect(() => () => pending.current?.abort(), []);

  function update(field: 'apiKey' | 'baseUrl' | 'model', value: string) {
    setDraft((current) => ({ ...current, connections: { ...current.connections, [current.provider]: { ...connectionFor(current), [field]: value } } }));
    setStatus(''); setError('');
    if (field !== 'model') setModels([]);
  }

  async function save(event: FormEvent) {
    event.preventDefault(); setError(''); setStatus('');
    try {
      const next = validateSettings(settings);
      const access = requestApiAccess(next.baseUrl);
      setBusy(true);
      await access;
      const configuration = { ...draft, connections: { ...draft.connections, [draft.provider]: next } };
      await saveConfiguration(configuration);
      setDraft(configuration); onSave(configuration);
      setStatus(isExtension() ? 'Settings saved on this device.' : 'Settings saved in preview memory.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Settings could not be saved. Try again.'); }
    finally { setBusy(false); }
  }

  async function loadModels() {
    setError(''); setStatus(''); setModels([]);
    const abort = new AbortController(); pending.current = abort;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const next = validateSettings(settings, false);
      const access = requestApiAccess(next.baseUrl);
      setBusy(true);
      await access;
      timeout = setTimeout(() => abort.abort(), 20_000);
      const ids = await listModels(next, abort.signal);
      setModels(ids);
      if (!next.model) update('model', ids[0]);
      setStatus(`${ids.length} models loaded. Choose one below or enter a model ID.`);
    } catch (error) { setError(abort.signal.aborted ? 'Loading models timed out. Check the server or enter a model ID manually.' : error instanceof Error ? error.message : 'Could not load models. Enter a model ID manually.'); }
    finally { clearTimeout(timeout); pending.current = null; setBusy(false); }
  }

  async function forget() {
    setError(''); setStatus(''); setBusy(true);
    try {
      const next = { ...draft, connections: { ...draft.connections, [draft.provider]: { ...settings, apiKey: '' } } };
      await saveConfiguration(next); setDraft(next); onSave(next);
      setStatus('API key removed. Chat cleared.');
    } catch { setError('The API key could not be removed. Try again.'); }
    finally { setBusy(false); }
  }

  return <form onSubmit={(event) => void save(event)} className="provider-form">
    <fieldset disabled={busy}>
      <label className="field-label" htmlFor="provider">AI provider</label>
      <select autoFocus id="provider" value={draft.provider} onChange={(event) => { setDraft({ ...draft, provider: event.target.value as ProviderId }); setModels([]); setError(''); setStatus(''); setShowKey(false); }}>
        {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => <option key={id} value={id}>{PROVIDERS[id].label}</option>)}
      </select>
      {provider.help && <p className="field-help">{provider.help}</p>}
      <label className="field-label" htmlFor="api-key">API key{!provider.needsKey && ' (optional)'}</label>
      <div className="key-field"><input id="api-key" name="apiKey" type={showKey ? 'text' : 'password'} value={settings.apiKey} onChange={(event) => update('apiKey', event.target.value)} autoComplete="off" spellCheck={false} required={provider.needsKey} placeholder={provider.needsKey ? 'Paste your API key' : 'Leave empty if not required'} /><button className="secondary-button" type="button" aria-pressed={showKey} onClick={() => setShowKey(!showKey)}>{showKey ? 'Hide' : 'Show'}</button></div>
      {provider.keyUrl && <a className="settings-link" href={provider.keyUrl} target="_blank" rel="noreferrer">Get a {provider.label} API key <ExternalLink size={12} /></a>}
      <p className="field-help">{isExtension() ? 'Saved on this device until you remove it. Stored in extension storage, never synced or shared with webpages. Storage is not encrypted.' : 'Preview keys stay in memory and are cleared on reload.'}</p>
      <label className="field-label" htmlFor="base-url">API base URL</label>
      <input id="base-url" type="url" value={settings.baseUrl} readOnly={!editableUrl} onChange={(event) => update('baseUrl', event.target.value)} required placeholder="https://your-server.example/v1" spellCheck={false} />
      <p className="field-help">{editableUrl ? 'Include /v1 if your server uses it. Do not include /chat/completions. Use HTTPS for a remote server.' : 'Provided automatically. Choose Custom to connect to another endpoint.'}</p>
      <div className="model-heading"><label className="field-label" htmlFor="model">Model ID</label><button className="secondary-button" type="button" onClick={() => void loadModels()}>Load models</button></div>
      {models.length > 0 && <select aria-label="Available models" value={models.includes(settings.model) ? settings.model : ''} onChange={(event) => update('model', event.target.value)}><option value="" disabled>Choose a model</option>{models.map((id) => <option key={id} value={id}>{id}</option>)}</select>}
      <input id="model" name="model" value={settings.model} onChange={(event) => update('model', event.target.value)} required placeholder="Choose or enter a model ID" spellCheck={false} />
      <p className="field-help">Load models contacts only this API server, without sending page content. You can always enter an ID manually.</p>
      <div className="privacy-note"><ShieldCheck size={19} /><p>When you ask, your selected passages, page title and URL, questions, and chat history are sent to {destination(settings)}. Comments are excluded by default. No analytics.</p></div>
      <button className="primary-button" type="submit">{busy ? 'Connecting…' : 'Save settings'} <Check size={16} /></button>
      {settings.apiKey && <button className="forget-button" type="button" onClick={() => void forget()}>Remove API key & clear chat</button>}
    </fieldset>
    {error && <p className="error-message" role="alert">{error}</p>}
    {status && <p className="saved-message" role="status">{status}</p>}
  </form>;
}
