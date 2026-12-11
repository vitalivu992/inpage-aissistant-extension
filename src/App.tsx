import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, BookOpen, Check, ChevronDown, ChevronRight, CircleHelp, ExternalLink, FileText, Globe2, Layers3, MessageSquare, Plus, RefreshCw, Settings2, ShieldCheck, Sparkles, Square, X } from 'lucide-react';
import Markdown from 'react-markdown';
import { askAI, selectedSources } from './lib/ai';
import { demoContext } from './lib/demo';
import type { Audience, ChatMessage, Configuration, PageContext, Source } from './lib/types';
import { connectionFor, DEFAULT_CONFIGURATION, destination, isConfigured, loadConfiguration, normalizeConfiguration } from './lib/settings';
import SettingsForm from './SettingsForm';
import ThemeMenu from './ThemeMenu';

const isExtension = Boolean(globalThis.chrome?.runtime?.id);
const prompts = [
  { icon: FileText, title: 'Give me the big picture', label: 'A summary that gets to the point', prompt: 'Give me an executive summary of this page with a short overview, key takeaways, and implications.' },
  { icon: Layers3, title: 'Unpack the arguments', label: 'The ideas, and what backs them up', prompt: 'List the key arguments on this page and the evidence supporting each. Distinguish article claims from reader opinions.' },
  { icon: CircleHelp, title: 'Read between the lines', label: 'Open questions and missing pieces', prompt: 'What questions remain unanswered by this page? Identify assumptions and gaps, distinguishing your analysis from source claims.' },
  { icon: MessageSquare, title: 'Make it make sense', label: 'A little less jargon, a lot more clarity', prompt: 'Explain this page for a nontechnical audience, using plain language and a simple analogy.' },
];

function Brand({ small = false }: { small?: boolean }) {
  return <span className={`brand-mark ${small ? 'small' : ''}`}><BookOpen size={small ? 15 : 21} strokeWidth={1.7} /><Sparkles className="brand-spark" size={small ? 9 : 12} /></span>;
}

