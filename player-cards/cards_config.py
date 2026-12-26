"""The style chart, styles and badges of the player cards, read from cards.json (shared with the Cards page of
bbdash.html). Used by prototype-2-runner_gen_cards.py and prototype-2-goalie_gen_cards.py. Works on Python 3.8+.

src/cards.js of the site does the same work in JavaScript and must give the same markup, character for character
(site-source/tools/compare_player_cards.py checks). Change both together."""
import html, json, math, os, re, sqlite3
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
SHORT = {21: 'Spr', 22: 'Sum', 23: 'Aut', 24: 'Win'}
HIGH, TYPICAL, ORANGE = '#FDE68A', '#F9A8D4', '#FB923C'   # season highs, typical player, the first style
CX, CY, RR = 228, 170, 102                                # chart centre and radius (viewBox units)


def load(path=None):
    """The config: cards.json next to this file unless a path is given (or set in BBDASH_CARDS)."""
    path = path or os.environ.get('BBDASH_CARDS') or os.path.join(HERE, 'cards.json')
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def text(x):
    return '\n'.join(x) if isinstance(x, list) else x


def E(s):
    return html.escape(str(s).replace('\xa0', ' ').strip())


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
    """One row per eligible player: the stats columns, then axis values (a_<key>), badge flags (b<i>), the pool flag,
    the stage, the games that count for the chart, and per style its value (sv<i>), eligibility (se<i>) and reason
    (sr<i>), and per fallback its condition (fw<i>) and reason (fr<i>)."""
    k = kind_cfg; ch = k['chart']; st = k['styles']
    sel = ['(%s) AS "a_%s"' % (a['value'], a['key']) for a in k['axes']]
    sel += ['(%s) AS "b%d"' % (b['earned'], i) for i, b in enumerate(k['badges'])]
    sel += ['(%s) AS "in_pool"' % k['pool'], '(%s) AS "chart_games"' % ch['games']]
    sel += ['(CASE %s ELSE %d END) AS "stage"' % (' '.join('WHEN (%s) THEN %d' % (s['when'], i) for i, s in enumerate(ch['stages'])), len(ch['stages']) - 1)]
    for i, s in enumerate(st['list']):
        sel += ['(%s) AS "sv%d"' % (s.get('value', '1'), i), '(%s) AS "se%d"' % (s['eligible'], i), '(%s) AS "sr%d"' % (s['reason'], i)]
    for i, f in enumerate(st['fallbacks']):
        sel += ['(%s) AS "fw%d"' % (f['when'], i), '(%s) AS "fr%d"' % (f['reason'], i)]
    return 'SELECT s.*, %s FROM (\n%s\n) AS s WHERE %s' % (', '.join(sel), text(k['stats']), k['eligible'])


def season_query(kind_cfg):
    """One row per player and season that counts for season highs, oldest season first."""
    ch = kind_cfg['chart']
    sel = ['(%s) AS "a_%s"' % (a['value'], a['key']) for a in kind_cfg['axes']]
    return 'SELECT s.name, s.season_id, %s FROM (\n%s\n) AS s WHERE (%s) >= %d ORDER BY s.name, s.season_id' % (
        ', '.join(sel), text(ch['season_stats']), ch['season_games'], ch['season_min_games'])


