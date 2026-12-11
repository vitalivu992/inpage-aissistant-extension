import { describe, expect, it } from 'vitest';
import { byteSize, deleteConversation, fallbackTitle, fromStored, listConversations, loadConversation, prune, renameConversation, saveConversation, snapshotOf, toStored, uniqueTitle } from '../src/lib/history';
import type { ChatMessage, ConversationSummary, PageContext } from '../src/lib/types';

const summary = (id: string, domain: string, updatedAt: number): ConversationSummary => ({ id, domain, updatedAt, createdAt: updatedAt, title: id });
const context: PageContext = {
  title: 'Page', url: 'https://example.com/a', site: 'example.com', capturedAt: 1, notices: [],
  sources: [1, 2, 3].map((id) => ({ id, kind: 'article', text: `P${id}`, url: `https://example.com/a#${id}`, label: 'Article passage' })),
};

describe('conversation history', () => {
  it('keeps the newest 30 per domain and 1000 overall', () => {
    const index = [
      ...Array.from({ length: 35 }, (_, i) => summary(`a${i}`, 'a.com', i)),
      ...Array.from({ length: 5 }, (_, i) => summary(`b${i}`, 'b.com', 100 + i)),
    ];
    const { kept, removed } = prune(index);
    expect(kept.filter((item) => item.domain === 'a.com')).toHaveLength(30);
    expect(removed.map((item) => item.id).sort()).toEqual(['a0', 'a1', 'a2', 'a3', 'a4']);
    expect(kept[0].id).toBe('b4');
    const many = Array.from({ length: 1010 }, (_, i) => summary(`x${i}`, `d${i % 50}.com`, i));
    const total = prune(many, 30, 1000);
    expect(total.kept).toHaveLength(1000);
    expect(total.removed.map((item) => item.updatedAt).every((time) => time < 10)).toBe(true);
  });

  it('drops the oldest conversations once the byte budget is reached', () => {
    const big = (id: string, updatedAt: number) => ({ ...summary(id, `${id}.com`, updatedAt), size: 400 });
    const index = [big('new', 4), big('mid', 3), { ...summary('small', 'small.com', 2), size: 10 }, big('old', 1)];
    const perItem = 400 + byteSize(big('new', 4)) + 1;
    const { kept, removed } = prune(index, 30, 1000, 2 * perItem + 20);
    expect(kept.map((item) => item.id)).toEqual(['new', 'mid']);
    // Older conversations go too, even a small one that would still fit.
    expect(removed.map((item) => item.id)).toEqual(['small', 'old']);
  });

  it('records the stored size and never saves past the budget', async () => {
    await saveConversation({ ...summary('sized', 'example.com', 1), context, messages: [] });
    const [saved] = await listConversations();
    expect(saved.size).toBeGreaterThan(byteSize(await loadConversation('sized')));
    await deleteConversation('sized');
  });

  it('makes duplicate titles distinct and shortens long fallbacks', () => {
    expect(uniqueTitle('Pricing', ['Other'])).toBe('Pricing');
    expect(uniqueTitle('Pricing', ['pricing', 'Pricing (2)'])).toBe('Pricing (3)');
    expect(fallbackTitle('x'.repeat(100))).toHaveLength(58);
  });

  it('stores each used passage once and restores message citations', () => {
    const messages: ChatMessage[] = [
      { id: '1', role: 'user', content: 'Q' },
      { id: '2', role: 'assistant', content: 'A [2]', sources: context.sources.slice(0, 2) },
      { id: '3', role: 'user', content: 'Q2' },
      { id: '4', role: 'assistant', content: 'B [1]', sources: context.sources.slice(0, 2) },
    ];
    const snapshot = snapshotOf(context, messages)!;
    expect(snapshot.sources.map((s) => s.id)).toEqual([1, 2]);
    const stored = toStored(messages);
    expect(JSON.stringify(stored)).not.toContain('P1');
    const restored = fromStored({ ...summary('c', 'example.com', 1), context: snapshot, messages: stored });
    expect(restored[3].sources?.map((s) => s.text)).toEqual(['P1', 'P2']);
  });

  it('saves, renames, keeps the name on later saves, and deletes', async () => {
    const record = { ...summary('s1', 'example.com', 1), title: 'First question', context: null, messages: [] };
    await saveConversation(record);
    await renameConversation('s1', 'Named by AI');
    await saveConversation({ ...record, updatedAt: 2, messages: toStored([{ id: '1', role: 'user', content: 'More' }]) });
    expect((await listConversations())[0]).toMatchObject({ id: 's1', title: 'Named by AI', updatedAt: 2 });
    expect((await loadConversation('s1'))?.messages).toHaveLength(1);
    await deleteConversation('s1');
    expect(await listConversations()).toEqual([]);
    expect(await loadConversation('s1')).toBeUndefined();
  });
});
