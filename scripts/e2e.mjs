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
const server = createServer((_req, res) => {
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
// Test-only grants replace the toolbar gesture, which browser automation cannot click.
// The distributable manifest retains activeTab and does not include these grants.
const manifest = JSON.parse(await readFile(join(extension, 'manifest.json'), 'utf8'));
manifest.host_permissions.push('http://127.0.0.1/*');
if (live) manifest.host_permissions.push('https://blog.cloudflare.com/*');
await writeFile(join(extension, 'manifest.json'), JSON.stringify(manifest));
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
  await panel.getByRole('button', { name: /Manage/ }).click();
  await panel.getByRole('checkbox', { name: /Article · 2/ }).uncheck();
  await panel.getByRole('checkbox', { name: /Comments & discussion/ }).check();
  await panel.getByRole('button', { name: /Use .* selected passages/ }).click();
  assert.equal(await panel.locator('.message').count(), 0);
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('What does the discussion add?');
  await panel.getByRole('button', { name: 'Send message', exact: true }).click();
  await panel.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
  const changed = JSON.stringify(payloads[2]);
  assert(changed.includes('PRIVATE_COMMENT'));
  assert(!changed.includes('SHAREABLE_ARTICLE'));
  assert(!changed.includes('Evidence helps teams'));
  report.checks.push('Passage exclusions clear old history and apply to the next request; comments require opt-in');
  await page.evaluate(() => { document.querySelector('nav').textContent = 'An unrelated dynamic navigation widget'; });
  await panel.waitForTimeout(1900);
  assert.equal(await panel.getByText('Page changed. Refresh to use the latest context.').count(), 0);
  report.checks.push('Unrelated navigation updates do not invalidate the article context');
  await page.evaluate(() => { document.querySelector('article p').textContent = 'Updated article passage.'; });
  await panel.getByText('Page changed. Refresh to use the latest context.').waitFor();
  await panel.getByRole('textbox', { name: 'Ask about this page' }).fill('Question while stale');
  assert(await panel.getByRole('button', { name: 'Send message', exact: true }).isDisabled());
  await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
  await panel.getByRole('button', { name: /Give me the big picture/ }).waitFor();
  report.checks.push('DOM changes mark context stale, block sending, and can be refreshed');
  await page.evaluate(() => { document.querySelector('[hidden]').removeAttribute('hidden'); });
  await panel.getByText('Page changed. Refresh to use the latest context.').waitFor();
  await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
  await panel.getByRole('button', { name: /Give me the big picture/ }).waitFor();
  report.checks.push('Revealing hidden content through attributes also invalidates the captured snapshot');
  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  await panel.screenshot({ path: join(artifacts, 'settings.png'), fullPage: true, animations: 'disabled' });
  await panel.getByRole('button', { name: 'Close settings', exact: true }).click();
  // Remove the mock and verify a real provider error is recoverable in the interface.
  await panel.unroute('https://openrouter.ai/api/v1/chat/completions');
  await panel.route('https://openrouter.ai/api/v1/chat/completions', (route) => route.fulfill({ status: 402, contentType: 'application/json', body: '{}' }));
  await panel.getByRole('button', { name: /Give me the big picture/ }).click();
  await panel.getByRole('alert').getByText(/needs credits/).waitFor();
  assert.equal(await panel.locator('.message').count(), 0);
  assert((await panel.getByRole('textbox', { name: 'Ask about this page' }).inputValue()).includes('executive summary'));
  report.checks.push('Provider errors restore the unsent question and keep failed output out of history');
  await panel.unroute('https://openrouter.ai/api/v1/chat/completions');

  if (live) {
    const credentialText = await readFile(join(homedir(), '.linhvu'), 'utf8');
    const apiKey = process.env.OPENROUTER_API_KEY || credentialText.match(/^\s*(?:export\s+)?OPENROUTER_API_KEY\s*=\s*["']?([^\s"']+)/m)?.[1];
    assert(apiKey, 'OPENROUTER_API_KEY is required for --live');
    await worker.evaluate((key) => chrome.storage.session.set({ settings: { apiKey: key, model: 'deepseek/deepseek-v4.1-flash-1017' } }), apiKey);
    await page.goto('https://blog.cloudflare.com/code-mode/', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.locator('h1').waitFor();
    await panel.reload();
    await panel.getByRole('heading', { name: /Code Mode/i }).waitFor();
    await panel.getByRole('combobox', { name: 'Answer audience' }).selectOption('Executives');
    const startedAt = Date.now();
    await panel.getByRole('button', { name: /Give me the big picture/ }).click();
    await panel.locator('.answer-meta').waitFor({ timeout: 125_000 });
    await panel.getByRole('button', { name: 'Stop answer', exact: true }).waitFor({ state: 'hidden', timeout: 125_000 });
    assert.equal(await panel.getByRole('alert').count(), 0);
    assert((await panel.locator('.answer-content').innerText()).length > 150);
    const citations = await panel.locator('.citation').count();
    assert(citations > 0, 'Live answer should contain valid page citations');
    await panel.screenshot({ path: join(artifacts, 'live-summary.png'), fullPage: true, animations: 'disabled' });
    report.liveResult = { model: 'deepseek/deepseek-v4.1-flash-1017', url: page.url(), latencyMs: Date.now() - startedAt, citations, selectedContext: await panel.locator('.context-summary').innerText() };
    report.checks.push('Live Cloudflare executive summary succeeds with the requested DeepSeek model and valid source citations');
    await worker.evaluate(() => chrome.storage.session.clear());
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