export default function App() {
  const [context, setContext] = useState<PageContext | null>(isExtension ? null : demoContext);
  const [tabId, setTabId] = useState<number>();
  const [article, setArticle] = useState(true);
  const [includePage, setIncludePage] = useState(true);
  const [comments, setComments] = useState(false);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [audience, setAudience] = useState<Audience>('Everyone');
  const [configuration, setConfiguration] = useState<Configuration>(DEFAULT_CONFIGURATION);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const settings = connectionFor(configuration);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [stale, setStale] = useState(false);
  const [saved, setSaved] = useState(false);
  const [activeSource, setActiveSource] = useState<Source | null>(null);
  const [sourceHint, setSourceHint] = useState('');
  const controller = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const availableSources = context ? selectedSources(context, article, comments, excluded) : [];
  const sources = includePage && !stale ? availableSources : [];
  const hasPageContext = sources.length > 0;
  const articleCount = context?.sources.filter((s) => s.kind === 'article').length || 0;
  const commentCount = context?.sources.filter((s) => s.kind === 'comment').length || 0;
  const wordCount = sources.reduce((total, source) => total + source.text.split(/\s+/).length, 0);

  const resetChat = () => { setMessages([]); setError(''); setActiveSource(null); };

  const capture = useCallback(async () => {
    if (!isExtension) { setContext(demoContext); setExcluded([]); setIncludePage(true); setStale(false); resetChat(); return; }
    setCapturing(true); setError('');
    try {
      const override = Number(new URLSearchParams(location.search).get('tabId')) || undefined;
      const [tab] = override ? [await chrome.tabs.get(override)] : await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('Open a webpage and click the InPage toolbar icon to read it.');
      if (tab.url && !/^https?:/.test(tab.url)) throw new Error('Open a regular webpage. Chrome settings, the Web Store, and local files cannot be read.');
      try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }); }
      catch { throw new Error('This page cannot be read. Chrome blocks extensions on some pages, such as the Web Store.'); }
      const result = await chrome.tabs.sendMessage(tab.id, { type: 'CAPTURE' });
      if (!result?.context) throw new Error(result?.error || 'The page could not be read. Please try again.');
      setContext(result.context); setTabId(tab.id); setExcluded([]); setIncludePage(true); setStale(false); setMessages([]); setActiveSource(null);
    } catch (err) { resetChat(); setStale(true); setError(err instanceof Error ? err.message : 'Could not access this page.'); }
    finally { setCapturing(false); }
  }, []);

  useEffect(() => {
    loadConfiguration().then(setConfiguration).catch(() => setError('Settings could not be loaded. Open Settings to try again.')).finally(() => setSettingsLoaded(true));
    if (isExtension) {
      void capture();
    }
    return () => controller.current?.abort();
  }, [capture]);

  useEffect(() => {
    if (!isExtension) return;
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local' || !changes.settings) return;
      controller.current?.abort('settings-changed');
      setConfiguration(normalizeConfiguration(changes.settings.newValue));
      resetChat();
    };
    chrome.storage.onChanged.addListener(changed);
    return () => chrome.storage.onChanged.removeListener(changed);
  }, []);

  useEffect(() => {
    if (!isExtension) return;
    const invalidate = () => {
      if (stale) return;
      setStale(true);
      if (hasPageContext) { controller.current?.abort('context-changed'); resetChat(); }
    };
    const changed = (message: { type: string }, sender: chrome.runtime.MessageSender) => {
      if (message.type === 'PAGE_CHANGED' && sender.tab?.id === tabId) invalidate();
    };
    const navigated = (id: number, info: chrome.tabs.TabChangeInfo) => {
      if (id === tabId && (info.url || info.status === 'loading')) invalidate();
    };
    const activated = ({ tabId: id }: chrome.tabs.TabActiveInfo) => { if (id !== tabId) invalidate(); };
    chrome.runtime.onMessage.addListener(changed);
    chrome.tabs.onUpdated.addListener(navigated);
    chrome.tabs.onActivated.addListener(activated);
    return () => { chrome.runtime.onMessage.removeListener(changed); chrome.tabs.onUpdated.removeListener(navigated); chrome.tabs.onActivated.removeListener(activated); };
  }, [tabId, stale, hasPageContext]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages.at(-1)?.content, busy]);

  useEffect(() => {
    if (!settingsOpen && !contextOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const trapFocus = (event: KeyboardEvent) => {
      const dialog = document.querySelector('[aria-modal="true"]');
      if (!dialog || event.key !== 'Tab') return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href], select:not(:disabled), textarea:not(:disabled)'));
      const first = focusable[0]; const last = focusable.at(-1);
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', trapFocus);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', trapFocus); document.body.style.overflow = overflow; previous?.focus(); };
  }, [settingsOpen, contextOpen]);

  async function submit(question = input) {
    const text = question.trim();
    if (!text || busy || capturing || !settingsLoaded) return;
    if (!isConfigured(settings)) { setInput(text); setSettingsOpen(true); return; }
    setInput(''); setError(''); setBusy(true);
    const id = crypto.randomUUID();
    const history = messages;
    setMessages([...history, { id: crypto.randomUUID(), role: 'user', content: text }, { id, role: 'assistant', content: '', sources }]);
    const abort = new AbortController(); controller.current = abort;
    const timeout = setTimeout(() => abort.abort('timeout'), 120_000);
    try {
      await askAI(settings, context, sources, audience, history, text, abort.signal, (content) => {
        setMessages((current) => current.map((message) => message.id === id ? { ...message, content } : message));
      });
    } catch (err) {
      const reason = abort.signal.aborted ? (abort.signal.reason === 'timeout' ? 'The request timed out. Please try again.' : 'Answer stopped. You can ask again when ready.') : err instanceof Error ? err.message : 'Could not reach the AI provider. Check your connection.';
      setError(reason);
      // Failed or interrupted output must not become trusted follow-up history.
      if (abort.signal.reason === 'context-changed') setInput(text);
      else if (abort.signal.reason !== 'settings-changed') { setMessages(history); setInput(text); }
    } finally { clearTimeout(timeout); controller.current = null; setBusy(false); }
  }

  async function showSource(source: Source) {
    setActiveSource(source); setSourceHint('');
    if (isExtension && tabId) {
      try {
        const tab = await chrome.tabs.get(tabId);
        if (tab.url?.split('#')[0] !== context?.url.split('#')[0]) { setSourceHint('The tab has navigated away. Use the source link below.'); return; }
        const result = await chrome.tabs.sendMessage(tabId, { type: 'HIGHLIGHT', text: source.text });
        if (!result?.found) setSourceHint('This passage has moved or changed. Use the source link below.');
      } catch { setSourceHint('The original page is unavailable. You can still review the captured passage.'); }
    }
  }

  function renderAnswer(message: ChatMessage) {
    const content = message.content.replace(/\[(\d+)\](?!\()/g, '[$1](#source-$1)');
    return <Markdown components={{ a: ({ href, children }) => {
      const id = /^#source-(\d+)$/.exec(href || '');
      if (id) {
        const source = message.sources?.find((s) => s.id === Number(id[1]));
        return source ? <button className="citation" title={`Show source ${source.id}`} onClick={() => void showSource(source)}>{children}</button> : <span title="Source unavailable">[{children}]</span>;
      }
      return /^https?:\/\//.test(href || '') ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <span>{children}</span>;
    } }}>{content}</Markdown>;
  }

  return <div className="app-shell">
    <header className="app-header">
      <a className="brand" href="#" onClick={(e) => e.preventDefault()} aria-label="InPage AIssistant"><Brand /><span>inpage<span className="brand-dot">.</span><span className="brand-subtitle">AIssistant</span></span></a>
      <div className="header-actions"><ThemeMenu /><button className="icon-button" title="New conversation" aria-label="New conversation" disabled={busy || !messages.length} onClick={resetChat}><Plus size={20} /></button><button className="icon-button" aria-label="Settings" title="Settings" disabled={busy || !settingsLoaded} onClick={() => setSettingsOpen(true)}><Settings2 size={19} /></button></div>
    </header>

    <main className={`main ${messages.length ? 'has-messages' : ''}`}>
      {settingsLoaded && !isConfigured(settings) && <button className="setup-notice" onClick={() => setSettingsOpen(true)}><Settings2 size={16} /><span><strong>Connect an AI provider</strong><small>Add your API key or connect a local model to start.</small></span><ChevronRight size={16} /></button>}
      <div className="page-section">
        <div className="eyebrow"><span className="live-dot" />{isExtension ? 'YOUR CURRENT PAGE' : 'BROWSER PREVIEW'}<span className="local-label"><ShieldCheck size={12} /> Read locally</span></div>
        <div className="page-card">
          <div className="page-site"><span className="site-icon"><Globe2 size={14} /></span><span>{context?.site || 'Ready when you are'}</span><button className="icon-button refresh-button" aria-label="Refresh page context" title="Refresh context and start a new chat" disabled={busy || capturing} onClick={() => void capture()}><RefreshCw size={14} className={capturing ? 'spinning' : ''} /></button></div>
          <h2>{capturing ? 'Getting the page ready…' : context?.title || 'Bring a page into the conversation.'}</h2>
          <button className="context-trigger" onClick={() => setContextOpen(true)} disabled={!context || busy}><span><FileText size={13} />{articleCount ? 'Article detected' : 'No article detected'}<span className="context-dot">·</span>{commentCount ? `${commentCount} ${commentCount === 1 ? 'comment' : 'comments'} found` : 'No comments found'}</span><ChevronRight size={15} /></button>
        </div>
        {stale && <div className="stale-notice"><RefreshCw size={14} /><span>Page changed. Chat without it, or refresh to include it.</span><button disabled={busy || capturing} onClick={() => void capture()}>Refresh</button></div>}
        <button className="context-summary" disabled={!context || busy} onClick={() => setContextOpen(true)}><Layers3 size={13} /><span>{sources.length} passages<span className="context-dot">·</span>{wordCount.toLocaleString()} words included</span><span className="manage-label">Manage <ChevronDown size={12} /></span></button>
      </div>

      {!messages.length ? <section className="welcome">
        <h1>What do you want to know?</h1>
        <p className="welcome-description">No text selection needed. Ask anything.</p>
        <div className="prompt-grid">{prompts.map(({ icon: Icon, title, label, prompt }) => <button className="prompt-card" key={title} disabled={busy || capturing || !settingsLoaded} onClick={() => void submit(prompt)}><Icon size={18} strokeWidth={1.6} /><strong>{title}</strong><span>{label}</span><ArrowUp className="prompt-arrow" size={13} /></button>)}</div>
      </section> : <section className="conversation" aria-label="Conversation" aria-live="polite">
        <div className="conversation-start"><span />A fresh perspective starts here<span /></div>
        {messages.map((message) => <article className={`message ${message.role}`} key={message.id}>
          {message.role === 'assistant' && <div className="assistant-label"><Brand small /><span>InPage</span><span className="ai-label">AI</span></div>}
          {message.role === 'user' ? <p>{message.content}</p> : <div className="answer-content">{message.content ? renderAnswer(message) : <div className="thinking"><span /><span /><span /><span className="thinking-label">Reading between the lines…</span></div>}</div>}
          {message.role === 'assistant' && message.content && <div className="answer-meta"><ShieldCheck size={12} /> {message.sources?.length ? `Grounded in ${message.sources.length} selected passages` : 'General answer · no page content used'}</div>}
        </article>)}
        <div ref={bottom} />
      </section>}
    </main>

    <footer className="composer-area">
      {error && <div className="error-message" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={14} /></button></div>}
      {saved && <div className="saved-message" role="status"><Check size={14} /> {isExtension ? 'Settings saved on this device.' : 'Settings saved in preview memory.'}</div>}
      <div className="composer-options"><label className="context-choice" title="Changing page inclusion starts a new chat"><input type="checkbox" checked={includePage && !stale && Boolean(availableSources.length)} disabled={busy || capturing || stale || !availableSources.length} onChange={(event) => { setIncludePage(event.target.checked); resetChat(); }} />Include page</label><label>For <span className="audience-select"><select aria-label="Answer audience" value={audience} disabled={busy} onChange={(e) => setAudience(e.target.value as Audience)}><option>Everyone</option><option>Executives</option><option>Engineers</option></select><ChevronDown size={12} /></span></label></div>
      <form className={`composer ${busy ? 'is-busy' : ''}`} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <textarea ref={textarea} aria-label="Ask about this page" placeholder={messages.length ? 'Ask a follow-up…' : 'Ask anything…'} value={input} maxLength={8000} rows={2} onChange={(e) => setInput(e.target.value)} disabled={busy} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }} />
        <div className="composer-bottom"><span><span className="context-status-dot" />{busy ? `Sending ${sources.length ? 'page and messages' : 'messages'} to ${destination(settings)}` : sources.length ? 'Page included · Enter to send' : 'No page included · Enter to send'}</span>{busy ? <button type="button" className="send-button stop-button" aria-label="Stop answer" onClick={(event) => { event.preventDefault(); controller.current?.abort(); }}><Square size={14} fill="currentColor" /></button> : <button type="submit" className="send-button" aria-label="Send message" disabled={!input.trim() || capturing || !settingsLoaded}><ArrowUp size={19} /></button>}</div>
      </form>
      <p className="privacy-line"><ShieldCheck size={12} /><span>When you ask, {sources.length ? 'selected content' : 'your messages'} {sources.length ? 'is' : 'are'} sent to {destination(settings)}.</span></p>
      <div className="footer-line"><span>Stay curious. Stay in context.</span><span>INPAGE <span className="version">v0.1</span></span></div>
    </footer>

    {contextOpen && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setContextOpen(false); }}><section className="dialog context-dialog" role="dialog" aria-modal="true" aria-labelledby="context-title" onKeyDown={(e) => { if (e.key === 'Escape') setContextOpen(false); }}>
      <div className="dialog-header"><div><span className="eyebrow">YOU’RE IN CONTROL</span><h2 id="context-title">A closer look at your context</h2></div><button autoFocus className="icon-button" aria-label="Close context" onClick={() => setContextOpen(false)}><X size={19} /></button></div>
      <p className="dialog-description">Choose what the assistant can read. Page text is included automatically. You can exclude passages here. Changing the selection starts a new chat.</p>
      <div className="context-toggles"><label><FileText size={17} /><span><strong>Main article</strong><small>{articleCount} passages available</small></span><input type="checkbox" checked={article} onChange={(e) => { setArticle(e.target.checked); resetChat(); }} /></label><label><MessageSquare size={17} /><span><strong>Comments & discussion</strong><small>{commentCount ? `${commentCount} loaded comments` : 'No readable comments found'}</small></span><input type="checkbox" checked={comments} disabled={!commentCount} onChange={(e) => { setComments(e.target.checked); resetChat(); }} /></label></div>
      <div className="coverage-notes">{context?.notices.map((notice) => <p key={notice}><CircleHelp size={13} /><span>{notice}</span></p>)}</div>
      <div className="passage-heading"><span>REVIEW INDIVIDUAL PASSAGES</span><span>{availableSources.length} selected</span></div>
      <div className="passage-list">{context?.sources.filter((s) => s.kind === 'article' ? article : comments).map((source) => <label className={`passage ${excluded.includes(source.id) ? 'excluded' : ''}`} key={source.id}><input type="checkbox" checked={!excluded.includes(source.id)} onChange={(e) => { setExcluded((ids) => e.target.checked ? ids.filter((id) => id !== source.id) : [...ids, source.id]); resetChat(); }} /><span><strong>{source.kind === 'article' ? 'Article' : 'Comment'} · {source.id}</strong><span>{source.text}</span></span></label>)}</div>
      <button className="primary-button" disabled={stale && Boolean(availableSources.length)} onClick={() => { if (!includePage) { setIncludePage(true); resetChat(); } setContextOpen(false); }}>{stale && availableSources.length ? 'Refresh the page to use these passages' : availableSources.length ? `Use ${availableSources.length} selected passages` : 'Continue without page content'} <Check size={16} /></button>
    </section></div>}

    {settingsOpen && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setSettingsOpen(false); }}><section className="dialog settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" onKeyDown={(e) => { if (e.key === 'Escape') setSettingsOpen(false); }}>
      <div className="dialog-header"><div><span className="eyebrow">MAKE YOURSELF AT HOME</span><h2 id="settings-title">Your AI, your way.</h2></div><button className="icon-button" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><X size={19} /></button></div>
      <p className="dialog-description">Choose a provider and add your API key, or connect a local model.{input && ' Your question is saved below. After saving, press Enter to send.'}</p>
      <a className="settings-link full-settings-link" href={isExtension ? chrome.runtime.getURL('options.html') : '/options.html'} target="_blank" rel="noreferrer" onClick={isExtension ? (event) => { event.preventDefault(); void chrome.runtime.openOptionsPage(); } : undefined}>Open full settings <ExternalLink size={12} /></a>
      <SettingsForm configuration={configuration} onSave={(next) => { setConfiguration(next); resetChat(); setSettingsOpen(false); requestAnimationFrame(() => textarea.current?.focus()); setSaved(true); setTimeout(() => setSaved(false), 3000); }} />
    </section></div>}

    {activeSource && <div className="source-sheet" role="dialog" aria-modal="false" aria-labelledby="source-title"><div className="source-sheet-header"><span id="source-title"><BookOpen size={14} />Source {activeSource.id} · {activeSource.kind === 'article' ? 'Article passage' : 'Comment'}</span><button className="icon-button" aria-label="Close source" onClick={() => setActiveSource(null)}><X size={17} /></button></div><blockquote>{activeSource.text}</blockquote>{sourceHint && <p className="field-help">{sourceHint}</p>}<a href={activeSource.url} target="_blank" rel="noreferrer">Open passage on the page <ExternalLink size={12} /></a></div>}
  </div>;
}
