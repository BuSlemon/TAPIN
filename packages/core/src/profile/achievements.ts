/* 成就目录：从 js/store.js 的 ACHIEVEMENTS 原样迁入，仅用于展示。
 * 解锁状态以 Dexie state.achievements 中已记录的 id 为准；
 * 本阶段不在新页面里新增解锁判定，避免与旧规则出现两套实现。
 */

export interface AchievementDef {
  readonly id: string;
  readonly name: string;
  readonly desc: string;
  readonly icon: string;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = Object.freeze([
  { id: 'first-session', name: '第一课', desc: '完成第一次正式学习', icon: '★' },
  { id: 'streak-3', name: '三日连击', desc: '连续学习 3 天', icon: 'Ⅲ' },
  { id: 'streak-7', name: '一周不辍', desc: '连续学习 7 天', icon: 'Ⅶ' },
  { id: 'combo-20', name: '连击 20', desc: '单轮最大 Combo 达到 20', icon: '♫' },
  { id: 'combo-50', name: '连击 50', desc: '单轮最大 Combo 达到 50', icon: '♬' },
  { id: 'full-combo', name: 'FULL COMBO', desc: '达成一次 FULL COMBO', icon: '✦' },
  { id: 'sss', name: 'SSS 达成', desc: '获得 100% SSS', icon: '❖' },
  { id: 'sssp', name: 'SSS+ 突破', desc: '在 EXTRA STAGE 中突破到 101%', icon: '✸' },
  { id: 'master-50', name: '掌握 50 词', desc: '正式掌握 50 个单词', icon: '◆' },
  { id: 'notif-100', name: '通知学习者', desc: '通知栏累计答题 100 次', icon: '☏' }
] as AchievementDef[]);
