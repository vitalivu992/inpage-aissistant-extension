import assert from 'node:assert/strict';
import { access, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const live = process.argv.includes('--live');
const artifacts = resolve('artifacts');
await mkdir(artifacts, { recursive: true });
const temporary = await mkdtemp(join(tmpdir(), 'inpage-test-'));
const extension = join(temporary, 'extension');
await cp(resolve('dist'), extension, { recursive: true });
const localRequests = [];
const titleRequests = [];
let localModelRequests = 0;
const isTitleRequest = (body) => body?.messages?.[0]?.content?.startsWith('Name this conversation');
const until = async (check, message) => {
  for (let i = 0; i < 100; i++) { const value = await check(); if (value) return value; await new Promise((done) => setTimeout(done, 100)); }
  throw new Error(message);
};
const titleBody = (title) => `data: ${JSON.stringify({ choices: [{ delta: { content: title } }] })}\n\ndata: [DONE]\n\n`;
const server = createServer(async (req, res) => {
  if (req.url === '/v1/models') {
    localModelRequests++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'installed-local-model' }] }));
    return;
  }
  if (req.url === '/v1/chat/completions' || req.url === '/slow/v1/chat/completions') {
    let body = '';
    for await (const chunk of req) body += chunk;
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    if (isTitleRequest(JSON.parse(body))) { titleRequests.push(JSON.parse(body)); res.end(titleBody('Local model chat')); return; }
    localRequests.push({ body: JSON.parse(body), authorization: req.headers.authorization });
    if (req.url.startsWith('/slow/')) {
      res.write('data: {"choices":[{"delta":{"content":"Partial answer before settings change."}}]}\n\n');
      const timeout = setTimeout(() => res.end('data: [DONE]\n\n'), 15_000);
      res.on('close', () => clearTimeout(timeout));
      return;
    }
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'A local answer from your selected server. [2]' } }] })}\n\ndata: [DONE]\n\n`);
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(`<!doctype html><html><head><title>Context-first product development</title></head><body>
    <nav>PRIVATE_NAVIGATION</nav><article><h1>Context-first product development</h1>
    <p>SHAREABLE_ARTICLE: A good product helps people understand complex information and make better decisions. Teams should measure the impact of an idea before investing in it.</p>
    <h2>Build trust through evidence</h2><p>PUBLIC_EVIDENCE: Grounded answers let readers inspect the original evidence. Small, reversible experiments reduce uncertainty before large investments.</p>
    <p hidden>HIDDEN_SECRET_NEVER_SEND</p><div contenteditable="true">DRAFT_SECRET_NEVER_SEND</div>
    <section id="comments"><div class="comment" id="comment-one"><strong>Alex</strong><p>PRIVATE_COMMENT: We should also measure the effect on customer support requests.</p></div></section>
    </article></body></html>`);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const fixtureUrl = `http://127.0.0.1:${server.address().port}/article`;
