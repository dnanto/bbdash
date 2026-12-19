"""Signatures and badges of the player cards, read from cards.json (shared with the Cards page of bbdash.html).
Used by prototype-2-runner_gen_cards.py and prototype-2-goalie_gen_cards.py. Works on Python 3.8+."""
import json, math, os, re, sqlite3

HERE = os.path.dirname(os.path.abspath(__file__))


def load(path=None):
    """The config: cards.json next to this file unless a path is given (or set in BBDASH_CARDS)."""
    path = path or os.environ.get('BBDASH_CARDS') or os.path.join(HERE, 'cards.json')
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def text(x):
    return '\n'.join(x) if isinstance(x, list) else x


def open_db(db_path):
    """An in-memory copy of stats.sdb with its views turned into indexed tables (the file is not changed)."""
    disk = sqlite3.connect(db_path); c = sqlite3.connect(':memory:'); disk.backup(c); disk.close()
    views = dict(c.execute("select name, sql from sqlite_master where type = 'view'"))
    done, order = set(), []
    def visit(n):
        if n in done: return
        done.add(n)
        for m in views:
            if m != n and re.search(r'\b%s\b' % re.escape(m), views[n]): visit(m)
        order.append(n)
    for n in sorted(views): visit(n)
    for v in order:
        c.executescript('create temp table "m_%s" as select * from "%s"; drop view "%s"; create table "%s" as select * from temp."m_%s"; drop table temp."m_%s";' % ((v,) * 6))
        cols = [r[1] for r in c.execute('pragma table_info("%s")' % v)]
        for col in ('match_id', 'season_id', 'name', 'goalie'):
            if col in cols: c.execute('create index "ix_%s_%s" on "%s" (%s)' % (v, col, v, col))
    return c


def query(kind_cfg):
    """One row per eligible player: the stats columns, then a_<axis> values and b<i> badge flags."""
    sel = ['(%s) AS "a_%s"' % (a['value'], a['key']) for a in kind_cfg['axes']]
    sel += ['(%s) AS "b%d"' % (b['earned'], i) for i, b in enumerate(kind_cfg['badges'])]
    sel += ['(%s) AS "in_pool"' % kind_cfg['pool']]
    return 'SELECT s.*, %s FROM (\n%s\n) AS s WHERE %s' % (', '.join(sel), text(kind_cfg['stats']), kind_cfg['eligible'])


def compute(c, cfg, kind):
    """{name: {'row', 'traits', 'share', 'best', 'signature', 'badges'}} for every eligible player of a kind."""
    k = cfg[kind]; keys = [a['key'] for a in k['axes']]
    cur = c.execute(query(k)); cols = [d[0] for d in cur.description]
    rows = [dict(zip(cols, r)) for r in cur.fetchall()]
    for r in rows: r['traits'] = {a: r['a_' + a] for a in keys}
    pool = [r['traits'] for r in rows if r['in_pool']]
    lower = {a['key']: a.get('lower_is_better', False) for a in k['axes']}
    weight = {a['key']: a.get('weight', 1) for a in k['axes']}
    out = {}
    for r in rows:
        t = r['traits']; share = []
        for a in keys:   # mid-rank share of the pool below the value; shapes the chart, never shown
            v = t[a]; col = [p[a] for p in pool]
            lo = sum((x > v) if lower[a] else (x < v) for x in col); eq = sum(x == v for x in col)
            share.append((lo + .5 * eq) / len(col))
        sg = k['signature']; fb = sg.get('fallback')
        skill = max(sg['candidates'], key=lambda a: share[keys.index(a)] * weight[a])
        best = keys.index(skill)
        if fb and share[keys.index(fb['axis'])] >= fb['min_share'] and share[best] * weight[skill] < fb['max_best']:
            best = keys.index(fb['axis'])
        earned = [b['name'] for i, b in enumerate(k['badges']) if r['b%d' % i]]
        hidden = set(x for b in k['badges'] if b['name'] in earned for x in b.get('replaces', []))
        earned = [b for b in earned if b not in hidden][:k.get('max_badges', 8)]
        out[r['name']] = dict(row=r, traits=t, share=share, best=best, signature=k['axes'][best]['signature'], badges=earned)
    return out


def fmt(axis, v):
    """An axis value as the chart label shows it (see 'about' in cards.json)."""
    if v == 0 and axis.get('zero'): return axis['zero']
    def one(m):
        spec = m.group(1)
        if m.group(0) == '{s}': return '' if v == 1 else 's'
        if spec is None: return str(v)
        if spec == '%': return '%d%%' % round(v * 100)
        return ('%' + spec) % v
    return re.sub(r'\{v(?::([^}]*))?\}|\{s\}', one, axis['format'])


def radar(t, kind_cfg, result, accent, fill):
    """The style chart's SVG elements: rings, spokes, the shape (scaled to the strongest trait) and the labels."""
    axes = kind_cfg['axes']; idx = result['share']; best = result['best']
    top = max(idx) or 1
    sc = [max(i / top, .06) for i in idx]
    cx, cy, R = 222, 166, 108
    pt = lambda i, r: (cx + r * math.cos(math.radians(-90 + 60 * i)), cy + r * math.sin(math.radians(-90 + 60 * i)))
    o = []
    for f in (1 / 3, 2 / 3, 1):
        q = " ".join("%.1f,%.1f" % pt(i, R * f) for i in range(6))
        o.append('<polygon points="%s" fill="%s" stroke="rgba(255,255,255,.14)" stroke-width="1"></polygon>' % (q, "rgba(255,255,255,.03)" if f == 1 else "none"))
    for i in range(6):
        x, y = pt(i, R); o.append('<line x1="%d" y1="%d" x2="%.1f" y2="%.1f" stroke="rgba(255,255,255,.14)" stroke-width="1"></line>' % (cx, cy, x, y))
    q = " ".join("%.1f,%.1f" % pt(i, R * v) for i, v in enumerate(sc))
    o.append('<polygon points="%s" fill="%s" stroke="%s" stroke-width="2.5" stroke-linejoin="round"></polygon>' % (q, fill, accent))
    for i, v in enumerate(sc):
        x, y = pt(i, R * v)
        o.append('<circle cx="%.1f" cy="%.1f" r="%d" fill="%s" stroke="#14213D" stroke-width="2"></circle>' % (x, y, 6 if i == best else 4, "#FB923C" if i == best else accent))
    for i, a in enumerate(axes):
        x, y = pt(i, R + 18); anchor = "middle" if i in (0, 3) else ("start" if i in (1, 2) else "end")
        y += {0: -22, 3: 12, 1: -4, 5: -4, 2: 4, 4: 4}[i]
        col = "#FB923C" if i == best else "#DCE3F2"
        o.append('<text x="%.1f" y="%.1f" text-anchor="%s" font-size="11" font-weight="700" letter-spacing="1" fill="%s">%s</text>' % (x, y, anchor, col, a['label']))
        o.append('<text x="%.1f" y="%.1f" text-anchor="%s" font-size="10.5" fill="#A9B6D3">%s</text>' % (x, y + 14, anchor, fmt(a, t[a['key']])))
    return "\n".join(o)


def aria(kind_cfg, t):
    return ", ".join("%s %s" % (a['label'].title(), fmt(a, t[a['key']])) for a in kind_cfg['axes'])
