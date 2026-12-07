import { describe, expect, it } from 'vitest';
import type { MayaMessage } from '../../data/sync/channels/maya/defs';
import { activityOf, chatMessages, threadOf } from './voices';

const message = (over: Partial<MayaMessage>): MayaMessage => ({
  messageId: 'm',
  chatId: 'c',
  thread: null,
  voice: 'maya',
  content: 'hello',
  model: null,
  confidence: null,
  createdAt: 1,
  ...over,
});

describe('voices', () => {
  it('splits a chat into its main line and a reply’s thread', () => {
    const all = [message({ messageId: 'a' }), message({ messageId: 'b', thread: 'a' })];
    expect(threadOf(all, null).map((m) => m.messageId)).toEqual(['a']);
    expect(threadOf(all, 'a').map((m) => m.messageId)).toEqual(['b']);
  });

  it('maps voices onto the transcript’s roles, with the confidence', () => {
    const [user, reply] = chatMessages([message({ voice: 'user' }), message({ confidence: 82, model: 'x/y' })]);
    expect(user.role).toBe('user');
    expect(reply).toEqual({ role: 'assistant', content: 'hello', model: 'x/y', confidence: 82 });
  });

  it('names the other voices inside a thread only', () => {
    const [inThread, streaming, main] = chatMessages([
      message({ voice: 'contrarian', thread: 'a' }),
      message({ voice: 'third', thread: 'a', content: '' }),
      message({ voice: 'maya', thread: 'a' }),
    ]);
    expect(inThread.content).toBe('**The other side**\n\nhello');
    expect(streaming.content).toBe('');
    expect(main.content).toBe('hello');
  });

  it('shows activity only while a thread streams', () => {
    expect(activityOf(undefined)).toBeNull();
    expect(activityOf(5)).toEqual({ kind: 'generating', label: 'Thinking', startedAt: 5 });
  });
});
