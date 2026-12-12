# Releasing

Workflows live in `.github/workflows` and run on GitHub Actions or Gitea Actions.

| Event | Version | Result |
| --- | --- | --- |
| Pull request into `master` or `main` | Current source version | Unit tests, build, Chromium browser tests, ZIP validation, and `web-ext lint`. No tag or publishing. |
| Push to `master` or `main` (except pushes that only change `pages/`, `docs/`, or Markdown files) | Next patch after the highest `vX.Y.Z` tag | Test, package, upload ZIP artifacts, tag the tested commit, and submit to Chrome, Edge, and Firefox. |
| **Actions → release → Run workflow** on `master` or `main` | Next minor, patch reset to zero | Same as a push. Manual runs on other branches are skipped. |

## Versioning

Without a version tag, `package.json` is the starting point: `0.1.0` becomes `0.1.1` on push or `0.2.0` on a manual run. CI stamps `package.json`, `package-lock.json`, and `public/manifest.json` in its working copy only; the tag records the version and no bump commit is created. Each version component must be between 0 and 65535.

## Packages

`npm run zip` writes to `artifacts/packages/`, each with `manifest.json` at the archive root:

- `inpage-aissistant-<version>-chromium.zip` for Chrome and Edge.
- `inpage-aissistant-<version>-firefox.zip` for Firefox (unpacked copy in `artifacts/firefox/`).

See [Architecture](architecture.md#browser-differences) for how the two differ.

## Publishing

Chrome, Edge, and Firefox publish in independent jobs after the build and tag jobs succeed. If one fails, fix its secrets and **re-run that job**; it rebuilds the exact version from the original commit. A successful job means the store accepted the submission, not that review is complete. Check the store dashboard before retrying a timed-out submission. AMO rejects a version it already has.

The Firefox job runs `web-ext sign --channel listed` without waiting for approval and uploads a source archive (the tracked files at the release commit, with the stamped version). Reviewers rebuild it with Node 22: `npm ci && npm run zip`, then compare `artifacts/firefox/` with the submitted package.

Chrome and Edge listings must exist before automated updates work: create them and upload the first ZIP by hand ([Chrome Web Store API prerequisites](https://developer.chrome.com/docs/webstore/using-api#prerequisites), [Edge Add-ons API](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/using-addons-api)). The first Firefox submission can create its listing from `scripts/amo-metadata.json`.

### Repository secrets

| Store | Secret | Value |
| --- | --- | --- |
| Chrome | `CWS_SERVICE_ACCOUNT_KEY` | Google Cloud service-account JSON key with the Chrome Web Store API enabled and linked to the publisher ([guide](https://developer.chrome.com/docs/webstore/service-accounts)). |
| Chrome | `CWS_PUBLISHER_ID` | Publisher ID from the developer dashboard. |
| Chrome | `CWS_EXTENSION_ID` | The extension's item ID. |
| Edge | `EDGE_CLIENT_ID` | Client ID from Partner Center → Microsoft Edge → Publish API. |
| Edge | `EDGE_API_KEY` | API key from the same page; renew it before expiry. |
| Edge | `EDGE_PRODUCT_ID` | The product ID from Partner Center. |
| Firefox | `AMO_JWT_ISSUER` | JWT issuer from [addons.mozilla.org/developers/addon/api/key](https://addons.mozilla.org/developers/addon/api/key/). |
| Firefox | `AMO_JWT_SECRET` | JWT secret from the same page. |

A missing secret fails that store's job and names the missing values. Credentials are available only to the submission step and never enter the build. CI mocks AI requests and needs no provider key.

## Gitea Actions

- Enable Actions and register a runner labeled `ubuntu-latest` with Node 22, Playwright's Chromium dependencies, and network access to GitHub actions, npm, Playwright downloads, and the store APIs.
- Keep the workflows in `.github/workflows` and do not add `.gitea/workflows`; Gitea uses the first existing directory in `WORKFLOW_DIRS` ([configuration](https://docs.gitea.com/administration/config-cheat-sheet/#actions-actions)).
- The release workflow uses `actions/upload-artifact@v3` on Gitea and `@v4` on GitHub. If the server sets `DEFAULT_ACTIONS_URL=self`, mirror `actions/checkout@v4`, `actions/setup-node@v4`, and `actions/upload-artifact@v3` ([FAQ](https://docs.gitea.com/usage/actions/faq/)).
- The tag job needs `contents: write`. Protect the main branch and require `pr / check` if releases must be reviewed.

## Website

`pages/` is the static landing page served at <https://inpage-aissistant.supersimplesoftwares.top>. It has no build step: deploy it to Cloudflare Pages with an empty build command and `pages` as the output directory, or run `npx wrangler pages deploy pages`. `pages/_headers` sets the security and cache headers. Replace the `#TODO-…-url` store links in `pages/index.html` once the listings are published.
