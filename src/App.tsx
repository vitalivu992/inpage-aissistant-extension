import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, BookOpen, ChevronRight, Code2, ExternalLink, FileText, Globe2, GraduationCap, Info, Layers3, Menu, Newspaper, Plus, RefreshCw, Settings2, ShieldCheck, Sparkles, Square, Trash2, Users, X } from 'lucide-react';
import Markdown from 'react-markdown';
import { askAI, DEFAULT_CONTEXT_TOKENS, fullPageChars, generateTitle, modelContextTokens, selectedSources } from './lib/ai';
import { isBlockedSite } from './lib/blocked';
import { demoContext } from './lib/demo';
import { fitSources, PAGE_CHAR_LIMIT, PAGE_PASSAGE_LIMIT } from './lib/extract';
import { deleteConversation, domainOf, fallbackTitle, fromStored, listConversations, loadConversation, renameConversation, saveConversation, snapshotOf, toStored, uniqueTitle } from './lib/history';
import type { Audience, ChatMessage, Configuration, ConversationSummary, PageContext, Source } from './lib/types';
import { connectionFor, DEFAULT_CONFIGURATION, destination, isConfigured, loadConfiguration, normalizeConfiguration } from './lib/settings';
import ThemeToggle from './ThemeToggle';

const isExtension = Boolean(globalThis.chrome?.runtime?.id);
const prompts = [
  { title: 'Give me the big picture', prompt: 'Give me an executive summary of this page with a short overview, key takeaways, and implications.' },
  { title: 'Unpack the arguments', prompt: 'List the key arguments on this page and the evidence supporting each. Distinguish article claims from reader opinions.' },
  { title: 'Read between the lines', prompt: 'What questions remain unanswered by this page? Identify assumptions and gaps, distinguishing your analysis from source claims.' },
  { title: 'Make it make sense', prompt: 'Explain this page for a nontechnical audience, using plain language and a simple analogy.' },
];
const audiences = [
  { value: 'Technical', short: 'Technical', icon: Code2 },
  { value: 'Specialist', short: 'Specialist', icon: GraduationCap },
  { value: 'General audience', short: 'General', icon: Users },
  { value: 'Journalistic', short: 'Journalistic', icon: Newspaper },
] as const satisfies readonly { value: Audience; short: string; icon: typeof Users }[];

// Remembered on this device, like the theme.
const AUDIENCE_KEY = 'inpage-audience';
function loadAudience(): Audience {
  try {
    const value = localStorage.getItem(AUDIENCE_KEY);
    return audiences.find((option) => option.value === value)?.value ?? 'General audience';
  } catch { return 'General audience'; }
}
function saveAudience(value: Audience) {
  try { localStorage.setItem(AUDIENCE_KEY, value); } catch { /* Storage unavailable: the choice lasts for this panel only. */ }
}

function Brand() {
  return <span className="brand-mark"><BookOpen size={15} strokeWidth={1.7} /><Sparkles className="brand-spark" size={9} /></span>;
}

type Current = { id: string; createdAt: number; domain: string; title: string };

function openSettings() {
  if (isExtension) void chrome.runtime.openOptionsPage();
  else window.open('/options.html', '_blank', 'noreferrer');
}

