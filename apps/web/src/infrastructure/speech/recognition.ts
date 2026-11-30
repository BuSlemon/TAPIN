/* 语音识别适配（U-14）。
 * 只提供整句识别文本，用于“跟读文本匹配”；不做音节/音素级评分。
 * 运行环境不支持时返回明确原因，由调用方降级展示。
 */

export interface SpeechRecognitionSupport {
  supported: boolean;
  reason: string;
}

export interface SpeechRecognitionHandle {
  stop(): void;
}

export interface SpeechRecognitionHandlers {
  onResult?(transcript: string): void;
  onError?(message: string): void;
  onEnd?(): void;
}

interface RecognitionEventLike {
  results?: ArrayLike<ArrayLike<{ transcript?: string }>>;
}

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionCtor = new () => RecognitionLike;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return scope.SpeechRecognition || scope.webkitSpeechRecognition || null;
}

export function recognitionLang(lang: string): string {
  return lang === 'en' ? 'en-US' : 'ja-JP';
}

export function recognitionSupport(): SpeechRecognitionSupport {
  if (recognitionCtor()) return { supported: true, reason: '' };
  return {
    supported: false,
    reason: '当前环境不支持语音识别；可继续使用整句朗读自查发音'
  };
}

/** 统一大小写、全半角并移除标点空白，只用于文本比对。 */
export function normalizeSentence(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s。、，！？!?.,;:：；、「」『』（）()…・~〜]/g, '');
}

/** 编辑距离相似度（0–100），仅表示识别文本与目标句的接近程度。 */
export function sentenceSimilarity(target: string, transcript: string): number {
  const a = normalizeSentence(target);
  const b = normalizeSentence(transcript);
  if (!a || !b) return 0;
  if (a === b) return 100;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix: number[] = new Array(rows * cols);
  for (let i = 0; i < rows; i += 1) matrix[i * cols] = i;
  for (let j = 0; j < cols; j += 1) matrix[j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i * cols + j] = Math.min(
        matrix[(i - 1) * cols + j] + 1,
        matrix[i * cols + j - 1] + 1,
        matrix[(i - 1) * cols + j - 1] + cost
      );
    }
  }
  const distance = matrix[rows * cols - 1];
  return Math.round((1 - distance / Math.max(a.length, b.length)) * 100);
}

/**
 * 开始一次整句识别。
 * 返回 supported=false 时不会启动识别能力，调用方应直接展示降级说明。
 */
export function recognizeSentence(
  lang: string,
  handlers: SpeechRecognitionHandlers
): { supported: boolean; reason: string; handle: SpeechRecognitionHandle | null } {
  const Ctor = recognitionCtor();
  if (!Ctor) {
    const { reason } = recognitionSupport();
    return { supported: false, reason, handle: null };
  }

  const recognition = new Ctor();
  recognition.lang = recognitionLang(lang);
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.continuous = false;

  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    handlers.onEnd?.();
  };

  recognition.onresult = (event) => {
    const first = event.results?.[0]?.[0];
    const transcript = typeof first?.transcript === 'string' ? first.transcript : '';
    if (transcript) handlers.onResult?.(transcript);
    else handlers.onError?.('没有识别到语音内容');
  };
  recognition.onerror = (event) => {
    handlers.onError?.(event.error ? `识别失败：${event.error}` : '识别失败');
  };
  recognition.onend = finish;

  try {
    recognition.start();
  } catch (err) {
    return {
      supported: false,
      reason: err instanceof Error ? err.message : '语音识别启动失败',
      handle: null
    };
  }

  return {
    supported: true,
    reason: '',
    handle: {
      stop() {
        settled = true;
        try {
          recognition.abort();
        } catch {
          recognition.stop();
        }
      }
    }
  };
}
