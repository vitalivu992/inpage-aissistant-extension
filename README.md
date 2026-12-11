# InPage AIssistant

A Chrome side-panel assistant for the page you are reading. Ask questions about an article, a rendered Jira issue, or a Confluence page and its loaded discussion. Page-based answers include clickable passage citations. You can also ask general questions without page content or a text selection.

## Run it in Chrome

Requires Chrome 116+ and Node.js 22.12+.

```sh
npm install
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this project's **dist** folder.
3. Pin **InPage AIssistant** to your Chrome toolbar.
4. Open a page, for example <https://blog.cloudflare.com/code-mode/>, and click the extension icon.
5. Click the **Settings** icon (it opens the options page), choose your AI provider, paste its API key, and click **Save settings**. OpenAI is selected by default; hosted providers include a default endpoint and model.
6. Click a suggested question, such as **Give me the big picture**, or type your own question.

The panel keeps text to a minimum: hover an icon for its tooltip. The header shows the page title, with history (⋮) on the left and refresh, new conversation (**+**), theme, and settings on the right. Suggested questions appear as chat bubbles above the composer; click one to send it.

The composer toolbar has three controls:

- **Include page** (page icon): on by default when readable content is available; highlighting text is never required. Turn it off for general chat.
- **Manage** (layers icon with the passage count): opens or closes the context panel on the right. Use it to exclude individual passages or opt into comments.
- **Answer style**: click to cycle **Technical** → **Specialist** → **General** (default) → **Journalistic**. The choice is remembered on this device.

Click a citation to see its captured text and highlight the passage on the original page. Follow-up questions retain the current page context and conversation.

### Conversation history

Each answered conversation is saved on this device and named by your AI provider, so names stay distinct (a duplicate name gets a number). Click **⋮** to open the history menu, choose **This site** or **All**, and click a conversation to continue it. A continued conversation keeps the passages it used, even if the page has changed since. **+** starts a new conversation on the current page. History keeps the newest 30 conversations for each site, at most 1,000 in total, and under 9 MB of storage; older ones are removed automatically. Hover a conversation to delete it.

When content changes or you switch tabs, the panel marks the context stale, clears the page conversation, and continues in general chat without sending stale page content or metadata. Refresh to include the page again. Refreshing captures a new snapshot, resets passage exclusions, and starts a new conversation. Review the selected passages after refreshing. If page capture fails or no passages are included, you can still ask general questions.

## Configure your AI provider

Right-click the extension icon and choose **Options**, or go to `chrome://extensions` → **InPage AIssistant** → **Details** → **Extension options**. The **Settings** icon in the side panel opens the same page. After updating an unpacked installation, click **Reload** in `chrome://extensions` to register the new options page and permissions.

| Provider | API base URL | Setup |
| --- | --- | --- |
| OpenAI (official) | `https://api.openai.com/v1` | Paste an OpenAI API key. Default: `gpt-4.1-mini`. ChatGPT subscriptions do not include API credits. |
| OpenRouter | `https://openrouter.ai/api/v1` | Paste an OpenRouter key. Default: `deepseek/deepseek-v4.1-flash-1017`. |
| DeepSeek | `https://api.deepseek.com` | Paste a DeepSeek key. Default: `deepseek-flash`. |
| Neuralwatt | `https://api.neuralwatt.com/v1` | Paste a Neuralwatt key. Default: `glm-5.3`. |
| ClinePass (Cline) | `https://api.cline.bot/api/v1` | Paste a Cline key with an active pass. Default: `cline-pass/deepseek-v4.1-flash`. |
| Command Code | `https://api.commandcode.ai/provider/v1` | Paste a key with Provider API access or credits. Default: `deepseek/deepseek-v4-flash`. |
| Kilo Gateway (Kilo Code) | `https://ai-gateway.kilo.ai/api/v1` | Paste a Kilo Gateway key. Default: `anthropic/claude-sonnet-4.5`. |
| Ollama | `http://localhost:11434/v1` | Start Ollama and install a model. Click **Load models**, select a model, then save. No key required locally. |
| LM Studio | `http://localhost:1234/v1` | Start the server in the Developer tab. Load/select a model and save. A key is optional unless authentication is enabled. |
| Custom (OpenAI-compatible) | Your server's base URL | Enter a base URL and model ID; add a key only if the server requires one. |

Each provider keeps its own key and model. Switching providers restores its saved values; click **Save settings** to make it active. Settings changes apply to open panels and start a new conversation (saved conversations stay in history). Requests go only to the selected provider; there is no automatic provider fallback.