def quantile(xs, p):
    """The p quantile of xs, interpolating between the two nearest values (numpy's default); None if xs is empty."""
    xs = sorted(xs)
    if not xs: return None
    i = (len(xs) - 1) * p; lo = int(i); hi = min(lo + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (i - lo)


def season_label(row):
    return '%s %d%s' % (SHORT.get(row[2], row[2]), row[1], ' (%d)' % row[3] if row[3] and row[3] > 1 else '')


def compute(c, cfg, kind):
    """{name: {...}} for every eligible player of a kind: 'row' (the stats row), 'traits' (axis values), 'styles'
    ([(style, reason)], strongest first), 'best' (the axis of the first style, or -1), 'stage', 'ring' ({axis: (low,
    high)} of their stage), 'highs' (None, or {'value': {axis: v}, 'season': {axis: label}}), 'typical' (None, or
    {axis: median}) with 'typical_n' and 'typical_stage' (False when all stages were used), and 'badges'."""
    k = cfg[kind]; ch = k['chart']; st = k['styles']; keys = [a['key'] for a in k['axes']]
    cur = c.execute(query(k)); cols = [d[0] for d in cur.description]
    rows = [dict(zip(cols, r)) for r in cur.fetchall()]
    for r in rows: r['traits'] = {a: r['a_' + a] for a in keys}
    pool = [r for r in rows if r['in_pool']]
    # the chart's scale: per stage, the ring percentiles of the pool players' careers at that stage (replaced below
    # by their single seasons wherever there are some)
    ring = {}
    for si in range(len(ch['stages'])):
        grp = [r for r in pool if r['stage'] == si] or pool
        ring[si] = {a: (quantile([r['traits'][a] for r in grp if r['traits'][a] is not None], ch['ring'][0]),
                        quantile([r['traits'][a] for r in grp if r['traits'][a] is not None], ch['ring'][1])) for a in keys}
    # styles: each one's percentile among the eligible pool players
    L = st['list']; pct = {}
    for i, s in enumerate(L):
        if s.get('always'): continue
        low = s.get('lower_is_better', False)
        vals = [r['sv%d' % i] for r in pool if r['se%d' % i] and r['sv%d' % i] is not None]
        for r in rows:
            v = r['sv%d' % i]
            if not vals or not r['se%d' % i] or v is None or (not low and v <= 0): continue
            n = sum((x > v) if low else (x < v) for x in vals)
            pct.setdefault(r['name'], {})[i] = n / len(vals)
    out = {}
    for r in rows:
        p = pct.get(r['name'], {}); chips = []; fams = set()
        ok = []
        for i, v in p.items():
            s = L[i]
            if v < s['min_pct']: continue
            if 'only_if_others_below' in s and any(w >= s['only_if_others_below'] for j, w in p.items() if j != i): continue
            ok.append((v, i))
        for v, i in sorted(ok, key=lambda x: (-x[0], x[1])):
            if len(chips) >= st['max_chips']: break
            if L[i]['family'] in fams: continue
            chips.append(i); fams.add(L[i]['family'])
        for i, s in enumerate(L):
            if s.get('always') and r['se%d' % i]:
                if len(chips) >= st['max_chips']: chips[-1] = i
                else: chips.append(i)
        styles = [(L[i]['name'], r['sr%d' % i]) for i in chips]
        if not styles:
            f = next((j for j, x in enumerate(st['fallbacks']) if r['fw%d' % j]), None)
            if f is not None: styles = [(st['fallbacks'][f]['name'], r['fr%d' % f])]
        ax = L[chips[0]].get('axis') if chips else None
        earned = [b['name'] for i, b in enumerate(k['badges']) if r['b%d' % i]]
        hidden = set(x for b in k['badges'] if b['name'] in earned for x in b.get('replaces', []))
        earned = [b for b in earned if b not in hidden][:k.get('max_badges', 8)]
        out[r['name']] = dict(row=r, traits=r['traits'], styles=styles, best=keys.index(ax) if ax in keys else -1,
                              stage=r['stage'], ring=ring[r['stage']], highs=None, typical=None, typical_n=0, typical_stage=True,
                              badges=earned)
    # the typical player of each first style: median of the pool players with it, at the same stage if there are enough
    for name, o in out.items():
        sname = o['styles'][0][0] if o['styles'] else None
        same = [out[r['name']] for r in pool if out[r['name']]['styles'] and out[r['name']]['styles'][0][0] == sname]
        grp = [x for x in same if x['stage'] == o['stage']]
        if len(grp) < ch['typical_min']: grp = same; o['typical_stage'] = False
        if sname is None or not grp: continue
        o['typical'] = {a: quantile([x['traits'][a] for x in grp if x['traits'][a] is not None], .5) for a in keys}
        o['typical_n'] = len(grp)
    # season highs: the best season on each axis, among seasons with enough games, when there are two or more
    labels = dict((row[0], season_label(row)) for row in c.execute('SELECT id, year, season, session FROM season'))
    seasons = {}
    for row in c.execute(season_query(k)):
        if row[0] in out: seasons.setdefault(row[0], []).append(row)
    # the ring from single seasons: percentiles of the counted seasons of the pool players at each stage, so the career
    # shape and the best season both fit under it (career values are the fallback for a stage with no such seasons)
    for si in range(len(ch['stages'])):
        ss = [s for r in pool if r['stage'] == si for s in seasons.get(r['name'], [])]
        for j, a in enumerate(keys):
            xs = [s[2 + j] for s in ss if s[2 + j] is not None]
            if xs: ring[si][a] = (quantile(xs, ch['ring'][0]), quantile(xs, ch['ring'][1]))
    for name, ss in seasons.items():
        if len(ss) < 2: continue
        value, when = {}, {}
        for j, a in enumerate(k['axes']):
            low = a.get('lower_is_better', False); best = None
            for s in ss:
                v = s[2 + j]
                if v is None: continue
                if best is None or (v < best[0] if low else v > best[0]): best = (v, s[1])
            value[a['key']] = best[0] if best else None; when[a['key']] = labels.get(best[1], '') if best else ''
        out[name]['highs'] = {'value': value, 'season': when}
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


def plain(axis, v):
    """The value alone, without the zero text or the unit: '0.62', '45%'."""
    return fmt(dict(axis, zero=None), v).split()[0]


def scale(kind_cfg, res, values):
    """0 (inner circle) to 1 (outer ring) for each axis."""
    out = []
    for a in kind_cfg['axes']:
        lo, hi = res['ring'][a['key']]; v = values.get(a['key'])
        if v is None or lo is None: s = 0
        elif a.get('lower_is_better'): s = (hi - v) / (hi - lo) if hi != lo else 0
        else: s = v / hi if hi else 0
        out.append(min(max(s, 0), 1))
    return out


SUB = re.compile(r'_(\{[^}]*\}|[A-Za-z0-9])')   # a subscript in an axis formula: _r or _{abc}


def formula_svg(f):
    """An axis formula as SVG text: each subscript a smaller tspan set 2.5 units down, the text after it set back up."""
    o = ''; pos = 0; down = False
    for m in SUB.finditer(f):
        pre = f[pos:m.start()]
        if pre: o += '<tspan dy="-2.5">%s</tspan>' % pre if down else pre; down = down and not pre
        o += '<tspan%s font-size="7">%s</tspan>' % ('' if down else ' dy="2.5"', m.group(1).strip('{}')); down = True; pos = m.end()
    rest = f[pos:]
    return o + ('<tspan dy="-2.5">%s</tspan>' % rest if down and rest else rest)


def chart(kind_cfg, res, accent):
    """The style chart's SVG elements: a radar (class chart-radar) and a flower (class chart-flower) drawing the same
    series, career (s-you), season highs (s-high) and the typical player of the first style (s-sig), then the labels.
    The page shows one chart and the series it wants by hiding the others."""
    axes = kind_cfg['axes']; N = len(axes); R0 = kind_cfg['chart']['centre']; best = res['best']
    ang = lambda i: math.radians(-90 + 360 / N * i)
    rad = lambda v: RR * (R0 + (1 - R0) * v)
    def pt(i, v):
        a = ang(i); return (CX + rad(v) * math.cos(a), CY + rad(v) * math.sin(a))
    xy = lambda p: '%.1f,%.1f' % p
    style = res['styles'][0][0] if res['styles'] else ''
    hi = res['highs']
    series = [('s-sig', scale(kind_cfg, res, res['typical']) if res['typical'] else None, TYPICAL),
              ('s-high', scale(kind_cfg, res, hi['value']) if hi else None, HIGH),
              ('s-you', scale(kind_cfg, res, res['traits']), accent)]
    def tip(cls, i):
        a = axes[i]
        if cls == 's-you': return 'Career: %s' % fmt(a, res['traits'][a['key']])
        if cls == 's-high': return 'Best season: %s (%s)' % (fmt(dict(a, zero=None), hi['value'][a['key']]), hi['season'][a['key']]) if hi['value'][a['key']] is not None else 'Best season: none'
        return 'Typical %s: %s' % (style, fmt(dict(a, zero=None), res['typical'][a['key']]))
    spokes = ['<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="rgba(255,255,255,.14)" stroke-width="1"></line>' % (pt(i, 0) + pt(i, 1)) for i in range(N)]
    o = ['<g class="chart-radar">']
    for f in (1 / 3, 2 / 3, 1):
        o.append('<polygon points="%s" fill="%s" stroke="rgba(255,255,255,.14)" stroke-width="1"></polygon>' % (' '.join(xy(pt(i, f)) for i in range(N)), 'rgba(255,255,255,.03)' if f == 1 else 'none'))
    o.append('<circle cx="%d" cy="%d" r="%.1f" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.22)" stroke-width="1"></circle>' % (CX, CY, rad(0)))
    o += spokes
    for cls, sc, col in series:
        if sc is None: continue
        you = cls == 's-you'
        g = '<g class="%s"><polygon points="%s" fill="%s" fill-opacity="%s" stroke="%s" stroke-width="%s"%s stroke-linejoin="round"></polygon>' % (
            cls, ' '.join(xy(pt(i, v)) for i, v in enumerate(sc)), col if you else 'none', '.24' if you else '0', col, '2.5' if you else '2',
            ' stroke-dasharray="2 3"' if cls == 's-sig' else '')
        for i, v in enumerate(sc):
            big = you and i == best; x, y = pt(i, v)
            g += '<circle cx="%.1f" cy="%.1f" r="%d" fill="%s" fill-opacity=".45" stroke="%s" stroke-opacity=".5" stroke-width="1"><title>%s</title></circle>' % (
                x, y, 6 if big else 4, ORANGE if big else col, col, tip(cls, i))
        o.append(g + '</g>')
    o.append('</g>')
    o.append('<g class="chart-flower">')
    for f in (0, 1 / 3, 2 / 3, 1):
        o.append('<circle cx="%d" cy="%d" r="%.1f" fill="%s" stroke="rgba(255,255,255,%s)" stroke-width="1"></circle>' % (
            CX, CY, rad(f), 'rgba(255,255,255,.04)' if f == 0 else ('rgba(255,255,255,.03)' if f == 1 else 'none'), '.22' if f == 0 else '.14'))
    o += spokes
    w = math.radians(360 / N * .62)
    for cls, sc, col in series:
        if sc is None: continue
        g = '<g class="%s">' % cls
        for i, v in enumerate(sc):
            a = ang(i); a0 = a - w / 2; a1 = a + w / 2
            if cls == 's-you':
                r0 = rad(0); r1 = rad(max(v, .03)); c2 = ORANGE if i == best else col
                d = 'M%.1f,%.1f L%.1f,%.1f A%.1f,%.1f 0 0 1 %.1f,%.1f L%.1f,%.1f A%.1f,%.1f 0 0 0 %.1f,%.1f Z' % (
                    CX + r0 * math.cos(a0), CY + r0 * math.sin(a0), CX + r1 * math.cos(a0), CY + r1 * math.sin(a0), r1, r1,
                    CX + r1 * math.cos(a1), CY + r1 * math.sin(a1), CX + r0 * math.cos(a1), CY + r0 * math.sin(a1), r0, r0,
                    CX + r0 * math.cos(a0), CY + r0 * math.sin(a0))
                g += '<path d="%s" fill="%s" fill-opacity="%s" stroke="%s" stroke-opacity=".8" stroke-width="1.5"><title>%s</title></path>' % (
                    d, c2, '.55' if i == best else '.35', c2, tip(cls, i))
            else:
                r1 = rad(v); b0 = a0 - .06; b1 = a1 + .06
                d = 'M%.1f,%.1f A%.1f,%.1f 0 0 1 %.1f,%.1f' % (CX + r1 * math.cos(b0), CY + r1 * math.sin(b0), r1, r1, CX + r1 * math.cos(b1), CY + r1 * math.sin(b1))
                g += '<path d="%s" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round"%s><title>%s</title></path>' % (
                    d, col, ' stroke-dasharray="1 5"' if cls == 's-sig' else '', tip(cls, i))
        o.append(g + '</g>')
    o.append('</g>')
    for i, a in enumerate(axes):
        an = ang(i); cs = math.cos(an); sn = math.sin(an)
        x = CX + (RR + 18) * cs; y = CY + (RR + 18) * sn
        anchor = 'middle' if abs(cs) < .2 else ('start' if cs > 0 else 'end')
        y += -42 if sn < -.9 else (8 if sn > .5 else -6)
        o.append('<text%s x="%.1f" y="%.1f" text-anchor="%s" font-size="11" font-weight="700" letter-spacing="1" fill="%s">%s</text>' % (go(GLOSSARY + 'card-chart'), x, y, anchor, ORANGE if i == best else '#DCE3F2', a['label']))
        if a.get('formula'):
            o.append('<text x="%.1f" y="%.1f" text-anchor="%s" font-size="9.5" fill="#8C99B8"><title>%s</title>%s</text>' % (x, y + 12, anchor, E(re.sub('<[^>]*>', '', a['description'])), formula_svg(a['formula'])))
        o.append('<text x="%.1f" y="%.1f" text-anchor="%s" font-size="10.5" fill="#A9B6D3">%s</text>' % (x, y + 24, anchor, fmt(a, res['traits'][a['key']])))
        v = hi['value'][a['key']] if hi else None
        if v is not None and (v != 0 or a.get('lower_is_better')):
            o.append('<text class="s-high" x="%.1f" y="%.1f" text-anchor="%s" font-size="9.5" fill="%s">best %s &#183; %s</text>' % (x, y + 36, anchor, HIGH, plain(a, v), hi['season'][a['key']]))
    return '\n'.join(o)


def ring_note(kind_cfg, res):
    """The line above the chart: what the outer ring stands for."""
    return 'outer ring: top %ss with %s' % (kind_cfg['label'].lower(), kind_cfg['chart']['stages'][res['stage']]['label'])


def legend(kind_cfg, res, accent, fill):
    """The key under the chart, and the early-read note for players with few games."""
    ch = kind_cfg['chart']; sw = 'display:inline-block;width:14px;vertical-align:3px;margin-right:5px;'
    items = ['<span><i style="%sheight:7px;border-radius:2px;background:%s;border:1px solid %s;vertical-align:0"></i>career</span>' % (sw, fill, accent)]
    if res['highs']: items.append('<span class="s-high"><i style="%sborder-top:2px solid %s"></i>best season</span>' % (sw, HIGH))
    else: items.append('<span class="s-high">best seasons: after two seasons of %d+ games</span>' % ch['season_min_games'])
    if res['typical']:
        n = res['typical_n']
        items.append('<span class="s-sig" title="The median of %d %s%s whose first style is %s (%s)"><i style="%sborder-top:2px dotted %s"></i>typical %s</span>' % (
            n, kind_cfg['label'].lower(), '' if n == 1 else 's', E(res['styles'][0][0]),
            ch['stages'][res['stage']]['label'] if res['typical_stage'] else 'all stages', sw, TYPICAL, E(res['styles'][0][0])))
    o = '<div style="display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11px;color:#A9B6D3;padding-left:4px">%s</div>' % ''.join(items)
    g = res['row']['chart_games']
    if g < ch['early_games']:
        o += '\n<div style="font-size:11px;font-style:italic;color:#DCE3F2;padding-left:4px">Early read: %d %s so far. The shape settles as they play more.</div>' % (
            g, ('recorded game' if g == 1 else 'recorded games') if kind_cfg['label'] == 'Runner' else ('game in net' if g == 1 else 'games in net'))
    return o


GLOSSARY = '#reference/glossary/'   # where the card's links point on the site (the scripts' cards keep them as data-go)


def go(target):
    """A data-go attribute: on the site's Cards page the element links to this address."""
    return ' data-go="%s"' % E(target)


def profile_link(name):
    """The site address of a player's Profile page (encoded like JavaScript's encodeURIComponent)."""
    return '#profile/' + quote(name, safe="!'()*")


def formula_tip(kind_cfg, name, part='styles'):
    """The formula of a style or badge as a last line for its tooltip, subscripts in small letters where Unicode has them."""
    st = kind_cfg['styles']
    items = kind_cfg['badges'] if part == 'badges' else st['list'] + st.get('fallbacks', []) + ([st['fallback']] if 'fallback' in st else [])
    x = next((i for i in items if i['name'] == name), None)
    if not x or not x.get('formula'): return ''
    sub = lambda m: ''.join(SUBSCRIPT.get(ch, ch) for ch in m.group(1).strip('{}'))
    return '\nFormula: ' + re.sub(r'_(\{[^}]*\}|[A-Za-z0-9*])', sub, x['formula'] + (', needs ' + x['needs'] if x.get('needs') else ''))
SUBSCRIPT = dict(zip('0123456789+ijkmoprstuvx', '₀₁₂₃₄₅₆₇₈₉₊ᵢⱼₖₘₒₚᵣₛₜᵤᵥₓ'))


def badge_tips(kind_cfg):
    """Badge name -> its description without tags and its formula, for the badges' tooltips."""
    return dict((b['name'], re.sub('<[^>]*>', '', b['description']) + formula_tip(kind_cfg, b['name'], 'badges')) for b in kind_cfg['badges'])


def badges_html(kind_cfg, earned, check):
    """The earned badges, each with its description as a tooltip and a link to the glossary's Badges table."""
    tips = badge_tips(kind_cfg)
    return ''.join('<span class="badge" title="%s"%s>%s%s</span>' % (E(tips.get(b, b)), go(GLOSSARY + 'badges'), check, b) for b in earned)


def chips(res, kind_cfg):
    """The style chips beside the photo: the first one filled, the others outlined."""
    o = []
    for i, (name, why) in enumerate(res['styles']):
        if i == 0:
            o.append('<span title="%s"%s style="font-size:11px;font-weight:800;letter-spacing:.1em;color:#14213D;background:#FB923C;border-radius:999px;padding:4px 10px">%s</span>' % (E(why + formula_tip(kind_cfg, name)), go(GLOSSARY + 'styles'), E(name.upper())))
        else:
            o.append('<span title="%s"%s style="font-size:10px;font-weight:700;letter-spacing:.08em;color:#FB923C;border:1px solid rgba(251,146,60,.6);border-radius:999px;padding:3px 8px">%s</span>' % (E(why + formula_tip(kind_cfg, name)), go(GLOSSARY + 'styles'), E(name.upper())))
    return '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">%s</div>' % ''.join(o)


def style_lines(res):
    """The styles and their reasons, for the back of the card."""
    return ' &middot; '.join('<b style="color:%s;font-weight:700">%s</b> %s' % (ORANGE if i == 0 else '#DCE3F2', E(n), E(w))
                             for i, (n, w) in enumerate(res['styles']))


def aria(kind_cfg, res):
    t = res['traits']
    return '%s. %s' % ('Styles: ' + ', '.join(n for n, _ in res['styles']) if res['styles'] else 'No style yet',
                       ', '.join('%s %s' % (a['label'].title(), fmt(a, t[a['key']])) for a in kind_cfg['axes']))


# CSS for the chart, for the cards' <style>: which chart and which series to show
def chart_css(flower=False, highs=True, typical=False):
    hide = ['.chart-radar' if flower else '.chart-flower'] + ([] if highs else ['.s-high']) + ([] if typical else ['.s-sig'])
    return '%s{display:none}' % ','.join(hide)
