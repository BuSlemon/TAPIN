/* 昵称领域规则：唯一可信校验来源。 */

import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_NAME_MAX,
  DEFAULT_DISPLAY_NAME,
  fallbackDisplayName,
  normalizeDisplayName
} from './index';

describe('normalizeDisplayName', () => {
  it('去除首尾空白并接受合法昵称', () => {
    expect(normalizeDisplayName('  小林  ')).toEqual({ ok: true, name: '小林' });
    expect(normalizeDisplayName('a'.repeat(ACCOUNT_NAME_MAX))).toEqual({
      ok: true,
      name: 'a'.repeat(ACCOUNT_NAME_MAX)
    });
  });

  it('拒绝空昵称与超长昵称', () => {
    expect(normalizeDisplayName('   ')).toEqual({
      ok: false,
      code: 'INVALID_DISPLAY_NAME',
      message: '昵称不能为空'
    });
    expect(normalizeDisplayName('a'.repeat(ACCOUNT_NAME_MAX + 1))).toEqual({
      ok: false,
      code: 'INVALID_DISPLAY_NAME',
      message: `昵称不能超过 ${ACCOUNT_NAME_MAX} 个字符`
    });
  });
});

describe('fallbackDisplayName', () => {
  it('空值回退默认昵称，超长按上限截断', () => {
    expect(fallbackDisplayName('   ')).toBe(DEFAULT_DISPLAY_NAME);
    expect(fallbackDisplayName('  ' + 'a'.repeat(30))).toBe('a'.repeat(ACCOUNT_NAME_MAX));
    expect(fallbackDisplayName('  小林 ')).toBe('小林');
  });
});
