/* 自定义模型直连适配器：浏览器直接请求用户填写的 OpenAI 兼容端点。
 * 不经过服务端，不做任何伪造：CORS、鉴权、模型名等错误原样反馈给配置面板。
 */

import type { ChatConfig, CustomApiFormat } from './chatStore';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface CustomStreamResult {
  content: string;
  error: string | null;
}

export interface CustomStreamOptions {
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
}

export interface CustomTestResult {
  ok: boolean;
  message: string;
}

type RequestKind = 'chat' | 'responses' | 'anthropic';

function detectKind(endpoint: string, format: CustomApiFormat): RequestKind {
  if (format === 'responses') return 'responses';
  if (format === 'chat') return 'chat';
  if (format === 'anthropic') return 'anthropic';
  const value = endpoint.trim();
  if (/\/messages\/?$/i.test(value)) return 'anthropic';
  return /\/responses\/?$/i.test(value) ? 'responses' : 'chat';
}

function buildUrl(endpoint: string, kind: RequestKind): string {
  let base = endpoint.trim().replace(/\/+$/, '');
  if (!base) throw new Error('请先填写自定义请求地址');
  if (!/^https?:\/\//i.test(base)) throw new Error('请求地址需以 http:// 或 https:// 开头');
  base = base.replace(/\/(chat\/completions|responses|messages)$/i, '');
  if (!/\/v\d+$/i.test(base)) base += '/v1';
  if (kind === 'anthropic') return `${base}/messages`;
  return `${base}${kind === 'chat' ? '/chat/completions' : '/responses'}`;
}

function headers(config: ChatConfig, kind: RequestKind = 'chat'): Record<string, string> {
  const result: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = config.apiKey.trim();
  if (kind === 'anthropic') {
    if (key) result['x-api-key'] = key;
    result['anthropic-version'] = '2023-06-01';
    result['anthropic-dangerous-direct-browser-access'] = 'true';
    return result;
  }
  if (key) result.Authorization = `Bearer ${key}`;
  return result;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function textFromContent(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        const row = asRecord(part);
        return str(row.text);
      })
      .join('');
  }
  return '';
}

function extractChatText(body: unknown): string {
  const row = asRecord(body);
  const choices = Array.isArray(row.choices) ? row.choices : [];
  const first = asRecord(choices[0]);
  const message = asRecord(first.message);
  return textFromContent(message.content) || str(first.text);
}

function extractResponsesText(body: unknown): string {
  const row = asRecord(body);
  if (str(row.output_text)) return str(row.output_text);
  const output = Array.isArray(row.output) ? row.output : [];
  for (const item of output) {
    const content = asRecord(item).content;
    if (!Array.isArray(content)) continue;
    const text = content
      .map((part) => {
        const partRow = asRecord(part);
        return str(partRow.text);
      })
      .join('');
    if (text) return text;
  }
  return '';
}

function errorFromBody(body: unknown): string {
  const row = asRecord(body);
  const error = asRecord(row.error);
  return (
    str(error.message) ||
    str(row.message) ||
    (typeof row.detail === 'string' ? row.detail : '') ||
    ''
  );
}

function describeError(err: unknown, endpoint = ''): string {
  if (err instanceof DOMException && err.name === 'AbortError') return '请求已取消';
  if (err instanceof TypeError) {
    const target = endpoint.trim().toLowerCase();
    if (window.location.protocol === 'https:' && target.startsWith('http://')) {
      return '无法连接该地址：当前页面为 HTTPS，浏览器禁止直连 HTTP 接口（混合内容）。请改用 HTTPS 地址，或改填支持跨域的同源网关地址。';
    }
    if (
      /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)([:/]|$)/.test(target) &&
      !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
    ) {
      return '无法连接该地址：远程页面无法访问你电脑上的本机服务。请在本机打开页面，或改填公网 HTTPS 网关地址。';
    }
    return `无法连接该地址（目标服务可能未允许浏览器跨域 / CORS，或网络不可达）：${err.message}。静态网页无法绕过服务端 CORS，可在配置中改用允许跨域的 OpenAI 兼容网关地址。`;
  }
  return err instanceof Error ? err.message : String(err);
}

function requestBody(
  config: ChatConfig,
  kind: RequestKind,
  turns: ChatTurn[],
  stream: boolean
): Record<string, unknown> {
  if (kind === 'anthropic') {
    return {
      model: config.model.trim(),
      max_tokens: stream ? 1024 : 32,
      stream,
      messages: turns.map((turn) => ({ role: turn.role, content: turn.content }))
    };
  }
  if (kind === 'chat') {
    return {
      model: config.model.trim(),
      messages: turns.map((turn) => ({ role: turn.role, content: turn.content })),
      stream,
      ...(stream ? {} : { max_tokens: 16 })
    };
  }
  const input = turns.map((turn) => `${turn.role === 'user' ? '用户' : '助手'}：${turn.content}`).join('\n');
  return {
    model: config.model.trim(),
    input,
    stream,
    ...(stream ? {} : { max_output_tokens: 32 })
  };
}

/** 将一次真实请求失败转换为可读错误；不会泄露 API Key。 */
async function readFailure(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const detail = errorFromBody(body);
  return detail
    ? `HTTP ${response.status}：${detail}`
    : `请求失败（HTTP ${response.status} ${response.statusText}）`;
}

async function readJsonBody(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => '');
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function assertConfig(config: ChatConfig): string | null {
  if (!config.endpoint.trim()) return '请先填写自定义请求地址';
  if (!config.model.trim()) return '请先填写模型 ID';
  return null;
}

