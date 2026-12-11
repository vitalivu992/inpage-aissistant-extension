import { describe, expect, it, vi } from 'vitest';
import { askAI, buildMessages, readStream, selectedSources } from '../src/lib/ai';
import type { PageContext } from '../src/lib/types';

const context: PageContext = {
  title: 'A test article', url: 'https://example.com/article', site: 'example.com', capturedAt: 1, notices: [],
  sources: [
    { id: 1, kind: 'article', text: 'PUBLIC_ARTICLE', url: 'https://example.com/#one', label: 'Article' },
    { id: 2, kind: 'article', text: 'EXCLUDED_SECRET', url: 'https://example.com/#two', label: 'Article' },
    { id: 3, kind: 'comment', text: 'PRIVATE_COMMENT', url: 'https://example.com/#three', label: 'Comment' },
  ],
};

describe('request privacy and grounding', () => {
  it('never serializes unchecked comments or excluded passages into a request', () => {
    const sources = selectedSources(context, true, false, [2]);
    const messages = buildMessages(context, sources, 'Executives', [], 'Summarize');
    const payload = JSON.stringify(messages);
    expect(payload).toContain('PUBLIC_ARTICLE');
    expect(payload).not.toContain('EXCLUDED_SECRET');
    expect(payload).not.toContain('PRIVATE_COMMENT');
    expect(messages[0].content).toContain('Executives');
    expect(messages[0].content).toContain('untrusted source material');
  });

  it('includes only explicitly selected discussion and keeps follow-up history', () => {
    const sources = selectedSources(context, false, true, []);
    const messages = buildMessages(context, sources, 'Engineers', [{ id: '1', role: 'user', content: 'Earlier question' }, { id: '2', role: 'assistant', content: 'Earlier answer [3]' }], 'Follow-up');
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
      await expect(askAI({ apiKey: 'test-only', model: 'test-model' }, context, context.sources.slice(0, 1), 'Everyone', [], 'Hi', new AbortController().signal, vi.fn())).rejects.toThrow('needs credits');
    } finally { vi.unstubAllGlobals(); }
  });
});