// The distributable manifest grants http(s) host access, so tests use it unchanged.
const manifest = JSON.parse(await readFile(join(extension, 'manifest.json'), 'utf8'));
assert(['https://*/*', 'http://*/*'].every((origin) => manifest.host_permissions.includes(origin)), 'Manifest must grant access to all http(s) sites');
assert(!manifest.permissions.includes('unlimitedStorage'), 'History fits the default storage quota');
let executablePath = process.env.CHROMIUM_PATH || chromium.executablePath();
try { await access(executablePath); }
catch {
  const cache = join(homedir(), '.cache/ms-playwright');
  const installed = (await readdir(cache)).filter((name) => /^chromium-\d+$/.test(name)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  executablePath = join(cache, installed[0], 'chrome-linux64/chrome');
}
let browser;
const report = { live, checks: [], errors: [] };
try {
  browser = await chromium.launchPersistentContext(join(temporary, 'profile'), {
    executablePath, headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--no-sandbox'],
    viewport: { width: 440, height: 980 },
  });
  const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).hostname;
  const page = await browser.newPage();
  await page.goto(fixtureUrl);
  const tabId = await worker.evaluate(async (url) => (await chrome.tabs.query({})).find((tab) => tab.url === url)?.id, fixtureUrl);
  await worker.evaluate(() => chrome.storage.session.set({ settings: { apiKey: 'test-key-not-real', model: 'deepseek/deepseek-v4.1-flash-1017' } }));
  const panel = await browser.newPage();
  panel.on('pageerror', (err) => report.errors.push(err.message));
  const payloads = [];
  await panel.route('https://openrouter.ai/api/v1/chat/completions', async (route) => {
    if (isTitleRequest(route.request().postDataJSON())) { titleRequests.push(route.request().postDataJSON()); await route.fulfill({ status: 200, contentType: 'text/event-stream', body: titleBody('"Evidence-first product decisions."') }); return; }
    payloads.push(route.request().postDataJSON());
    const content = '## Overview\n\nEvidence helps teams make better decisions. [2]\n\n## Key takeaways\n\n- Inspect the source before acting. [4]\n- This unknown citation must not become a source button. [999]\n\n## Implications\n\nStart with a small experiment. [4]';
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n` });
  });
  await panel.goto(`chrome-extension://${extensionId}/index.html?tabId=${tabId}`);
  await panel.getByRole('heading', { name: 'Context-first product development' }).waitFor();
  assert.equal(payloads.length, 0);
  await panel.screenshot({ path: join(artifacts, 'welcome.png'), fullPage: true, animations: 'disabled' });
  report.checks.push('Packaged MV3 extension captures visible article and detects comments without contacting AI');
  await panel.getByRole('button', { name: 'Give me the big picture', exact: false }).click();
  await panel.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
  assert.equal(payloads.length, 1);
  const first = JSON.stringify(payloads[0]);
  assert(first.includes('SHAREABLE_ARTICLE'));
  assert(!/PRIVATE_COMMENT|HIDDEN_SECRET|DRAFT_SECRET|PRIVATE_NAVIGATION/.test(first));
  assert.equal(await panel.locator('.citation').count(), 3);
  report.checks.push('Real request builder excludes comments, hidden content, drafts, and navigation; invalid citations cannot be clicked');
  await panel.getByTitle('Show source 2', { exact: true }).click();
  await panel.getByRole('dialog').getByText('SHAREABLE_ARTICLE', { exact: false }).waitFor();
  assert((await page.evaluate(() => document.getAnimations().length)) > 0);
  await panel.getByRole('button', { name: 'Close source', exact: true }).click();
  report.checks.push('Citations reveal source text and highlight the original paragraph');
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('What should we do first?');
  await panel.getByRole('button', { name: 'Send message', exact: true }).click();
  await panel.locator('.message.assistant').nth(1).getByRole('heading', { name: 'Overview', exact: true }).waitFor();
  assert(payloads[1].messages.some((m) => m.role === 'assistant' && m.content.includes('Evidence helps')));
  report.checks.push('Follow-up questions retain grounded conversation history');
  const historyRecord = () => worker.evaluate(async () => { const { history = [] } = await chrome.storage.local.get('history'); const key = `conversation:${history[0]?.id}`; return { history, record: (await chrome.storage.local.get(key))[key] }; });
  const saved = await until(async () => { const value = await historyRecord(); return value.record?.messages.length === 4 && value.history[0].title === 'Evidence-first product decisions' && value; }, 'Conversation was not saved and named');
  assert.equal(saved.history.length, 1);
  assert(saved.history[0].size > JSON.stringify(saved.record).length, 'History records their stored size for the 9 MiB budget');
  assert.equal(saved.history[0].title, 'Evidence-first product decisions');
  assert.equal(saved.history[0].domain, '127.0.0.1');
  assert.equal(titleRequests.length, 1, 'Only a new conversation is named');
  assert(!JSON.stringify(titleRequests[0]).includes('SHAREABLE_ARTICLE'), 'Naming must not send page passages');
  await panel.reload();
  await panel.getByRole('heading', { name: 'Context-first product development' }).waitFor();
  assert.equal(await panel.locator('.message').count(), 0);
  await panel.getByRole('button', { name: 'Conversation history', exact: true }).click();
  await panel.screenshot({ path: join(artifacts, 'history.png'), fullPage: true, animations: 'disabled' });
  await panel.getByRole('button', { name: 'Evidence-first product decisions', exact: true }).click();
  await panel.locator('.message.assistant').nth(1).getByRole('heading', { name: 'Overview', exact: true }).waitFor();
  assert.equal(await panel.locator('.citation').count(), 6, 'Saved citations still open their passages');
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('Continue from history');
  await panel.getByRole('button', { name: 'Send message', exact: true }).click();
  await panel.locator('.message.assistant').nth(2).getByRole('heading', { name: 'Overview', exact: true }).waitFor();
  const resumed = JSON.stringify(payloads.at(-1));
  assert(resumed.includes('What should we do first?') && resumed.includes('SHAREABLE_ARTICLE') && !resumed.includes('PRIVATE_COMMENT'));
  const continued = await until(async () => { const value = await historyRecord(); return value.record?.messages.length === 6 && value; }, 'Continued conversation was not saved');
  assert.equal(continued.history.length, 1);
  assert.equal(continued.record.messages.length, 6);
  assert.equal(continued.record.title, 'Evidence-first product decisions');
  assert.equal(titleRequests.length, 1);
  await panel.getByRole('button', { name: 'New conversation', exact: true }).click();
  await panel.getByRole('button', { name: 'Give me the big picture' }).waitFor();
  report.checks.push('Conversations are saved with an AI-generated name, survive closing the panel, and continue from the history menu');
  await panel.getByRole('button', { name: /Manage/ }).click();
  await panel.getByRole('checkbox', { name: /Article · 2/ }).uncheck();
  await panel.getByRole('checkbox', { name: /Comments & discussion/ }).check();
  await panel.getByRole('button', { name: /Manage/ }).click();
  assert.equal(await panel.locator('.context-drawer').count(), 0, 'Manage toggles the context panel');
  assert.equal(await panel.locator('.message').count(), 0);
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('What does the discussion add?');
  await panel.getByRole('button', { name: 'Send message', exact: true }).click();
  await panel.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
  const changed = JSON.stringify(payloads.at(-1));
  assert(changed.includes('PRIVATE_COMMENT'));
  assert(!changed.includes('SHAREABLE_ARTICLE'));
  assert(!changed.includes('Evidence helps teams'));
  report.checks.push('Passage exclusions clear old history and apply to the next request; comments require opt-in');
  await page.evaluate(() => { document.querySelector('nav').textContent = 'An unrelated dynamic navigation widget'; });
  await panel.waitForTimeout(1900);
  assert.equal(await panel.locator('.stale-notice').count(), 0);
  report.checks.push('Unrelated navigation updates do not invalidate the article context');
  await page.evaluate(() => { document.querySelector('article p').textContent = 'Updated article passage.'; });
  await panel.locator('.stale-notice').waitFor();
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('Question while stale');
  assert(await panel.getByRole('button', { name: 'Send message', exact: true }).isEnabled());
  assert.equal(await panel.getByRole('checkbox', { name: 'Include page', exact: true }).isChecked(), false);
  await panel.getByRole('button', { name: 'Send message', exact: true }).click();
  await panel.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
  assert(!JSON.stringify(payloads.at(-1)).includes('UNTRUSTED PAGE CONTEXT'));
  assert(!JSON.stringify(payloads.at(-1)).includes('PRIVATE_COMMENT'));
  assert(!JSON.stringify(payloads.at(-1)).includes(fixtureUrl));
  await panel.getByRole('img', { name: 'General answer · no page content used', exact: true }).first().waitFor();
  await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
  await panel.getByRole('button', { name: /Give me the big picture/ }).waitFor();
  report.checks.push('DOM changes clear page history and allow general chat without sending stale page data; refresh restores page context');
  await page.evaluate(() => { document.querySelector('[hidden]').removeAttribute('hidden'); });
  await panel.locator('.stale-notice').waitFor();
  await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
  await panel.getByRole('button', { name: /Give me the big picture/ }).waitFor();
  report.checks.push('Revealing hidden content through attributes also invalidates the captured snapshot');
  // Remove the mock and verify a real provider error is recoverable in the interface.
  await panel.unroute('https://openrouter.ai/api/v1/chat/completions');
  await panel.route('https://openrouter.ai/api/v1/chat/completions', (route) => route.fulfill({ status: 402, contentType: 'application/json', body: '{}' }));
  await panel.getByRole('button', { name: /Give me the big picture/ }).click();
  await panel.getByRole('alert').getByText(/needs credits/).waitFor();
  assert.equal(await panel.locator('.message').count(), 0);
  assert((await panel.getByRole('textbox', { name: 'Ask about this page' }).inputValue()).includes('executive summary'));
  report.checks.push('Provider errors restore the unsent question and keep failed output out of history');
  await panel.unroute('https://openrouter.ai/api/v1/chat/completions');

  assert.deepEqual(manifest.options_ui, { page: 'options.html', open_in_tab: true });
  const migrated = await worker.evaluate(() => chrome.storage.local.get('settings'));
  assert.equal(migrated.settings.provider, 'openrouter');
  assert.equal(migrated.settings.connections.openrouter.apiKey, 'test-key-not-real');
  assert.equal(await worker.evaluate(async () => (await chrome.storage.session.get('settings')).settings), undefined);
  const [{ result: storageBlocked }] = await worker.evaluate((id) => chrome.scripting.executeScript({ target: { tabId: id }, func: async () => {
    try { await chrome.storage.local.get('settings'); return false; } catch { return true; }
  } }), tabId);
  assert(storageBlocked, 'Webpage content scripts must not be able to read provider keys');
  report.checks.push('Existing OpenRouter settings migrate to trusted local storage; content scripts cannot read keys');

  const optionsOpened = browser.waitForEvent('page');
  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  const options = await optionsOpened;
  options.on('pageerror', (err) => report.errors.push(err.message));
  await options.waitForURL(`chrome-extension://${extensionId}/options.html`);
  await options.getByLabel('AI provider').waitFor();
  assert.equal(await options.getByLabel('AI provider').inputValue(), 'openrouter');
  for (const [provider, baseUrl] of [
    ['openai', 'https://api.openai.com/v1'], ['deepseek', 'https://api.deepseek.com'],
    ['neuralwatt', 'https://api.neuralwatt.com/v1'], ['clinepass', 'https://api.cline.bot/api/v1'],
    ['commandcode', 'https://api.commandcode.ai/provider/v1'], ['kilo', 'https://ai-gateway.kilo.ai/api/v1'],
    ['ollama', 'http://localhost:11434/v1'], ['lmstudio', 'http://localhost:1234/v1'], ['custom', ''],
  ]) {
    await options.getByLabel('AI provider').selectOption(provider);
    assert.equal(await options.getByLabel('API base URL').inputValue(), baseUrl);
    assert.equal(await options.getByLabel('API key', { exact: false }).inputValue(), '');
  }
  report.checks.push('Chrome opens the real options page from the panel; all requested provider presets have separate credentials');

  await options.getByLabel('AI provider').selectOption('openai');
  await options.getByLabel('API key', { exact: true }).fill('official-test-key-not-real');
  await options.getByRole('button', { name: 'Save settings', exact: true }).click();
  await options.getByRole('status').getByText('Settings saved on this device.').waitFor();
  await panel.getByTitle(/When you ask, (selected content is|your messages are) sent to OpenAI/).waitFor();
  await worker.evaluate(() => chrome.storage.session.clear());
  await options.reload();
  assert.equal(await options.getByLabel('AI provider').inputValue(), 'openai');
  assert.equal(await options.getByLabel('API key', { exact: true }).inputValue(), 'official-test-key-not-real');
  await options.getByRole('button', { name: 'Show', exact: true }).click();
  assert.equal(await options.getByLabel('API key', { exact: true }).getAttribute('type'), 'text');
  await options.getByRole('button', { name: 'Hide', exact: true }).click();
  await options.getByLabel('AI provider').selectOption('openrouter');
  assert.equal(await options.getByLabel('API key', { exact: true }).inputValue(), 'test-key-not-real');
  await options.getByLabel('AI provider').selectOption('openai');
  report.checks.push('Provider keys persist across reloads and session clearing, switching restores the right key, and open panels update immediately');

  let officialRequest;
  await panel.route('https://api.openai.com/v1/chat/completions', async (route) => {
    if (isTitleRequest(route.request().postDataJSON())) { await route.fulfill({ status: 200, contentType: 'text/event-stream', body: titleBody('Official chat') }); return; }
    officialRequest = { body: route.request().postDataJSON(), authorization: route.request().headers().authorization };
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: {"choices":[{"delta":{"content":"Official provider answer. [2]"}}]}\n\ndata: [DONE]\n\n' });
  });
  await panel.reload();
  await panel.getByRole('button', { name: /Give me the big picture/ }).click();
  await panel.getByText('Official provider answer.', { exact: false }).waitFor();
  assert.equal(officialRequest.authorization, 'Bearer official-test-key-not-real');
  assert.equal(officialRequest.body.model, 'gpt-4.1-mini');
  assert.equal(officialRequest.body.max_tokens, undefined);
  await options.getByRole('button', { name: 'Remove API key & clear chat', exact: true }).click();
  await options.getByRole('status').getByText('API key removed. Chat cleared.').waitFor();
  await panel.getByRole('button', { name: /Connect an AI provider/ }).waitFor();
  assert.equal(await panel.locator('.message').count(), 0);
  assert.equal((await worker.evaluate(() => chrome.storage.local.get('settings'))).settings.connections.openai.apiKey, '');
  report.checks.push('Official OpenAI requests use the selected key and model; removing a key clears the open chat');

  await options.getByLabel('AI provider').selectOption('ollama');
  await options.getByLabel('API base URL').fill(new URL('/v1', fixtureUrl).href);
  await options.getByRole('button', { name: 'Load models', exact: true }).click();
  await options.getByRole('combobox', { name: 'Available models' }).waitFor();
  assert.equal(await options.getByLabel('Model ID', { exact: true }).inputValue(), 'installed-local-model');
  assert.equal(localRequests.length, 0, 'Loading models must not send page content');
  assert.equal(localModelRequests, 1);
  await options.getByRole('button', { name: 'Save settings', exact: true }).click();
  await options.getByRole('status').getByText('Settings saved on this device.').waitFor();
  await options.screenshot({ path: join(artifacts, 'options.png'), fullPage: true, animations: 'disabled' });
  await panel.getByTitle(/When you ask, (selected content is|your messages are) sent to Ollama/).waitFor();
  await panel.reload();
  await panel.getByRole('button', { name: /Give me the big picture/ }).click();
  await panel.getByText('A local answer from your selected server.', { exact: false }).waitFor();
  assert.equal(localRequests.length, 1);
  assert.equal(localRequests[0].authorization, undefined);
  assert.equal(localRequests[0].body.model, 'installed-local-model');
  assert(!JSON.stringify(localRequests[0]).includes('PRIVATE_COMMENT'));
  report.checks.push('A real local HTTP server supplies models and streams chat without an API key; CSP and host permissions allow local requests');

  await panel.getByRole('checkbox', { name: 'Include page', exact: true }).uncheck();
  assert.equal(await panel.locator('.message').count(), 0);
  const generalStart = localRequests.length;
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('Explain a TypeScript union');
  await panel.getByRole('textbox', { name: 'Ask about this page' }).press('Enter');
  await panel.getByRole('img', { name: 'General answer · no page content used', exact: true }).first().waitFor();
  const generalPayload = JSON.stringify(localRequests[generalStart]);
  assert(!generalPayload.includes('UNTRUSTED PAGE CONTEXT'));
  assert(!generalPayload.includes(fixtureUrl));
  assert(!generalPayload.includes('PRIVATE_COMMENT'));
  assert.equal(await panel.locator('.citation').count(), 0);
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('Give an example');
  await panel.getByRole('button', { name: 'Send message', exact: true }).click();
  await panel.locator('.answer-meta').nth(1).waitFor();
  assert(localRequests.at(-1).body.messages.some((message) => message.content === 'Explain a TypeScript union'));
  report.checks.push('General chat and follow-ups work with Enter and Send, without page metadata, passages, or citation buttons');

  await panel.getByRole('checkbox', { name: 'Include page', exact: true }).check();
  await panel.getByRole('button', { name: /Manage/ }).click();
  await panel.getByRole('checkbox', { name: /Main article/ }).uncheck();
  await panel.getByRole('button', { name: /Manage/ }).click();
  for (const title of ['Give me the big picture', 'Unpack the arguments', 'Read between the lines', 'Make it make sense']) {
    await panel.getByRole('button', { name: title, exact: false }).click();
    await panel.getByRole('img', { name: 'General answer · no page content used', exact: true }).first().waitFor();
    assert(!JSON.stringify(localRequests.at(-1)).includes('UNTRUSTED PAGE CONTEXT'));
    await panel.getByRole('button', { name: 'New conversation', exact: true }).click();
  }
  report.checks.push('All four predefined questions remain clickable when no passages are selected');
  await panel.getByRole('button', { name: 'Answer audience: General audience', exact: true }).click();
  await panel.reload();
  await panel.getByRole('button', { name: 'Answer audience: Journalistic', exact: true }).waitFor();
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('Style check');
  await panel.getByRole('textbox', { name: 'Ask about this page' }).press('Enter');
  await panel.locator('.answer-meta').first().waitFor();
  assert(localRequests.at(-1).body.messages[0].content.includes('Journalistic'), 'The remembered answer style is sent');
  await panel.getByRole('button', { name: 'New conversation', exact: true }).click();
  report.checks.push('The answer style is remembered after the panel reopens');

  await panel.getByRole('button', { name: /Manage/ }).click();
  await panel.getByRole('checkbox', { name: /Main article/ }).check();
  await panel.getByRole('button', { name: /Manage/ }).click();

  await options.getByLabel('API base URL').fill(new URL('/slow/v1', fixtureUrl).href);
  await options.getByRole('button', { name: 'Save settings', exact: true }).click();
  await options.getByRole('status').getByText('Settings saved on this device.').waitFor();
  assert.equal(await panel.locator('.message').count(), 0);
  const stopStart = localRequests.length;
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('Stop this answer without resending');
  await panel.getByRole('textbox', { name: 'Ask about this page' }).press('Enter');
  await panel.getByText('Partial answer before settings change.', { exact: true }).waitFor();
  await panel.getByRole('button', { name: 'Stop answer', exact: true }).click();
  await panel.getByRole('alert').getByText(/Answer stopped/).waitFor();
  assert.equal(await panel.getByRole('textbox', { name: 'Ask about this page' }).inputValue(), 'Stop this answer without resending');
  assert.equal(await panel.locator('.message').count(), 0);
  assert.equal(localRequests.length, stopStart + 1, 'Stop must not implicitly submit the restored question');
  report.checks.push('Stop cancels a real streamed response, restores the question, and does not resubmit it');
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('A question while settings will change');
  await panel.getByRole('button', { name: 'Send message', exact: true }).click();
  await panel.getByText('Partial answer before settings change.', { exact: true }).waitFor();
  await options.getByLabel('AI provider').selectOption('openrouter');
  await options.getByRole('button', { name: 'Save settings', exact: true }).click();
  await options.getByRole('status').getByText('Settings saved on this device.').waitFor();
  await panel.getByRole('button', { name: 'Stop answer', exact: true }).waitFor({ state: 'hidden' });
  await panel.getByTitle(/When you ask, (selected content is|your messages are) sent to OpenRouter/).waitFor();
  assert.equal(await panel.locator('.message').count(), 0, 'Changing settings during streaming must not restore old provider history');
  report.checks.push('Changing providers during a streamed answer cancels the request and clears the previous provider history');
  await options.setViewportSize({ width: 320, height: 740 });
  assert(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await options.close();

  const unsupported = await browser.newPage();
  await unsupported.goto('chrome://version/');
  const unsupportedId = await worker.evaluate(async () => (await chrome.tabs.query({})).find((tab) => tab.url === 'chrome://version/')?.id);
  const freePanel = await browser.newPage();
  let unsupportedRequest;
  await freePanel.route('https://openrouter.ai/api/v1/chat/completions', async (route) => {
    if (isTitleRequest(route.request().postDataJSON())) { await route.fulfill({ status: 200, contentType: 'text/event-stream', body: titleBody('TypeScript unions') }); return; }
    unsupportedRequest = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: {"choices":[{"delta":{"content":"General chat on an unsupported page."}}]}\n\ndata: [DONE]\n\n' });
  });
  await freePanel.goto(`chrome-extension://${extensionId}/index.html?tabId=${unsupportedId}`);
  await freePanel.getByRole('alert').getByText(/Open a regular webpage/).waitFor();
  await freePanel.getByRole('textbox', { name: 'Ask about this page' }).fill('Explain a TypeScript union');
  await freePanel.getByRole('textbox', { name: 'Ask about this page' }).press('Enter');
  await freePanel.getByText('General chat on an unsupported page.', { exact: true }).waitFor();
  assert(!JSON.stringify(unsupportedRequest).includes('UNTRUSTED PAGE CONTEXT'));
  assert(!JSON.stringify(unsupportedRequest).includes('chrome://version'));
  await freePanel.close();
  await unsupported.close();
  report.checks.push('Cold start on an unsupported Chrome page still permits general chat without any captured page');

  if (live) {
    const credentialText = await readFile(join(homedir(), '.linhvu'), 'utf8');
    const apiKey = process.env.OPENROUTER_API_KEY || credentialText.match(/^\s*(?:export\s+)?OPENROUTER_API_KEY\s*=\s*["']?([^\s"']+)/m)?.[1];
    assert(apiKey, 'OPENROUTER_API_KEY is required for --live');
    await worker.evaluate((key) => chrome.storage.local.set({ settings: { provider: 'openrouter', connections: { openrouter: { apiKey: key, model: 'deepseek/deepseek-v4.1-flash-1017', baseUrl: 'https://openrouter.ai/api/v1' } } } }), apiKey);
    await page.goto('https://blog.cloudflare.com/code-mode/', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.locator('h1').waitFor();
    await panel.reload();
    await panel.getByRole('heading', { name: /Code Mode/i }).waitFor();
    while (await panel.getByRole('button', { name: 'Answer audience: Journalistic', exact: true }).count() === 0) await panel.getByRole('button', { name: /^Answer audience:/ }).click();
    const startedAt = Date.now();
    await panel.getByRole('button', { name: /Give me the big picture/ }).click();
    await panel.locator('.answer-meta').waitFor({ timeout: 125_000 });
    await panel.getByRole('button', { name: 'Stop answer', exact: true }).waitFor({ state: 'hidden', timeout: 125_000 });
    assert.equal(await panel.getByRole('alert').count(), 0);
    assert((await panel.locator('.answer-content').innerText()).length > 150);
    const citations = await panel.locator('.citation').count();
    assert(citations > 0, 'Live answer should contain valid page citations');
    await panel.screenshot({ path: join(artifacts, 'live-summary.png'), fullPage: true, animations: 'disabled' });
    report.liveResult = { model: 'deepseek/deepseek-v4.1-flash-1017', url: page.url(), latencyMs: Date.now() - startedAt, citations, selectedContext: await panel.getByRole('button', { name: /Manage/ }).getAttribute('aria-label') };
    report.checks.push('Live Cloudflare executive summary succeeds with the requested DeepSeek model and valid source citations');
    await worker.evaluate(() => chrome.storage.local.clear());
  }
  await panel.setViewportSize({ width: 320, height: 740 });
  assert(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await panel.screenshot({ path: join(artifacts, 'narrow.png'), fullPage: true });
  report.checks.push('Panel remains usable at Chrome side-panel widths without horizontal overflow');
  assert.deepEqual(report.errors, []);
  await writeFile(join(artifacts, live ? 'live-report.json' : 'e2e-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  // Never log request headers, storage, credentials, or browser state.
  console.error('Extension test failed:', error.message);
  if (browser) {
    const panels = browser.pages().filter((p) => p.url().startsWith('chrome-extension://'));
    await panels[0]?.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
  await rm(temporary, { recursive: true, force: true });
}
