import os
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
path = os.path.join(HERE, '.cache', 'files', sys.argv[1])
doc = pymupdf.open(path)
page = doc[int(sys.argv[2]) - 1]
pix = page.get_pixmap(dpi=110)
out = os.path.join(HERE, '.cache', 'render-%s-p%s.png' % (sys.argv[1].replace('.pdf', ''), sys.argv[2]))
pix.save(out)
print(out)
