# -*- coding: utf-8 -*-
"""JLPT 考试语料：核验与去重。

输入：
  tools/jlpt/parsed/*.json          题目解析结果（含官方答案索引）
  tools/jlpt/extracted/vocabulary.json  词汇抽取结果
  tools/jlpt/extracted/new-words.json   新词候选
  tools/jlpt/extracted/grammar.json     语法与搭配抽取结果
  tools/jlpt/registry.json              采集登记（哈希/状态）
  tools/jlpt/sources.json               来源与许可

输出：
  tools/jlpt/extracted/validation.json   答案核验、去重、冲突记录
  tools/jlpt/extracted/review-queue.json 待审核队列（B/C/D 级）

原则：
  - 官方答案表 > 授权资料答案 > 可靠解析 > AI > 人工；本轮只有官方答案表。
  - 冲突必须标记并阻止自动导入，不做静默择一。
  - 新词与现有词库冲突时不覆盖原词条，只建立关联或进入审核。
"""
import json
import os
import re
import sys
import collections
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
JLPT = os.path.join(ROOT, 'tools', 'jlpt')
PARSED = os.path.join(JLPT, 'parsed')
EXTRACTED = os.path.join(JLPT, 'extracted')

KNOWN_TYPES = {
    'kanji_reading', 'orthography', 'usage', 'context_fill', 'paraphrase',
    'grammar_fill', 'sentence_order', 'text_grammar', 'reading', 'listening',
}


def load(name, default=None):
    path = os.path.join(EXTRACTED, name)
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def load_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def load_existing_spellings():
    """现有日语词库的拼写/假名集合（只读，用于冲突检测）。"""
    spell, kana = {}, {}
    cpath = os.path.join(ROOT, 'data', 'corpus-ja.js')
    ipath = os.path.join(ROOT, 'data', 'corpus-index.js')
    try:
        raw = open(cpath, encoding='utf-8').read()
        arr = json.loads(re.search(r'W\.JA_CORPUS\s*=\s*(\[.*?\]);', raw, re.S).group(1))
        for t in arr:
            spell.setdefault(t[1], []).append((t[0], t[2]))
            kana.setdefault(t[2], []).append((t[0], t[1]))
        raw2 = open(ipath, encoding='utf-8').read()
        obj = json.loads(re.search(r'W\.CORPUS_EXTRAS\s*=\s*(\{.*\});', raw2, re.S).group(1))
        for t in obj.get('jaTopicCorpus', []):
            spell.setdefault(t[1], []).append((t[0], t[2]))
            kana.setdefault(t[2], []).append((t[0], t[1]))
    except Exception as exc:  # 只读校验，失败不影响主流程
        print('[warn] existing corpus load failed:', exc, file=sys.stderr)
    return spell, kana


def question_fingerprint(q):
    """题干 + 选项的内容指纹；用于跨资料识别同一道题。"""
    opts = q.get('options') or []
    return re.sub(r'\s+', '', (q.get('stem') or '')) + '||' + '|'.join(
        re.sub(r'\s+', '', o or '') for o in opts)


def detect_answer_conflicts(materials):
    """跨资料答案核验。

    同一题干与选项在不同资料中给出不同答案时，返回冲突记录并标记
    blocked-auto-import（不做静默择一）。声称来源不可靠的材料应事先排除。
    """
    fingerprint = {}
    conflicts = []
    for m in materials:
        if m.get('status') == 'needs-ocr':
            continue
        for q in m.get('questions') or []:
            opts = q.get('options') or []
            ans = q.get('answer')
            if not isinstance(ans, int) or not opts or ans < 1 or ans > len(opts):
                continue
            fp = question_fingerprint(q)
            if len(fp) <= 12:
                continue
            prev = fingerprint.get(fp)
            if prev and prev['answer'] != ans:
                conflicts.append({
                    'kind': 'answer-conflict',
                    'question_id': q.get('id'), 'other_id': prev['id'],
                    'answer': ans, 'other_answer': prev['answer'],
                    'action': 'blocked-auto-import'
                })
            else:
                fingerprint[fp] = {'id': q.get('id'), 'answer': ans}
    return conflicts