**Load models** makes a `GET /models` request without sending page content or starting a chat. Model IDs remain editable if discovery is unsupported or a model is missing. Cline's catalog can list pay-as-you-go models that use Cline credits rather than your pass; use a `cline-pass/` model for ClinePass. Command Code models that declare no Chat Completions endpoint are filtered from discovery. Claude models on Command Code require its Anthropic API and cannot use this extension's Chat Completions transport.

Local and custom URLs are editable. Include the server's API path, usually `/v1`, without `/models` or `/chat/completions`. Use HTTPS for a remote server. The install-time site access covers API hosts. If you restrict the extension's site access in `chrome://extensions`, Chrome asks again for the selected API host when saving or loading models; denied access blocks requests. Chrome host permissions apply to all ports on that host. If a local request fails, check that the server is running, its address and model ID are correct, and Chrome has granted host/local-network access.

Provider API references: [DeepSeek](https://api-docs.deepseek.com/), [Neuralwatt](https://docs.neuralwatt.com/quickstart), [Command Code](https://commandcode.ai/docs/provider), [Kilo Gateway](https://kilo.ai/docs/gateway), [Ollama](https://docs.ollama.com/api/openai-compatibility), and [LM Studio](https://lmstudio.ai/docs/developer/openai-compat). Available models and subscription access can change; use your account's model catalog to confirm access.

## Appearance

The panel and options page follow your system light or dark setting by default. Click the theme button (monitor, sun, or moon icon) in the panel header or on the options page to cycle **System** → **Light** → **Dark**. The choice is saved on this device and applies to all extension pages. Colors, type (Inter, Inter Tight, JetBrains Mono), and code blocks follow the Cloudflare blog theme; the tokens are in `src/styles.css`.

## Privacy and data flow

- Page capture and source highlighting happen locally. There is no background crawling, analytics, or automatic AI request.
- Only asking a question sends the answer style and current conversation to your selected API server. After the first answer of a new conversation, one more request asks the same server for a short name; it contains the first question, the start of the answer, the page title (only when the page was included), and existing names on that site, but no page passages. When page content is included, the request also contains the selected passages, page title and URL, and coverage notes. General chat omits page content and metadata. The shield icon's tooltip in the composer names the provider and base URL before you send. Loading models sends only a model-list request and the selected provider's key, if provided. Ticking **Full page** asks the selected server for its model list; if it does not report the model's context window, the panel downloads OpenRouter's public model list once, without a key, model name, or page data.
- Comments are excluded by default. Hidden content, navigation, forms, and editable drafts are omitted. Review extracted passages before sending sensitive content.
- Changing page inclusion, article/comment selection, or passage exclusions clears the conversation so previous answers cannot reintroduce excluded context into a follow-up request.
- API keys are stored in `chrome.storage.local`, restricted to trusted extension contexts. They persist across browser restarts until removed. Storage is not encrypted. Keys are never bundled, synced, included in prompts, or given to content scripts. **Remove API key & clear chat** removes the selected provider's key and clears chats in open panels. Existing OpenRouter session settings migrate on first load after updating, if still present.
- Conversation history is stored in `chrome.storage.local` (trusted extension contexts only, not encrypted, not synced): messages, the page title and URL, and only the passages each conversation used. History stays under 9 MB, within Chrome's 10 MB extension storage limit, by removing the oldest conversations first. Delete a conversation from the history menu. The selected provider and any upstream model provider have their own retention policies. Choosing a local server sends requests to that server; its configuration determines whether inference stays local.
- The extension requests access to all http and https sites at installation, so the panel can read whichever tab is active without an extra toolbar click. It reads a page only when the panel captures or refreshes it, and has no persistent content scripts. The same grant covers API hosts, including local servers.

## Coverage and limits

The first version reads the rendered current page. It does not query Jira/Confluence APIs or search an Atlassian workspace. Jira and Confluence selectors are covered with local fixtures; authenticated tenant layouts have not been verified live.

It captures visible DOM content, including content below the fold. Collapsed, unloaded, virtualized, cross-frame, image-only, and inaccessible shadow-root content may be unavailable. Open a collapsed discussion or load more comments, then refresh. No comments found means no readable comments were detected, not that a page has none. The info icon in the context panel lists coverage limitations in its tooltip.

Long pages are trimmed to a default size. When a page is trimmed, the context button shows the share of the page included (for example `· 32%`). Tick **Full page** in the context panel to include the whole page for that page. If the page needs more than 80% of the model's context window, only 80% is used and the panel warns that the page is too large for the model. The context window comes from the provider's model list when it reports one. Otherwise, including for local servers such as Ollama, it comes from OpenRouter's public model list, matched by model name (128K tokens if no model matches). Text is estimated at 4 characters per token. This version has no retrieval backend or automatic multi-page fetching. Chrome internal pages, the Web Store, local files, and PDF viewers are unsupported.

Citations refer to the supplied snapshot and link to text fragments. Clicking a citation highlights matching text if it is still in the source tab. Models can still make mistakes; a citation makes the evidence inspectable and is not a factual guarantee. Source text is treated as untrusted data, with no tool execution or page write access.

## Development and checks

```sh
npm run dev         # Browser preview, sample context; no access to other tabs
npm run check       # Unit tests, type checking, production build
npm run test:e2e    # Packaged Chromium extension; deterministic mocked AI
npm run test:live   # Same tests plus the real Cloudflare page and OpenRouter model
npm run zip         # Build versioned ZIPs: Chromium (Chrome, Edge) and Firefox
npm run lint:firefox # Validate the Firefox package with web-ext lint (run after zip)
```

The browser preview is labeled and uses original sample content. It can make a real AI request if you enter a key; in preview, the key stays in memory only. Vite development code cannot run as a Manifest V3 extension; load the production build for page capture.

Browser tests require Playwright Chromium. Install it with `npx playwright install chromium`, or set `CHROMIUM_PATH` to a Chromium executable with unpacked-extension support. The runner can also use a browser already installed in Playwright's default Linux cache.

The live test reads `OPENROUTER_API_KEY` from the environment or `~/.linhvu` without printing it. It sends the public Cloudflare article to the requested model and incurs normal API usage. No key is copied into this project. Test profiles are temporary and removed when the runner exits. Screenshots and reports are written to the ignored `artifacts/` folder.

The test runner copies the built extension into a temporary folder and loads the distributable manifest unchanged; its all-sites host grant covers the local fixture and the mocked API origins. Browser tests cover the options page, provider switching, legacy-key migration, trusted storage, key removal, and a real local HTTP server for model discovery and streamed chat. Hosted requests are mocked unless `--live` is used; individual hosted accounts and coding subscriptions have not been tested live.

## Build and publish workflows

The workflows are in `.github/workflows`, following the release model used by llm-grammarly:

| Event | Version | Result |
| --- | --- | --- |
| Pull request into `master` or `main` | Current source version | Unit tests, production build, Chromium browser tests, ZIP validation, and Firefox `web-ext lint`. No tag or publishing. |
| Push to `master` or `main` | Next patch from the highest stable `vX.Y.Z` tag | Test, package, upload the ZIP artifacts, tag the tested commit, and submit to Chrome, Edge, and Firefox. |
| Actions → **release** → **Run workflow** on `master` or `main` | Next minor, patch reset to zero | The same release and store submissions. Manual runs on other branches are skipped. |

Without an existing version tag, the current `package.json` version is the starting point: `0.1.0` becomes `0.1.1` for a branch push or `0.2.0` for a manual release. CI stamps `package.json`, `package-lock.json`, and `public/manifest.json` in its working copy. The tag records the release version; no version-bump commit is created. Version components must be between 0 and 65535.

`npm run zip` produces two packages in `artifacts/packages/`, each with `manifest.json` at the archive root:

- `inpage-aissistant-<version>-chromium.zip` for Chrome and Edge, which open the panel with `chrome.sidePanel`.
- `inpage-aissistant-<version>-firefox.zip` (unpacked copy in `artifacts/firefox/`) for Firefox Add-ons. It holds the same build with a generated Firefox manifest: the panel is a `sidebar_action` that the toolbar icon toggles, the background runs as an event page instead of a service worker, and `browser_specific_settings.gecko` sets the add-on ID `inpage-aissistant@lvsoftwares` (permanent once on AMO), Firefox 142 or later, and the data collection disclosure (`websiteContent`, `browsingActivity`).

Firefox has no `storage.setAccessLevel`, so there the stored API keys and history are not restricted to trusted extension contexts. The extension's own on-demand content script is the only one it injects, and it does not read storage. Browser tests run in Chromium only; the Firefox package is checked with `web-ext lint`.

Chrome, Edge, and Firefox publish in independent jobs after the build and tag jobs succeed. If a store submission fails, add or correct its secrets and **re-run that failed job**. It rebuilds the exact selected version from the original commit instead of downloading a previous attempt's artifact. Store review and approval happen after submission; a successful job does not mean the update is already available to users. Check the store dashboard before retrying a submission that timed out. AMO rejects a version number it already has, so if the Firefox job failed after the upload, check the AMO developer hub first.

The Firefox job signs with `web-ext sign --channel listed` and does not wait for approval. Because the panel is bundled and minified, the job also uploads a source archive: the tracked files at the release commit, with the stamped version. AMO reviewers rebuild it with Node 22: `npm ci && npm run zip`, then compare `artifacts/firefox/` with the submitted package.

### Gitea setup

Enable Actions for the repository and register a runner with the `ubuntu-latest` label. The runner must support Node 22 and Playwright's Chromium system dependencies. Ensure its container/host can download GitHub actions, npm packages, and Playwright, and reach the store APIs.

Keep these workflows in `.github/workflows` and do not add a `.gitea/workflows` directory. Gitea's default `WORKFLOW_DIRS` selects the first existing directory from `.gitea/workflows,.github/workflows`; a custom server configuration must also include `.github/workflows`. See the [Gitea Actions configuration](https://docs.gitea.com/administration/config-cheat-sheet/#actions-actions).

The release workflow selects `actions/upload-artifact@v3` on Gitea and `@v4` on GitHub.com. It uses the compatible `github` context throughout. `actions/checkout@v4` and `actions/setup-node@v4` resolve from GitHub with Gitea's default `DEFAULT_ACTIONS_URL=github`; if your server uses `self`, mirror these actions and `actions/upload-artifact@v3` there. See the [Gitea Actions FAQ](https://docs.gitea.com/usage/actions/faq/).

Allow the tag job's repository token to write contents and create release tags. The workflow requests `contents: write` only for that job; repository or organization restrictions must allow it. Protect the main branch and use `pr / check` as a required status check if releases must require review.

### Store setup and repository secrets

Create the initial extension listing and upload the first ZIP manually in Chrome and Edge before enabling automated updates. Firefox can create its listing from CI: the first `web-ext sign` uses `scripts/amo-metadata.json` (category, summary, and license `all-rights-reserved`); complete the AMO listing and privacy policy afterwards. Complete the store listing, screenshots, and privacy disclosures. The APIs update existing listings: [Chrome Web Store prerequisites](https://developer.chrome.com/docs/webstore/using-api#prerequisites) and [Edge Add-ons setup](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/using-addons-api).

Configure these **Actions secrets** in the Gitea or GitHub repository:

| Store | Secret | Value |
| --- | --- | --- |
| Chrome | `CWS_SERVICE_ACCOUNT_KEY` | Full Google Cloud service-account JSON key. Enable the Chrome Web Store API and link its email to the publisher account using the [service-account setup guide](https://developer.chrome.com/docs/webstore/service-accounts). |
| Chrome | `CWS_PUBLISHER_ID` | Publisher ID from the Chrome Web Store developer dashboard. |
| Chrome | `CWS_EXTENSION_ID` | The existing InPage AIssistant extension's item ID. |
| Edge | `EDGE_CLIENT_ID` | Client ID from Partner Center → Microsoft Edge → Publish API. |
| Edge | `EDGE_API_KEY` | API key from the same page; renew it before expiry. |
| Edge | `EDGE_PRODUCT_ID` | The existing InPage AIssistant product's ID from Partner Center. |
| Firefox | `AMO_JWT_ISSUER` | JWT issuer from [addons.mozilla.org/developers/addon/api/key](https://addons.mozilla.org/developers/addon/api/key/). |
| Firefox | `AMO_JWT_SECRET` | JWT secret from the same page. |

These names match llm-grammarly, so publisher credentials can use shared organization secrets. Listing IDs must identify this extension. Every release attempts all three stores; a missing store secret fails that store's job with the missing names. Publishing credentials are available only to the submission step and are never included in the build or ZIP. CI uses mocked AI requests and does not require an OpenRouter key.

## Structure

- `src/App.tsx`: side-panel interface, context controls, chat lifecycle, settings, and citations.
- `src/SettingsForm.tsx`, `src/options.tsx`, `options.html`: shared provider form and Chrome options page.
- `src/styles.css`, `src/lib/theme.ts`, `src/ThemeMenu.tsx`: design tokens (light/dark), theme preference, and theme dropdown.
- `src/lib/settings.ts`: provider presets, per-provider connections, local storage, migration, and optional host access.
- `src/lib/extract.ts`: article/comment extraction, coverage limits, and passage highlighting.
- `src/lib/ai.ts`: selected-context filtering, grounding instructions, provider requests, and SSE streaming.
- `src/content.ts`: on-demand capture and DOM change notifications in an isolated content script.
- `src/background.ts`: side-panel action (Chrome, Edge), sidebar toggle (Firefox), and storage access setup.
- `public/manifest.json`: Manifest V3 permissions and entry points.
- `tests/`: extraction, privacy boundary, follow-up context, and streaming tests.
- `scripts/e2e.mjs`: packaged-extension browser and optional live integration tests.
- `scripts/version.mjs`, `scripts/package.mjs`, `scripts/publish.mjs`: CI version stamping, Chromium and Firefox ZIP packaging, and Chrome and Edge submissions. `scripts/amo-metadata.json`: listing metadata for the first Firefox Add-ons submission.
- `.github/workflows/`: Gitea-compatible pull-request checks and automatic releases.
