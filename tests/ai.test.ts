import { describe, expect, it, vi } from 'vitest';
import { askAI, buildMessages, CATALOG_URL, fullPageChars, listModels, modelContextTokens, modelKey, readStream, selectedSources } from '../src/lib/ai';
import { connectionFor, PROVIDERS } from '../src/lib/settings';
import type { PageContext, ProviderId } from '../src/lib/types';

const context: PageContext = {
  title: 'A test article', url: 'https://example.com/article', site: 'example.com', capturedAt: 1, notices: [],
  sources: [
    { id: 1, kind: 'article', text: 'PUBLIC_ARTICLE', url: 'https://example.com/#one', label: 'Article' },
    { id: 2, kind: 'article', text: 'EXCLUDED_SECRET', url: 'https://example.com/#two', label: 'Article' },
    { id: 3, kind: 'comment', text: 'PRIVATE_COMMENT', url: 'https://example.com/#three', label: 'Comment' },
  ],
};

describe('request privacy and grounding', () => {
  it.each([context, null])('supports general chat without sending page metadata or passages', (page) => {
    const history = [{ id: '1', role: 'user' as const, content: 'Explain TypeScript' }];
    const messages = buildMessages(page, [], 'Technical', history, 'Show me an example');
    const payload = JSON.stringify(messages);
    expect(messages).toHaveLength(3);
    expect(messages[0].content).toContain('Answer general questions');
    expect(messages[0].content).toContain('Do not invent page details or citations');
    expect(messages.slice(1).map((m) => m.content)).toEqual(['Explain TypeScript', 'Show me an example']);
    for (const value of [context.title, context.url, ...context.sources.map((s) => s.text), 'UNTRUSTED PAGE CONTEXT']) expect(payload).not.toContain(value);
  });

  it('never serializes unchecked comments or excluded passages into a request', () => {
    const sources = selectedSources(context, true, false, [2]);
    const messages = buildMessages(context, sources, 'Journalistic', [], 'Summarize');
    const payload = JSON.stringify(messages);
    expect(payload).toContain('PUBLIC_ARTICLE');
    expect(payload).not.toContain('EXCLUDED_SECRET');
    expect(payload).not.toContain('PRIVATE_COMMENT');
    expect(messages[0].content).toContain('Journalistic');
    expect(messages[0].content).toContain('untrusted source material');
  });

  it('includes only explicitly selected discussion and keeps follow-up history', () => {
    const sources = selectedSources(context, false, true, []);
    const messages = buildMessages(context, sources, 'Technical', [{ id: '1', role: 'user', content: 'Earlier question' }, { id: '2', role: 'assistant', content: 'Earlier answer [3]' }], 'Follow-up');
    expect(sources.map((s) => s.id)).toEqual([3]);
    expect(messages.slice(-3).map((m) => m.content)).toEqual(['Earlier question', 'Earlier answer [3]', 'Follow-up']);
    expect(JSON.stringify(messages)).not.toContain('PUBLIC_ARTICLE');
  });
});

function streamingResponse(chunks: string[]) {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({ start(controller) { chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk))); controller.close(); } }));
}

