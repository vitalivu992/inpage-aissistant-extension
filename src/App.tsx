import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, ArrowUp, BookOpen, Check, ChevronDown, ChevronRight, CircleHelp, ExternalLink, FileText, Globe2, Layers3, Leaf, MessageSquare, Plus, RefreshCw, Settings2, ShieldCheck, Sparkles, Square, X } from 'lucide-react';
import Markdown from 'react-markdown';
import { askAI, selectedSources } from './lib/ai';
import { demoContext } from './lib/demo';
import { DEFAULT_MODEL, type Audience, type ChatMessage, type PageContext, type Settings, type Source } from './lib/types';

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
  const [comments, setComments] = useState(false);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [audience, setAudience] = useState<Audience>('Everyone');
  const [settings, setSettings] = useState<Settings>({ apiKey: '', model: DEFAULT_MODEL });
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
  const sources = context ? selectedSources(context, article, comments, excluded) : [];
  const articleCount = context?.sources.filter((s) => s.kind === 'article').length || 0;
  const commentCount = context?.sources.filter((s) => s.kind === 'comment').length || 0;
  const wordCount = sources.reduce((total, source) => total + source.text.split(/\s+/).length, 0);

  const resetChat = () => { setMessages([]); setError(''); setActiveSource(null); };

  const capture = useCallback(async () => {
    if (!isExtension) { setContext(demoContext); setStale(false); return; }
    setCapturing(true); setError('');
    try {
      const override = Number(new URLSearchParams(location.search).get('tabId')) || undefined;
      const [tab] = override ? [await chrome.tabs.get(override)] : await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('Open a webpage and click the InPage toolbar icon to read it.');
      if (tab.url && !/^https?:/.test(tab.url)) throw new Error('Open a regular webpage. Chrome settings, the Web Store, and local files cannot be read.');
      try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }); }
      catch { throw new Error('Click the InPage icon in your browser toolbar on this page to grant access, then refresh the context.'); }
      const result = await chrome.tabs.sendMessage(tab.id, { type: 'CAPTURE' });
      if (!result?.context) throw new Error(result?.error || 'The page could not be read. Please try again.');
      setContext(result.context); setTabId(tab.id); setExcluded([]); setStale(false); setMessages([]); setActiveSource(null);
    } catch (err) { setStale(true); setError(err instanceof Error ? err.message : 'Could not access this page.'); }
    finally { setCapturing(false); }
  }, []);

  useEffect(() => {
    if (isExtension) {
      chrome.storage.session.get('settings').then(({ settings: stored }) => { if (stored) setSettings(stored); }).catch(() => setError('Session settings could not be loaded. Re-enter your API key.'));
      void capture();
    }
    return () => controller.current?.abort();
  }, [capture]);

  useEffect(() => {
    if (!isExtension) return;
    const changed = (message: { type: string }, sender: chrome.runtime.MessageSender) => {
      if (message.type === 'PAGE_CHANGED' && sender.tab?.id === tabId) setStale(true);
    };
    const navigated = (id: number, info: chrome.tabs.TabChangeInfo) => {
      if (id === tabId && (info.url || info.status === 'loading')) { setStale(true); controller.current?.abort(); }
    };
    const activated = ({ tabId: id }: chrome.tabs.TabActiveInfo) => { if (id !== tabId) { setStale(true); controller.current?.abort(); } };
    chrome.runtime.onMessage.addListener(changed);
    chrome.tabs.onUpdated.addListener(navigated);
    chrome.tabs.onActivated.addListener(activated);
    return () => { chrome.runtime.onMessage.removeListener(changed); chrome.tabs.onUpdated.removeListener(navigated); chrome.tabs.onActivated.removeListener(activated); };
  }, [tabId]);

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
    if (!text || busy || capturing) return;
    if (!context || !sources.length) { setError('Choose at least one passage in Page context before asking.'); setContextOpen(true); return; }
    if (stale) { setError('The page has changed. Refresh the context before asking.'); return; }
    if (!settings.apiKey) { setInput(text); setSettingsOpen(true); return; }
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
      const reason = abort.signal.aborted ? (abort.signal.reason === 'timeout' ? 'The request timed out. Please try again.' : 'Answer stopped. You can ask again when ready.') : err instanceof Error ? err.message : 'Could not reach OpenRouter. Check your connection.';
      setError(reason);
      // Failed or interrupted output must not become trusted follow-up history.
      setMessages(history); setInput(text);
    } finally { clearTimeout(timeout); controller.current = null; setBusy(false); }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const next = { apiKey: String(values.get('apiKey') || '').trim(), model: String(values.get('model') || DEFAULT_MODEL).trim() };
    if (!next.model || /[\r\n]/.test(next.apiKey)) return;
    try {
      if (isExtension) await chrome.storage.session.set({ settings: next });
      setSettings(next); setSettingsOpen(false); setSaved(true); setTimeout(() => setSaved(false), 3000);
    } catch { setError('Settings could not be saved. Please try again.'); }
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
      <div className="header-actions"><button className="icon-button" title="New conversation" aria-label="New conversation" disabled={busy || !messages.length} onClick={resetChat}><Plus size={20} /></button><button className="icon-button" aria-label="Settings" title="Settings" disabled={busy} onClick={() => setSettingsOpen(true)}><Settings2 size={19} /></button></div>
    </header>

    <main className={`main ${messages.length ? 'has-messages' : ''}`}>
      <div className="page-section">
        <div className="eyebrow"><span className="live-dot" />{isExtension ? 'YOUR CURRENT PAGE' : 'BROWSER PREVIEW'}<span className="local-label"><ShieldCheck size={12} /> Read locally</span></div>
        <div className="page-card">
          <div className="page-site"><span className="site-icon"><Globe2 size={14} /></span><span>{context?.site || 'Ready when you are'}</span><button className="icon-button refresh-button" aria-label="Refresh page context" title="Refresh context and start a new chat" disabled={busy || capturing} onClick={() => void capture()}><RefreshCw size={14} className={capturing ? 'spinning' : ''} /></button></div>
          <h2>{capturing ? 'Getting the page ready…' : context?.title || 'Bring a page into the conversation.'}</h2>
          <button className="context-trigger" onClick={() => setContextOpen(true)} disabled={!context || busy}><span><FileText size={13} />{articleCount ? 'Article detected' : 'No article detected'}<span className="context-dot">·</span>{commentCount ? `${commentCount} ${commentCount === 1 ? 'comment' : 'comments'} found` : 'No comments found'}</span><ChevronRight size={15} /></button>
        </div>
        {stale && <div className="stale-notice"><RefreshCw size={14} /><span>Page changed. Refresh to use the latest context.</span><button disabled={busy || capturing} onClick={() => void capture()}>Refresh</button></div>}
        <button className="context-summary" disabled={!context || busy} onClick={() => setContextOpen(true)}><Layers3 size={13} /><span>{sources.length} passages<span className="context-dot">·</span>{wordCount.toLocaleString()} words included</span><span className="manage-label">Manage <ChevronDown size={12} /></span></button>
      </div>

      {!messages.length ? <section className="welcome">
        <div className="welcome-art" aria-hidden="true"><span className="orbit orbit-one" /><span className="orbit orbit-two" /><span className="art-dot dot-one" /><span className="art-dot dot-two" /><div className="art-page"><span /><span /><span /><div className="art-line-short" /></div><span className="art-spark"><Sparkles size={26} strokeWidth={1.5} /></span><span className="small-spark">✧</span></div>
        <div className="welcome-kicker">A LITTLE CONTEXT. A LOT OF CLARITY.</div>
        <h1>There’s more to<br />this page. <em>Let’s talk.</em></h1>
        <p className="welcome-description">Big ideas, small details, and everything<br className="wide-only" /> in between. Ask away.</p>
        <div className="prompt-grid">{prompts.map(({ icon: Icon, title, label, prompt }) => <button className="prompt-card" key={title} disabled={busy || capturing || !sources.length || stale} onClick={() => void submit(prompt)}><Icon size={18} strokeWidth={1.6} /><strong>{title}</strong><span>{label}</span><ArrowUp className="prompt-arrow" size={13} /></button>)}</div>
        <div className="welcome-footnote"><Leaf size={13} /> Grounded in the page. Guided by you.</div>
      </section> : <section className="conversation" aria-label="Conversation" aria-live="polite">
        <div className="conversation-start"><span />A fresh perspective starts here<span /></div>
        {messages.map((message) => <article className={`message ${message.role}`} key={message.id}>
          {message.role === 'assistant' && <div className="assistant-label"><Brand small /><span>InPage</span><span className="ai-label">AI</span></div>}
          {message.role === 'user' ? <p>{message.content}</p> : <div className="answer-content">{message.content ? renderAnswer(message) : <div className="thinking"><span /><span /><span /><span className="thinking-label">Reading between the lines…</span></div>}</div>}
          {message.role === 'assistant' && message.content && <div className="answer-meta"><ShieldCheck size={12} /> Grounded in {message.sources?.length} selected passages</div>}
        </article>)}
        <div ref={bottom} />
      </section>}
    </main>

    <footer className="composer-area">
      {error && <div className="error-message" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={14} /></button></div>}
      {saved && <div className="saved-message" role="status"><Check size={14} /> Settings saved for this browser session.</div>}
      <div className="composer-options"><label>Tailor answers for <span className="audience-select"><select aria-label="Answer audience" value={audience} disabled={busy} onChange={(e) => setAudience(e.target.value as Audience)}><option>Everyone</option><option>Executives</option><option>Engineers</option></select><ChevronDown size={12} /></span></label>{!isExtension && <span className="preview-pill">Preview</span>}</div>
      <form className={`composer ${busy ? 'is-busy' : ''}`} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <textarea ref={textarea} aria-label="Ask about this page" placeholder={messages.length ? 'Keep the conversation going…' : 'What would you like to know about this page?'} value={input} maxLength={8000} rows={2} onChange={(e) => setInput(e.target.value)} disabled={busy} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }} />
        <div className="composer-bottom"><span><span className="context-status-dot" />{busy ? 'Sending selected context to OpenRouter' : `${article && comments ? 'Article & discussion' : article ? 'Article context' : comments ? 'Discussion context' : 'No context'}${sources.length ? ' ready' : ' · choose passages'}`}</span>{busy ? <button type="button" className="send-button stop-button" aria-label="Stop answer" onClick={() => controller.current?.abort()}><Square size={14} fill="currentColor" /></button> : <button className="send-button" aria-label="Send message" disabled={!input.trim() || !sources.length || capturing || stale}><ArrowUp size={19} /></button>}</div>
      </form>
      <p className="privacy-line"><ShieldCheck size={12} />Selected content is sent to OpenRouter when you ask.</p>
      <div className="footer-line"><span>Stay curious. Stay in context.</span><span>INPAGE <span className="version">v0.1</span></span></div>
    </footer>

    {contextOpen && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setContextOpen(false); }}><section className="dialog context-dialog" role="dialog" aria-modal="true" aria-labelledby="context-title" onKeyDown={(e) => { if (e.key === 'Escape') setContextOpen(false); }}>
      <div className="dialog-header"><div><span className="eyebrow">YOU’RE IN CONTROL</span><h2 id="context-title">A closer look at your context</h2></div><button autoFocus className="icon-button" aria-label="Close context" onClick={() => setContextOpen(false)}><X size={19} /></button></div>
      <p className="dialog-description">Choose what the assistant can read. Changing the selection starts a new chat.</p>
      <div className="context-toggles"><label><FileText size={17} /><span><strong>Main article</strong><small>{articleCount} passages available</small></span><input type="checkbox" checked={article} onChange={(e) => { setArticle(e.target.checked); resetChat(); }} /></label><label><MessageSquare size={17} /><span><strong>Comments & discussion</strong><small>{commentCount ? `${commentCount} loaded comments` : 'No readable comments found'}</small></span><input type="checkbox" checked={comments} disabled={!commentCount} onChange={(e) => { setComments(e.target.checked); resetChat(); }} /></label></div>
      <div className="coverage-notes">{context?.notices.map((notice) => <p key={notice}><CircleHelp size={13} /><span>{notice}</span></p>)}</div>
      <div className="passage-heading"><span>REVIEW INDIVIDUAL PASSAGES</span><span>{sources.length} included</span></div>
      <div className="passage-list">{context?.sources.filter((s) => s.kind === 'article' ? article : comments).map((source) => <label className={`passage ${excluded.includes(source.id) ? 'excluded' : ''}`} key={source.id}><input type="checkbox" checked={!excluded.includes(source.id)} onChange={(e) => { setExcluded((ids) => e.target.checked ? ids.filter((id) => id !== source.id) : [...ids, source.id]); resetChat(); }} /><span><strong>{source.kind === 'article' ? 'Article' : 'Comment'} · {source.id}</strong><span>{source.text}</span></span></label>)}</div>
      <button className="primary-button" onClick={() => setContextOpen(false)}>Use {sources.length} selected passages <Check size={16} /></button>
    </section></div>}

    {settingsOpen && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setSettingsOpen(false); }}><section className="dialog settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" onKeyDown={(e) => { if (e.key === 'Escape') setSettingsOpen(false); }}>
      <div className="dialog-header"><div><span className="eyebrow">MAKE YOURSELF AT HOME</span><h2 id="settings-title">Your AI, your way.</h2></div><button className="icon-button" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><X size={19} /></button></div>
      <p className="dialog-description">Connect OpenRouter to start a conversation with this page.</p>
      <form onSubmit={(e) => void saveSettings(e)}><label className="field-label" htmlFor="api-key">OpenRouter API key</label><input autoFocus id="api-key" name="apiKey" type="password" placeholder="sk-or-…" defaultValue={settings.apiKey} autoComplete="off" spellCheck={false} required /><p className="field-help">Stored only for this browser session, with access restricted to extension pages. Never shared with the webpage.</p><label className="field-label" htmlFor="model">Model ID</label><input id="model" name="model" defaultValue={settings.model} required spellCheck={false} /><a className="settings-link" href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">Get an OpenRouter key <ExternalLink size={12} /></a>
      <div className="privacy-note"><ShieldCheck size={19} /><p>Only your selected passages, questions, and chat history are sent when you ask. OpenRouter and its model provider process that content. Comments are excluded by default. No analytics.</p></div>
      <button className="primary-button" type="submit">Save & get curious <ArrowRight size={16} /></button></form>
      {settings.apiKey && <button className="forget-button" onClick={async () => { if (isExtension) await chrome.storage.session.remove('settings'); setSettings({ apiKey: '', model: DEFAULT_MODEL }); setSettingsOpen(false); resetChat(); }}>Remove API key & clear chat</button>}
    </section></div>}

    {activeSource && <div className="source-sheet" role="dialog" aria-modal="false" aria-labelledby="source-title"><div className="source-sheet-header"><span id="source-title"><BookOpen size={14} />Source {activeSource.id} · {activeSource.kind === 'article' ? 'Article passage' : 'Comment'}</span><button className="icon-button" aria-label="Close source" onClick={() => setActiveSource(null)}><X size={17} /></button></div><blockquote>{activeSource.text}</blockquote>{sourceHint && <p className="field-help">{sourceHint}</p>}<a href={activeSource.url} target="_blank" rel="noreferrer">Open passage on the page <ExternalLink size={12} /></a></div>}
  </div>;
}
