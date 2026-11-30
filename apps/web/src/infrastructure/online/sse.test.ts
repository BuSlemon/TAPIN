/* SSE 纯函数单测：模拟流式分片到达与跨 chunk 的半个 JSON。 */

import { describe, expect, it } from 'vitest';
import { extractSseFrames, parseAiChatEvent } from './sse';

function feed(chunks: string[]): string[] {
  let rest = '';
  const frames: string[] = [];
  for (const chunk of chunks) {
    const extracted = extractSseFrames(rest + chunk);
    frames.push(...extracted.frames);
    rest = extracted.rest;
  }
  return frames;
}

describe('SSE 解析', () => {
  it('跨 chunk 的半帧会保留并在下一片拼完整', () => {
    const frames = feed([
      'data: {"type":"meta","requestId":"r1","retrieval":{"count":2}}\n\n',
      'data: {"type":"delta","text":"你',
      '好"}\n\n',
      'data: {"type":"done","requestId":"r1","finishReason":"stop","usage":null}\n\n'
    ]);
    expect(frames).toHaveLength(3);
    expect(parseAiChatEvent(frames[0])).toEqual({
      type: 'meta',
      requestId: 'r1',
      retrieval: { count: 2 }
    });
    expect(parseAiChatEvent(frames[1])).toEqual({ type: 'delta', text: '你好' });
    expect(parseAiChatEvent(frames[2])).toEqual({
      type: 'done',
      requestId: 'r1',
      finishReason: 'stop',
      usage: null
    });
  });

  it('多行 data 与 CRLF 换行按同一事件处理', () => {
    const frames = feed(['data: {"type":"delta",\r\ndata: "text":"分段"}\r\n\r\n']);
    expect(frames).toEqual(['{"type":"delta",\n"text":"分段"}']);
    expect(parseAiChatEvent(frames[0])).toEqual({ type: 'delta', text: '分段' });
  });

  it('解析 card / tool / error 事件', () => {
    expect(
      parseAiChatEvent(
        JSON.stringify({
          type: 'card',
          card: {
            id: 'c1',
            type: 'word',
            payload: { entryId: 'e1', spelling: '猫', kana: 'ねこ' }
          }
        })
      )
    ).toMatchObject({ type: 'card', card: { id: 'c1', type: 'word' } });

    expect(
      parseAiChatEvent(
        JSON.stringify({
          type: 'tool',
          name: 'dict.search',
          args: { queries: ['猫'] },
          resultCount: 1
        })
      )
    ).toEqual({
      type: 'tool',
      name: 'dict.search',
      args: { queries: ['猫'] },
      resultCount: 1
    });

    expect(
      parseAiChatEvent(
        JSON.stringify({ type: 'error', code: 'AI_RATE_LIMITED', message: '请求过于频繁' })
      )
    ).toEqual({ type: 'error', code: 'AI_RATE_LIMITED', message: '请求过于频繁' });
  });

  it('损坏或未知事件返回 null，不中断后续解析', () => {
    expect(parseAiChatEvent('not-json')).toBeNull();
    expect(parseAiChatEvent(JSON.stringify({ type: 'unknown' }))).toBeNull();
    expect(parseAiChatEvent(JSON.stringify({ type: 'card', card: { id: 'c1', type: 'word' } }))).toBeNull();
  });
});
