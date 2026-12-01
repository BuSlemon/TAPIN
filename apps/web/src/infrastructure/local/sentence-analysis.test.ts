import { describe, expect, it } from 'vitest';
import type { LegacySegment } from '../legacy/types';
import { contentSegmentViews, repairGroups } from './sentence-analysis';

function group(surface: string, start: number, kind: string, extra: Partial<LegacySegment> = {}): LegacySegment {
  return { surface, start, end: start + surface.length, kind, ...extra };
}

describe('repairGroups', () => {
  it('把被拆开的「…た」+「ち」补回完整的 たち', () => {
    const groups = [
      group('お手伝いさんた', 0, 'word', {
        reading: 'おてつだいさんた',
        tokens: [
          { t: 'お手伝いさん', kind: 'word', s: 0, e: 6 },
          { t: 'た', kind: 'aux', s: 6, e: 7 }
        ]
      }),
      group('ち', 7, 'unk', { reading: 'ち', tokens: [{ t: 'ち', kind: 'unk', s: 7, e: 8 }] }),
      group('は', 8, 'part')
    ];

    const repaired = repairGroups(groups);

    expect(repaired.map((seg) => seg.surface)).toEqual(['お手伝いさんたち', 'は']);
    expect(repaired[0].reading).toBe('おてつだいさんたち');
  });

  it('把独立的复数后缀并入前一个实词', () => {
    const groups = [group('主人', 0, 'word'), group('たち', 2, 'word'), group('の', 4, 'part')];

    expect(repairGroups(groups).map((seg) => seg.surface)).toEqual(['主人たち', 'の']);
  });
});

describe('contentSegmentViews', () => {
  it('过滤助词、助动词与标点，只保留实词并重新编号', () => {
    const groups = [
      group('主人', 0, 'word'),
      group('の', 2, 'part'),
      group('命令', 3, 'word'),
      group('を', 5, 'part'),
      group('実行しよう', 6, 'word'),
      group('と', 12, 'part'),
      group('努めた', 13, 'word', { reading: 'つとめた' }),
      group('。', 16, 'punct')
    ];

    const views = contentSegmentViews(null, groups);

    expect(views.map((view) => view.surface)).toEqual(['主人', '命令', '実行しよう', '努めた']);
    expect(views.map((view) => view.index)).toEqual([0, 1, 2, 3]);
    expect(views[3].reading).toBe('つとめた');
  });
});
