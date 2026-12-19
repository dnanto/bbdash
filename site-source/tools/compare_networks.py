"""Compare the assist network of every season page of bbdash.html with the R-built site (nodes and edges, in order).
Usage: python3 compare_networks.py R_SITE_DIR tables.json"""
import glob, json, os, re, sys
site, js = sys.argv[1], json.load(open(sys.argv[2]))
same = diff = 0
for f in sorted(glob.glob(os.path.join(site, 'season', '*.html'))):
    sid = str(int(os.path.basename(f).split('-')[0])); s = open(f, encoding='utf-8').read()
    for w in re.findall(r'<script type="application/json" data-for="[^"]+"[^>]*>(.*?)</script>', s, re.S):
        x = json.loads(w).get('x', {})
        if 'nodes' not in x: continue
        cols = lambda d: [dict(zip(d, r)) for r in zip(*d.values())]
        rn = [(n['id'], n['label'], n['color.background'], n['color.border'], n['borderWidth']) for n in cols(x['nodes'])]
        re_ = [(e['from'], e['to'], e['label'], e['color'], bool(e['dashes']), e['width']) for e in cols(x['edges'])]
        m = js[sid]['network']
        mn = [(n['id'], n['label'], n['color'].get('background'), n['color']['border'], n['borderWidth']) for n in m['nodes']]
        me = [(e['from'], e['to'], e['label'], e['color'], bool(e['dashes']), e['width']) for e in m['edges']]
        if rn == mn and re_ == me: same += 1
        else:
            diff += 1; print('season', sid, 'nodes equal', rn == mn, 'edges equal', re_ == me)
print('networks identical', same, 'different', diff)
