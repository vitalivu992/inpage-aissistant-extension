# Architecture

InPage AIssistant is a Manifest V3 extension built with React, TypeScript, and Vite. It has no backend: the panel calls the user's AI provider directly.

## Source layout

| Path | Purpose |
| --- | --- |
| `src/App.tsx` | Side-panel interface: context controls, chat lifecycle, history, and citations |
| `src/SettingsForm.tsx`, `src/options.tsx`, `options.html` | Shared provider form and the options page |
| `src/ThemeToggle.tsx`, `src/lib/theme.ts`, `src/styles.css` | Theme preference, toggle, and design tokens (light/dark) |
| `src/lib/settings.ts` | Provider presets, per-provider connections, storage, migration, and host access requests |
| `src/lib/extract.ts` | Article and comment extraction, coverage limits, and passage highlighting |
| `src/lib/ai.ts` | Context selection, grounding instructions, provider requests, and SSE streaming |
| `src/lib/history.ts` | Conversation history storage and limits |
| `src/lib/blocked.ts` | Sites where the panel is disabled (AI provider websites) |
| `src/lib/demo.ts` | Sample content for the browser preview |
| `src/content.ts` | On-demand page capture and DOM change notifications (isolated world) |
| `src/background.ts` | Side-panel action (Chrome, Edge), sidebar toggle (Firefox), and storage access level |
| `public/manifest.json` | Manifest: permissions and entry points |
| `scripts/package.mjs` | Chromium and Firefox ZIPs, including the generated Firefox manifest |
| `scripts/e2e.mjs` | Packaged-extension browser tests and optional live test |
| `scripts/version.mjs`, `scripts/publish.mjs` | CI version stamping and store submissions |
| `tests/` | Unit tests: extraction, privacy boundaries, follow-up context, streaming, history, and release scripts |

## Data flow

1. Opening or refreshing the panel injects `content.js` into the active tab. It extracts readable passages and reports DOM changes. Nothing is injected otherwise, and there are no persistent content scripts.
2. Asking a question sends the answer style and the conversation to the selected provider. With the page included, the request also carries the selected passages, page title and URL, and coverage notes. General chat sends no page content or metadata.
3. After the first answer of a new conversation, one more request asks the same provider for a short name. It contains the first question, the start of the answer, the page title (only when the page was included), and existing names on that site, but no passages.
4. **Load models** sends only a model-list request with the provider's key, if any. **Full page** may download OpenRouter's public model list once, without a key, model name, or page data, when the provider does not report a context window.

There is no background crawling, analytics, or automatic AI request.

## Storage

Everything is in `storage.local`: not synced and not encrypted.

- **API keys and settings**: kept until removed. Keys are never bundled, synced, included in prompts, or given to content scripts. **Remove API key & clear chat** deletes the selected provider's key.
- **History**: messages, page title and URL, and only the passages each conversation used. Kept under 9 MB (the browser limit is 10 MB) by removing the oldest conversations first.

In Chrome and Edge, `storage.setAccessLevel` restricts storage to trusted extension pages. Firefox lacks that API; there, the only content script is the extension's own on-demand reader, which never reads storage.

## Permissions

The extension requests access to all http and https sites at install, so the panel can read whichever tab is active without a per-site click and can reach any configured API host, including local servers. It reads a page only when the panel captures or refreshes it.

## Browser differences

`npm run zip` produces two packages from one build:

- **Chromium** (Chrome, Edge): opens the panel with `chrome.sidePanel`; the background is a service worker.
- **Firefox**: a generated manifest uses `sidebar_action` toggled by the toolbar icon, an event-page background, and `browser_specific_settings.gecko` with the add-on ID `inpage-aissistant@lvsoftwares`, Firefox 142+, and the data collection disclosure (`websiteContent`, `browsingActivity`).
