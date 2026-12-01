/* 辞书词条类型的统一中文标签：检索页、词条页等所有展示处共用。 */

import type { DictionaryEntryType } from '../../../application/contracts/dictionary';

export const ENTRY_TYPE_LABEL: Record<DictionaryEntryType, string> = {
  standard: '标准',
  'proper-noun': '专名',
  slang: '俚语',
  dialect: '方言',
  meme: '热梗',
  'pop-culture': '流行文化',
  neologism: '新词',
  loanword: '外来语',
  scenario: '场景',
  abbreviation: '缩略'
};
