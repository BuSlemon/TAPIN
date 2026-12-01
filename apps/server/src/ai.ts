/* OpenAI 兼容的流式对话客户端。密钥只在服务端使用，不下发给客户端。 */

import { aiChatEndpoint, config } from './config.ts';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface StreamResult {
  content: string;
  usage: Record<string, unknown> | null;
  finishReason: string;
}

function errorWithCode(code: string, message: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

export async function streamChat(
  messages: ChatMessage[],
  onDelta: (text: string) => void,
  signal: AbortSignal
): Promise<StreamResult> {
  const endpoint = aiChatEndpoint();
  if (!endpoint) throw errorWithCode('AI_NOT_CONFIGURED', '未配置 AI 服务');
  const timeout = AbortSignal.timeout(config.ai.timeoutMs);
  const merged = AbortSignal.any([signal, timeout]);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.ai.apiKey}`
      },
      body: JSON.stringify({
        model: config.ai.model,
        messages,
        stream: true,
        temperature: 0.4,
        max_tokens: 1200
      }),
      signal: merged
    });
  } catch (err) {
    if (timeout.aborted) throw errorWithCode('AI_TIMEOUT', 'AI 服务响应超时');
    if (signal.aborted) throw errorWithCode('AI_ABORTED', '请求已取消');
    throw errorWithCode('AI_UPSTREAM_UNREACHABLE', 'AI 服务连接失败');
  }

  if (!response.ok || !response.body) {
    let detail = '';
    try {
      detail = (await response.text()).slice(0, 300);
    } catch {
      /* 忽略读取失败 */
    }
    throw errorWithCode('AI_UPSTREAM_ERROR', `AI 服务返回 ${response.status}${detail ? '：' + detail : ''}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let usage: Record<string, unknown> | null = null;
  let finishReason = '';

  function handleLine(line: string): boolean {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return false;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') return payload === '[DONE]';
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(payload) as Record<string, unknown>;
    } catch {
      return false;
    }
    if (json.usage && typeof json.usage === 'object') usage = json.usage as Record<string, unknown>;
    const choices = json.choices as Array<Record<string, unknown>> | undefined;
    const choice = choices?.[0];
    if (!choice) return false;
    if (typeof choice.finish_reason === 'string' && choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta as Record<string, unknown> | undefined;
    const piece =
      (typeof delta?.content === 'string' && delta.content) ||
      (typeof (choice.message as Record<string, unknown> | undefined)?.content === 'string'
        ? ((choice.message as Record<string, unknown>).content as string)
        : '');
    if (piece) {
      content += piece;
      onDelta(piece);
    }
    return false;
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (handleLine(line)) {
          await reader.cancel().catch(() => undefined);
          return { content, usage, finishReason: finishReason || 'stop' };
        }
      }
      if (timeout.aborted) throw errorWithCode('AI_TIMEOUT', 'AI 服务响应超时');
    }
    if (buffer) handleLine(buffer);
    return { content, usage, finishReason: finishReason || 'stop' };
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err) throw err;
    if (timeout.aborted) throw errorWithCode('AI_TIMEOUT', 'AI 服务响应超时');
    if (signal.aborted) throw errorWithCode('AI_ABORTED', '请求已取消');
    throw errorWithCode('AI_STREAM_ERROR', 'AI 流式响应中断');
  } finally {
    reader.releaseLock();
  }
}
