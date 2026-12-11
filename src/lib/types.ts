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
export type ProviderId = 'openai' | 'openrouter' | 'deepseek' | 'neuralwatt' | 'clinepass' | 'commandcode' | 'kilo' | 'ollama' | 'lmstudio' | 'custom';
export type Connection = { apiKey: string; model: string; baseUrl: string };
export type Settings = Connection & { provider: ProviderId };
export type Configuration = { provider: ProviderId; connections: Partial<Record<ProviderId, Connection>> };
