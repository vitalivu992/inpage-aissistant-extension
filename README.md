# InPage AIssistant

A browser side-panel assistant for the page you are reading. Ask questions about an article, a rendered Jira issue, or a Confluence page and its loaded discussion; answers cite the passages they use, and clicking a citation highlights it on the page. You can also chat without sending any page content.

- **Bring your own AI**: OpenAI, OpenRouter, DeepSeek, Ollama, LM Studio, and other OpenAI-compatible servers.
- **You choose what is sent**: include or exclude the page, comments, and individual passages.
- **No backend**: requests go straight from your browser to your provider. Keys and history stay on your device.
- **Chrome, Edge, and Firefox** (Chrome/Edge 116+, Firefox 142+).

## Quick start

Requires Node.js 22.12+.

```sh
npm install
npm run build
```

1. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the `dist` folder.
2. Pin **InPage AIssistant** and click its icon on any article.
3. Click the **Settings** icon, choose a provider, paste its API key (not needed for local servers), and save.
4. Click **Give me the big picture**, or type a question.

For Firefox, run `npm run zip` and load `artifacts/firefox/manifest.json` from `about:debugging`.

## Documentation

| Guide | What it covers |
| --- | --- |
| [Using the panel](docs/usage.md) | Composer controls, citations, history, themes, and what the extension can read |
| [AI providers](docs/providers.md) | Supported providers, endpoints, model discovery, and local servers |
| [Architecture](docs/architecture.md) | Source layout, data flow, storage, and browser differences |
| [Development](docs/development.md) | Scripts, preview mode, unit and browser tests |
| [Releasing](docs/releasing.md) | CI workflows, packages, versioning, and publishing secrets |
| [Privacy policy](PRIVACY.md) | What data is handled and where it goes |

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
