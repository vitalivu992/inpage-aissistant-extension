export type Audience = 'Technical' | 'Specialist' | 'General audience' | 'Journalistic';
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
export type StoredMessage = { id: string; role: 'user' | 'assistant'; content: string; sourceIds?: number[] };
// size: bytes the stored record takes in chrome.storage.local (key + JSON), set on save.
export type ConversationSummary = { id: string; title: string; domain: string; createdAt: number; updatedAt: number; size?: number };
// Context keeps only the passages the conversation used, so history stays small.
export type Conversation = ConversationSummary & { context: PageContext | null; messages: StoredMessage[] };
