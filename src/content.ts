import { extractPage, highlightPassage } from './lib/extract';

declare global { interface Window { __inpageLoaded?: boolean } }

if (!window.__inpageLoaded) {
  window.__inpageLoaded = true;
  const fingerprint = (context: ReturnType<typeof extractPage>) => JSON.stringify([context.url, context.title, context.sources.map(({ kind, text }) => [kind, text])]);
  let capturedFingerprint = '';
  let notified = false;
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message.type === 'CAPTURE') {
      try {
        const context = extractPage();
        capturedFingerprint = fingerprint(context); notified = false;
        respond({ context });
      }
      catch { respond({ error: 'This page could not be read. Try refreshing the page.' }); }
    }
    if (message.type === 'HIGHLIGHT' && typeof message.text === 'string') respond({ found: highlightPassage(message.text) });
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver(() => {
    if (timer || !capturedFingerprint || notified) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!capturedFingerprint || notified) return;
      // Ignore navigation widgets, clocks, and other changes outside the readable snapshot.
      if (fingerprint(extractPage()) !== capturedFingerprint) {
        notified = true;
        chrome.runtime.sendMessage({ type: 'PAGE_CHANGED' }).catch(() => observer.disconnect());
      }
    }, 1500);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'aria-hidden', 'class', 'style', 'open'] });
}
