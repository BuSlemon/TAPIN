import os
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
path = os.path.join(HERE, '.cache', 'files', sys.argv[1])
page_no = int(sys.argv[2])
doc = pymupdf.open(path)
page = doc[page_no - 1]
print('fonts:')
for f in page.get_fonts(full=True):
    print(f)
xrefs = {f[0] for f in page.get_fonts(full=True)}
for xref in xrefs:
    tu = doc.xref_get_key(xref, 'ToUnicode')
    print('xref', xref, 'ToUnicode', tu)
    if tu and tu[0] == 'xref':
        num = int(tu[1].split()[0])
        data = doc.xref_stream(num)
        print(data[:1200].decode('latin-1', 'replace'))
