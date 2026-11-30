#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JLPT 试题结构解析器（构建期）

能力：
  - 解析官方样题答案 PDF：按「言語知識（文字・語彙・文法）・読解」「聴解」分组，
    提取 問題N → 题号 → 正确答案，并识别「例」。
  - 解析题目 PDF：基于 PyMuPDF 的版面坐标，过滤振假名/页眉页脚/侧栏，
    识别 問題N 小节、题号、四个选项，并把答案与题目稳定关联。
  - 对扫描版（2012）不伪装成功：标记 needs-ocr，交由 OCR 阶段处理。
  - 输出内部解析结果（含原文，仅本地分析，不进入公开词库）。

用法：
  python tools/jlpt/parse.py                 # 解析全部可解析材料
  python tools/jlpt/parse.py --only jlpt-official-2018-n5-v
  python tools/jlpt/parse.py --debug ...     # 打印逐题摘要
"""
import argparse
import glob
import json
import os
import re
import sys
from datetime import datetime, timezone

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.cache')
FILES = os.path.join(CACHE, 'files')
OUT = os.path.join(HERE, 'parsed')
REGISTRY = os.path.join(HERE, 'registry.json')

PUA_RE = re.compile(u'[\u0002-\u001f]')
NUM_CHARS = u'0123456789０１２３４５６７８９'
ZENKAKU = {u'０': '0', u'１': '1', u'２': '2', u'３': '3', u'４': '4',
           u'５': '5', u'６': '6', u'７': '7', u'８': '8', u'９': '9'}


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def load_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def save_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def ascii_num(text):
    text = PUA_RE.sub('', text or '').strip()
    for z, a in ZENKAKU.items():
        text = text.replace(z, a)
    return text


def is_number_token(text):
    t = ascii_num(text)
    return bool(t) and t.isdigit() and len(t) <= 3


def token_int(text):
    t = ascii_num(text)
    return int(t) if t.isdigit() else None


def is_pua_token(text):
    return bool(text) and all(u'\u0002' <= c <= u'\u001f' for c in text)


def clean_text(text):
    text = PUA_RE.sub('', text or '')
    text = text.replace(u'\u3000', ' ')
    text = re.sub(r'\s+', ' ', text).strip()
    return text


def page_rows(page):
    """把页面文本按视觉行聚合：过滤振假名、页眉页脚、竖排侧栏。"""
    spans = []
    d = page.get_text('dict')
    for block in d.get('blocks') or []:
        if block.get('type') != 0:
            continue
        for line in block.get('lines') or []:
            for span in line.get('spans') or []:
                text = span.get('text') or ''
                if not text.strip():
                    continue
                x0, y0, x1, y1 = span['bbox']
                size = span.get('size') or 0
                if y1 < 40 or y0 > 788:
                    continue
                if size < 7.4:
                    continue
                if x1 < 42:
                    continue
                if x0 > 556 and len(text.strip()) <= 2:
                    continue
                cy = (y0 + y1) / 2.0
                spans.append({'text': text, 'x0': x0, 'x1': x1, 'y0': y0, 'y1': y1,
                              'cy': cy, 'size': size})
    spans.sort(key=lambda s: (s['cy'], s['x0']))
    rows = []
    for s in spans:
        if rows and abs(rows[-1]['cy'] - s['cy']) <= 3.2:
            rows[-1]['segs'].append(s)
            rows[-1]['cy'] = (rows[-1]['cy'] + s['cy']) / 2.0
        else:
            rows.append({'cy': s['cy'], 'segs': [s]})
    for r in rows:
        r['segs'].sort(key=lambda s: s['x0'])
        r['text'] = ' '.join(clean_text(s['text']) for s in r['segs'] if clean_text(s['text']))
        r['x0'] = r['segs'][0]['x0']
        r['size'] = max(s['size'] for s in r['segs'])
    return rows


# ------------------------------------------------------------------ 答案表
GROUP_KNOWLEDGE = 'knowledge'
GROUP_LISTENING = 'listening'


def _row_numbers(row, skip_problem_label=True):
    """提取一行的数字段；可跳过「問題N」标签段。返回 (nums, labels)。"""
    nums, labels = [], []
    for s in row['segs']:
        raw = (s['text'] or '').strip()
        if not raw:
            continue
        if skip_problem_label and re.search(u'問\\s*題', raw):
            continue
        if is_number_token(raw):
            nums.append(token_int(raw))
        elif re.fullmatch(u'[（(]\\s*[0-9０-９]+\\s*[）)]', raw):
            labels.append(clean_text(raw))
    return nums, labels


def _block_kind(compact):
    """根据「●言語知識…」表头判断答案表区块类型。"""
    if '聴解' in compact:
        return 'choukai'
    if '文法' in compact and '文字' in compact:
        return 'knowledge'          # N1/N2：文字・語彙・文法・読解 连续编号 1-13
    if '文字' in compact:
        return 'moji'               # N3/N4/N5：文字・語彙独立区块
    if '文法' in compact or '読解' in compact:
        return 'bunpou'             # N3/N4/N5：文法・読解区块，编号重新从 1 开始
    return None


def parse_answer_pdf(path):
    """解析官方正答表，按区块保存。

    版面事实（全部官方样题一致）：题号行在答案行正上方，按列对齐；
    聴解每个 問題 独立编号，且题号行首列可能为「例」。
    N1/N2 的知识部分为单一连续区块（問題1-13）；N3/N4/N5 分为
    「文字・語彙」与「文法・読解」两个区块，各自从 問題1 开始编号。
    問題5（聴解・統合理解）含 (1)(2) 子列，结构不同，单独记录 raw_rows。
    """
    doc = pymupdf.open(path)
    blocks = {}
    kind = None
    problem = None
    pending = None
    pending_example = False
    warnings = []

    def ensure(k):
        if k not in blocks:
            blocks[k] = {'kind': k, 'problems': {}}
        return blocks[k]

    for page in doc:
        for row in page_rows(page):
            text = row['text']
            compact = re.sub(r'\s+', '', text)
            if ('●' in compact or '言語知識' in compact) and row['x0'] < 90:
                k = _block_kind(compact)
                if k:
                    kind = k
                    ensure(kind)
                    problem = None
                    pending = None
                    pending_example = False
                    continue
            if kind is None:
                continue
            m = re.search(u'問\\s*題\\s*([0-9０-９]+)', text)
            if m:
                problem = token_int(m.group(1))
                pending = None
                pending_example = ('例' in compact)
                ensure(kind)['problems'].setdefault(
                    problem, {'numbers': [], 'answers': {}, 'example': False, 'raw_rows': []})
                if pending_example:
                    blocks[kind]['problems'][problem]['example'] = True
            nums, labels = _row_numbers(row)
            if not nums or problem is None:
                continue
            prob = blocks[kind]['problems'][problem]
            # 統合理解（聴解 問題5）：题号与 (1)(2) 子列混排，保留原始行
            if kind == 'choukai' and problem == 5:
                prob['raw_rows'].append({'labels': labels, 'nums': nums})
                warn = '聴解 問題5（統合理解）结构特殊，已记录原始行，不用于题目关联'
                if warn not in warnings:
                    warnings.append(warn)
                continue
            if pending is None:
                pending = list(nums)
                pending_example = pending_example or ('例' in compact)
                prob['numbers'].extend(pending)
            else:
                expected = len(pending)
                if len(nums) == expected:
                    for qno, ans in zip(pending, nums):
                        prob['answers'][str(qno)] = ans
                    pending = None
                elif len(nums) == expected + 1 and pending_example:
                    # 答案行多出的首值是「例」的答案，丢弃
                    for qno, ans in zip(pending, nums[1:]):
                        prob['answers'][str(qno)] = ans
                    pending = None
                else:
                    warnings.append('答案行数量不匹配: %s 問題%s 题号%s 答案%s'
                                    % (kind, problem, pending, nums))
                    pending = None
    return blocks, warnings


def answer_block(blocks, section):
    """按试题册章节取对应答案区块。"""
    if section == 'v':
        return blocks.get('moji') or blocks.get('knowledge') or {}
    if section in ('g', 'r'):
        return blocks.get('bunpou') or blocks.get('knowledge') or {}
    if section == 'l':
        return blocks.get('choukai') or blocks.get('knowledge') or {}
    return blocks.get('knowledge') or {}


# ------------------------------------------------------------------ 题目解析
TYPE_BY_V = {
    1: ('kanji_reading', '汉字读音'),
    2: ('orthography', '汉字书写'),
    3: ('context_fill', '文脉填空'),
    4: ('paraphrase', '近义表达'),
    5: ('usage', '词语用法'),
}


def classify_type(section, problem, instruction_ja):
    inst = instruction_ja or ''
    if section == 'l':
        if '課題' in inst or 'かだい' in inst:
            return 'listening_task', '听力・课题理解'
        if 'ポイント' in inst:
            return 'listening_point', '听力・要点理解'
        if '発話' in inst or 'はつわ' in inst:
            return 'listening_expression', '听力・发话表达'
        if '即時' in inst or 'そくじ' in inst:
            return 'listening_response', '听力・即时应答'
        if '統合' in inst or 'とうごう' in inst:
            return 'listening_integrated', '听力・综合理解'
        return 'listening', '听力理解'
    if section == 'r':
        if '統合' in inst:
            return 'reading_integrated', '阅读・综合理解'
        if '情報' in inst:
            return 'reading_search', '阅读・信息检索'
        if '長文' in inst or '長い' in inst:
            return 'reading_long', '阅读・长文'
        if '中文' in inst:
            return 'reading_medium', '阅读・中文'
        if '短文' in inst or '短い' in inst:
            return 'reading_short', '阅读・短文'
        return 'reading', '阅读理解'
    if section == 'g':
        if '★' in inst or '並べ' in inst or 'ならべ' in inst:
            return 'sentence_order', '句子排序'
        if '文章' in inst or '段落' in inst:
            return 'text_grammar', '文章语法'
        return 'grammar_fill', '语法选择'
    if section == 'v':
        if '読み' in inst or 'よみ' in inst or 'ひらがな' in inst:
            return 'kanji_reading', '汉字读音'
        if '漢字' in inst or 'かんじ' in inst:
            return 'orthography', '汉字书写'
        if '意味' in inst or 'いみ' in inst or '近い' in inst or 'にて' in inst:
            return 'paraphrase', '近义表达'
        if '使い方' in inst or 'つかいかた' in inst or 'つかい' in inst:
            return 'usage', '词语用法'
        if '（' in inst or '(' in inst:
            return 'context_fill', '文脉填空'
        pair = TYPE_BY_V.get(problem)
        if pair:
            return pair
    return 'unknown', '未分类'


TG_MARK_RE = re.compile(u'^[１-４1-4]$')


def is_text_grammar_problem(text):
    """判断 問題N 的指示语是否属于「文章の文法」（文章内空白编号）。

    N1/N2: 文章全体の趣旨/内容を踏まえて
    N3:    文章全体の内容を考えて
    N4:    文章の意味を考えて
    N5:    ぶんしょうのいみをかんがえて（全平假名）
    """
    compact = re.sub(r'\s+', '', text or '')
    if '文章全体' in compact:
        return True
    if ('文章' in compact or 'ぶんしょう' in compact) and (
            '考え' in compact or 'かんがえ' in compact or '意味' in compact or 'いみ' in compact):
        return True
    return False


def section_from_header(text):
    if '聴解' in text:
        return 'l'
    if '読解' in text:
        return 'r'
    if '文法' in text:
        return 'g'
    if '文字' in text and '語彙' in text:
        return 'v'
    return None


def parse_question_pdf(path, level, section, answers, debug=False):
    """返回 (questions, passages, warnings, page_stats)

    版面策略（基于全部官方 2018 样题实测）：
      - 题号是 Type1C 子集字体的 PUA 字形（\\x02-\\x1f），位于页面最左侧标记列；
        字体无 ToUnicode，不能按码位解码，因此按正答表题号序列依次分配。
      - 选项号可能是 PUA 或全角数字，位于题号列右侧；以本页 PUA 最左簇 +9pt 区分。
      - 选项按出现顺序填充 1-4，兼容单行 4 个、2x2、纵向 4 行等布局。
      - 振假名、页眉页脚、竖排侧栏由 page_rows 过滤。
      - 例题区（問題例/解答のしかた/れい/解答用紙）整体跳过，直到出现真实题号。
    """
    doc = pymupdf.open(path)
    material_id = os.path.basename(path).replace('.pdf', '')
    questions, passages, warnings, page_stats = [], [], [], []

    group = GROUP_LISTENING if section == 'l' else GROUP_KNOWLEDGE
    ap = answer_block(answers, section).get('problems', {})
    expected = {p: list(v.get('numbers') or []) for p, v in ap.items()}
    expected_idx = {p: 0 for p in expected}

    problem = None
    problem_instruction = []
    current = None
    passage_buf = []
    example_zone = False
    page_no = 0
    # 文章の文法：题号/空白编号嵌在正文中，选项按题成组排列在后续页面。
    tg = {'active': False, 'problem': None, 'options': [], 'pages': [], 'passage_id': None,
          'groups': 0, 'started': False}
    # 読解：题号/空白标记同形，改用「选项组」锚定题目边界。
    rq = {'text': [], 'options': [], 'opt_x': {}, 'page': 0, 'last_y': None, 'stem': '',
          'vskip': 0}

    def flush_passage():
        nonlocal passage_buf
        text = clean_text(''.join(passage_buf))
        pid = None
        if len(text) >= 12:
            pid = 'psg-%s-%03d' % (material_id, len(passages) + 1)
            passages.append({'id': pid, 'text': text, 'page': page_no, 'problem': problem})
        passage_buf = []
        return pid

    def finish_current():
        nonlocal current
        if not current:
            return
        opts = [re.sub(r'\s+$', '', clean_text(x)) for x in current['options']]
        while len(opts) < 4:
            opts.append('')
        qno = current.get('number')
        qid = 'q-%s-p%s-%s' % (material_id, current['problem'], qno)
        q = {
            'id': qid,
            'material_id': material_id,
            'level': level,
            'section': section,
            'problem': current['problem'],
            'number': qno,
            'page': current['page'],
            'passage_id': current.get('passage_id'),
            'type': None, 'type_zh': None,
            'stem': clean_text(current['stem']),
            'options': opts,
            'answer': current.get('answer'),
            'answer_source': 'official-answer-table' if current.get('answer') else None,
            'answer_confidence': 'A' if current.get('answer') else 'D',
            'review_status': 'auto' if current.get('answer') else 'pending',
            'flags': list(current.get('flags') or []),
        }
        q['type'], q['type_zh'] = classify_type(section, q['problem'], current.get('instruction'))
        questions.append(q)
        current = None

    def tg_finish():
        """把已收集的选项按 4 个一组切成题目，题号按正答表顺序分配。"""
        nonlocal current
        if not tg['active']:
            return
        opts = tg['options']
        prob = tg['problem']
        pages = tg['pages']
        tg['active'] = False
        tg['started'] = False
        if not opts or prob is None:
            return
        expected_list = expected.get(prob) or []
        if len(opts) != len(expected_list) * 4:
            warnings.append('文章の文法 問題%s 选项段数 %d 与正答表题数 %d 不一致（应有 %d 段）'
                            % (prob, len(opts), len(expected_list), len(expected_list) * 4))
        groups = [opts[i:i + 4] for i in range(0, len(opts), 4)]
        for gi, group in enumerate(groups):
            if gi >= len(expected_list):
                break
            qno = expected_list[gi]
            ans = ((ap.get(prob) or {}).get('answers') or {}).get(str(qno))
            q = {
                'id': 'q-%s-p%s-%s' % (material_id, prob, qno),
                'material_id': material_id,
                'level': level,
                'section': section,
                'problem': prob,
                'number': qno,
                'page': pages[gi * 4] if gi * 4 < len(pages) else page_no,
                'passage_id': tg['passage_id'],
                'type': 'text_grammar',
                'type_zh': '文章语法',
                'stem': '',
                'options': list(group) + [''] * max(0, 4 - len(group)),
                'answer': ans,
                'answer_source': 'official-answer-table' if ans else None,
                'answer_confidence': 'A' if ans else 'D',
                'review_status': 'auto' if ans else 'pending',
                'flags': ['stem-from-passage'] + ([] if ans else ['answer-missing']),
            }
            if len([o for o in q['options'] if o]) != 4:
                q['flags'].append('options-incomplete')
            questions.append(q)

    def tg_consume(row):
        """文章の文法专用行处理：正文入 passage，选项行按 4 段收集。"""
        segs = row['segs']
        first = segs[0]
        raw = (first['text'] or '').strip()
        tail = [s for s in segs[1:] if clean_text(s['text'])]
        marker_like = is_pua_token(raw) or bool(TG_MARK_RE.match(raw))
        if marker_like and 55 <= first['x0'] <= 145:
            if not tail:                       # 题号/空白编号分隔行
                if tg['options']:
                    tg['groups'] += 1
                return
            tsize = max(s['size'] for s in tail)
            if first['size'] < tsize - 2.0:    # 正文中的空白编号（字号更小）
                if not tg['started']:
                    passage_buf.append(row['text'])
                return
            if tg['passage_id'] is None:
                tg['passage_id'] = flush_passage()
            tg['started'] = True
            marks = [i for i, s in enumerate(segs)
                     if (is_pua_token((s['text'] or '').strip()) or TG_MARK_RE.match((s['text'] or '').strip()))
                     and s['size'] >= tsize - 2.0]
            if not marks or marks[0] != 0:
                if not tg['started']:
                    passage_buf.append(row['text'])
                return
            for k, mi in enumerate(marks):
                start = segs[mi]['x1']
                end = segs[marks[k + 1]]['x0'] if k + 1 < len(marks) else 10 ** 6
                parts = [clean_text(s['text']) for s in segs[mi + 1:]
                         if s['x0'] >= start - 2 and s['x0'] < end and clean_text(s['text'])]
                val = ''.join(parts)
                if val:
                    tg['options'].append(val)
                    tg['pages'].append(page_no)
            return
        if not tg['started']:
            passage_buf.append(row['text'])

    def r_finish_group():
        """読解：以 4 个选项为一题收尾，题号按正答表顺序分配。"""
        nonlocal current
        opts = [o for o in rq['options'] if o]
        if not opts:
            rq['options'], rq['opt_x'], rq['last_y'] = [], {}, None
            rq['stem'] = ''
            return
        expected_list = expected.get(problem) or []
        idx = expected_idx.get(problem, 0)
        if idx >= len(expected_list):
            warnings.append('第%d页 読解 問題%s 选项组多于正答表题数，已忽略多余组' % (page_no, problem))
            rq['options'], rq['opt_x'], rq['last_y'] = [], {}, None
            rq['stem'] = ''
            return
        qno = expected_list[idx]
        expected_idx[problem] = idx + 1
        ans = ((ap.get(problem) or {}).get('answers') or {}).get(str(qno))
        type_, type_zh = classify_type(section, problem, ' '.join(problem_instruction))
        stem = rq['stem'] or clean_text(''.join(rq['text']))
        for inst in problem_instruction:
            inst = clean_text(inst)
            if inst and inst in stem:
                stem = clean_text(stem.replace(inst, ' ', 1))
        flags = ['stem-includes-passage']
        if rq['vskip']:
            flags.append('stem-vertical-skipped')
        if not ans:
            flags.append('answer-missing')
        q = {
            'id': 'q-%s-p%s-%s' % (material_id, problem, qno),
            'material_id': material_id, 'level': level, 'section': section,
            'problem': problem, 'number': qno, 'page': rq['page'] or page_no,
            'passage_id': None, 'type': type_, 'type_zh': type_zh,
            'stem': stem, 'options': list(opts) + [''] * max(0, 4 - len(opts)),
            'answer': ans,
            'answer_source': 'official-answer-table' if ans else None,
            'answer_confidence': 'A' if ans else 'D',
            'review_status': 'auto' if ans else 'pending',
            'flags': flags,
        }
        questions.append(q)
        # 保留 rq['text']：组开始后新到的文本属于下一题的题干
        rq['options'], rq['opt_x'], rq['last_y'] = [], {}, None
        rq['stem'] = ''
        rq['vskip'] = 0

    def r_consume(row, opt_col):
        """読解专用行处理。

        版面事实：选项行首列是「数字/PUA 标记 + 文本」，其标记列固定左缩进
        （比题干行右移约 20pt）。因此用本页出现次数最多的标记列作为选项列，
        其余文本（文章 + 题干）归入题干。题号行（纯标记/数字）直接丢弃。
        """
        segs = row['segs']
        first = segs[0]
        raw = (first['text'] or '').strip()
        tail = [s for s in segs[1:] if clean_text(s['text'])]
        marker_like = is_pua_token(raw) or is_number_token(first['text'])
        if marker_like and not tail:
            return                              # 题号行：只有标记/数字
        if tail and marker_like and all(
                is_pua_token((s['text'] or '').strip()) or is_number_token(s['text'])
                for s in tail):
            return                              # 题号行：标记 + 数字（如「PUA １」）
        is_opt = bool(marker_like and tail and opt_col is not None
                      and abs(first['x0'] - opt_col) <= 7)
        if is_opt:
            if len([o for o in rq['options'] if o]) >= 4:
                r_finish_group()
            if not rq['options']:
                # 组开始时快照题干（此后新到的文本属于下一题的文章）
                rq['stem'] = clean_text(''.join(rq['text']))
                rq['text'] = []
                rq['page'] = page_no
            marks = [i for i, s in enumerate(segs)
                     if (s.get('size') or 0) >= 8 and
                     (is_pua_token((s['text'] or '').strip()) or is_number_token(s['text']))]
            if not marks or marks[0] != 0:
                rq['text'].append(row['text'])
                return
            for k, mi in enumerate(marks):
                start = segs[mi]['x1']
                end = segs[marks[k + 1]]['x0'] if k + 1 < len(marks) else 10 ** 6
                parts = [clean_text(s['text']) for s in segs[mi + 1:]
                         if s['x0'] >= start - 2 and s['x0'] < end and clean_text(s['text'])]
                rq['options'].append(''.join(parts))
                rq['opt_x'][len(rq['options']) - 1] = segs[mi]['x0']
            rq['last_y'] = row['cy']
            return
        # 选项换行续行 / 标记丢失的选项文本（官方样题中个别选项号是矢量字形）
        filled = [o for o in rq['options'] if o]
        if 0 < len(filled) <= 4 and rq['last_y'] is not None and rq['opt_x']:
            base = min(rq['opt_x'].values())
            same_block = (page_no == rq['page'] and 0 < row['cy'] - rq['last_y'] <= 32)
            if same_block and row['x0'] >= base + 20 and len(rq['options']) < 4:
                rq['options'].append(row['text'])
                rq['opt_x'][len(rq['options']) - 1] = base
                rq['last_y'] = row['cy']
                return
            if same_block and row['x0'] >= base - 16:
                for oi in sorted(rq['opt_x'], reverse=True):
                    if row['x0'] >= rq['opt_x'][oi] - 16:
                        rq['options'][oi] = clean_text(rq['options'][oi] + row['text'])
                        rq['last_y'] = row['cy']
                        return
        # 竖排文章：字符级乱序，跳过以免污染题干与抽词
        segs_txt = [clean_text(s['text']) for s in segs if clean_text(s['text'])]
        if len(segs_txt) >= 4 and sum(1 for t in segs_txt if len(t) <= 3) >= len(segs_txt) - 1:
            rq['vskip'] += 1
            return
        rq['text'].append(row['text'])

    def start_question(marker, row, page_no):
        nonlocal current
        expected_list = expected.get(problem) or []
        idx = expected_idx.get(problem, 0)
        if idx >= len(expected_list):
            warnings.append('第%d页 問題%s 出现多余题号（正答表题号已用尽）' % (page_no, problem))
            return False
        qno = expected_list[idx]
        expected_idx[problem] = idx + 1
        finish_current()
        pid = flush_passage()
        right = [clean_text(s['text']) for s in row['segs']
                 if s['x0'] >= marker['x1'] - 1 and clean_text(s['text'])]
        ans = ((ap.get(problem) or {}).get('answers') or {}).get(str(qno))
        current = {'problem': problem, 'number': qno, 'page': page_no,
                   'stem': ''.join(right), 'options': [], 'answer': ans,
                   'instruction': ' '.join(problem_instruction), 'flags': [],
                   'passage_id': pid, 'opt_x': {}}
        if ans is None:
            current['flags'].append('answer-missing')
        return True

    for page in doc:
        page_no += 1
        rows = page_rows(page)
        if not rows:
            page_stats.append({'page': page_no, 'rows': 0, 'has_text': False})
            continue
        page_stats.append({'page': page_no, 'rows': len(rows), 'has_text': True})

        # 本页题号列：PUA 字形最左簇（试题 PDF 的题号均为 PUA，不解码）
        pua_xs = [s['x0'] for r in rows for s in r['segs']
                  if is_pua_token((s['text'] or '').strip()) and s['x0'] < 140]
        has_pua = bool(pua_xs)
        q_limit = (min(pua_xs) + 9) if has_pua else 0

        # 読解：本页选项标记列（出现次数最多的缩进标记列）
        opt_col = None
        if section == 'r':
            cols = {}
            for r in rows:
                s0 = r['segs'][0]
                raw0 = (s0['text'] or '').strip()
                if not (is_pua_token(raw0) or is_number_token(s0['text'])) or s0['x0'] > 170:
                    continue
                tb = [s for s in r['segs'][1:] if clean_text(s['text'])]
                if not tb:
                    continue
                if all(is_pua_token((s['text'] or '').strip()) or is_number_token(s['text'])
                       for s in tb):
                    continue
                key = int(round(s0['x0'] / 6.0)) * 6
                cols[key] = cols.get(key, 0) + 1
            if cols:
                best_col, best_n = max(cols.items(), key=lambda kv: kv[1])
                if best_n >= 3:
                    opt_col = best_col

        for ri, row in enumerate(rows):
            text = row['text']
            if not text:
                continue
            if row['cy'] < 45:
                sec = section_from_header(text)
                if sec and sec != section:
                    warnings.append('页眉章节不一致 (第%d页): %s' % (page_no, text))
                continue
            hm = (re.search(u'^問\\s*題\\s*([0-9０-９]+)', text)
                  or re.search(u'^もんだい\\s*([0-9０-９]+)', text))
            if hm and row['x0'] < 110:
                finish_current()
                flush_passage()
                tg_finish()
                r_finish_group()
                if section == 'r':
                    rq['text'], rq['last_y'] = [], None
                    rq['stem'] = ''
                    rq['vskip'] = 0
                problem = token_int(hm.group(1))
                problem_instruction = [text[hm.end():]]
                example_zone = False
                # 指示语可能跨 1-2 行（如 N5 全平假名），向下探测几行再判定题型
                probe = text
                for nxt in rows[ri + 1:ri + 3]:
                    probe += nxt['text']
                    if len(probe) > 200:
                        break
                tg['active'] = section == 'g' and is_text_grammar_problem(probe)
                tg['problem'] = problem
                tg['options'] = []
                tg['pages'] = []
                tg['passage_id'] = None
                tg['started'] = False
                tg['groups'] = 0
                continue
            if problem is None:
                continue
            if tg['active']:
                tg_consume(row)
                continue
            if section == 'r':
                r_consume(row, opt_col)
                continue
            if ('解答用紙' in text or '解答のしかた' in text or '問題例' in text
                    or '（例' in text or '(例' in text or '（れい）' in text
                    or '（かいとうようし）' in text):
                example_zone = True
                problem_instruction.append(text)
                continue

            q_marks = [s for s in row['segs']
                       if has_pua and is_pua_token((s['text'] or '').strip())
                       and s['x0'] < q_limit]
            if example_zone:
                if not q_marks:
                    continue
                example_zone = False      # 出现真实题号，例题区结束

            if q_marks:
                filled_before = len([o for o in (current or {}).get('options') or [] if o])
                if current is not None and filled_before < 4:
                    warnings.append('第%d页 問題%s 题目 %s 未收齐 4 个选项即遇到新题号'
                                    % (page_no, problem, current.get('number')))
                if start_question(q_marks[0], row, page_no) and debug:
                    print('  第%d页 問題%s-%s: %s' % (page_no, current['problem'],
                                                     current.get('number'), current['stem'][:40]))
                continue

            if current is None:
                # 尚未出现该小节第一题：V/G/L 视为说明文本，R 视为阅读材料
                if section == 'r':
                    passage_buf.append(text)
                else:
                    problem_instruction.append(text)
                continue

            opt_marks = [s for s in row['segs']
                         if s not in q_marks and (s.get('size') or 0) >= 8
                         and (is_pua_token((s['text'] or '').strip())
                              or is_number_token(s['text']))]
            if opt_marks:
                base = len([o for o in current['options'] if o])
                if base >= 4:
                    passage_buf.append(text)
                    continue
                row_segs = row['segs']
                marker_indexes = [i for i, s in enumerate(row_segs) if s in opt_marks]
                for k, mi in enumerate(marker_indexes):
                    oi = base + k
                    if oi >= 4:
                        break
                    start_x = row_segs[mi]['x1']
                    end_x = (row_segs[marker_indexes[k + 1]]['x0']
                             if k + 1 < len(marker_indexes) else 10 ** 6)
                    parts = [clean_text(s['text']) for s in row_segs[mi + 1:]
                             if s['x0'] >= start_x - 2 and s['x0'] < end_x and clean_text(s['text'])]
                    val = ''.join(parts)
                    while len(current['options']) <= oi:
                        current['options'].append('')
                    current['options'][oi] = (current['options'][oi] + val).strip()
                    nxt = [s for s in row_segs[mi + 1:] if s['x0'] >= start_x - 2
                           and s['x0'] < end_x and clean_text(s['text'])]
                    current['opt_x'][oi] = (nxt[0]['x0'] if nxt else start_x + 8)
                continue

            filled = [o for o in current['options'] if o]
            if len(filled) >= 4:
                passage_buf.append(text)      # 选项完成后的大段文本属于阅读材料
                continue
            if current['options']:
                # 选项续行：按 x 对齐归入最近的选项
                placed = False
                for seg in row['segs']:
                    piece = clean_text(seg['text'])
                    if not piece:
                        continue
                    best, bestd = None, 46
                    for oi, ox in (current.get('opt_x') or {}).items():
                        if oi >= len(current['options']) or not current['options'][oi]:
                            continue
                        d = abs(seg['x0'] - ox)
                        if d < bestd:
                            best, bestd = oi, d
                    if best is not None:
                        current['options'][best] += piece
                        placed = True
                if not placed:
                    current['stem'] += text
                continue
            current['stem'] += text

    tg_finish()
    finish_current()
    r_finish_group()
    flush_passage()

    for q in questions:
        if len(q['options']) != 4 or any(not o for o in q['options']):
            q['flags'].append('options-incomplete')
            if q['section'] == 'l':
                q['flags'].append('options-image')
        if not q['stem'] and q['type'] != 'text_grammar':
            q['flags'].append('stem-empty')
        if PUA_RE.search(q['stem'] + ''.join(q['options'])):
            q['flags'].append('unmapped-glyph')
    return questions, passages, warnings, page_stats


# ------------------------------------------------------------------ 主流程
def material_meta(src):
    return {
        'id': src['id'],
        'level': src['level'],
        'year': src.get('year'),
        'section': (src.get('code') or '').lower()[:1] if src.get('code') not in ('answer', 'script', 'sheet') else None,
        'name': src.get('name'),
        'url': src.get('url'),
        'license': src.get('license'),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', action='append', default=[])
    ap.add_argument('--year', action='append', type=int, default=[])
    ap.add_argument('--debug', action='store_true')
    args = ap.parse_args()

    sources = load_json(os.path.join(HERE, 'sources.json'), {'sources': []})['sources']
    os.makedirs(OUT, exist_ok=True)
    summary = {'generated_at': now(), 'materials': [], 'warnings': []}
    answers_cache = {}

    for src in sources:
        code = src.get('code')
        mid = src['id']
        if args.only and mid not in args.only:
            continue
        if args.year and src.get('year') not in args.year:
            continue
        path = os.path.join(FILES, mid + '.pdf')
        if not os.path.exists(path):
            summary['warnings'].append('%s 缺少文件' % mid)
            continue
        if (code or '').lower() != 'answer':
            continue
        data, warns = parse_answer_pdf(path)
        answers_cache[(src.get('year'), src['level'])] = data
        save_json(os.path.join(OUT, 'answers-%s-%s.json' % (src.get('year'), src['level'])),
                  {'source_id': mid, 'parsed_at': now(), 'blocks': data, 'warnings': warns})
        if warns:
            summary['warnings'].extend(['%s: %s' % (mid, w) for w in warns])
        if args.debug:
            print('[answer]', mid, {k: {p: len(v.get('numbers') or []) for p, v in b['problems'].items()}
                                    for k, b in data.items()})

    for src in sources:
        mid = src['id']
        code = src.get('code')
        if (code or '').lower() not in ('v', 'g', 'r', 'l'):
            continue
        code = code.lower()
        if args.only and mid not in args.only:
            continue
        if args.year and src.get('year') not in args.year:
            continue
        path = os.path.join(FILES, mid + '.pdf')
        if not os.path.exists(path):
            continue
        key = (src.get('year'), src['level'])
        answers = answers_cache.get(key)
        if answers is None:
            apath = os.path.join(FILES, 'jlpt-official-%s-%s-answer.pdf' % (src.get('year'), src['level'].lower()))
            if os.path.exists(apath):
                answers, warns = parse_answer_pdf(apath)
                answers_cache[key] = answers
            else:
                answers = {}
        doc = pymupdf.open(path)
        text_chars = sum(len(p.get_text('text').strip()) for p in doc)
        if text_chars < 400:
            summary['materials'].append({
                'id': mid, 'level': src['level'], 'year': src.get('year'), 'section': code,
                'status': 'needs-ocr', 'text_chars': text_chars, 'pages': doc.page_count,
                'questions': 0, 'reason': '扫描版 PDF 无文本层，需 OCR 或人工录入',
            })
            print('[skip-ocr]', mid, 'chars=%d' % text_chars)
            continue
        questions, passages, warns, page_stats = parse_question_pdf(
            path, src['level'], code, answers, debug=args.debug)
        out = {
            'source_id': mid, 'material_id': mid, 'level': src['level'], 'year': src.get('year'),
            'section': code, 'parsed_at': now(), 'pages': doc.page_count,
            'questions': questions, 'passages': passages, 'warnings': warns, 'page_stats': page_stats,
        }
        save_json(os.path.join(OUT, mid + '.json'), out)
        with_answers = sum(1 for q in questions if q.get('answer'))
        complete = sum(1 for q in questions if 'options-incomplete' not in q['flags'])
        summary['materials'].append({
            'id': mid, 'level': src['level'], 'year': src.get('year'), 'section': code,
            'status': 'parsed' if questions else 'parse-failed',
            'pages': doc.page_count, 'questions': len(questions), 'with_answer': with_answers,
            'options_complete': complete, 'passages': len(passages), 'text_chars': text_chars,
            'warnings': warns[:6],
        })
        print('[parse]', mid, 'questions=%d answers=%d complete=%d passages=%d' % (
            len(questions), with_answers, complete, len(passages)))

    summary['totals'] = {
        'materials': len(summary['materials']),
        'parsed': sum(1 for m in summary['materials'] if m['status'] == 'parsed'),
        'needs_ocr': sum(1 for m in summary['materials'] if m['status'] == 'needs-ocr'),
        'failed': sum(1 for m in summary['materials'] if m['status'] == 'parse-failed'),
        'questions': sum(m.get('questions') or 0 for m in summary['materials']),
        'with_answer': sum(m.get('with_answer') or 0 for m in summary['materials']),
        'passages': sum(m.get('passages') or 0 for m in summary['materials']),
    }
    save_json(os.path.join(OUT, 'summary.json'), summary)
    print('解析汇总:', summary['totals'])
    return 0


if __name__ == '__main__':
    sys.exit(main())
