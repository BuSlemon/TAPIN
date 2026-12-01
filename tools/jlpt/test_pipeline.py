#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JLPT 构建期管线测试：解析 → 抽取 → 核验 → 产物一致性。

运行：
  python tools/jlpt/test_pipeline.py
退出码 0 表示全部通过；任一断言失败返回 1。
"""
import glob
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
EXTRACTED = os.path.join(HERE, 'extracted')
PARSED = os.path.join(HERE, 'parsed')

passed = []
failed = []


def check(name, cond, detail=''):
    (passed if cond else failed).append(name)
    print(('[PASS] ' if cond else '[FAIL] ') + name + (' — ' + str(detail) if detail else ''))


def load(path, default=None):
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def import_validate():
    spec = importlib.util.spec_from_file_location('jlpt_validate', os.path.join(HERE, 'validate.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main():
    materials = [load(p) for p in sorted(glob.glob(os.path.join(PARSED, 'jlpt-*.json')))]
    parsed = [m for m in materials if m.get('questions')]
    # 22 份解析产物 = 2018 年 20 份有文本层资料 + 2012 年 2 份无文本层扫描件
    check('解析资料登记', len(materials) == 22 and len(parsed) == 20,
          'materials=%d with-questions=%d' % (len(materials), len(parsed)))
    check('已解析资料有题目', all(m.get('questions') for m in parsed), 'parsed=%d' % len(parsed))

    qs = [q for m in parsed for q in (m.get('questions') or [])]
    check('题目总数 433', len(qs) == 433, len(qs))
    bad = [q['id'] for q in qs if q.get('options') and not (isinstance(q.get('answer'), int) and 1 <= q['answer'] <= len(q['options']))]
    check('答案索引全部有效', not bad, bad[:5])
    no_ans = [q['id'] for q in qs if not q.get('answer')]
    check('答案全部关联', not no_ans, no_ans[:5])
    src = set(q.get('answer_source') for q in qs)
    check('答案来源为官方答案表', src == {'official-answer-table'}, src)
    ids = [q['id'] for q in qs]
    check('题目 ID 不重复', len(ids) == len(set(ids)), '%d/%d' % (len(set(ids)), len(ids)))
    types = set(q.get('type') for q in qs)
    check('题型覆盖文字词汇与阅读', {'kanji_reading', 'orthography', 'context_fill', 'reading'} <= types,
          sorted(types))

    # 多页资料题目顺序：题号按「問題」分组递增，且问题顺序不倒退（不因分页错位）
    order_ok = True
    order_bad = ''
    for m in parsed:
        qlist = m.get('questions') or []
        probs = [q['problem'] for q in qlist]
        if probs != sorted(probs):
            order_ok, order_bad = False, m['material_id'] + ' problem-order'
            break
        grouped = {}
        for q in qlist:
            grouped.setdefault(q['problem'], []).append(q['number'])
        for p, nums in grouped.items():
            if nums != sorted(nums):
                order_ok, order_bad = False, '%s problem %s: %s' % (m['material_id'], p, nums)
                break
        if not order_ok:
            break
    check('多页资料题号顺序稳定', order_ok, order_bad)

    # 答案冲突检测（合成数据，验证真代码路径）
    v = import_validate()
    fake = [
        {'status': 'parsed', 'questions': [
            {'id': 'a-1', 'stem': 'つぎの文の意味はどれですか。', 'options': ['あめ', 'ゆき', 'かぜ', 'くもり'], 'answer': 1}]},
        {'status': 'parsed', 'questions': [
            {'id': 'b-1', 'stem': 'つぎの文の意味はどれですか。', 'options': ['あめ', 'ゆき', 'かぜ', 'くもり'], 'answer': 3}]},
        {'status': 'needs-ocr', 'questions': [
            {'id': 'c-1', 'stem': 'つぎの文の意味はどれですか。', 'options': ['あめ', 'ゆき', 'かぜ', 'くもり'], 'answer': 4}]},
    ]
    conflicts = v.detect_answer_conflicts(fake)
    check('答案冲突被检出并阻止自动导入', len(conflicts) == 1 and conflicts[0]['action'] == 'blocked-auto-import',
          conflicts)
    check('无冲突资料返回空', v.detect_answer_conflicts([fake[0]]) == [])

    # 词汇抽取
    vocab = load(os.path.join(EXTRACTED, 'vocabulary.json'))['words']
    check('抽取词形 2456', len(vocab) == 2456, len(vocab))
    check('每词都有出现次数与来源资料', all(w.get('count') and w.get('materials') for w in vocab))
    option_only = [w for w in vocab if (w.get('roles') or {}).get('option') and not (w.get('roles') or {}).get('stem')
                   and not (w.get('roles') or {}).get('answer')]
    check('错误选项词汇被单独抽取', len(option_only) > 100, len(option_only))
    inflected = [w for w in vocab if w.get('inflections')]
    sample = ''
    if inflected and inflected[0].get('surfaces'):
        sample = inflected[0]['spelling'] + '<-' + str(inflected[0]['surfaces'][0][0])
    check('活用形与基本形关联', len(inflected) > 50, '%d 例，如 %s' % (len(inflected), sample))
    surfaces_ok = all(w.get('surfaces') for w in vocab)
    check('保留原始出现形式', surfaces_ok)

    new = load(os.path.join(EXTRACTED, 'new-words.json'))['words']
    check('新词 567', len(new) == 567, len(new))
    dkey = set((w['spelling'], w['kana'], w.get('pos')) for w in new)
    check('新词去重后无重复条目', len(dkey) == len(new), '%d/%d' % (len(dkey), len(new)))
    nid = set(w['id'] for w in new)
    check('新词 ID 唯一', len(nid) == len(new))
    zh = [w for w in new if (w.get('zh') or '').strip()]
    check('新词中文释义来自词典', len(zh) >= 300, len(zh))
    no_zh_ids = set(w['id'] for w in new if not (w.get('zh') or '').strip())
    check('产物文件存在', os.path.getsize(os.path.join(ROOT, 'data', 'jlpt-exam.js')) > 100000,
          os.path.getsize(os.path.join(ROOT, 'data', 'jlpt-exam.js')))

    # 语法与搭配
    gram = load(os.path.join(EXTRACTED, 'grammar.json'))
    check('语法库 37 条 / 命中 19', gram.get('bank_size') == 37 and len(gram.get('occurrences') or []) == 19,
          '%s / %s' % (gram.get('bank_size'), len(gram.get('occurrences') or [])))
    linked = [g for g in gram.get('occurrences') or [] if g.get('question_ids')]
    check('语法命中均关联题目', len(linked) == 19, len(linked))
    check('语法候选均来自句式标记', len(gram.get('candidates') or []) >= 40, len(gram.get('candidates') or []))
    check('固定搭配候选', len(gram.get('collocations') or []) == 22, len(gram.get('collocations') or []))

    # 产物一致性（data/jlpt-exam.js 的统计应与抽取结果一致）
    raw = open(os.path.join(ROOT, 'data', 'jlpt-exam.js'), encoding='utf-8').read()
    start = raw.index('W.JLPT_EXAM = ') + len('W.JLPT_EXAM = ')
    end = raw.rindex(';\n})(window.WF')
    data = json.loads(raw[start:end])
    t = data['stats']['totals']
    check('产物统计与抽取一致', t['words'] == len(vocab) and t['newWords'] == len(new)
          and t['questions'] == len(qs) and t['sources'] == 70,
          '%s' % {k: t[k] for k in ('sources', 'questions', 'words', 'newWords', 'newWordsPending')})
    pending = [w for w in data['review']['newWords'] if w['reviewStatus'] == 'pending']
    check('产物审核队列与状态一致', len(pending) == t['newWordsPending'] and t['newWordsImported'] == len(new) - len(pending),
          '%d pending / %d imported' % (len(pending), t['newWordsImported']))
    check('未标注中文的新词不自动导入',
          all(w['reviewStatus'] == 'pending' for w in data['review']['newWords'] if not (w.get('zh') or '').strip()),
          len(no_zh_ids))
    # 版权边界：资料条目只有元数据（题数/答案数为整数），题面字段不得进入公开产物
    leak = [m['id'] for m in data['materials']
            if set(m) & {'stem', 'options', 'passage', 'text', 'answer_text'}
            or not isinstance(m.get('questions'), int) or not isinstance(m.get('answered'), int)]
    check('公开产物不含题干原文', not leak and 'questions' not in data and 'answers' not in data
          and 'q-jlpt' not in raw, leak[:5])
    check('来源许可均已登记', all(s.get('license', {}).get('name') for s in data['sources']))
    check('构建运行日志存在', len(data['build']['runs']) >= 5, [r['step'] for r in data['build']['runs']])

    print(json.dumps({'passed': len(passed), 'failed': len(failed), 'failed_names': failed}, ensure_ascii=False))
    return 0 if not failed else 1


if __name__ == '__main__':
    sys.exit(main())