export default function App() {
  const [context, setContext] = useState<PageContext | null>(isExtension ? null : demoContext);
  const [tabId, setTabId] = useState<number>();
  const [liveDomain, setLiveDomain] = useState(isExtension ? '' : domainOf(demoContext.url));
  const [snapshot, setSnapshot] = useState(false);
  const [article, setArticle] = useState(true);
  const [includePage, setIncludePage] = useState(true);
  const [comments, setComments] = useState(false);
  const [excluded, setExcluded] = useState<number[]>([]);
  // Sends more than the default share of a long page; resets when the page is read again.
  const [fullPage, setFullPage] = useState(false);
  const [modelContext, setModelContext] = useState<{ key: string; tokens?: number }>();
  const [audience, setAudience] = useState<Audience>(loadAudience);
  const [configuration, setConfiguration] = useState<Configuration>(DEFAULT_CONFIGURATION);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const settings = connectionFor(configuration);
  const [contextOpen, setContextOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyScope, setHistoryScope] = useState<'site' | 'all'>('site');
  const [conversations, setHistory] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [stale, setStale] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [activeSource, setActiveSource] = useState<Source | null>(null);
  const [sourceHint, setSourceHint] = useState('');
  const controller = useRef<AbortController | null>(null);
  const conversation = useRef<Current | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const contextKey = `${settings.baseUrl} ${settings.model}`;
  const contextTokens = (modelContext?.key === contextKey && modelContext.tokens) || DEFAULT_CONTEXT_TOKENS;
  const selected = context ? selectedSources(context, article, comments, excluded) : [];
  // A saved conversation keeps the passages it already used.
  const fit = snapshot ? { sources: selected, percent: 100 } : fullPage ? fitSources(selected, fullPageChars(contextTokens)) : fitSources(selected, PAGE_CHAR_LIMIT, PAGE_PASSAGE_LIMIT);
  const availableSources = fit.sources;
  const listed = new Set([...availableSources.map((source) => source.id), ...excluded]);
  const overloaded = fullPage && fit.percent < 100;
  const coverage = overloaded ? `Too large for ${settings.model || 'this model'}: ${fit.percent}% of the page fits` : fit.percent < 100 ? `${fit.percent}% of the page included` : 'Whole page included';
  const sources = includePage && !stale ? availableSources : [];
  const articleCount = context?.sources.filter((s) => s.kind === 'article').length || 0;
  const commentCount = context?.sources.filter((s) => s.kind === 'comment').length || 0;
  const wordCount = sources.reduce((total, source) => total + source.text.split(/\s+/).length, 0);
  const audienceIndex = audiences.findIndex((option) => option.value === audience);
  const currentAudience = audiences[audienceIndex];
  const nextAudience = audiences[(audienceIndex + 1) % audiences.length];
  const privacy = `When you ask, ${sources.length ? 'selected content is' : 'your messages are'} sent to ${destination(settings)}.`;

  const setCurrent = (value: Current | null) => { conversation.current = value; setConversationId(value?.id ?? null); };
  const resetChat = () => { setMessages([]); setError(''); setActiveSource(null); setCurrent(null); };

  const capture = useCallback(async () => {
    if (!isExtension) { setContext(demoContext); setExcluded([]); setFullPage(false); setIncludePage(true); setStale(false); setSnapshot(false); resetChat(); return; }
    setCapturing(true); setError('');
    try {
      const override = Number(new URLSearchParams(location.search).get('tabId')) || undefined;
      const [tab] = override ? [await chrome.tabs.get(override)] : await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('Open a webpage and click the InPage toolbar icon to read it.');
      setLiveDomain(domainOf(tab.url));
      if (tab.url && !/^https?:/.test(tab.url)) throw new Error('Open a regular webpage. Chrome settings, the Web Store, and local files cannot be read.');
      setBlocked(isBlockedSite(tab.url));
      if (isBlockedSite(tab.url)) { controller.current?.abort(); resetChat(); setContext(null); setHistoryOpen(false); setContextOpen(false); return; }
      try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }); }
      catch { throw new Error('This page cannot be read. Chrome blocks extensions on some pages, such as the Web Store.'); }
      const result = await chrome.tabs.sendMessage(tab.id, { type: 'CAPTURE' });
      if (!result?.context) throw new Error(result?.error || 'The page could not be read. Please try again.');
      setContext(result.context); setTabId(tab.id); setExcluded([]); setFullPage(false); setIncludePage(true); setStale(false); setSnapshot(false); setMessages([]); setActiveSource(null); setCurrent(null);
    } catch (err) { resetChat(); setStale(true); setSnapshot(false); setError(err instanceof Error ? err.message : 'Could not access this page.'); }
    finally { setCapturing(false); }
  }, []);

  useEffect(() => {
    loadConfiguration().then(setConfiguration).catch(() => setError('Settings could not be loaded. Open Settings to try again.')).finally(() => setSettingsLoaded(true));
    listConversations().then(setHistory).catch(() => {});
    if (isExtension) {
      void capture();
    }
    return () => controller.current?.abort();
  }, [capture]);

  useEffect(() => {
    if (!isExtension) return;
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      // Another panel saved a conversation.
      if (changes.history) setHistory([...(changes.history.newValue as ConversationSummary[] || [])].sort((a, b) => b.updatedAt - a.updatedAt));
      if (!changes.settings) return;
      controller.current?.abort('settings-changed');
      setConfiguration(normalizeConfiguration(changes.settings.newValue));
      resetChat();
    };
    chrome.storage.onChanged.addListener(changed);
    return () => chrome.storage.onChanged.removeListener(changed);
  }, []);

  useEffect(() => {
    // Re-read when the active tab moves onto or off a blocked site.
    if (!isExtension) return;
    const check = async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (isBlockedSite(tab?.url) !== blocked) void capture();
    };
    const updated = (_id: number, info: chrome.tabs.TabChangeInfo) => { if (info.url) void check(); };
    const activated = () => { void check(); };
    chrome.tabs.onUpdated.addListener(updated);
    chrome.tabs.onActivated.addListener(activated);
    return () => { chrome.tabs.onUpdated.removeListener(updated); chrome.tabs.onActivated.removeListener(activated); };
  }, [blocked, capture]);

  useEffect(() => {
    // A conversation from history uses its saved passages, so live page changes do not affect it.
    if (!isExtension || snapshot) return;
    const invalidate = () => {
      if (stale) return;
      setStale(true);
      if (sources.length) { controller.current?.abort('context-changed'); resetChat(); }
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
  }, [tabId, stale, sources.length, snapshot]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages.at(-1)?.content, busy]);

  useEffect(() => {
    if (!historyOpen && !contextOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { setHistoryOpen(false); setContextOpen(false); } };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [historyOpen, contextOpen]);

  const titlesIn = (list: ConversationSummary[], domain: string, except: string) => list.filter((item) => item.domain === domain && item.id !== except).map((item) => item.title);

  async function persist(current: Current, isNew: boolean, all: ChatMessage[], question: string, answer: string) {
    try {
      setHistory(await saveConversation({ ...current, updatedAt: Date.now(), context: snapshotOf(context, all), messages: toStored(all) }));
    } catch { setError('This conversation could not be saved to history.'); return; }
    if (!isNew) return;
    try {
      const taken = titlesIn(await listConversations(), current.domain, current.id);
      // Send the page title only when the page was part of the conversation.
      const named = await generateTitle(settings, all.some((m) => m.sources?.length) ? context?.title || '' : '', question, answer, taken, AbortSignal.timeout(30_000));
      if (!named) return;
      const title = uniqueTitle(named, taken);
      setHistory(await renameConversation(current.id, title));
      if (conversation.current?.id === current.id) conversation.current = { ...conversation.current, title };
    } catch { /* Keep the fallback title. */ }
  }

  async function submit(question = input) {
    const text = question.trim();
    if (!text || busy || capturing || !settingsLoaded) return;
    if (!isConfigured(settings)) { setInput(text); openSettings(); return; }
    setInput(''); setError(''); setBusy(true);
    const current = conversation.current ?? { id: crypto.randomUUID(), createdAt: Date.now(), domain: domainOf(context?.url) || liveDomain || 'other', title: '' };
    const id = crypto.randomUUID();
    const history = messages;
    const user: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: text };
    setMessages([...history, user, { id, role: 'assistant', content: '', sources }]);
    const abort = new AbortController(); controller.current = abort;
    const timeout = setTimeout(() => abort.abort('timeout'), 120_000);
    try {
      // Tell the model when part of the page is left out.
      const sent = context && sources.length && fit.percent < 100 ? { ...context, notices: [...context.notices, `Only about ${fit.percent}% of the page text is included; the rest was left out.`] } : context;
      const answer = await askAI(settings, sent, sources, audience, history, text, abort.signal, (content) => {
        setMessages((all) => all.map((message) => message.id === id ? { ...message, content } : message));
      });
      // Set the conversation before saving, so a quick follow-up joins it instead of starting another.
      const saved = { ...current, title: current.title || uniqueTitle(fallbackTitle(text), titlesIn(conversations, current.domain, current.id)) };
      setCurrent(saved);
      void persist(saved, !current.title, [...history, user, { id, role: 'assistant', content: answer, sources }], text, answer);
    } catch (err) {
      const reason = abort.signal.aborted ? (abort.signal.reason === 'timeout' ? 'The request timed out. Please try again.' : 'Answer stopped. You can ask again when ready.') : err instanceof Error ? err.message : 'Could not reach the AI provider. Check your connection.';
      setError(reason);
      // Failed or interrupted output must not become trusted follow-up history.
      if (abort.signal.reason === 'context-changed') setInput(text);
      else if (abort.signal.reason !== 'settings-changed') { setMessages(history); setInput(text); }
    } finally { clearTimeout(timeout); controller.current = null; setBusy(false); }
  }

  async function resume(id: string) {
    if (busy) return;
    const record = await loadConversation(id);
    if (!record) { setHistory(await listConversations()); return; }
    setMessages(fromStored(record)); setError(''); setActiveSource(null); setInput('');
    if (record.context) {
      setContext(record.context); setExcluded([]); setArticle(true); setStale(false); setSnapshot(true);
      if (record.context.sources.some((source) => source.kind === 'comment')) setComments(true);
      setIncludePage(record.context.sources.length > 0);
    } else setIncludePage(false);
    setCurrent({ id: record.id, createdAt: record.createdAt, domain: record.domain, title: record.title });
    setHistoryOpen(false); setContextOpen(false);
    requestAnimationFrame(() => textarea.current?.focus());
  }

  async function removeConversation(id: string) {
    setHistory(await deleteConversation(id));
    if (conversation.current?.id === id) setCurrent(null);
  }

  function changeSelection(change: () => void) {
    change(); setIncludePage(true); resetChat();
  }

  async function changeFullPage(checked: boolean) {
    if (checked && modelContext?.key !== contextKey) {
      const tokens = await modelContextTokens(settings, AbortSignal.timeout(10_000)).catch(() => undefined);
      setModelContext({ key: contextKey, tokens });
    }
    changeSelection(() => setFullPage(checked));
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

  const pageTooltip = context
    ? [context.site, snapshot ? 'Saved conversation' : isExtension ? 'Current page' : 'Browser preview', articleCount ? 'Article detected' : 'No article detected', commentCount ? `${commentCount} ${commentCount === 1 ? 'comment' : 'comments'} found` : 'No comments found', 'Read locally'].join(' · ')
    : 'No page context';
  const scope = liveDomain ? historyScope : 'all';
  const visibleHistory = scope === 'site' ? conversations.filter((item) => item.domain === liveDomain) : conversations;
  const groups: [string, ConversationSummary[]][] = [];
  for (const item of visibleHistory) {
    const group = groups.find(([domain]) => domain === item.domain);
    if (group) group[1].push(item); else groups.push([item.domain, [item]]);
  }

  if (blocked) return <div className="app-shell"><p className="blocked-notice" role="status">InPage AIssistant is not available on this site.</p></div>;

  return <div className="app-shell">
    <header className="app-header">
      <button className="icon-button" aria-label="Conversation history" aria-expanded={historyOpen} title="History" disabled={busy} onClick={() => setHistoryOpen((open) => !open)}><Menu size={17} /></button>
      <span className="brand app-brand" aria-label="InPage AIssistant"><Brand /><span aria-hidden="true">inpage<span className="brand-dot">.</span></span></span>
      <div className="page-info" title={pageTooltip}>
        <Globe2 size={14} />
        <h1 className="page-title">{capturing ? 'Reading page…' : context?.title || 'No page'}</h1>
      </div>
      <div className="header-actions">
        <button className="icon-button" aria-label="Refresh page context" title="Read the page again and start a new chat" disabled={busy || capturing} onClick={() => void capture()}><RefreshCw size={15} className={capturing ? 'spinning' : ''} /></button>
        <button className="icon-button" title="New conversation" aria-label="New conversation" disabled={busy || (!messages.length && !snapshot)} onClick={() => { if (snapshot) void capture(); else resetChat(); }}><Plus size={17} /></button>
        <ThemeToggle />
        <button className="icon-button" aria-label="Settings" title="Settings" onClick={openSettings}><Settings2 size={16} /></button>
      </div>
    </header>

    {settingsLoaded && !isConfigured(settings) && <button className="setup-notice" title="Add your API key or connect a local model to start." onClick={openSettings}><Settings2 size={14} /><span>Connect an AI provider</span><ChevronRight size={14} /></button>}

    <div className="body">
      <main className="main">
        {!messages.length ? <section className="suggestions" aria-label="Suggested questions">
          {prompts.map(({ title, prompt }) => <button className="suggestion" key={title} title={prompt} disabled={busy || capturing || !settingsLoaded} onClick={() => void submit(prompt)}>{title}</button>)}
        </section> : <section className="conversation" aria-label="Conversation" aria-live="polite">
          {messages.map((message) => {
            const meta = message.sources?.length ? `Grounded in ${message.sources.length} selected passages` : 'General answer · no page content used';
            return <article className={`message ${message.role}`} key={message.id}>
              {message.role === 'user' ? <p>{message.content}</p> : <div className="answer-content">{message.content ? renderAnswer(message) : <div className="thinking" role="status" aria-label="Thinking"><span /><span /><span /></div>}</div>}
              {message.role === 'assistant' && message.content && <span className="answer-meta" role="img" aria-label={meta} title={meta}><ShieldCheck size={12} /></span>}
            </article>;
          })}
          <div ref={bottom} />
        </section>}
      </main>

      {contextOpen && <aside className="context-drawer" aria-label="Page context">
        <div className="drawer-header">
          <label className="chip-check"><input type="checkbox" aria-label="Main article" checked={article} onChange={(e) => changeSelection(() => setArticle(e.target.checked))} />Article<span>{articleCount}</span></label>
          <label className="chip-check"><input type="checkbox" aria-label="Comments & discussion" checked={comments} disabled={!commentCount} onChange={(e) => changeSelection(() => setComments(e.target.checked))} />Comments<span>{commentCount}</span></label>
          <span className="drawer-count" title={`${availableSources.length} passages selected. Changing the selection starts a new chat.${context?.notices.length ? `\n\n${context.notices.join('\n')}` : ''}`}>{availableSources.length} <Info size={13} /></span>
          <button className="icon-button" aria-label="Close context" onClick={() => setContextOpen(false)}><X size={16} /></button>
        </div>
        {(fullPage || fit.percent < 100) && <div className={`page-coverage ${overloaded ? 'overloaded' : ''}`} role="status">
          <label className="chip-check" title="Include the whole page for this page. Changing this starts a new chat."><input type="checkbox" aria-label="Full page" checked={fullPage} disabled={busy} onChange={(e) => void changeFullPage(e.target.checked)} />Full page</label>
          <span>{coverage}</span>
        </div>}
        <div className="passage-list">{context?.sources.filter((s) => (s.kind === 'article' ? article : comments) && listed.has(s.id)).map((source) => <label className={`passage ${excluded.includes(source.id) ? 'excluded' : ''}`} key={source.id}><input type="checkbox" checked={!excluded.includes(source.id)} onChange={(e) => changeSelection(() => setExcluded((ids) => e.target.checked ? ids.filter((id) => id !== source.id) : [...ids, source.id]))} /><span><strong>{source.kind === 'article' ? 'Article' : 'Comment'} · {source.id}</strong><span>{source.text}</span></span></label>)}</div>
      </aside>}
    </div>

    <footer className="composer-area">
      {error && <div className="error-message" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={14} /></button></div>}
      {stale && <div className="stale-notice" title="Page changed. Chat without it, or refresh to include it."><RefreshCw size={13} /><span>Page changed</span><button disabled={busy || capturing} onClick={() => void capture()}>Refresh</button></div>}
      <form className={`composer ${busy ? 'is-busy' : ''}`} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <textarea ref={textarea} aria-label="Ask about this page" placeholder={messages.length ? 'Ask a follow-up…' : 'Ask anything…'} value={input} maxLength={8000} rows={1} onChange={(e) => setInput(e.target.value)} disabled={busy} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }} />
        <div className="composer-bar">
          <label className="tool-toggle" title={includePage && sources.length ? 'Page included (changing this starts a new chat)' : 'Page not included (changing this starts a new chat)'}><input type="checkbox" aria-label="Include page" checked={includePage && !stale && Boolean(availableSources.length)} disabled={busy || capturing || stale || !availableSources.length} onChange={(event) => { setIncludePage(event.target.checked); resetChat(); }} /><FileText size={15} /></label>
          <button type="button" className="tool-button" aria-label={`Manage context: ${sources.length} passages, ${wordCount} words`} aria-expanded={contextOpen} title={`${sources.length} passages · ${wordCount.toLocaleString()} words included${sources.length && fit.percent < 100 ? ` · ${coverage}` : ''}. Click to manage.`} disabled={!context || busy} onClick={() => setContextOpen((open) => !open)}><Layers3 size={14} />{sources.length}{sources.length > 0 && fit.percent < 100 && <span className={overloaded ? 'coverage-overloaded' : ''}>· {fit.percent}%</span>}</button>
          <button type="button" className="tool-button" aria-label={`Answer audience: ${audience}`} title={`Answer style: ${audience} (click for ${nextAudience.value})`} disabled={busy} onClick={() => { setAudience(nextAudience.value); saveAudience(nextAudience.value); }}><currentAudience.icon size={14} />{currentAudience.short}</button>
          <span className="composer-spacer" />
          <span className="privacy-icon" role="img" aria-label={privacy} title={privacy}><ShieldCheck size={14} /></span>
          {busy ? <button type="button" className="send-button stop-button" aria-label="Stop answer" onClick={(event) => { event.preventDefault(); controller.current?.abort(); }}><Square size={12} fill="currentColor" /></button> : <button type="submit" className="send-button" aria-label="Send message" disabled={!input.trim() || capturing || !settingsLoaded}><ArrowUp size={17} /></button>}
        </div>
      </form>
    </footer>

    {historyOpen && <div className="drawer-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setHistoryOpen(false); }}>
      <nav className="history-drawer" aria-label="Saved conversations">
        <div className="drawer-header">
          <div className="segmented" role="group" aria-label="History scope">
            <button type="button" aria-pressed={scope === 'site'} disabled={!liveDomain} title={liveDomain || 'No site for this tab'} onClick={() => setHistoryScope('site')}>This site</button>
            <button type="button" aria-pressed={scope === 'all'} title={`${conversations.length} saved conversations`} onClick={() => setHistoryScope('all')}>All</button>
          </div>
          <button className="icon-button" aria-label="Close history" onClick={() => setHistoryOpen(false)}><X size={16} /></button>
        </div>
        <div className="history-list">
          {groups.map(([domain, items]) => <section key={domain}>
            {scope === 'all' && <h2 className="history-domain">{domain === 'other' ? 'No site' : domain}</h2>}
            <ul>{items.map((item) => <li key={item.id} className={item.id === conversationId ? 'active' : ''}>
              <button className="history-item" title={`${item.title}\n${new Date(item.updatedAt).toLocaleString()}`} onClick={() => void resume(item.id)}>{item.title}</button>
              <button className="icon-button history-delete" aria-label={`Delete ${item.title}`} title="Delete" onClick={() => void removeConversation(item.id)}><Trash2 size={13} /></button>
            </li>)}</ul>
          </section>)}
          {!visibleHistory.length && <p className="history-empty">No saved conversations{scope === 'site' ? ' on this site' : ''}.</p>}
        </div>
      </nav>
    </div>}

    {activeSource && <div className="source-sheet" role="dialog" aria-modal="false" aria-labelledby="source-title"><div className="source-sheet-header"><span id="source-title"><BookOpen size={14} />Source {activeSource.id} · {activeSource.kind === 'article' ? 'Article passage' : 'Comment'}</span><button className="icon-button" aria-label="Close source" onClick={() => setActiveSource(null)}><X size={17} /></button></div><blockquote>{activeSource.text}</blockquote>{sourceHint && <p className="field-help">{sourceHint}</p>}<a href={activeSource.url} target="_blank" rel="noreferrer">Open passage on the page <ExternalLink size={12} /></a></div>}
  </div>;
}
