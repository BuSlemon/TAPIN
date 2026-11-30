# -*- coding: utf-8 -*-
"""JLPT 考试语料：生成前端数据产物 data/jlpt-exam.js。

输入：
  tools/jlpt/sources.json            来源登记与许可
  tools/jlpt/registry.json           采集登记（哈希/状态/时间）
  tools/jlpt/parsed/*.json           题目解析结果
  tools/jlpt/extracted/*.json        抽取、核验结果
输出：
  data/jlpt-exam.js                  W.JLPT_EXAM（来源、资料、统计、词汇考试关联、新词、语法关联、待审核）

版权边界：产物只包含派生知识（词条、语法事实、标签、计数、来源元数据），
不包含题干、选项、阅读或听力原文。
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
OUT = os.path.join(ROOT, 'data', 'jlpt-exam.js')

TYPE_ZH = {
    'kanji_reading': '汉字读音', 'orthography': '汉字书写', 'usage': '词语用法',
    'context_fill': '文脉填空', 'paraphrase': '近义表达', 'grammar_fill': '语法选择',
    'sentence_order': '句子排序', 'text_grammar': '文章语法', 'reading': '阅读理解',
    'listening': '听力理解'
}
SECTION_ZH = {'v': '文字词汇', 'g': '语法', 'r': '阅读', 'l': '听力'}


def load(path, default=None):
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def js(data, indent=1):
    """紧凑但可读的 JS 字面量：中文不转义，减少体积。"""
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'))


def main():
    sources_raw = load(os.path.join(JLPT, 'sources.json'), {'sources': []})
    registry = load(os.path.join(JLPT, 'registry.json'), {'sources': {}})
    vocab = load(os.path.join(EXTRACTED, 'vocabulary.json'), {'words': []})['words']
    new_words = load(os.path.join(EXTRACTED, 'new-words.json'), {'words': []})['words']
    grammar = load(os.path.join(EXTRACTED, 'grammar.json'), {})
    validation = load(os.path.join(EXTRACTED, 'validation.json'), {})
    summary = load(os.path.join(EXTRACTED, 'summary.json'), {})
    review = load(os.path.join(EXTRACTED, 'review-queue.json'), {})

    src_by_id = {s['id']: s for s in sources_raw.get('sources', [])}
    reg = registry.get('sources', {})

    # ---------------- 来源 ----------------
    sources = []
    for sid, s in src_by_id.items():
        r = reg.get(sid, {})
        lic = s.get('license') or {}
        sources.append({
            'id': sid,
            'name': s.get('name'),
            'kind': s.get('kind'),
            'official': bool(s.get('official')),
            'url': s.get('url'),
            'fileName': s.get('file_name'),
            'level': s.get('level'),
            'year': s.get('year'),
            'section': s.get('section_zh'),
            'license': {
                'name': lic.get('name'),
                'type': lic.get('type'),
                'usage': lic.get('usage'),
                'redistributeText': bool(lic.get('redistribute_text'))
            },
            'status': r.get('status') or s.get('status'),
            'lastCheckedAt': r.get('last_checked_at'),
            'lastSuccessAt': r.get('last_success_at'),
            'sha256': r.get('sha256'),
            'contentVersion': r.get('content_version'),
            'bytes': r.get('bytes'),
            'error': r.get('error')
        })
    sources.sort(key=lambda x: (x['year'] or 0, x['id']))

    # ---------------- 资料（解析层） ----------------
    parsed = []
    for name in sorted(os.listdir(PARSED)):
        if not name.startswith('jlpt-') or not name.endswith('.json'):
            continue
        parsed.append(load(os.path.join(PARSED, name)))
    parsed_by_id = {p['material_id']: p for p in parsed}

    materials = []
    for sid, s in src_by_id.items():
        r = reg.get(sid, {})
        p = parsed_by_id.get(sid)
        qs = (p or {}).get('questions') or []
        answered = sum(1 for q in qs if isinstance(q.get('answer'), int) and q.get('answer') > 0)
        year = s.get('year') or 0
        if year == 2012:
            # 2012 官方样题全部为扫描件（文本层字符数 141–310），需 OCR；未伪造题目
            status = 'needs-ocr'
        elif p and qs:
            status = 'parsed'
        elif p:
            status = 'needs-ocr'
        elif s.get('section_zh') in ('答案', '听力原文', '答题卡'):
            status = 'reference'  # 辅助资料：用于答案核对，不单独成题
        elif r:
            status = 'collected'
        else:
            status = 'registered'
        materials.append({
            'id': sid,
            'sourceId': sid,
            'name': s.get('name'),
            'level': s.get('level'),
            'year': s.get('year'),
            'section': s.get('section_zh'),
            'questions': len(qs),
            'answered': answered,
            'status': status,
            'sha256': r.get('sha256'),
            'bytes': r.get('bytes'),
            'parsedAt': (p or {}).get('parsed_at'),
            'pages': (p or {}).get('pages')
        })
    mat_idx = {m['id']: i for i, m in enumerate(materials)}

    # ---------------- 题目统计 ----------------
    level_q = collections.Counter()
    type_q = collections.Counter()
    level_type = collections.defaultdict(collections.Counter)
    qids = set()
    for p in parsed:
        for q in p.get('questions') or []:
            qids.add(q['id'])
            level_q[q['level']] += 1
            type_q[q['type']] += 1
            level_type[q['level']][q['type']] += 1

    # ---------------- 词汇索引 ----------------
    # 紧凑格式：[等级, 题型, [题干,选项,答案] 次数, 总次数, 题目数, 资料下标]
    index = {}
    for w in vocab:
        wid = w.get('word_id')
        if not wid:
            continue
        idx = [
            sorted(w.get('levels') or []),
            sorted(w.get('types') or []),
            [(w.get('roles') or {}).get('stem', 0),
             (w.get('roles') or {}).get('option', 0),
             (w.get('roles') or {}).get('answer', 0)],
            w.get('count') or 0,
            w.get('questions') or 0,
            sorted({mat_idx[m] for m in (w.get('materials') or []) if m in mat_idx})
        ]
        index[wid] = idx

    # 新词只保留审核通过（B 级且带中文释义）的条目；C 级留在待审核队列
    review_map = {it['id']: it for it in (review.get('new_words') or [])}
    new_out = []
    for w in new_words:
        item = review_map.get(w['id']) or {}
        st = item.get('review_status')
        if st != 'auto-imported':
            continue
        new_out.append({
            'id': w['id'],
            'spelling': w['spelling'],
            'kana': w['kana'],
            'romaji': w.get('romaji'),
            'pos': w.get('pos'),
            'level': w.get('level'),
            'levelSource': 'exam-context',
            'senses': w.get('senses') or [],
            'zh': w.get('zh') or '',
            'source': w.get('source'),
            'license': w.get('license'),
            'confidence': w.get('confidence') or 'B',
            'reviewStatus': 'auto-imported',
            'dicts': ['ja-unrated'],
            'exam': index.get(w['id'])
        })

    # ---------------- 语法与搭配 ----------------
    g_links = []
    for o in grammar.get('occurrences') or []:
        g_links.append({
            'id': o.get('grammar_id'),
            'name': o.get('name'),
            'level': o.get('level'),
            'count': o.get('count'),
            'questions': o.get('questions'),
            'levels': o.get('levels'),
            'types': o.get('types'),
            'materials': sorted({mat_idx[m] for m in (o.get('materials') or []) if m in mat_idx})
        })

    # ---------------- 统计 ----------------
    by_level = {}
    for lv in ['N1', 'N2', 'N3', 'N4', 'N5']:
        words = sum(1 for w in vocab if lv in (w.get('levels') or []))
        gram = sum(1 for g in g_links if lv in ((g.get('levels') or [])))
        by_level[lv] = {
            'questions': level_q.get(lv, 0),
            'words': words,
            'grammar': gram,
            'materials': sum(1 for m in materials if m['level'] == lv and m['status'] == 'parsed')
        }
    by_type = {}
    for t, n in type_q.items():
        by_type[t] = {
            'zh': TYPE_ZH.get(t, t),
            'questions': n,
            'words': sum(1 for w in vocab if t in (w.get('types') or [])),
            'grammar': sum(1 for g in g_links if t in (g.get('types') or []))
        }
    roles = collections.Counter()
    for w in vocab:
        for k, v in (w.get('roles') or {}).items():
            roles[k] += v

    def pack(w):
        return {
            'id': w.get('word_id'), 'spelling': w.get('spelling'), 'kana': w.get('kana'),
            'pos': w.get('pos'), 'count': w.get('count'), 'questions': w.get('questions'),
            'roles': w.get('roles'), 'levels': w.get('levels'), 'types': w.get('types'),
            'zh': w.get('zh') or ''
        }

    def top(pred, n=40, score=None):
        rows = [w for w in vocab if pred(w)]
        if score:
            rows.sort(key=lambda w: (-score(w), w.get('spelling') or ''))
        else:
            rows.sort(key=lambda w: (-(w.get('count') or 0), w.get('spelling') or ''))
        return [pack(w) for w in rows[:n]]

    def wrong_role(w):
        """错误选项出现次数 = 选项位置出现 - 正确答案位置出现（同一词在正确选项中已计入 answer）。"""
        r = w.get('roles') or {}
        return max(0, (r.get('option') or 0) - (r.get('answer') or 0))

    top_words = top(lambda w: (w.get('count') or 0) > 0)
    top_answer = top(lambda w: ((w.get('roles') or {}).get('answer') or 0) > 0, 30,
                     score=lambda w: ((w.get('roles') or {}).get('answer') or 0))
    top_option = top(lambda w: wrong_role(w) >= 2, 30, score=wrong_role)
    top_grammar = sorted(g_links, key=lambda g: -(g.get('count') or 0))

    cross = [w for w in vocab if len(w.get('materials') or []) >= 2]
    stats = {
        'totals': {
            'sources': len(sources),
            'materials': len(materials),
            'materialsParsed': sum(1 for m in materials if m['status'] == 'parsed'),
            'materialsNeedsOcr': sum(1 for m in materials if m['status'] == 'needs-ocr'),
            'materialsReference': sum(1 for m in materials if m['status'] == 'reference'),
            'questions': len(qids),
            'answersVerified': sum(1 for p in parsed for q in (p.get('questions') or [])
                                   if isinstance(q.get('answer'), int) and q.get('answer') > 0),
            'words': len(vocab),
            'existingWords': sum(1 for w in vocab if w.get('existing')),
            'newWords': len(new_words),
            'newWordsWithZh': sum(1 for w in new_words if (w.get('zh') or '').strip()),
            'newWordsImported': len(new_out),
            'newWordsPending': len(review.get('new_words') or []) - len(new_out),
            'grammarBank': grammar.get('bank_size'),
            'grammarMatched': len(g_links),
            'grammarCandidates': len(grammar.get('candidates') or []),
            'collocations': len(grammar.get('collocations') or []),
            'answerConflicts': len(validation.get('answer_conflicts') or []),
            'missingRate': round((len(new_words) / len(vocab)) if vocab else 0, 4),
            'crossMaterialWords': len(cross)
        },
        'roles': dict(roles),
        'byLevel': by_level,
        'byType': by_type,
        'topWords': top_words,
        'topAnswerWords': top_answer,
        'topOptionWords': top_option,
        'topGrammar': [{
            'id': g['id'], 'name': g['name'], 'level': g['level'],
            'count': g['count'], 'questions': g['questions']
        } for g in top_grammar[:20]],
        'disclaimer': '统计仅表示当前已采集资料中的出现频率，不等于官方出题概率，也不能推断未来考试。'
    }

    # ---------------- 构建记录 ----------------
    def mtime(rel):
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p):
            return None
        return datetime.fromtimestamp(os.path.getmtime(p), timezone.utc).isoformat(timespec='seconds')

    runs = [
        {'step': 'discover', 'at': mtime('tools/jlpt/sources.json'), 'detail': '%d 个官方样题来源登记' % len(sources)},
        {'step': 'collect', 'at': mtime('tools/jlpt/registry.json'),
         'detail': '%d 份 PDF 下载并记录 SHA-256' % sum(1 for v in reg.values() if v.get('sha256'))},
        {'step': 'parse', 'at': mtime('tools/jlpt/parsed'),
         'detail': '%d 份资料解析，%d 题关联官方答案' % (len(parsed), stats['totals']['answersVerified'])},
        {'step': 'extract', 'at': mtime('tools/jlpt/extracted/summary.json'),
         'detail': '%d 个词形，其中 %d 个为词库缺失' % (len(vocab), len(new_words))},
        {'step': 'validate', 'at': mtime('tools/jlpt/extracted/validation.json'),
         'detail': '答案冲突 %d，待审核 %d' % (len(validation.get('answer_conflicts') or []),
                                        stats['totals']['newWordsPending'])},
        {'step': 'build', 'at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
         'detail': '生成 data/jlpt-exam.js'}
    ]

    payload = {
        'meta': {
            'generatedAt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
            'pipeline': 'tools/jlpt（discover → collect → parse → extract → validate → build）',
            'version': '1.0.0',
            'policy': {
                'sourceLicense': 'JLPT 官方公开样题（Japan Foundation / JEES 著作权）',
                'usage': 'internal-analysis-only',
                'redistributeText': False,
                'note': '仅发布派生知识（词条、语法事实、标签、计数与来源元数据）；题干、选项、阅读与听力原文不入库、不展示。',
                'answerPriority': ['official-answer-table', 'licensed-material', 'trusted-analysis', 'ai', 'human']
            },
            'disclaimer': stats['disclaimer']
        },
        'sources': sources,
        'materials': materials,
        'stats': stats,
        'index': index,
        'newWords': new_out,
        'grammar': {
            'links': g_links,
            'candidates': [
                {'pattern': c.get('pattern'), 'count': c.get('count'),
                 'levels': c.get('levels'), 'types': c.get('types'),
                 'reviewStatus': c.get('review_status'), 'confidence': c.get('confidence')}
                for c in (grammar.get('candidates') or [])
            ],
            'collocations': [
                {'noun': c.get('noun'), 'particle': c.get('particle'), 'verb': c.get('verb'),
                 'count': c.get('count'), 'levels': c.get('levels'),
                 'reviewStatus': c.get('review_status'), 'confidence': c.get('confidence')}
                for c in (grammar.get('collocations') or [])
            ]
        },
        'review': {
            'newWords': [{
                'id': it['id'], 'spelling': it['spelling'], 'kana': it['kana'],
                'pos': it['pos'], 'level': it.get('level'),
                'levels': it.get('levels'), 'types': it.get('types'),
                'zh': it.get('zh'), 'senses': it.get('senses'),
                'confidence': it.get('confidence'), 'flags': it.get('flags'),
                'linkedWordId': it.get('linked_word_id'),
                'reviewStatus': it.get('review_status'),
                'exam': index.get(it['id']),
                'materials': (index.get(it['id']) or [None] * 6)[5] if it['id'] in index else [],
                'source': it.get('source'), 'license': it.get('license')
            } for it in (review.get('new_words') or [])],
            'issues': validation.get('issues') or [],
            'answerConflicts': validation.get('answer_conflicts') or []
        },
        'build': {'runs': runs, 'summary': summary}
    }

    header = (
        '/* TAPIN JLPT 考试语料产物 —— 构建期生成，请勿手改。\n'
        ' * 生成命令：python tools/jlpt/build_data.py\n'
        ' * 来源：JLPT 官方公开样题（Japan Foundation / JEES 著作权）。\n'
        ' * 版权边界：仅派生知识（词条/语法事实/标签/计数/来源元数据），不含题干、选项、阅读与听力原文。\n'
        ' * 重新生成需要 tools/jlpt 管线与本地资料缓存；运行时只读取本文件的真实统计。\n'
        ' */\n'
    )
    body = (
        '(function (W) {\n'
        "  'use strict';\n"
        '  W.JLPT_EXAM = ' + js(payload) + ';\n'
        '})(window.WF = window.WF || {});\n'
    )
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(header + body)

    size = os.path.getsize(OUT)
    print(json.dumps({
        'out': os.path.relpath(OUT, ROOT),
        'bytes': size,
        'sources': len(sources),
        'materials': len(materials),
        'new_words_imported': len(new_out),
        'pending_review': stats['totals']['newWordsPending'],
        'index': len(index),
        'top_word': top_words[0]['spelling'] if top_words else None
    }, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
