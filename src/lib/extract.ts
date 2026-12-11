import { Readability } from '@mozilla/readability';
import type { PageContext, Source } from './types';

const COMMENT = '[data-testid="comment"], [data-testid*="comment-item"], [data-test-id*="comment-item"], [data-testid="issue-activity-feed.ui.comment"], .comment, .comment-body, .comment-content, [id^="comment-"]';
const DISCUSSION = '#comments, #disqus_thread, .comments-area, .comment-list, [data-testid="comments-section"], [data-testid="issue-activity-feed.ui.activity-feed"]';
const IGNORE = 'script, style, noscript, nav, footer, header, aside, form, button, input, textarea, select, [role="navigation"], [role="banner"], [contenteditable="true"], [aria-hidden="true"], [hidden], [data-inpage-ui]';
export const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();

function visible(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.matches('[hidden], [aria-hidden="true"]')) return false;
    const style = node.ownerDocument.defaultView?.getComputedStyle(node);
    if (style?.display === 'none' || style?.visibility === 'hidden') return false;
  }
  return true;
}

export function passageUrl(url: string, text: string) {
  return `${url.split('#')[0]}#:~:text=${encodeURIComponent(text.slice(0, 160)).replace(/-/g, '%2D')}`;
}

export function extractPage(doc: Document = document): PageContext {
  const clean = doc.cloneNode(true) as Document;
  const originals = Array.from(doc.querySelectorAll('*'));
  // Work only on a detached clone. Never send hidden UI, forms, or editable content.
  Array.from(clean.querySelectorAll('*')).forEach((node, i) => {
    const original = originals[i];
    const style = doc.defaultView?.getComputedStyle(original);
    if (original.matches(IGNORE) || style?.display === 'none' || style?.visibility === 'hidden') node.remove();
  });
  const comments = Array.from(clean.querySelectorAll(COMMENT)).filter((node) => !node.parentElement?.closest(COMMENT));
  const commentTexts = comments.map((node) => normalize(node.textContent || '')).filter((text) => text.length > 10);
  comments.forEach((node) => node.remove());
  clean.querySelectorAll(DISCUSSION).forEach((node) => node.remove());

  const candidates = Array.from(clean.querySelectorAll(
    '[data-testid="issue.views.field.rich-text.description"], #description-val, #main-content .wiki-content, .ak-renderer-document, .wiki-content, [itemprop="articleBody"], .post-content, .post-full-content, .article-content, article, main, [role="main"]',
  ));
  // Prefer the most specific substantial content container, preserving code and lists.
  const specific = candidates.find((node) => !node.matches('article, main, [role="main"]') && normalize(node.textContent || '').length > 150);
  const root = specific || candidates.sort((a, b) => normalize(b.textContent || '').length - normalize(a.textContent || '').length)[0];
  let title = normalize(clean.querySelector('h1')?.textContent || doc.title || 'Untitled page');
  let texts: string[] = [];
  const notices: string[] = [];
  if (root) {
    const blocks = Array.from(root.querySelectorAll('h1, h2, h3, h4, p, li, pre, blockquote, td, th'));
    texts = blocks.filter((node) => !node.parentElement?.closest('li, pre, blockquote, td, th'))
      .map((node) => normalize(node.textContent || '')).filter((text) => text.length > 2);
    if (!texts.length) texts = [normalize(root.textContent || '')];
  } else {
    const article = new Readability(clean).parse();
    if (article?.textContent) {
      title = article.title || title;
      const container = doc.createElement('div');
      container.innerHTML = article.content || '';
      texts = Array.from(container.querySelectorAll('h1, h2, h3, p, li, pre, blockquote'))
        .filter((node) => !node.parentElement?.closest('li, pre, blockquote'))
        .map((node) => normalize(node.textContent || '')).filter(Boolean);
      if (!texts.length) texts = [normalize(article.textContent)];
      notices.push('Main content was detected automatically. Review the passages before sending.');
    }
  }
  const sources: Source[] = [];
  const add = (text: string, kind: Source['kind']) => {
    sources.push({ id: sources.length + 1, kind, text, url: passageUrl(doc.URL, text), label: kind === 'article' ? 'Article passage' : 'Discussion comment' });
  };
  [...new Set(texts)].forEach((text) => add(text, 'article'));
  [...new Set(commentTexts)].forEach((text) => add(text, 'comment'));
  if (!commentTexts.length) notices.push('No readable comments found. Embedded, collapsed, or unloaded discussions may be unavailable.');
  if (doc.querySelector('iframe')) notices.push('Content inside embedded frames is not included.');
  if (!sources.some((source) => source.kind === 'article')) notices.push('No main article found. This page may be unsupported or still loading.');
  return { title, url: doc.URL, site: new URL(doc.URL).hostname, capturedAt: Date.now(), sources, notices };
}

// Default share of a page sent to the model. The full-page option raises it for the current page.
export const PAGE_CHAR_LIMIT = 60_000;
export const PAGE_PASSAGE_LIMIT = 300;

/** Keeps the passages that fit, in order, and the share of the text they cover (1-100). */
export function fitSources(sources: Source[], maxChars: number, maxPassages = Infinity) {
  const kept: Source[] = [];
  let chars = 0;
  for (const source of sources) {
    if (chars + source.text.length > maxChars || kept.length >= maxPassages) continue;
    chars += source.text.length;
    kept.push(source);
  }
  const total = sources.reduce((n, source) => n + source.text.length, 0);
  const percent = chars >= total ? 100 : Math.max(1, Math.floor(chars / total * 100));
  return { sources: kept, percent };
}

export function highlightPassage(text: string, doc: Document = document): boolean {
  const match = Array.from(doc.querySelectorAll('p, li, pre, blockquote, h1, h2, h3, h4, td, th, div, span'))
    .filter((node) => visible(node) && normalize(node.textContent || '') === text)
    .sort((a, b) => a.querySelectorAll('*').length - b.querySelectorAll('*').length)[0] as HTMLElement | undefined;
  if (!match) return false;
  match.scrollIntoView({ behavior: 'smooth', block: 'center' });
  match.animate([{ backgroundColor: '#d6e5b2', outline: '3px solid #819b58' }, { backgroundColor: 'transparent', outline: '3px solid transparent' }], { duration: 3000 });
  return true;
}
