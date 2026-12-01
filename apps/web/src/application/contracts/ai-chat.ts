/* AI/CHAT 契约（P1）：知识检索 + 流式对话 + 会话持久化。
 * 服务端未配置或不可达时必须如实返回状态/错误，不得生成伪造内容。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

export interface KnowledgeSense {
  pos: string;
  zh: string;
  en: string;
}

export interface KnowledgeExample {
  text: string;
  trans: string;
  source: string;
}

/** 与 server `/api/knowledge/search` 返回的 SearchHit 字段一致。 */
export interface KnowledgeHit {
  entryId: string;
  lang: string;
  spelling: string;
  kana: string;
  romaji: string;
  ipa: string;
  level: string;
  pos: string;
  primaryZh: string;
  senses: KnowledgeSense[];
  example: KnowledgeExample | null;
  dicts: string[];
  source: string;
  score: number;
  reasons: string[];
  extra?: Record<string, unknown>;
}

export interface KnowledgeSearchInput {
  q: string;
  lang?: string;
  level?: string;
  pos?: string;
  limit?: number;
}

export interface KnowledgeSearchResult {
  query: string;
  count: number;
  hits: KnowledgeHit[];
}

export interface KnowledgeGrammarInput {
  q: string;
  limit?: number;
}

export interface KnowledgeGrammarItem {
  id: string;
  name: string;
  level: string;
  meaning: string;
  formation: string;
  explanation: string;
  usage: string;
  example: string;
  exampleTranslation: string;
  patterns: string[];
}

export interface KnowledgeGrammarResult {
  query: string;
  items: KnowledgeGrammarItem[];
}

export interface KnowledgeStats {
  entries: number;
  ja: number;
  en: number;
  grammar: number;
  glossTokens: number;
  sentences: number;
  builtAt: string;
  buildMs: number;
  errors: string[];
}

export interface KnowledgeSearchService {
  readonly name: 'knowledgeSearch';
  search(input: KnowledgeSearchInput): Promise<ApiResponse<KnowledgeSearchResult>>;
  entry(entryId: string): Promise<ApiResponse<{ entry: KnowledgeHit }>>;
  grammar(input: KnowledgeGrammarInput): Promise<ApiResponse<KnowledgeGrammarResult>>;
  stats(): Promise<ApiResponse<KnowledgeStats>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}

export type AiChatRole = 'user' | 'assistant';
export type AiMessageStatus = 'streaming' | 'done' | 'error' | 'stopped';

export interface AiChatError {
  code: string;
  message: string;
}

export interface AiChatStatus {
  reachable: boolean;
  configured: boolean;
  model: string;
  note: string;
  checkedAt: string;
}

export interface AiChatCard {
  id: string;
  /** 当前服务端只产出 word；保留字符串以便后续扩展 grammar/question/example。 */
  type: string;
  payload: KnowledgeHit;
}

export interface AiConversation {
  id: string;
  title: string;
  lang: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

export interface AiChatMessage {
  id: string;
  conversationId: string;
  role: AiChatRole;
  content: string;
  status: AiMessageStatus;
  requestId: string;
  createdAt: number;
  updatedAt: number;
  error: AiChatError | null;
  cards: AiChatCard[];
}

export interface AiChatMessageInput {
  role: AiChatRole;
  content: string;
}

export type AiChatStreamEvent =
  | {
      type: 'meta';
      requestId: string;
      retrieval: { count: number };
      /** 本次回复由本地 Agent 还是服务端上游模型提供；旧服务端可能不返回。 */
      provider?: 'agent' | 'upstream';
    }
  | { type: 'tool'; name: string; args: Record<string, unknown>; resultCount: number }
  | { type: 'card'; card: AiChatCard }
  | { type: 'delta'; text: string }
  | { type: 'error'; code: string; message: string }
  | { type: 'done'; requestId: string; finishReason: string; usage: Record<string, unknown> | null };

export interface AiChatStreamInput {
  conversationId?: string;
  messages: AiChatMessageInput[];
  /** 服务端用于去重的请求 ID；缺省时由实现生成。 */
  requestId?: string;
  signal?: AbortSignal;
  /** 实时事件回调；页面据此渲染增量。 */
  onEvent?: (event: AiChatStreamEvent) => void;
}

export interface AiChatStreamResult {
  requestId: string;
  content: string;
  cards: AiChatCard[];
  retrievalCount: number;
  finishReason: string;
  error: AiChatError | null;
}

export interface AiChatConversationView {
  conversation: AiConversation;
  messages: AiChatMessage[];
}

export interface CreateConversationInput {
  lang?: string;
  title?: string;
}

export interface AppendMessageInput {
  conversationId: string;
  role: AiChatRole;
  content: string;
  status?: AiMessageStatus;
  requestId?: string;
  cards?: AiChatCard[];
  error?: AiChatError | null;
  createdAt?: number;
}

export interface UpdateMessageInput {
  content?: string;
  status?: AiMessageStatus;
  cards?: AiChatCard[];
  error?: AiChatError | null;
}

export interface AiChatService {
  readonly name: 'aiChat';
  /** 真实探测服务可达性与模型配置；不可达时返回 reachable=false，而不是伪造可用。 */
  status(): Promise<ApiResponse<AiChatStatus>>;
  stream(input: AiChatStreamInput): Promise<AiChatStreamResult>;
  conversations(): Promise<ApiResponse<AiConversation[]>>;
  conversation(id: string): Promise<ApiResponse<AiChatConversationView>>;
  createConversation(input?: CreateConversationInput): Promise<ApiResponse<AiConversation>>;
  appendMessage(input: AppendMessageInput): Promise<ApiResponse<AiChatMessage>>;
  updateMessage(id: string, patch: UpdateMessageInput): Promise<ApiResponse<AiChatMessage>>;
  removeConversation(id: string): Promise<ApiResponse<{ removed: true }>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
