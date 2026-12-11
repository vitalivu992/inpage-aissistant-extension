import { describe, expect, it } from 'vitest';
import { isBlockedSite } from '../src/lib/blocked';

describe('AI provider blocklist', () => {
  it('blocks AI provider sites and their subdomains', () => {
    for (const url of [
      'https://claude.ai/new', 'https://www.anthropic.com/news', 'https://chatgpt.com/c/1', 'https://platform.openai.com/',
      'https://gemini.google.com/app', 'https://chat.mistral.ai/chat', 'https://www.meta.ai/', 'https://build.nvidia.com/models',
      'https://chat.deepseek.com/', 'https://www.kimi.com/', 'https://chat.qwen.ai/', 'https://www.doubao.com/chat/',
      'https://yiyan.baidu.com/', 'https://chatglm.cn/main', 'https://grok.com/', 'https://www.perplexity.ai/',
      'https://CLAUDE.AI./new', 'http://chat.mistral.ai:8080/',
    ]) expect(isBlockedSite(url), url).toBe(true);
  });

  it('allows ordinary sites, including lookalikes and other subdomains of large companies', () => {
    for (const url of [
      'https://example.com/', 'https://www.nvidia.com/', 'https://www.google.com/search?q=gemini', 'https://mail.google.com/', 'https://www.baidu.com/',
      'https://notclaude.ai/', 'https://claude.ai.example.com/', 'https://en.wikipedia.org/wiki/OpenAI', undefined, 'not a url',
    ]) expect(isBlockedSite(url), String(url)).toBe(false);
  });
});
