/* 句子解析共用视图类型：由辞书/复习的本地句子分析产出，不属于可交互的 AI 训练功能。 */

export interface AiTrainingSegmentView {
  index: number;
  surface: string;
  kind: string;
  /** 在整句中的字符区间，页面据此还原空格与逐词高亮。 */
  start: number;
  end: number;
  base: string;
  reading: string;
  pos: string;
  meaning: string;
  note: string;
}

export interface AiTrainingGrammarCard {
  id: string;
  name: string;
  surface: string;
  formation: string;
  meaning: string;
  role: string;
  category: string;
  level: string;
  explanation: string;
  usage: string;
  example: string;
  exampleTranslation: string;
  similar: string[];
  confusables: string[];
  mistakes: string[];
}