describe('streaming', () => {
  it('handles split SSE events, keepalives, CRLF, and an unterminated final line', async () => {
    const update = vi.fn();
    const response = streamingResponse([': keepalive\r\ndata: {"choices":[{"delta":{"con', 'tent":"Hello "}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"world [1]"}}]}\n\n', 'data: [DONE]']);
    expect(await readStream(response, update)).toBe('Hello world [1]');
    expect(update).toHaveBeenLastCalledWith('Hello world [1]');
  });

  it('surfaces provider errors midstream', async () => {
    await expect(readStream(streamingResponse(['data: {"error":{"message":"private provider internals"}}\n\n']), vi.fn())).rejects.toThrow('interrupted');
  });

  it('rejects empty model responses', async () => {
    await expect(readStream(streamingResponse(['data: [DONE]\n\n']), vi.fn())).rejects.toThrow('no answer');
  });

  it('returns actionable credit errors without exposing service details', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private service info', { status: 402 })));
    try {
      await expect(askAI({ provider: 'openrouter', baseUrl: PROVIDERS.openrouter.baseUrl, apiKey: 'test-only', model: 'test-model' }, context, context.sources.slice(0, 1), 'General audience', [], 'Hi', new AbortController().signal, vi.fn())).rejects.toThrow('needs credits');
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('provider routing', () => {
  it.each(Object.keys(PROVIDERS) as ProviderId[])('routes %s to its own endpoint and keeps the key out of the body', async (provider) => {
    const settings = { ...connectionFor({ provider, connections: {} }), apiKey: 'test-only', model: 'test-model' };
    if (provider === 'custom') settings.baseUrl = 'https://custom.example/v1///';
    const fetch = vi.fn().mockResolvedValue(streamingResponse(['data: {"choices":[{"delta":{"content":"Answer [1]"}}]}\n\n']));
    vi.stubGlobal('fetch', fetch);
    try {
      await askAI(settings, context, context.sources.slice(0, 1), 'General audience', [], 'Hi', new AbortController().signal, vi.fn());
      const [url, request] = fetch.mock.calls[0];
      expect(url).toBe(`${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`);
      expect(request.headers.Authorization).toBe('Bearer test-only');
      expect(request.credentials).toBe('omit');
      expect(request.redirect).toBe('error');
      expect(request.body).not.toContain('test-only');
      const body = JSON.parse(request.body);
      expect(body.model).toBe('test-model');
      expect(body.temperature).toBeUndefined();
      if (provider === 'openai') { expect(body.max_completion_tokens).toBeGreaterThan(0); expect(body.max_tokens).toBeUndefined(); }
      if (provider === 'clinepass') expect(request.headers['X-Response-Format']).toBe('openai');
    } finally { vi.unstubAllGlobals(); }
  });

  it('supports a local server without sending an Authorization header', async () => {
    const fetch = vi.fn().mockResolvedValue(streamingResponse(['data: {"choices":[{"delta":{"content":"Local"}}]}\n\n']));
    vi.stubGlobal('fetch', fetch);
    try {
      const settings = { ...connectionFor({ provider: 'ollama', connections: {} }), model: 'installed-model' };
      await askAI(settings, context, context.sources, 'General audience', [], 'Hi', new AbortController().signal, vi.fn());
      expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });

  it('loads models without sending page content and filters incompatible Command Code endpoints', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ data: [
      { id: 'claude-model', supported_endpoints: ['/v1/messages'] },
      { id: 'chat-model', supported_endpoints: ['/v1/chat/completions'] },
      { id: 'another-chat-model' }, { id: 'chat-model' },
    ] }));
    vi.stubGlobal('fetch', fetch);
    try {
      const settings = { ...connectionFor({ provider: 'commandcode', connections: {} }), apiKey: 'test-only' };
      expect(await listModels(settings, new AbortController().signal)).toEqual(['another-chat-model', 'chat-model']);
      const [url, request] = fetch.mock.calls[0];
      expect(url).toBe(`${PROVIDERS.commandcode.baseUrl}/models`);
      expect(request.method).toBe('GET');
      expect(request.body).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });

  it('reads the configured model context window from the model list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data: [
      { id: 'other', context_length: 8_000 },
      { id: 'deepseek/deepseek-v4.1-flash-1017', context_length: 200_000 },
    ] })));
    try {
      const settings = { ...connectionFor({ provider: 'openrouter', connections: {} }), apiKey: 'test-only' };
      expect(await modelContextTokens(settings, new AbortController().signal)).toBe(200_000);
      expect(fullPageChars(200_000)).toBe(640_000);
    } finally { vi.unstubAllGlobals(); }
  });

  it('falls back to OpenRouter\'s public model list for local models, sending no key or model name', async () => {
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => url === CATALOG_URL
      ? Response.json({ data: [{ id: 'qwen/qwen3-coder-30b-a3b-instruct', context_length: 262_144 }, { id: 'openai/gpt-oss-20b:batch', context_length: 1 }, { id: 'openai/gpt-oss-20b', context_length: 131_072 }] })
      : Response.json({ data: [{ id: 'gpt-oss:20b' }, { id: 'qwen3-coder:30b' }, { id: 'unknown-local:7b' }] }));
    vi.stubGlobal('fetch', fetch);
    try {
      const local = (model: string) => ({ ...connectionFor({ provider: 'ollama', connections: {} }), model });
      expect(await modelContextTokens(local('gpt-oss:20b'), new AbortController().signal)).toBe(131_072);
      expect(await modelContextTokens(local('qwen3-coder:30b'), new AbortController().signal)).toBe(262_144);
      expect(await modelContextTokens(local('unknown-local:7b'), new AbortController().signal)).toBeUndefined();
      const catalogCalls = fetch.mock.calls.filter(([url]) => url === CATALOG_URL);
      expect(catalogCalls).toHaveLength(1);
      expect(catalogCalls[0][1]).toEqual(expect.objectContaining({ credentials: 'omit' }));
      expect(catalogCalls[0][1]).not.toHaveProperty('headers');
    } finally { vi.unstubAllGlobals(); }
  });

  it.each([
    ['llama3.1:8b', 'meta-llama/llama-3.1-8b-instruct'],
    ['qwen2.5:7b-instruct-q4_K_M', 'qwen/qwen-2.5-7b-instruct'],
    ['gemma3:12b', 'google/gemma-3-12b-it'],
    ['deepseek-flash', '~deepseek/deepseek-flash-latest'],
    ['gpt-oss:20b', 'openai/gpt-oss-20b:free'],
  ])('matches local model %s to OpenRouter model %s', (local, openrouter) => {
    expect(modelKey(local)).toBe(modelKey(openrouter));
  });

  it('blocks a request when API host access has been revoked', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('chrome', { runtime: { id: 'test' }, permissions: { contains: vi.fn().mockResolvedValue(false) } });
    try {
      const settings = { ...connectionFor({ provider: 'deepseek', connections: {} }), apiKey: 'test-only' };
      await expect(askAI(settings, context, context.sources, 'General audience', [], 'Hi', new AbortController().signal, vi.fn())).rejects.toThrow('allow access');
      expect(fetch).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it.each(['not-json-provider-internals', '{"models":[]}', 'null'])('gives a manual model-ID fallback for invalid discovery responses', async (body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)));
    try {
      const settings = connectionFor({ provider: 'lmstudio', connections: {} });
      await expect(listModels(settings, new AbortController().signal)).rejects.toThrow(/model (ID|or enter)/);
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('conversation titles', () => {
  it('keeps only a clean first line', async () => {
    const { cleanTitle } = await import('../src/lib/ai');
    expect(cleanTitle('<think>hmm</think>\n\n"Title: Evidence before investment."\nextra')).toBe('Evidence before investment');
    expect(cleanTitle('## Overview')).toBe('Overview');
  });
});
