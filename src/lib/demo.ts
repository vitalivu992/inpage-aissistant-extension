import type { PageContext } from './types';

// Original sample text for the browser preview. Real extension pages always use captured DOM content.
export const demoContext: PageContext = {
  title: 'Your next great idea starts with a little context.',
  site: 'inpage.preview',
  url: 'https://inpage.preview/welcome',
  capturedAt: Date.now(),
  notices: ['Preview mode uses sample content. Install the extension to read the page you are viewing.', 'No comments in this sample.'],
  sources: [
    { id: 1, kind: 'article', label: 'Article passage', text: 'InPage AIssistant helps you understand the page you are reading. Ask a question, explore the key arguments, or turn a long article into an executive summary.', url: 'https://inpage.preview/welcome#overview' },
    { id: 2, kind: 'article', label: 'Article passage', text: 'You choose the context. Include the main article, add available discussion, and exclude individual passages before anything is sent to your chosen AI model.', url: 'https://inpage.preview/welcome#privacy' },
    { id: 3, kind: 'article', label: 'Article passage', text: 'Answers reference numbered passages so you can return to the source. Follow-up questions keep the same context, and you can refresh when the page changes.', url: 'https://inpage.preview/welcome#sources' },
  ],
};
