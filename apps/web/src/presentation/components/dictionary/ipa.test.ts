import { describe, expect, it } from 'vitest';
import { ipaSyllableText, syllabifyIpa } from './ipa';

describe('按音标估算音节', () => {
  it('单音节词保持完整', () => {
    expect(syllabifyIpa('ˈæpl')).toEqual({ parts: ['æpl'], stressIndex: 0 });
    expect(ipaSyllableText('/ˈæpl/')).toBe('æpl');
  });

  it('单个辅音归入下一音节', () => {
    expect(syllabifyIpa('ˈtiːtʃə')).toEqual({ parts: ['tiː', 'tʃə'], stressIndex: 0 });
  });

  it('三元以上辅音串保留首辅音作前一音节尾', () => {
    expect(syllabifyIpa('ˈekstrə')).toEqual({ parts: ['ek', 'strə'], stressIndex: 0 });
  });

  it('主重音落在正确的音节上', () => {
    expect(syllabifyIpa('ˌʌndəˈstænd')).toEqual({
      parts: ['ʌn', 'də', 'stænd'],
      stressIndex: 2
    });
  });

  it('无音标或空字符串返回 null', () => {
    expect(syllabifyIpa('')).toBeNull();
    expect(syllabifyIpa(null)).toBeNull();
    expect(ipaSyllableText(undefined)).toBe('');
  });
});
