/* 账号领域规则：昵称校验的唯一可信来源。
 * 昵称本身保存在 settings.profile.name；账号服务只负责校验与本地身份标识。
 */

export const ACCOUNT_NAME_MAX = 20;
export const DEFAULT_DISPLAY_NAME = 'TAPIN 学习者';

export type DisplayNameCheck =
  | { ok: true; name: string }
  | { ok: false; code: 'INVALID_DISPLAY_NAME'; message: string };

export function normalizeDisplayName(raw: string): DisplayNameCheck {
  const name = raw.trim();
  if (!name) {
    return { ok: false, code: 'INVALID_DISPLAY_NAME', message: '昵称不能为空' };
  }
  if (name.length > ACCOUNT_NAME_MAX) {
    return {
      ok: false,
      code: 'INVALID_DISPLAY_NAME',
      message: `昵称不能超过 ${ACCOUNT_NAME_MAX} 个字符`
    };
  }
  return { ok: true, name };
}

/** 页面输入归一化：空值回退默认昵称，超长按上限截断。 */
export function fallbackDisplayName(raw: string): string {
  const name = raw.trim();
  return name ? name.slice(0, ACCOUNT_NAME_MAX) : DEFAULT_DISPLAY_NAME;
}
