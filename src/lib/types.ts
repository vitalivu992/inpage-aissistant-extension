export type Audience = 'Everyone' | 'Executives' | 'Engineers';
export type Source = { id: number; kind: 'article' | 'comment'; text: string; url: string; label: string };
export type PageContext = {
  title: string;
  url: string;
  site: string;
  capturedAt: number;
  sources: Source[];
  notices: string[];
};
export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; sources?: Source[] };
export type Settings = { apiKey: string; model: string };
export const DEFAULT_MODEL = 'deepseek/deepseek-v4.1-flash-1017';
export const API_URL = 'https://openrouter.ai/api/v1/chat/completions';
