# InPage AIssistant privacy policy

_Last updated: 12 December 2026_

InPage AIssistant ("the extension") is a browser extension that answers your questions about the web page you are viewing, using an AI provider you choose. This policy explains what data the extension handles and where it goes.

## Summary

- The developer runs no server and receives none of your data.
- Page content is sent only when you ask a question, and only to the AI provider you selected.
- API keys, settings, and conversation history stay in your browser's local extension storage.
- There are no analytics, advertising, tracking, or sale of data.

## Data the extension handles

| Data | When | Where it goes |
| --- | --- | --- |
| Text of the current page (selected passages), its title and URL | Only when you send a question with the page included | The AI provider you selected |
| Your questions and the current conversation | When you send a question | The AI provider you selected |
| A short naming request (first question, start of the answer, page title, existing names on that site; no page passages) | Once, after the first answer of a new conversation | The AI provider you selected |
| API key for your provider | When the extension calls that provider | Only that provider, in the request's authorization header |
| Settings, API keys, answer style, theme | When you save them | Your browser's local extension storage |
| Conversation history: messages, page title and URL, and the passages used | After each answer | Your browser's local extension storage |

When you tick **Full page** and the provider does not report the model's context window, the extension downloads OpenRouter's public model list once. That request carries no API key, model name, or page data.

## What the extension does not do

- It does not read pages in the background. It captures the page you are viewing only when you open or refresh the panel.
- It does not capture hidden content, navigation, form fields, or text you are typing in editable areas. Comments are excluded unless you include them.
- It does not read AI provider websites.
- It does not send data to the developer or to any party other than the provider you selected.
- It does not sync keys or history to your browser account, and it does not use cookies to send requests.

## Third-party AI providers

Your question and the selected page content are processed by the AI provider you choose (for example OpenAI, OpenRouter, DeepSeek, Neuralwatt, Cline, Command Code, Kilo Gateway, or your own server). Each provider handles that data under its own privacy policy and retention terms. If you choose a local server such as Ollama or LM Studio, requests go to that server and its configuration determines where processing happens.

## Storage and deletion

Data stays in your browser's local extension storage until you remove it:

- **Remove API key & clear chat** on the options page deletes the selected provider's key.
- Delete individual conversations from the history menu. Older conversations are removed automatically when history exceeds 30 per site, 1,000 in total, or 9 MB.
- Uninstalling the extension deletes all of its stored data.

Local storage is not encrypted. In Chrome and Edge, it is restricted to the extension's own pages. Firefox does not support that restriction, but the extension's only content script never reads storage.

## Permissions

- **Access to http and https sites**: read the page you open the panel on, highlight cited passages, and send requests to the provider address you configure, including local servers.
- **Scripting**: run the on-demand page reader in the current tab when you open or refresh the panel.
- **Storage**: keep your settings, keys, and history on your device.
- **Side panel** (Chrome and Edge): show the assistant beside the page.

## Children

The extension is not directed at children under 13 and does not knowingly collect their data.

## Changes

Updates to this policy are published at this address with a new "Last updated" date.

## Contact

Questions about this policy: open an issue at <https://github.com/vitalivu992/inpage-aissistant-extension/issues>. To report a security problem privately, see [SECURITY.md](SECURITY.md).
