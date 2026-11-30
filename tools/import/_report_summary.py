# -*- coding: utf-8 -*-
import json, io, os
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'exam_topic_report.json')
r = json.load(io.open(p, encoding='utf-8'))
for tid, o in r['jaTopics'].items():
    print('%-11s total=%-5d new=%-5d base=%-4d samples=%s' % (
        tid, o['total'], o['newEntries'], o['fromBase'], ' / '.join(o['samples'])))
print()
for eid, o in r['enExams'].items():
    print('%-6s total=%-6d samples=%s' % (eid, o['total'], ' / '.join(o['samples'])))
