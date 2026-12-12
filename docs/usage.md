# Using the panel

Open a page and click the toolbar icon. In Chrome and Edge the assistant opens in the side panel; in Firefox the icon toggles a sidebar. Before the first question, click the **Settings** icon and configure a provider (see [AI providers](providers.md)).

## Layout

The panel keeps text to a minimum: hover an icon for its tooltip. The header shows the page title, with history (⋮) on the left and refresh, new conversation (**+**), theme, and settings on the right. Suggested questions appear as chat bubbles above the composer; click one to send it.

The composer toolbar has three controls:

- **Include page** (page icon): on by default when readable content is available; highlighting text is never required. Turn it off for general chat.
- **Manage** (layers icon with the passage count): opens or closes the context panel. Use it to exclude individual passages, opt into comments, or include the full page.
- **Answer style**: click to cycle **Technical** → **Specialist** → **General** (default) → **Journalistic**. The choice is remembered on this device.

The shield icon's tooltip names the provider and base URL that will receive your question.

## Citations

Click a citation to see its captured text and highlight the passage on the original page. Follow-up questions keep the current page context and conversation.

Citations refer to the captured snapshot and link to text fragments. Highlighting works while the text is still in the source tab. Models can still make mistakes: a citation makes the evidence inspectable, not guaranteed. Page text is treated as untrusted data; the model has no tools and no write access to the page.

## Conversation history

Each answered conversation is saved on this device and named by your AI provider (a duplicate name gets a number). Click **⋮**, choose **This site** or **All**, and click a conversation to continue it. A continued conversation keeps the passages it used, even if the page has changed. Hover a conversation to delete it.

History keeps the newest 30 conversations per site, at most 1,000 in total, and under 9 MB; older ones are removed automatically.

## When the page changes

When content changes or you switch tabs, the panel marks the context stale, clears the page conversation, and continues in general chat without sending stale page content. Click refresh to capture a new snapshot; this resets passage exclusions and starts a new conversation. If capture fails or no passages are included, you can still ask general questions.

Changing page inclusion, comment selection, or passage exclusions also clears the conversation, so earlier answers cannot reintroduce excluded context.

## Appearance

The panel and options page follow the system light or dark setting. Click the theme button (monitor, sun, or moon) to cycle **System** → **Light** → **Dark**. The choice applies to all extension pages on this device.

## What it can read

The extension reads the rendered current page. It does not call Jira or Confluence APIs or search a workspace. Jira and Confluence layouts are covered by local fixtures; authenticated tenant layouts have not been verified live.

- Visible DOM content is captured, including content below the fold. Collapsed, unloaded, virtualized, cross-frame, image-only, and closed shadow-root content may be missing. Expand or load it, then refresh.
- Hidden content, navigation, forms, and editable drafts are skipped. Comments are excluded unless you include them. "No comments found" means none were detected, not that the page has none.
- Browser internal pages, extension stores, local files, and PDF viewers are unsupported. The panel is disabled on AI provider websites. General chat still works.

### Long pages

Long pages are trimmed to a default size; the context button then shows the share included (for example `· 32%`). Tick **Full page** in the context panel to include the whole page. If the page needs more than 80% of the model's context window, only 80% is used and the panel warns you.

The context window comes from the provider's model list when it reports one. Otherwise, including for local servers, it comes from OpenRouter's public model list matched by model name (128K tokens if nothing matches). Text is estimated at 4 characters per token. There is no retrieval backend or multi-page fetching.
