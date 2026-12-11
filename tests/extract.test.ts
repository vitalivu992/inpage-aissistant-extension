import { beforeEach, describe, expect, it } from 'vitest';
import { extractPage, fitSources, PAGE_CHAR_LIMIT, PAGE_PASSAGE_LIMIT, passageUrl } from '../src/lib/extract';

beforeEach(() => { document.body.innerHTML = ''; });

describe('page extraction', () => {
  it('separates the article from comments and omits navigation, hidden data, and editors', () => {
    document.body.innerHTML = `<h1 hidden>SECRET_HIDDEN_TITLE</h1><nav>Navigation that must never be sent</nav><main><article>
      <h1>Understanding context</h1><p>The main article makes an evidence-based argument about software.</p>
      <div hidden><p>SECRET_HIDDEN</p></div><p style="display:none">SECRET_CSS</p>
      <div aria-hidden="true"><p>SECRET_ARIA</p></div><form><textarea>SECRET_FORM</textarea></form>
      <div contenteditable="true"><p>SECRET_EDITOR</p></div>
      <section id="comments"><div class="comment"><span>Alex</span><p>I disagree with the argument in this article.</p></div></section>
      </article></main><footer>Footer that must never be sent</footer>`;
    const result = extractPage(document);
    const article = result.sources.filter((s) => s.kind === 'article').map((s) => s.text).join(' ');
    const comments = result.sources.filter((s) => s.kind === 'comment');
    expect(result.title).toBe('Understanding context');
    expect(article).toContain('evidence-based argument');
    expect(article).not.toMatch(/SECRET|disagree|Navigation|Footer/);
    expect(comments).toHaveLength(1);
    expect(comments[0].text).toContain('I disagree');
    expect(document.querySelector('[contenteditable]')).not.toBeNull();
    expect(document.querySelector('[data-inpage-index]')).toBeNull();
  });

  it('preserves code and nested lists without duplicate passages', () => {
    document.body.innerHTML = '<article><h1>Code example</h1><pre><code>const result = await run();</code></pre><ul><li>Outer item<ul><li>Nested item</li></ul></li></ul></article>';
    const result = extractPage();
    expect(result.sources.map((s) => s.text)).toEqual(['Code example', 'const result = await run();', 'Outer itemNested item']);
  });

  it('reports unavailable frames and comments rather than claiming full discussion coverage', () => {
    document.body.innerHTML = '<article><h1>Discussion test</h1><p>A visible passage.</p></article><iframe title="Third-party comments"></iframe>';
    const result = extractPage();
    expect(result.notices.some((n) => n.includes('No readable comments'))).toBe(true);
    expect(result.notices.some((n) => n.includes('embedded frames'))).toBe(true);
    expect(result.sources.every((s) => s.kind === 'article')).toBe(true);
  });

  it('extracts rendered Jira descriptions and comments separately', () => {
    document.body.innerHTML = '<h1>APP-123: Improve onboarding</h1><main><div id="description-val"><p>The onboarding flow must explain the privacy controls and API configuration to new users in a clear way. This description contains the requirements for the next release of the product.</p></div><div class="comment"><p>Please also include a link to the privacy documentation.</p></div></main>';
    const result = extractPage();
    expect(result.title).toContain('APP-123');
    expect(result.sources.find((s) => s.kind === 'article')?.text).toContain('onboarding flow');
    expect(result.sources.find((s) => s.kind === 'comment')?.text).toContain('privacy documentation');
  });

  it('captures the whole page and fits it to a budget with the share it covers', () => {
    document.body.innerHTML = `<article>${Array.from({ length: 400 }, (_, i) => `<p>Passage ${i}: ${'x'.repeat(200)}</p>`).join('')}</article>`;
    const result = extractPage();
    expect(result.sources).toHaveLength(400);
    expect(new Set(result.sources.map((s) => s.id)).size).toBe(400);
    const fit = fitSources(result.sources, PAGE_CHAR_LIMIT, PAGE_PASSAGE_LIMIT);
    expect(fit.sources.reduce((n, s) => n + s.text.length, 0)).toBeLessThanOrEqual(PAGE_CHAR_LIMIT);
    expect(fit.sources.length).toBeLessThanOrEqual(PAGE_PASSAGE_LIMIT);
    expect(fit.percent).toBeGreaterThan(0);
    expect(fit.percent).toBeLessThan(100);
    expect(fitSources(result.sources, Infinity)).toEqual({ sources: result.sources, percent: 100 });
  });

  it('reports 100% only when every passage fits', () => {
    const sources = [10, 10, 80].map((length, i) => ({ id: i + 1, kind: 'article' as const, text: 'x'.repeat(length), url: '', label: '' }));
    expect(fitSources(sources, 100).percent).toBe(100);
    const partial = fitSources(sources, 99);
    expect(partial.sources.map((s) => s.id)).toEqual([1, 2]);
    expect(partial.percent).toBe(20);
  });

  it('extracts Confluence content without folding page comments into the article', () => {
    document.body.innerHTML = `<div id="main-content"><h1>Engineering decision record</h1><div class="wiki-content"><p>We chose a browser side panel because it keeps the source page visible while readers ask follow-up questions. The first release will read the rendered document and cite the relevant passages.</p></div><section id="comments"><div class="comment"><span>Sam</span><div class="comment-content"><p>Please document the decision to exclude comments by default.</p></div></div></section></div>`;
    const result = extractPage();
    expect(result.title).toBe('Engineering decision record');
    expect(result.sources.filter((s) => s.kind === 'article').map((s) => s.text).join(' ')).not.toContain('Please document');
    const comments = result.sources.filter((s) => s.kind === 'comment');
    expect(comments).toHaveLength(1);
    expect(comments[0].text).toContain('exclude comments by default');
  });

  it('encodes text fragments safely and removes existing fragments', () => {
    expect(passageUrl('https://example.com/article#old', 'hello-world & more')).toBe('https://example.com/article#:~:text=hello%2Dworld%20%26%20more');
  });
});
