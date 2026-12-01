import json
o = json.loads(open(r"tools\_tem_sample.json", encoding="utf-8-sig").read().strip())
c = o['content']['word']['content']
print(list(c.keys()))
for k in c:
    print(k, json.dumps(c[k], ensure_ascii=False)[:400])
