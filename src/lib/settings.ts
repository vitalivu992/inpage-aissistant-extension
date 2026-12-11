import type { Configuration, ProviderId, Settings } from './types';

type Provider = { label: string; baseUrl: string; model: string; needsKey: boolean; keyUrl?: string; help?: string };

export const PROVIDERS: Record<ProviderId, Provider> = {
  openai: { label: 'OpenAI (official)', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', needsKey: true, keyUrl: 'https://platform.openai.com/api-keys', help: 'Use an OpenAI API key. ChatGPT subscriptions do not include API credits.' },
  openrouter: { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'deepseek/deepseek-v4.1-flash-1017', needsKey: true, keyUrl: 'https://openrouter.ai/settings/keys' },
  deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', needsKey: true, keyUrl: 'https://platform.deepseek.com/api_keys' },
  neuralwatt: { label: 'Neuralwatt', baseUrl: 'https://api.neuralwatt.com/v1', model: 'glm-5.3', needsKey: true, keyUrl: 'https://portal.neuralwatt.com' },
  clinepass: { label: 'ClinePass (Cline)', baseUrl: 'https://api.cline.bot/api/v1', model: 'cline-pass/deepseek-v4.1-flash', needsKey: true, keyUrl: 'https://app.cline.bot', help: 'Use your Cline API key and a cline-pass/ model with an active pass. Load models may list pay-as-you-go models that use Cline credits instead.' },
  commandcode: { label: 'Command Code', baseUrl: 'https://api.commandcode.ai/provider/v1', model: 'deepseek/deepseek-v4-flash', needsKey: true, keyUrl: 'https://commandcode.ai/settings/keys', help: 'Your account must include Provider API access or credits. Choose a model that supports Chat Completions; Claude models require a different API.' },
  kilo: { label: 'Kilo Gateway (Kilo Code)', baseUrl: 'https://ai-gateway.kilo.ai/api/v1', model: 'anthropic/claude-sonnet-4.5', needsKey: true, keyUrl: 'https://app.kilo.ai', help: 'Use a Kilo Gateway API key. Model access and billing depend on your Kilo account.' },
  ollama: { label: 'Ollama (local)', baseUrl: 'http://localhost:11434/v1', model: '', needsKey: false, help: 'Start Ollama, then load models and select one you have installed. No API key is needed for the local server.' },
  lmstudio: { label: 'LM Studio (local)', baseUrl: 'http://localhost:1234/v1', model: '', needsKey: false, help: 'Start the server in LM Studio’s Developer tab, then load models. Leave the key empty unless you enabled authentication.' },
  custom: { label: 'Custom (OpenAI-compatible)', baseUrl: '', model: '', needsKey: false, help: 'Enter the API base URL, including its version path (usually /v1). The server must support /chat/completions. A key is optional for servers without authentication.' },
};

export const DEFAULT_CONFIGURATION: Configuration = { provider: 'openai', connections: {} };
export const isExtension = () => Boolean(globalThis.chrome?.runtime?.id);

export function connectionFor(configuration: Configuration, provider = configuration.provider): Settings {
  const preset = PROVIDERS[provider];
  return { apiKey: '', baseUrl: preset.baseUrl, model: preset.model, ...configuration.connections[provider], provider };
}

export function normalizeConfiguration(value: unknown): Configuration {
  if (!value || typeof value !== 'object') return DEFAULT_CONFIGURATION;
  const stored = value as Partial<Configuration & { apiKey: string; model: string }>;
  // Version 0.1 stored a single OpenRouter connection in session storage.
  if (!stored.provider && typeof stored.apiKey === 'string') {
    return { provider: 'openrouter', connections: { openrouter: { apiKey: stored.apiKey, model: stored.model || PROVIDERS.openrouter.model, baseUrl: PROVIDERS.openrouter.baseUrl } } };
  }
  const provider = Object.hasOwn(PROVIDERS, stored.provider || '') ? stored.provider! : 'openai';
  const connections: Configuration['connections'] = {};
  for (const id of Object.keys(PROVIDERS) as ProviderId[]) {
    const connection = stored.connections?.[id];
    if (connection && typeof connection.apiKey === 'string' && typeof connection.model === 'string' && typeof connection.baseUrl === 'string') connections[id] = connection;
  }
  return { provider, connections };
}

// In the browser preview, configuration stays in memory.
let previewConfiguration = DEFAULT_CONFIGURATION;

export async function loadConfiguration(): Promise<Configuration> {
  if (!isExtension()) return previewConfiguration;
  // Firefox has no setAccessLevel; its content scripts can read storage.local, but ours never do.
  await chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
  const { settings } = await chrome.storage.local.get('settings');
  if (settings) return normalizeConfiguration(settings);
  const legacy = await chrome.storage.session.get('settings');
  if (!legacy.settings) return DEFAULT_CONFIGURATION;
  const migrated = normalizeConfiguration(legacy.settings);
  await chrome.storage.local.set({ settings: migrated });
  await chrome.storage.session.remove('settings');
  return migrated;
}

export async function saveConfiguration(configuration: Configuration) {
  if (!isExtension()) { previewConfiguration = configuration; return; }
  // Firefox has no setAccessLevel; its content scripts can read storage.local, but ours never do.
  await chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
  await chrome.storage.local.set({ settings: configuration });
}

export function normalizeBaseUrl(value: string) {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('Enter a valid API base URL, for example http://localhost:11434/v1.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Use an HTTP or HTTPS base URL without credentials, query parameters, or a fragment.');
  if (/\/(chat\/completions|models)\/?$/.test(url.pathname)) throw new Error('Enter the base URL without /chat/completions or /models.');
  return url.href.replace(/\/+$/, '');
}

export function validateSettings(settings: Settings, requireModel = true): Settings {
  const next = { ...settings, apiKey: settings.apiKey.trim(), model: settings.model.trim(), baseUrl: normalizeBaseUrl(settings.baseUrl) };
  if (/[\r\n]/.test(next.apiKey)) throw new Error('The API key must be on one line.');
  if (PROVIDERS[next.provider].needsKey && !next.apiKey) throw new Error('Enter your API key.');
  if (requireModel && !next.model) throw new Error('Choose or enter a model ID.');
  return next;
}

export function permissionOrigin(baseUrl: string) {
  const url = new URL(normalizeBaseUrl(baseUrl));
  // Chrome host permissions cover all ports on a host.
  return `${url.protocol}//${url.hostname}/*`;
}

// Call directly from the Save/Load models click, before any await, for Chrome's user gesture.
export async function requestApiAccess(baseUrl: string) {
  if (!isExtension()) return;
  const granted = await chrome.permissions.request({ origins: [permissionOrigin(baseUrl)] });
  if (!granted) throw new Error('Allow access to the selected API server to connect.');
}

export function isConfigured(settings: Settings) {
  return Boolean(settings.baseUrl && settings.model && (!PROVIDERS[settings.provider].needsKey || settings.apiKey));
}

export function destination(settings: Settings) {
  return `${PROVIDERS[settings.provider].label} (${settings.baseUrl || 'no server configured'})`;
}
