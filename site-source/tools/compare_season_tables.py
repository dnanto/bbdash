"""Compare the DataTables and kable tables of every season page of bbdash.html with the R-built site.
Usage: python3 compare_season_tables.py R_SITE_DIR tables.json  (match cards: compare_cards.py; assist networks: network_* in tables.json)"""
import glob, json, os, re, sys, collections
site, js = sys.argv[1], json.load(open(sys.argv[2]))
def norm(c):
    c = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', c)).strip()
    return c
def fold(v):
    # known rendering defects of the R build: pandoc's curly apostrophes, and accented letters lost or shown as <U+00D1>
    if not isinstance(v, str): return v
    v = v.replace('PERIOD NA', 'PERIOD NA').replace('\u2019', "'").replace('&#39;', "'")
    v = re.sub(r'&lt;U\+([0-9A-F]{4})&gt;', lambda m: chr(int(m.group(1), 16)), v)
    return ''.join(ch for ch in v if ord(ch) < 128)
def r_tables(path):
    s = open(path, encoding='utf-8').read()
    dts = []
    for w in re.findall(r'<script type="application/json" data-for="[^"]+"[^>]*>(.*?)</script>', s, re.S):
        x = json.loads(w).get('x', {})
        if 'data' in x: dts.append([list(r) for r in zip(*x['data'])] if x['data'] else [])
    kables, cards = [], []
    for t in re.findall(r'<table class="[^"]*lightable-minimal.*?</table>', s, re.S):
        kables.append([[norm(c) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S)] for r in re.findall(r'<tr.*?</tr>', t, re.S)])
    for t in re.findall(r'<table class="huxtable".*?</table>', s, re.S):
        cards.append([v for v in (norm(c) for c in re.findall(r'<td[^>]*>(.*?)</td>', t, re.S)) if v])
    return dts, kables, cards
def numeq(a, b):
    a, b = fold(a), fold(b)
    if a == b: return True
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool): return abs(a - b) < 1e-9
    return False
def roweq(a, b): return len(a) == len(b) and all(numeq(x, y) for x, y in zip(a, b))
tot = collections.Counter(); problems = []
for f in sorted(glob.glob(site + '/season/*.html')):
    sid = str(int(os.path.basename(f).split('-')[0]))
    dts, kables, cards = r_tables(f); mine = js[sid]
    for kind, a, b in [('datatable', dts, mine['datatables']), ('table', kables, mine['kables'][1:] + mine['kables'][:1])]:   # the R site had the results last, the site has them first
        if len(a) != len(b): problems.append((sid, kind, 'count', len(a), len(b))); continue
        for i, (ra, rb) in enumerate(zip(a, b)):
            if len(ra) == len(rb) and all(roweq(x, y) for x, y in zip(ra, rb)): tot[kind + ' identical'] += 1
            elif sorted(json.dumps([fold(v) for v in r]) for r in ra) == sorted(json.dumps([fold(v) for v in r]) for r in rb): tot[kind + ' order only'] += 1; problems.append((sid, kind, i, 'order only'))
            else:
                tot[kind + ' different'] += 1
                bad = [(x, y) for x, y in zip(ra, rb) if not roweq(x, y)][:2]
                problems.append((sid, kind, i, 'DIFF', len(ra), len(rb), bad))
for k, v in sorted(tot.items()): print(k, v)
for p in problems[:25]: print(p)
print('problems', len(problems))
