export { createLocalTranslator, type LocalTranslator } from './engine';
export { findClosestSentence, normalizeSentence } from './corpus';
export { lookupProperNoun, normalizeProperNoun } from './proper-nouns';
export type { ProperNounEntry, ProperNounMatch } from './proper-nouns';
export type {
  LocalSearchHit,
  LocalSegment,
  LocalTranslationAdapters,
  LocalTranslationResult,
  LocalWord,
  TranslationConfidence,
  TranslationKind,
  TranslationLang
} from './types';
