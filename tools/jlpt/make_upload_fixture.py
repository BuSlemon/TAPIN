#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从已解析的官方样题生成上传测试用 TXT（仅本地测试，不发布原文）。

题目、选项与答案均来自 tools/jlpt/parsed/jlpt-official-2018-n5-v.json
（答案为官方答案表，answer_source=official-answer-table）。
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'parsed', 'jlpt-official-2018-n5-v.json')
OUT_DIR = os.path.join(HERE, '.cache', 'ui')
OUT = os.path.join(OUT_DIR, 'n5-v-upload-sample.txt')


def main():
    with open(SRC, encoding='utf-8') as f:
        data = json.load(f)
    picked = [q for q in data['questions'] if q.get('answer') and len(q.get('options') or []) == 4][:8]
    lines = ['JLPT N5 言語知識（文字・語彙） 公式サンプル（ローカル検証用）', '']
    answer_seq = []
    for q in picked:
        lines.append('問題%d' % q['problem'])
        lines.append('%d. %s' % (q['number'], q['stem']))
        for i, opt in enumerate(q['options'], 1):
            lines.append('%d. %s' % (i, opt))
        lines.append('')
        answer_seq.append(q['answer'])
    lines.append('答え')
    lines.append(' '.join(str(a) for a in answer_seq))
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    print(json.dumps({'out': OUT, 'questions': len(picked), 'answers': answer_seq}, ensure_ascii=False))


if __name__ == '__main__':
    main()
