import type { ChatMessage, Conversation, ConversationSummary, PageContext, StoredMessage } from './types';
import { isExtension } from './settings';

export const PER_DOMAIN_LIMIT = 30;
export const TOTAL_LIMIT = 1000;
// chrome.storage.local allows 10 MiB in total; history stays under 9 MiB so settings always fit.
export const BYTE_LIMIT = 9 * 1024 * 1024;
const INDEX_KEY = 'history';
const recordKey = (id: string) => `conversation:${id}`;

// In the browser preview, history stays in memory.
const preview = new Map<string, unknown>();

async function read<T>(key: string): Promise<T | undefined> {
  if (!isExtension()) return preview.get(key) as T | undefined;
  return (await chrome.storage.local.get(key))[key] as T | undefined;
}
async function write(items: Record<string, unknown>) {
  if (!isExtension()) { for (const [key, value] of Object.entries(items)) preview.set(key, value); return; }
  await chrome.storage.local.set(items);
}
async function remove(keys: string[]) {
  if (!keys.length) return;
  if (!isExtension()) { keys.forEach((key) => preview.delete(key)); return; }
  await chrome.storage.local.remove(keys);
}

// Saves run one at a time so a title update cannot overwrite a newer message save.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

export function domainOf(url?: string) {
  try { return url && /^https?:/.test(url) ? new URL(url).hostname : ''; } catch { return ''; }
}

const encoder = new TextEncoder();
export const byteSize = (value: unknown) => encoder.encode(JSON.stringify(value)).length;

/**
 * Keeps the newest conversations: at most `perDomain` for each domain, `total` overall, and `maxBytes`
 * for the records plus the index. Once the byte budget is reached, every older conversation is dropped.
 */
export function prune(index: ConversationSummary[], perDomain = PER_DOMAIN_LIMIT, total = TOTAL_LIMIT, maxBytes = BYTE_LIMIT) {
  const sorted = [...index].sort((a, b) => b.updatedAt - a.updatedAt);
  const counts = new Map<string, number>();
  const kept: ConversationSummary[] = [];
  const removed: ConversationSummary[] = [];
  let bytes = INDEX_KEY.length + 2;
  for (const item of sorted) {
    const count = counts.get(item.domain) || 0;
    const cost = (item.size || 0) + byteSize(item) + 1;
    if (bytes + cost > maxBytes) bytes = Infinity;
    if (count >= perDomain || kept.length >= total || bytes === Infinity) { removed.push(item); continue; }
    counts.set(item.domain, count + 1);
    bytes += cost;
    kept.push(item);
  }
  return { kept, removed };
}

function withSize(summary: ConversationSummary, context: Conversation['context'], messages: Conversation['messages']) {
  const record = { ...summary, size: 0, context, messages };
  // The size field itself is counted with a generous width.
  record.size = byteSize(record) + recordKey(summary.id).length + 12;
  return record;
}

/** Adds " (2)", " (3)", … when another conversation on the domain already uses the title. */
export function uniqueTitle(title: string, taken: string[]) {
  const used = new Set(taken.map((value) => value.toLowerCase()));
  if (!used.has(title.toLowerCase())) return title;
  let n = 2;
  while (used.has(`${title} (${n})`.toLowerCase())) n++;
  return `${title} (${n})`;
}

export function fallbackTitle(question: string) {
  const line = question.trim().replace(/\s+/g, ' ');
  return line.length > 60 ? `${line.slice(0, 57)}…` : line || 'New conversation';
}

export function toStored(messages: ChatMessage[]): StoredMessage[] {
  return messages.map(({ id, role, content, sources }) => role === 'assistant' ? { id, role, content, sourceIds: sources?.map((source) => source.id) || [] } : { id, role, content });
}

/** Snapshot of the page with only the passages the messages used. */
export function snapshotOf(context: PageContext | null, messages: ChatMessage[]): PageContext | null {
  if (!context) return null;
  const used = new Map(messages.flatMap((message) => message.sources || []).map((source) => [source.id, source]));
  return { ...context, sources: [...used.values()].sort((a, b) => a.id - b.id) };
}

export function fromStored(conversation: Conversation): ChatMessage[] {
  const sources = conversation.context?.sources || [];
  return conversation.messages.map(({ id, role, content, sourceIds }) => role === 'assistant'
    ? { id, role, content, sources: (sourceIds || []).map((sid) => sources.find((source) => source.id === sid)).filter((source) => source !== undefined) }
    : { id, role, content });
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const index = await read<ConversationSummary[]>(INDEX_KEY);
  return Array.isArray(index) ? [...index].sort((a, b) => b.updatedAt - a.updatedAt) : [];
}

export async function loadConversation(id: string) {
  return read<Conversation>(recordKey(id));
}

export function saveConversation(conversation: Conversation) {
  return serial(async () => {
    const { context, messages, ...summary } = conversation;
    const all = await listConversations();
    // The title is set when a conversation is created and changed only by renameConversation.
    summary.title = all.find((item) => item.id === conversation.id)?.title ?? summary.title;
    const record = withSize(summary, context, messages);
    const { kept, removed } = prune([{ ...summary, size: record.size }, ...all.filter((item) => item.id !== conversation.id)]);
    // Free space first, so the new record fits within the quota.
    await remove(removed.map((item) => recordKey(item.id)));
    const items: Record<string, unknown> = { [INDEX_KEY]: kept };
    // A single conversation larger than the budget is not saved.
    if (kept.some((item) => item.id === conversation.id)) items[recordKey(conversation.id)] = record;
    await write(items);
    return kept;
  });
}

export function renameConversation(id: string, title: string) {
  return serial(async () => {
    const [index, record] = await Promise.all([listConversations(), loadConversation(id)]);
    if (!record) return index;
    const { context, messages, ...summary } = record;
    const renamed = withSize({ ...summary, title }, context, messages);
    const next = index.map((item) => item.id === id ? { ...item, title, size: renamed.size } : item);
    await write({ [recordKey(id)]: renamed, [INDEX_KEY]: next });
    return next;
  });
}

export function deleteConversation(id: string) {
  return serial(async () => {
    const next = (await listConversations()).filter((item) => item.id !== id);
    await write({ [INDEX_KEY]: next });
    await remove([recordKey(id)]);
    return next;
  });
}
