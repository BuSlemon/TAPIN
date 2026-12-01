import glob
import os

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
FILES = os.path.join(HERE, '.cache', 'files')

rows = []
for path in sorted(glob.glob(os.path.join(FILES, '*.pdf'))):
    try:
        doc = pymupdf.open(path)
        chars = 0
        imgs = 0
        for page in doc:
            chars += len(page.get_text('text').strip())
            imgs += len(page.get_images(full=True))
        rows.append((os.path.basename(path), doc.page_count, chars, imgs))
    except Exception as exc:
        rows.append((os.path.basename(path), -1, str(exc), 0))
for r in rows:
    print('%-42s pages=%-3s chars=%-7s images=%s' % r)
