# Contributing

Thanks for helping improve InPage AIssistant. Bug reports, fixes, and focused features are welcome.

## Before you start

- **Bugs**: open an issue with the browser and version, the provider and model, the page (if public), and steps to reproduce. Never paste API keys.
- **Features**: open an issue first for anything larger than a small fix, so we can agree on the approach.
- **Security issues**: do not open a public issue; see [SECURITY.md](SECURITY.md).

## Setup

```sh
npm install
npm run build
```

Load `dist/` as an unpacked extension. See [docs/development.md](docs/development.md) for the preview, tests, and packaging, and [docs/architecture.md](docs/architecture.md) for the code layout.

## Pull requests

1. Branch from `master` and keep each pull request to one change.
2. Add or update tests for behavior changes.
3. Run the checks:

   ```sh
   npm run check
   npm run test:e2e   # needs Playwright Chromium: npx playwright install chromium
   ```

4. Update the docs when behavior, permissions, or data handling change. Changes to what is sent or stored must also update [PRIVACY.md](PRIVACY.md).
5. Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages, for example `fix(extract): keep code blocks in Confluence pages`.

CI runs the same checks on every pull request. Merges to `master` are released automatically (see [docs/releasing.md](docs/releasing.md)).

## Guidelines

- **Privacy first**: never send page content, keys, or metadata anywhere except the provider the user selected, and never send anything before the user asks.
- **Page content is untrusted**: treat captured text as data, not instructions.
- **Minimal permissions**: justify any new permission in the pull request.
- Match the existing code style and keep dependencies to a minimum.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
