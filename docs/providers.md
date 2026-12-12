# AI providers

Open the options page from the panel's **Settings** icon, by right-clicking the toolbar icon and choosing **Options**, or from the extension's details page. After updating an unpacked install, click **Reload** on `chrome://extensions` so new options and permissions register.

## Supported providers

| Provider | API base URL | Setup |
| --- | --- | --- |
| OpenAI (default) | `https://api.openai.com/v1` | Paste an OpenAI API key. Default: `gpt-4.1-mini`. ChatGPT subscriptions do not include API credits. |
| OpenRouter | `https://openrouter.ai/api/v1` | Paste an OpenRouter key. Default: `deepseek/deepseek-v4.1-flash-1017`. |
| DeepSeek | `https://api.deepseek.com` | Paste a DeepSeek key. Default: `deepseek-flash`. |
| Neuralwatt | `https://api.neuralwatt.com/v1` | Paste a Neuralwatt key. Default: `glm-5.3`. |
| ClinePass (Cline) | `https://api.cline.bot/api/v1` | Paste a Cline key with an active pass. Default: `cline-pass/deepseek-v4.1-flash`. |
| Command Code | `https://api.commandcode.ai/provider/v1` | Paste a key with Provider API access or credits. Default: `deepseek/deepseek-v4-flash`. |
| Kilo Gateway (Kilo Code) | `https://ai-gateway.kilo.ai/api/v1` | Paste a Kilo Gateway key. Default: `anthropic/claude-sonnet-4.5`. |
| Ollama | `http://localhost:11434/v1` | Start Ollama and install a model. Click **Load models**, select one, and save. No key needed. |
| LM Studio | `http://localhost:1234/v1` | Start the server in the Developer tab, load a model, and save. A key is optional unless authentication is enabled. |
| Custom (OpenAI-compatible) | Your server's base URL | Enter a base URL and model ID; add a key only if the server requires one. |

Each provider keeps its own key and model. Switching providers restores its saved values; click **Save settings** to make it active. Settings changes apply to open panels and start a new conversation (saved conversations stay in history). Requests go only to the selected provider; there is no fallback.

## Model discovery

**Load models** sends `GET /models` without page content. Model IDs stay editable if discovery is unsupported or a model is missing.

- Cline's catalog can list pay-as-you-go models billed to Cline credits; use a `cline-pass/` model for ClinePass.
- Command Code models without a Chat Completions endpoint are filtered out. Claude models on Command Code need its Anthropic API and cannot be used here.

## Local and custom servers

Include the API path, usually `/v1`, without `/models` or `/chat/completions`. Use HTTPS for remote servers.

The install-time site access covers API hosts. If you restrict the extension's site access, the browser asks again for the API host when you save or load models; denying it blocks requests. Host permissions apply to every port on a host. If a local request fails, check that the server is running, the address and model ID are correct, and the browser has granted host and local-network access.

A local server keeps inference local only if its own configuration does.

## References

[DeepSeek](https://api-docs.deepseek.com/), [Neuralwatt](https://docs.neuralwatt.com/quickstart), [Command Code](https://commandcode.ai/docs/provider), [Kilo Gateway](https://kilo.ai/docs/gateway), [Ollama](https://docs.ollama.com/api/openai-compatibility), [LM Studio](https://lmstudio.ai/docs/developer/openai-compat). Models and subscription access change; check your account's catalog.
