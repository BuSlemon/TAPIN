/* SSE 解析：与 `/api/ai/chat` 的 `data: <json>` 事件流对齐。
 * 拆成纯函数便于单测（分片到达、跨 chunk 半个 JSON、多行 data）。
 */

import type { AiChatCard, AiChatStreamEvent } from '../../application/contracts/ai-chat';

export interface SseFrameExtract {
  frames: string[];
  rest: string;
}

/** 从缓冲区中取出所有完整事件帧，返回剩余半帧。 */
export function extractSseFrames(buffer: string): SseFrameExtract {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const frames: string[] = [];
  let rest = normalized;
  let boundary = rest.indexOf('\n\n');
  while (boundary >= 0) {
    const raw = rest.slice(0, boundary);
    rest = rest.slice(boundary + 2);
    const dataLines = raw
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart());
    if (dataLines.length) frames.push(dataLines.join('\n'));
    boundary = rest.indexOf('\n\n');
  }
  return { frames, rest };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readString(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  return typeof value === 'string' ? value : '';
}

/** 把单个 `data` 载荷解析为契约事件；未知或损坏事件返回 null。 */
export function parseAiChatEvent(raw: string): AiChatStreamEvent | null {
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(payload)) return null;

  const type = readString(payload, 'type');
  if (type === 'meta') {
    const retrieval = isRecord(payload.retrieval) ? payload.retrieval : {};
    const count = typeof retrieval.count === 'number' ? retrieval.count : 0;
    const provider =
      payload.provider === 'agent' || payload.provider === 'upstream' ? payload.provider : undefined;
    return {
      type: 'meta',
      requestId: readString(payload, 'requestId'),
      retrieval: { count },
      ...(provider ? { provider } : {})
    };
  }
  if (type === 'tool') {
    const args = isRecord(payload.args) ? payload.args : {};
    const resultCount = typeof payload.resultCount === 'number' ? payload.resultCount : 0;
    return { type: 'tool', name: readString(payload, 'name'), args, resultCount };
  }
  if (type === 'card') {
    const card = payload.card;
    if (!isRecord(card) || typeof card.id !== 'string' || card.type !== 'word') return null;
    if (!isRecord(card.payload)) return null;
    return { type: 'card', card: card as unknown as AiChatCard };
  }
  if (type === 'delta') {
    return { type: 'delta', text: readString(payload, 'text') };
  }
  if (type === 'error') {
    return {
      type: 'error',
      code: readString(payload, 'code') || 'AI_STREAM_ERROR',
      message: readString(payload, 'message') || 'AI 流式响应出错'
    };
  }
  if (type === 'done') {
    const usage = isRecord(payload.usage) ? payload.usage : null;
    return {
      type: 'done',
      requestId: readString(payload, 'requestId'),
      finishReason: readString(payload, 'finishReason'),
      usage
    };
  }
  return null;
}