/** 配置面板「确认使用此配置」时做一次真实的小请求验证。 */
export async function testCustomConfig(config: ChatConfig): Promise<CustomTestResult> {
  const invalid = assertConfig(config);
  if (invalid) return { ok: false, message: invalid };

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  try {
    const kind = detectKind(config.endpoint, config.format);
    const response = await fetch(buildUrl(config.endpoint, kind), {
      method: 'POST',
      headers: headers(config, kind),
      body: JSON.stringify(requestBody(config, kind, [{ role: 'user', content: 'ping' }], false)),
      signal: controller.signal
    });
    if (!response.ok) {
      return { ok: false, message: await readFailure(response) };
    }
    const body = await readJsonBody(response);
    const text = extractTextByKind(body, kind);
    return {
      ok: true,
      message: text ? '连接成功，模型已响应' : '连接成功（模型返回内容为空）'
    };
  } catch (err) {
    const message =
      err instanceof DOMException && err.name === 'AbortError'
        ? '测试超时（25 秒），请检查地址与网络'
        : describeError(err, config.endpoint);
    return { ok: false, message };
  } finally {
    window.clearTimeout(timer);
  }
}

function extractAnthropicText(body: unknown): string {
  const row = asRecord(body);
  const content = Array.isArray(row.content) ? row.content : [];
  return content
    .map((part) => {
      const partRow = asRecord(part);
      return str(partRow.type) === 'text' ? str(partRow.text) : '';
    })
    .join('');
}

function extractTextByKind(body: unknown, kind: RequestKind): string {
  if (kind === 'anthropic') return extractAnthropicText(body);
  return kind === 'chat' ? extractChatText(body) : extractResponsesText(body);
}

function parseSseFrame(frame: string, kind: RequestKind): {
  delta: string;
  done: boolean;
  error: string | null;
} {
  const dataLines = frame
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim());
  if (!dataLines.length) return { delta: '', done: false, error: null };
  const payload = dataLines.join('\n');
  if (payload === '[DONE]') return { delta: '', done: true, error: null };
  let body: unknown;
  try {
    body = JSON.parse(payload) as unknown;
  } catch {
    return { delta: '', done: false, error: null };
  }
  const row = asRecord(body);
  if (kind === 'anthropic') {
    const type = str(row.type);
    if (type === 'content_block_delta') {
      return { delta: str(asRecord(row.delta).text), done: false, error: null };
    }
    if (type === 'message_stop') return { delta: '', done: true, error: null };
    if (type === 'error') {
      return { delta: '', done: true, error: errorFromBody(row) || '模型返回错误' };
    }
    return { delta: '', done: false, error: null };
  }
  if (kind === 'responses') {
    const type = str(row.type);
    if (type === 'response.output_text.delta') {
      return { delta: str(row.delta), done: false, error: null };
    }
    if (type === 'response.completed') return { delta: '', done: true, error: null };
    if (type === 'response.failed' || type === 'error') {
      const failure = asRecord(row.response);
      return {
        delta: '',
        done: true,
        error: errorFromBody(row) || errorFromBody(failure) || '模型返回错误'
      };
    }
    return { delta: '', done: false, error: null };
  }
  const choices = Array.isArray(row.choices) ? row.choices : [];
  const first = asRecord(choices[0]);
  const delta = asRecord(first.delta);
  const finish = str(first.finish_reason);
  const text = textFromContent(delta.content) || str(first.text);
  const choiceError = str(asRecord(row.error).message);
  return {
    delta: text,
    done: finish.length > 0,
    error: choiceError || null
  };
}

/** 真实流式调用；失败时返回 error，不产出占位内容。 */
export async function streamCustomChat(
  config: ChatConfig,
  turns: ChatTurn[],
  options: CustomStreamOptions = {}
): Promise<CustomStreamResult> {
  const invalid = assertConfig(config);
  if (invalid) return { content: '', error: invalid };

  const kind = detectKind(config.endpoint, config.format);
  let response: Response;
  try {
    response = await fetch(buildUrl(config.endpoint, kind), {
      method: 'POST',
      headers: { ...headers(config, kind), Accept: 'text/event-stream' },
      body: JSON.stringify(requestBody(config, kind, turns, true)),
      signal: options.signal
    });
  } catch (err) {
    if (options.signal?.aborted) return { content: '', error: null };
    return { content: '', error: describeError(err, config.endpoint) };
  }

  if (!response.ok) return { content: '', error: await readFailure(response) };

  const contentType = response.headers.get('content-type') || '';
  if (!response.body || contentType.includes('application/json')) {
    const body = await readJsonBody(response);
    const text = extractTextByKind(body, kind);
    if (text) {
      options.onDelta?.(text);
      return { content: text, error: null };
    }
    return { content: '', error: '模型未返回文本内容' };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let error: string | null = null;
  let finished = false;

  try {
    while (!finished) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        const parsed = parseSseFrame(frame, kind);
        if (parsed.error) {
          error = parsed.error;
          finished = true;
          break;
        }
        if (parsed.delta) {
          content += parsed.delta;
          options.onDelta?.(parsed.delta);
        }
        if (parsed.done) {
          finished = true;
          break;
        }
      }
    }
    if (!finished && buffer.trim()) {
      const parsed = parseSseFrame(buffer, kind);
      if (parsed.error) error = parsed.error;
      if (parsed.delta) {
        content += parsed.delta;
        options.onDelta?.(parsed.delta);
      }
    }
  } catch (err) {
    if (options.signal?.aborted) return { content, error: null };
    error = `流式响应中断：${describeError(err, config.endpoint)}`;
  } finally {
    reader.releaseLock();
  }

  if (!error && !content) error = '模型未返回文本内容';
  return { content, error };
}
