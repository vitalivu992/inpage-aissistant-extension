# Development

Requires Node.js 22.12+.

```sh
npm install
npm run build        # Type check and build the extension into dist/
```

Load `dist/` as an unpacked extension (see the [README](../README.md#quick-start)) and click **Reload** on `chrome://extensions` after each build.

## Scripts

```sh
npm run dev          # Browser preview with sample content; cannot read other tabs
npm test             # Unit tests (Vitest) and release-script tests
npm run check        # Unit tests, type check, and production build
npm run test:e2e     # Packaged Chromium extension with a mocked AI provider
npm run test:live    # Same, plus one real OpenRouter request
npm run zip          # Versioned Chromium and Firefox ZIPs in artifacts/packages/
npm run lint:firefox # web-ext lint on artifacts/firefox/ (run after zip)
```

## Browser preview

`npm run dev` serves the panel as a normal web page, labeled as a preview, with original sample content. Entering a key makes a real AI request; in preview, the key stays in memory only. Vite development code cannot run as a Manifest V3 extension, so use the production build to test page capture.

## Browser tests

Browser tests need Playwright Chromium: run `npx playwright install chromium`, or set `CHROMIUM_PATH` to a Chromium build that supports unpacked extensions. The runner also finds a browser already in Playwright's Linux cache.

The runner copies the built extension into a temporary profile and loads the distributable manifest unchanged. Tests cover the options page, provider switching, legacy-key migration, trusted storage, key removal, and a real local HTTP server for model discovery and streamed chat. Hosted providers are mocked. Profiles are deleted on exit; screenshots and reports go to the ignored `artifacts/` folder.

### Live test

```sh
OPENROUTER_API_KEY=... npm run test:live
```

Sends one public article to an OpenRouter model and incurs normal API usage. The key is read from the environment and never printed or written to disk.

Firefox is checked with `web-ext lint`; browser tests run in Chromium only.

See [CONTRIBUTING.md](../CONTRIBUTING.md) before opening a pull request.
