/* AI 解析的纯数据类型：领域校验的输入与输出结构。
 * 服务契约（application/contracts/ai.ts）从此处再导出，避免两端各自定义。
 */

export type AiTaskKind = 'word' | 'sentence' | 'grammar' | 'scenario';

export interface AiExplainRequest {
  text: string;
  lang: string;
  kind: AiTaskKind;
}

export interface AiExplainSegment {
  surface: string;
  role: string;
  reading: string;
  gloss: string;
}

export interface AiExplainResult {
  kind: AiTaskKind;
  lang: string;
  provider: string;
  model: string;
  segments: AiExplainSegment[];
  summary: string;
  cached: boolean;
}

/** 结构化校验问题：与解析服务共用同一形状。 */
export interface AiValidationIssue {
  code: string;
  message: string;
  field?: string;
}

export interface AiValidationMeta {
  provider: string;
  model: string;
  cached?: boolean;
}

/** 智能辅助出题：模型只补充释义干扰项，正确答案仍由本地引擎决定。 */
export interface AiDistractorRequest {
  lang: string;
  spelling: string;
  reading?: string;
  pos?: string;
  level?: string;
  definition: string;
}

export interface AiDistractorResult {
  lang: string;
  spelling: string;
  provider: string;
  model: string;
  distractors: string[];
  cached: boolean;
}