def main():
    materials = []
    for name in sorted(os.listdir(PARSED)):
        if not name.startswith('jlpt-') or not name.endswith('.json'):
            continue
        materials.append(load_json(os.path.join(PARSED, name)))

    issues = []
    answer_stats = collections.Counter()
    type_stats = collections.Counter()
    level_stats = collections.Counter()
    question_ids = collections.Counter()
    conflicts = detect_answer_conflicts(materials)

    for m in materials:
        mid = m.get('material_id')
        level = m.get('level')
        level_stats[level] += 1
        if m.get('status') == 'needs-ocr':
            issues.append({
                'kind': 'needs-ocr', 'material_id': mid,
                'detail': '扫描件无文本层（text_chars 不足），需 OCR 后再解析；未伪造题目。'
            })
            continue
        for q in m.get('questions') or []:
            qid = q.get('id')
            question_ids[qid] += 1
            answer_stats['total'] += 1
            type_stats[q.get('type')] += 1
            if q.get('type') not in KNOWN_TYPES:
                issues.append({'kind': 'unknown-type', 'question_id': qid, 'detail': q.get('type')})
            opts = q.get('options') or []
            ans = q.get('answer')
            if not opts:
                answer_stats['no-option'] += 1
                issues.append({'kind': 'missing-option', 'question_id': qid,
                               'detail': '题目无选项（听力选项为图片或版式未识别）'})
                continue
            if not isinstance(ans, int) or ans < 1 or ans > len(opts):
                answer_stats['answer-invalid'] += 1
                issues.append({'kind': 'answer-invalid', 'question_id': qid,
                               'detail': '答案索引 %r 不在 1..%d' % (ans, len(opts))})
                continue
            if not (opts[ans - 1] or '').strip():
                # 听力选项为图片，版面上只有空占位；答案索引本身有效，不算数据错误
                if 'options-incomplete' in (q.get('flags') or []):
                    answer_stats['image-options'] += 1
                else:
                    answer_stats['answer-empty'] += 1
                    issues.append({'kind': 'answer-empty', 'question_id': qid,
                                   'detail': '答案对应选项文本为空'})
                continue
            answer_stats['verified'] += 1

    for qid, n in question_ids.items():
        if n > 1:
            issues.append({'kind': 'duplicate-question-id', 'question_id': qid, 'detail': '出现 %d 次' % n})

    # ---------------- 新词去重与冲突 ----------------
    vocab = load('vocabulary.json', {'words': []})['words']
    new = load('new-words.json', {'words': []})['words']
    by_id = {w['word_id']: w for w in vocab if w.get('word_id')}
    spell, kana = load_existing_spellings()

    seen_new = {}
    review = []
    auto_import = []
    dup_new = []
    for w in new:
        wid = w['id']
        sp, kn, pos = w['spelling'], w['kana'], w.get('pos')
        dkey = (sp, kn, pos)
        if dkey in seen_new:
            dup_new.append({'id': wid, 'duplicate_of': seen_new[dkey], 'spelling': sp, 'kana': kn})
            continue
        seen_new[dkey] = wid

        flags = []
        link = None
        # 同名不同读音：同形词/多义词，不能直接合并，进审核
        if sp in spell:
            others = [(i, k) for i, k in spell[sp] if k != kn]
            if others:
                flags.append('homograph')
                link = others[0][0]
        # 同音不同表记：同一个词的不同书写形式，建立关联而不是新建重复条目
        elif kn in kana:
            others = [(i, s) for i, s in kana[kn] if s != sp]
            if others:
                flags.append('orthographic-variant')
                link = others[0][0]
        if not (w.get('zh') or '').strip():
            flags.append('no-zh')

        conf = w.get('confidence') or 'C'
        if conf == 'B' and 'homograph' not in flags:
            auto_import.append(wid)
            review_status = 'auto-imported'
        else:
            review_status = 'pending'
        item = {
            'kind': 'new-word', 'id': wid,
            'spelling': sp, 'kana': kn, 'pos': pos, 'level': w.get('level'),
            'levels': (by_id.get(wid) or {}).get('levels') or [],
            'types': (by_id.get(wid) or {}).get('types') or [],
            'zh': w.get('zh') or '',
            'senses': w.get('senses') or [],
            'source': w.get('source'), 'license': w.get('license'),
            'confidence': conf, 'flags': flags, 'linked_word_id': link,
            'review_status': review_status
        }
        # 已存在于现有词库的同形词不重复导入
        if sp in spell and not flags:
            item['flags'].append('exists-in-corpus')
            item['review_status'] = 'linked'
            link = spell[sp][0][0]
            item['linked_word_id'] = link
        review.append(item)

    # ---------------- 语法与搭配核验 ----------------
    gram = load('grammar.json', {})
    grammar_occurrences = gram.get('occurrences') or []
    for g in grammar_occurrences:
        if not g.get('question_ids'):
            issues.append({'kind': 'grammar-unlinked', 'detail': g.get('grammar_id')})
    collocations = []
    for c in gram.get('collocations') or []:
        # 固定搭配证据不足（少于 2 题）不进入导入，只作为候选
        n = c.get('questions') or c.get('count') or 0
        status = 'pending' if n < 2 else 'pending-review'
        collocations.append(dict(c, confidence='C', review_status=status))

    validation = {
        'generated_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'materials': len(materials),
        'levels': dict(level_stats),
        'types': dict(type_stats),
        'answers': dict(answer_stats),
        'answer_conflicts': conflicts,
        'duplicate_question_ids': [q for q, n in question_ids.items() if n > 1],
        'new_words': {
            'total': len(new),
            'auto_import': len(auto_import),
            'pending_review': sum(1 for r in review if r['review_status'] == 'pending'),
            'linked_existing': sum(1 for r in review if r['review_status'] == 'linked'),
            'duplicates': dup_new,
            'homographs': sum(1 for r in review if 'homograph' in r['flags']),
            'orthographic_variants': sum(1 for r in review if 'orthographic-variant' in r['flags']),
            'without_zh': sum(1 for r in review if 'no-zh' in r['flags']),
        },
        'grammar': {
            'bank': gram.get('bank_size'),
            'matched': len(grammar_occurrences),
            'candidates': len(gram.get('candidates') or []),
            'collocations': len(collocations),
        },
        'issues': issues,
        'policy': {
            'answer_priority': ['official-answer-table', 'licensed-material', 'trusted-analysis', 'ai', 'human'],
            'auto_import_grades': ['A', 'B'],
            'blocked_grades': ['C', 'D'],
            'note': '重复导入幂等；现有词条释义与读音不被覆盖；来源不明或答案冲突一律阻断自动导入。'
        }
    }

    queue = {
        'generated_at': validation['generated_at'],
        'new_words': review,
        'grammar_candidates': gram.get('candidates') or [],
        'collocations': collocations,
        'issues': issues,
        'answer_conflicts': conflicts
    }

    with open(os.path.join(EXTRACTED, 'validation.json'), 'w', encoding='utf-8') as f:
        json.dump(validation, f, ensure_ascii=False, indent=1)
    with open(os.path.join(EXTRACTED, 'review-queue.json'), 'w', encoding='utf-8') as f:
        json.dump(queue, f, ensure_ascii=False, indent=1)

    print(json.dumps({
        'materials': validation['materials'],
        'answers': validation['answers'],
        'answer_conflicts': len(conflicts),
        'new_words': validation['new_words'],
        'grammar': validation['grammar'],
        'issues': len(issues)
    }, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
