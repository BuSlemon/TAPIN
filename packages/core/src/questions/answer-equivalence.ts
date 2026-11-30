/**
 * 中文释义判题等价表。
 *
 * 判题需要接受学习者用简体、近义说法表达同一含义的情况，例如标准答案
 * “正門；主入口”应接受“正门”“入口”“大门”。本模块只做字符级繁简归一化
 * 与常用近义释义组扩展，不做语义推断；未收录的近义词仍按精确/包含匹配判断。
 */

/** 常用繁体 → 简体映射：覆盖高频汉字，按需扩展。 */
const TRAD_TO_SIMP: Readonly<Record<string, string>> = {
  門: '门',
  關: '关',
  開: '开',
  學: '学',
  習: '习',
  問: '问',
  題: '题',
  東: '东',
  車: '车',
  馬: '马',
  長: '长',
  見: '见',
  語: '语',
  讀: '读',
  寫: '写',
  書: '书',
  體: '体',
  點: '点',
  時: '时',
  間: '间',
  現: '现',
  實: '实',
  會: '会',
  個: '个',
  們: '们',
  為: '为',
  與: '与',
  從: '从',
  來: '来',
  對: '对',
  這: '这',
  進: '进',
  過: '过',
  還: '还',
  後: '后',
  應: '应',
  該: '该',
  認: '认',
  識: '识',
  記: '记',
  憶: '忆',
  說: '说',
  話: '话',
  聽: '听',
  聲: '声',
  風: '风',
  飛: '飞',
  飯: '饭',
  飲: '饮',
  館: '馆',
  廳: '厅',
  場: '场',
  處: '处',
  業: '业',
  務: '务',
  員: '员',
  產: '产',
  專: '专',
  醫: '医',
  藥: '药',
  師: '师',
  親: '亲',
  愛: '爱',
  歡: '欢',
  樂: '乐',
  國: '国',
  際: '际',
  級: '级',
  複: '复',
  雜: '杂',
  簡: '简',
  單: '单',
  難: '难',
  錯: '错',
  誤: '误',
  運: '运',
  動: '动',
  靜: '静',
  氣: '气',
  溫: '温',
  熱: '热',
  陰: '阴',
  陽: '阳',
  雲: '云',
  電: '电',
  頭: '头',
  臉: '脸',
  腳: '脚',
  髮: '发',
  齒: '齿',
  歲: '岁',
  萬: '万',
  億: '亿',
  錢: '钱',
  買: '买',
  賣: '卖',
  貴: '贵',
  價: '价',
  農: '农',
  歷: '历',
  經: '经',
  濟: '济',
  營: '营',
  銷: '销',
  圖: '图',
  畫: '画',
  筆: '笔',
  紙: '纸',
  課: '课',
  試: '试',
  驗: '验',
  結: '结',
  給: '给',
  張: '张',
  兩: '两',
  邊: '边',
  裡: '里',
  準: '准',
  備: '备',
  則: '则',
  規: '规',
  辦: '办',
  總: '总',
  統: '统',
  織: '织',
  構: '构',
  標: '标',
  確: '确',
  證: '证',
  據: '据',
  講: '讲',
  論: '论',
  議: '议'
};

/** 常用近义释义组：组内任意一项均可作为同一含义的等价答案。 */
const EQUIVALENT_GROUPS: readonly (readonly string[])[] = [
  ['正门', '正門', '大门', '前门', '主门'],
  ['入口', '主入口', '门口', '出入口'],
  ['问题', '询问', '疑问'],
  ['回答', '答复', '答案'],
  ['学习', '研习', '求学'],
  ['开始', '起始', '开端'],
  ['结束', '完结', '终了'],
  ['漂亮', '美丽', '好看'],
  ['快速', '迅速', '飞快'],
  ['安静', '寂静', '宁静']
];

const EQUIVALENT_INDEX: ReadonlyMap<string, readonly string[]> = (() => {
  const index = new Map<string, string[]>();
  EQUIVALENT_GROUPS.forEach((group) => {
    const simplifiedGroup = group.map((item) => toSimplified(item));
    simplifiedGroup.forEach((key) => {
      const members = index.get(key) ?? [];
      simplifiedGroup.forEach((item) => {
        if (item !== key && members.indexOf(item) < 0) members.push(item);
      });
      index.set(key, members);
    });
  });
  return index;
})();

/** 把字符串中的常用繁体字替换为简体字。 */
export function toSimplified(value: string): string {
  let out = '';
  for (const char of value) {
    out += TRAD_TO_SIMP[char] ?? char;
  }
  return out;
}

/** 返回与给定释义等价的所有写法（原写法、简体、常用近义释义）。 */
export function equivalentForms(value: string): string[] {
  const simplified = toSimplified(value);
  const out = [value, simplified];
  (EQUIVALENT_INDEX.get(simplified) ?? []).forEach((item) => {
    if (out.indexOf(item) < 0) out.push(item);
  });
  return out;
}
