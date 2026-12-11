import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectionFor, loadConfiguration, normalizeBaseUrl, normalizeConfiguration, permissionOrigin, PROVIDERS, requestApiAccess, saveConfiguration, validateSettings } from '../src/lib/settings';

afterEach(() => vi.unstubAllGlobals());

describe('provider configuration', () => {
  it('fills in the official OpenAI preset for new installs', () => {
    const settings = connectionFor(normalizeConfiguration(undefined));
    expect(settings.provider).toBe('openai');
    expect(settings.baseUrl).toBe('https://api.openai.com/v1');
    expect(settings.model).toBeTruthy();
    expect(settings.apiKey).toBe('');
  });

  it('keeps keys and models isolated when switching providers', () => {
    const configuration = normalizeConfiguration({ provider: 'openai', connections: { openrouter: { apiKey: 'router-only', model: 'custom-model', baseUrl: PROVIDERS.openrouter.baseUrl } } });
    expect(connectionFor(configuration).apiKey).toBe('');
    expect(connectionFor(configuration, 'openrouter').apiKey).toBe('router-only');
    expect(connectionFor(configuration, 'openrouter').model).toBe('custom-model');
    expect(connectionFor(configuration, 'ollama').apiKey).toBe('');
  });

  it('migrates the original OpenRouter session settings without replacing the model', () => {
    const configuration = normalizeConfiguration({ apiKey: 'legacy-only', model: 'legacy-model' });
    expect(connectionFor(configuration)).toEqual({ provider: 'openrouter', apiKey: 'legacy-only', model: 'legacy-model', baseUrl: PROVIDERS.openrouter.baseUrl });
  });

  it('requires hosted keys but permits unauthenticated local servers', () => {
    expect(() => validateSettings(connectionFor({ provider: 'deepseek', connections: {} }))).toThrow('API key');
    const local = { ...connectionFor({ provider: 'ollama', connections: {} }), model: 'local-model' };
    expect(validateSettings(local).apiKey).toBe('');
    expect(() => validateSettings({ ...local, model: '' })).toThrow('model ID');
    expect(() => validateSettings({ ...local, apiKey: 'key\nother-header' })).toThrow('one line');
  });

  it.each(['ftp://example.com/v1', 'https://user:password@example.com/v1', 'https://example.com/v1?api_key=secret', 'https://example.com/v1#fragment', 'https://example.com/v1/chat/completions', 'not a URL'])('rejects invalid API bases: %s', (url) => {
    expect(() => normalizeBaseUrl(url)).toThrow();
  });

  it('preserves API path prefixes and local ports, while using Chrome host permission patterns', () => {
    expect(normalizeBaseUrl(' http://127.0.0.1:8080/proxy/v1/// ')).toBe('http://127.0.0.1:8080/proxy/v1');
    expect(permissionOrigin('http://127.0.0.1:8080/proxy/v1')).toBe('http://127.0.0.1/*');
  });
});

describe('extension storage and access', () => {
  function mockChrome(localSettings?: unknown, sessionSettings?: unknown) {
    const local = { setAccessLevel: vi.fn().mockResolvedValue(undefined), get: vi.fn().mockResolvedValue({ settings: localSettings }), set: vi.fn().mockResolvedValue(undefined) };
    const session = { get: vi.fn().mockResolvedValue({ settings: sessionSettings }), remove: vi.fn().mockResolvedValue(undefined) };
    vi.stubGlobal('chrome', { runtime: { id: 'test-extension' }, storage: { local, session } });
    return { local, session };
  }

  it('restricts local storage before reading and migrates legacy keys once', async () => {
    const { local, session } = mockChrome(undefined, { apiKey: 'legacy-test', model: 'legacy-model' });
    const configuration = await loadConfiguration();
    expect(local.setAccessLevel).toHaveBeenCalledWith({ accessLevel: 'TRUSTED_CONTEXTS' });
    expect(local.setAccessLevel.mock.invocationCallOrder[0]).toBeLessThan(local.get.mock.invocationCallOrder[0]);
    expect(local.set).toHaveBeenCalledWith({ settings: configuration });
    expect(session.remove).toHaveBeenCalledWith('settings');
    expect(configuration.provider).toBe('openrouter');
  });

  it('does not restore a removed key from legacy storage', async () => {
    const configuration = normalizeConfiguration({ provider: 'openrouter', connections: { openrouter: { apiKey: '', model: 'saved-model', baseUrl: PROVIDERS.openrouter.baseUrl } } });
    const { session } = mockChrome(configuration, { apiKey: 'old-key' });
    expect(connectionFor(await loadConfiguration()).apiKey).toBe('');
    expect(session.get).not.toHaveBeenCalled();
  });

  it('persists keys to trusted local storage rather than sync or session', async () => {
    const { local } = mockChrome();
    const configuration = normalizeConfiguration({ apiKey: 'saved-test', model: 'test-model' });
    await saveConfiguration(configuration);
    expect(local.setAccessLevel).toHaveBeenCalledWith({ accessLevel: 'TRUSTED_CONTEXTS' });
    expect(local.set).toHaveBeenCalledWith({ settings: configuration });
  });

  it('loads and saves in Firefox, which has no setAccessLevel', async () => {
    const configuration = normalizeConfiguration({ apiKey: 'saved-test', model: 'test-model' });
    const { local } = mockChrome(configuration);
    delete (local as Partial<typeof local>).setAccessLevel;
    expect(await loadConfiguration()).toEqual(configuration);
    await saveConfiguration(configuration);
    expect(local.set).toHaveBeenCalledWith({ settings: configuration });
  });

  it('requests just the selected host and reports denied permission', async () => {
    const request = vi.fn().mockResolvedValue(false);
    vi.stubGlobal('chrome', { runtime: { id: 'test-extension' }, permissions: { request } });
    await expect(requestApiAccess('http://localhost:11434/v1')).rejects.toThrow('Allow access');
    expect(request).toHaveBeenCalledWith({ origins: ['http://localhost/*'] });
  });
});
