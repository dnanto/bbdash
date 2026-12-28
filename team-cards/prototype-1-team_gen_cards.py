"""prototype-1-team cards: one team in one season, front and back, in the style of the prototype-2 player cards.
Usage: python3 prototype-1-team_gen_cards.py [--config cards.json] [--flower] [--html] DB OUTDIR ["Team name" ...]
With no names, every team. The chart, styles and badges are defined in the "team" part of cards.json (in ../player-cards
unless --config names another file), which also drives the Cards page of bbdash.html; src/cards.js of the site draws the
same markup, character for character (site-source/tools/compare_team_cards.py checks). Change both together.
Writes OUTDIR/cards.json ({"teams": [{id, name, season, sid, color, ink, record, role, front, back}]}) and cards.css;
--html also writes one HTML file per card side. Needs cards_config.py from ../player-cards. Python 3.8+."""
import json, math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'player-cards'))
import cards_config
from cards_config import E, GLOSSARY, fmt, formula_svg, formula_tip, go, profile_link, quantile, text

SEAS = {21: 'Spring', 22: 'Summer', 23: 'Autumn', 24: 'Winter'}
SEASON_AVG, ORANGE, CHALK, SLATE = '#F9A8D4', '#FB923C', '#E6ECFA', '#5D6F9B'
EDGE = ' stroke="rgba(255,255,255,.65)"'   # keeps dark team colours visible on the navy card

# ---------------------------------------------------------------- colours
CSS_COLORS = {'black': '#17181c', 'white': '#ffffff', 'blue': '#1546d8', 'red': '#d71920', 'yellow': '#ffe100', 'green': '#0b7a3b',
              'pink': '#ff9ec4', 'orange': '#ff8a1f', 'purple': '#6b2fa8', 'gray': '#808080', 'grey': '#808080',
              'gold': '#f2c230', 'navy': '#14286b', 'brown': '#7a4a26'}
PURE = {'#ff0000': 'red', '#ffff00': 'yellow', '#008000': 'green'}   # spreadsheet primaries: the same print colours


def color(raw):
    """The team colour as #rrggbb. Named and pure spreadsheet colours use slightly softened print versions."""
    x = str(raw).strip().lower()
    if x.startswith('#'):
        x = x[:7]
        return CSS_COLORS[PURE[x]] if x in PURE else x
    return CSS_COLORS.get(x, '#808080')


def lum(h):
    ch = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    ch = [v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4 for v in ch]
    return .2126 * ch[0] + .7152 * ch[1] + .0722 * ch[2]


def ink(h):
    """Navy or white, whichever reads better on the team colour."""
    l, n = lum(h), lum('#0F1A33')
    return '#0F1A33' if (l + .05) / (n + .05) >= 1.05 / (l + .05) else '#FFFFFF'


# ---------------------------------------------------------------- data
def load_teams(c, K):
    """The teams, newest season first, each with its axis values (v), season average, styles, badges, games and people."""
    def rows(sql):
        cur = c.execute(sql); cols = [d[0] for d in cur.description]
        return [dict(zip(cols, r)) for r in cur.fetchall()]
    st = K['styles']; L = st['list']
    sel = ['(%s) AS "a%d"' % (a['value'], i) for i, a in enumerate(K['axes'])] + ['(%s) AS "b%d"' % (b['earned'], i) for i, b in enumerate(K['badges'])]
    for i, s in enumerate(L): sel += ['(%s) AS "sv%d"' % (s['value'], i), '(%s) AS "se%d"' % (s['eligible'], i), '(%s) AS "sr%d"' % (s['reason'], i)]
    sel += ['(%s) AS "in_pool"' % K['pool'], '(%s) AS "fr"' % st['fallback']['reason']]
    teams = rows('SELECT s.*, %s FROM (\n%s\n) AS s' % (', '.join(sel), text(K['stats'])))
    season = {i: '%s %d%s' % (SEAS[s], y, ' (session %d)' % n if n > 1 else '') for i, y, s, n in c.execute('SELECT id, year, season, session FROM season')}
    by = {}
    for t in teams:
        by[t['id']] = t; t['name'] = t['name'].replace('\xa0', ' ').strip(); t['color'] = color(t['color']); t['season'] = season[t['season_id']]
        t['v'] = {a['key']: t['a%d' % i] for i, a in enumerate(K['axes'])}; t['games'] = []; t['people'] = []
    for g in rows(text(K['games'])): by[g['team']]['games'].append(g)
    for p in rows(text(K['players'])):
        if p['team'] in by: by[p['team']]['people'].append(p)
    pool = [t for t in teams if t['in_pool']]
    ring = {a['key']: [quantile([t['v'][a['key']] for t in pool if t['v'][a['key']] is not None], q) for q in K['chart']['ring']] for a in K['axes']}
    mates = {}
    for t in teams: mates.setdefault(t['season_id'], []).append(t)
    for ts in mates.values():
        avg = {}
        for a in K['axes']:
            xs = [t['v'][a['key']] for t in ts if t['v'][a['key']] is not None]
            avg[a['key']] = sum_(xs) / len(xs) if xs else None
        for t in ts: t['avg'] = avg; t['league'] = len(ts)
    for t in teams:
        t['ring'] = ring; ok = []
        for i, s in enumerate(L):
            if not t['in_pool'] or not t['se%d' % i] or t['sv%d' % i] is None: continue
            xs = [o['sv%d' % i] for o in pool if o['se%d' % i] and o['sv%d' % i] is not None]; v = t['sv%d' % i]
            p = sum((x > v) if s.get('lower_is_better') else (x < v) for x in xs) / len(xs)
            if p >= s.get('min_pct', st['min_pct']): ok.append((-p, i))
        room = st['max_chips'] - (1 if t['role'] else 0)
        t['styles'] = [(L[i]['name'], t['sr%d' % i], L[i].get('axis')) for _, i in sorted(ok)[:room]]
        if not t['styles'] and t['GP']: t['styles'] = [(st['fallback']['name'], t['fr'], None)]
        t['badges'] = [b for i, b in enumerate(K['badges']) if t['b%d' % i]][:K['max_badges']]
    return teams, by


def sum_(xs):   # left to right, as JavaScript adds (Python 3.12's sum() corrects rounding)
    s = 0
    for x in xs: s += x
    return s


# ---------------------------------------------------------------- drawing
CSS = '''
.tc{width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden;display:flex;flex-direction:column;font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:1.35;text-align:left;letter-spacing:normal}
.tc *{box-sizing:border-box}
.tc .k{font-size:11px;font-weight:700;letter-spacing:.12em;color:#A9B6D3}
.tc .num,.tc h2{font-family:'Space Grotesk',Inter,sans-serif}
.tc h2{margin:0;font-weight:700;letter-spacing:-.01em;color:inherit;text-transform:none}
.tc .head{position:relative;flex:none;overflow:hidden;background:var(--t);color:var(--i);border-bottom:1px solid rgba(255,255,255,.22)}
.tc .head .k{color:inherit}
.tc .head svg{position:absolute;right:0;top:0;height:100%}
.tc .chip{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.08em;line-height:1.35;border:1.5px solid currentColor;border-radius:999px;padding:3px 10px;white-space:nowrap}
.tc .chip.on{background:var(--i);border-color:var(--i);color:var(--t)}
.tc .stats{display:grid;grid-template-columns:1.35fr 1fr 1fr 1fr;border-bottom:1px solid rgba(255,255,255,.14);padding:12px 24px 10px}
.tc .stats .num{font-size:28px;font-weight:700;line-height:1.05;white-space:nowrap}
.tc .badge{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;line-height:1.35;color:#DCE3F2;background:rgba(230,236,250,.07);border:1px solid rgba(230,236,250,.32);border-radius:999px;padding:3px 10px}
.tc table{border-collapse:collapse;width:100%;font-size:12px;line-height:1.35;table-layout:fixed;margin:0;background:none;color:inherit}
.tc table th,.tc table th:first-child{width:auto;text-align:left;font-size:10.5px;font-weight:700;letter-spacing:.1em;color:#A9B6D3;padding:0 2px 4px;border-bottom:1px solid rgba(255,255,255,.18);background:none}
.tc table td,.tc table td:first-child{width:auto;font-weight:400;padding:0 2px;height:var(--r,21px);border-bottom:1px solid rgba(255,255,255,.08);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:none;color:inherit}
.tc table .n{text-align:right;font-variant-numeric:tabular-nums}.tc table .z,.tc .z{color:#8C99B8}
.tc .tnote{font-size:11.5px;line-height:1.45;color:#A9B6D3}
.tc .chart-flower{display:none}.cv-flower .tc .chart-flower{display:inline}.cv-flower .tc .chart-radar{display:none}
'''
CHECK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#E6ECFA" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
# a broomball stick and ball, tone on tone, cropped by the header
ART = ('<svg viewBox="0 0 260 200" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><g fill="currentColor" opacity=".13">'
       '<g transform="rotate(38 150 90)"><rect x="143" y="-90" width="14" height="190" rx="5"></rect>'
       '<path d="M139 92h22l4 18 17 62q2 9-7 9h-50q-9 0-7-9l17-62z"></path></g><circle cx="205" cy="160" r="25"></circle></g></svg>')
CX, CY, RR = 226, 166, 114


def chart(K, t):
    """The team's shape and the season's average, as a radar and as a flower (the page shows one)."""
    axes = K['axes']; N = len(axes); R0 = K['chart']['centre']; best = t['styles'][0][2] if t['styles'] else None
    ang = lambda i: math.radians(-90 + 360 / N * i)
    rad = lambda v: RR * (R0 + (1 - R0) * v)
    pt = lambda i, v: (CX + rad(v) * math.cos(ang(i)), CY + rad(v) * math.sin(ang(i)))
    xy = lambda p: '%.1f,%.1f' % p
    def sc(a, v):
        lo, hi = t['ring'][a['key']]
        return min(max((hi - v) / (hi - lo) if a.get('lower_is_better') else v / hi, 0), 1)
    ps = lambda vals: [(i, a, vals[a['key']]) for i, a in enumerate(axes) if vals[a['key']] is not None]
    tip = lambda who, a, v: '<title>%s: %s</title>' % (who, fmt(a, v))
    centre = '<circle cx="%d" cy="%d" r="%.1f" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.22)"></circle>' % (CX, CY, rad(0))
    spokes = ''.join('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="rgba(255,255,255,.14)"></line>' % (pt(i, 0) + pt(i, 1)) for i in range(N))
    o = ['<g class="chart-radar">']
    o += ['<polygon points="%s" fill="%s" stroke="rgba(255,255,255,.14)"></polygon>' % (' '.join(xy(pt(i, f)) for i in range(N)), 'rgba(255,255,255,.03)' if f == 1 else 'none') for f in (1 / 3, 2 / 3, 1)]
    o += [centre, spokes]
    for vals, who, col, fill, extra in ((t['v'], 'This team', CHALK, '.26', ' stroke-width="2.5"'), (t['avg'], 'Season average', SEASON_AVG, '0', ' stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"')):
        own = who == 'This team'
        o.append('<polygon points="%s" fill="%s" fill-opacity="%s" stroke="%s"%s stroke-linejoin="round"></polygon>' % (' '.join(xy(pt(i, sc(a, v))) for i, a, v in ps(vals)), col, fill, col, extra))
        for i, a, v in ps(vals):
            hot = own and a['key'] == best; x, y = pt(i, sc(a, v))
            o.append('<circle cx="%.1f" cy="%.1f" r="%d" fill="%s" fill-opacity=".8">%s</circle>' % (x, y, 6 if hot else (4 if own else 3), ORANGE if hot else col, tip(who, a, v)))
    o.append('</g><g class="chart-flower">')
    o += ['<circle cx="%d" cy="%d" r="%.1f" fill="%s" stroke="rgba(255,255,255,.14)"></circle>' % (CX, CY, rad(f), 'rgba(255,255,255,.03)' if f == 1 else 'none') for f in (1 / 3, 2 / 3, 1)]
    o += [centre, spokes]; w = math.radians(360 / N * .62)
    for i, a, v in ps(t['v']):
        hot = a['key'] == best; col = ORANGE if hot else CHALK; r0 = rad(0); r1 = rad(max(sc(a, v), .03)); a0 = ang(i) - w / 2; a1 = ang(i) + w / 2
        at = lambda r, b: (CX + r * math.cos(b), CY + r * math.sin(b))
        o.append('<path d="M%s L%s A%.1f,%.1f 0 0 1 %s L%s A%.1f,%.1f 0 0 0 %s Z" fill="%s" fill-opacity="%s" stroke="%s" stroke-opacity=".8" stroke-width="1.5">%s</path>' % (
            xy(at(r0, a0)), xy(at(r1, a0)), r1, r1, xy(at(r1, a1)), xy(at(r0, a1)), r0, r0, xy(at(r0, a0)), col, '.55' if hot else '.35', col, tip('This team', a, v)))
    for i, a, v in ps(t['avg']):
        r1 = rad(sc(a, v)); b0 = ang(i) - w / 2 - .06; b1 = ang(i) + w / 2 + .06
        o.append('<path d="M%.1f,%.1f A%.1f,%.1f 0 0 1 %.1f,%.1f" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 5">%s</path>' % (
            CX + r1 * math.cos(b0), CY + r1 * math.sin(b0), r1, r1, CX + r1 * math.cos(b1), CY + r1 * math.sin(b1), SEASON_AVG, tip('Season average', a, v)))
    o.append('</g>'); say = []
    for i, a in enumerate(axes):
        cs, sn = math.cos(ang(i)), math.sin(ang(i)); x = CX + (RR + 16) * cs; y = CY + (RR + 16) * sn
        anchor = 'middle' if abs(cs) < .2 else ('start' if cs > 0 else 'end'); y += -30 if sn < -.9 else (10 if sn > .5 else -8)
        v = t['v'][a['key']]; val = fmt(a, v) if v is not None else 'not recorded'; say.append('%s %s' % (a['label'].capitalize(), val))
        words = E(a['description'].replace('<em>', '').replace('</em>', ''))
        o.append('<text%s x="%.1f" y="%.1f" text-anchor="%s" font-size="11" font-weight="700" letter-spacing="1" fill="%s">%s</text>' % (go(GLOSSARY + 'card-chart'), x, y, anchor, ORANGE if a['key'] == best else '#DCE3F2', a['label']))
        o.append('<text x="%.1f" y="%.1f" text-anchor="%s" font-size="9.5" fill="#8C99B8"><title>%s</title>%s</text>' % (x, y + 12, anchor, words, formula_svg(a['formula'])))
        o.append('<text x="%.1f" y="%.1f" text-anchor="%s" font-size="11" fill="#C3CDE4">%s</text>' % (x, y + 25, anchor, val))
    return '<svg viewBox="-14 -2 480 334" width="452" height="315" role="img" aria-label="Team style chart. %s" style="display:block">%s</svg>' % ('; '.join(say), ''.join(o))


def strip(t, by):
    """The season game by game: goals for up in the team's colour, goals against down in the opponent's (a thin line for none)."""
    gs = t['games']; n = len(gs); step = min(452 / n, 62); bw = min(26, step - 14); mid = 57
    u = 43 / max([g['GF'] for g in gs] + [g['GA'] for g in gs] + [4]); o = []
    for i, g in enumerate(gs):
        x = i * step + step / 2; h1, h2 = g['GF'] * u, g['GA'] * u; opp = by[g['opp']]
        tip = 'Week %d: %s %d-%d against %s%s' % (g['week'], {'W': 'won', 'L': 'lost', 'T': 'tied'}[g['result']], g['GF'], g['GA'], opp['name'], ', championship game' if g['final'] else '')
        o.append('<g%s><title>%s</title><rect x="%.1f" y="0" width="%.1f" height="116" fill="transparent"></rect>' % (go('#season/%d/matches/week-%d/game-%d' % (t['season_id'], g['week'], g['game'])), E(tip), x - step / 2, step))
        for h, y, c in ((h1, mid - 3, t['color']), (h2, mid + 1, opp['color'])):
            if not h: o.append('<rect x="%.1f" y="%d" width="%.1f" height="2" fill="%s"%s stroke-width=".6"></rect>' % (x - bw / 2, y, bw, c, EDGE))
        if h1: o.append('<path d="M%.1f %dv%.1fq0-3 3-3h%.1fq3 0 3 3v%.1fz" fill="%s"%s></path>' % (x - bw / 2, mid - 1, 3 - h1, bw - 6, h1 - 3, t['color'], EDGE))
        if h2: o.append('<path d="M%.1f %dv%.1fq0 3 3 3h%.1fq3 0 3-3v%.1fz" fill="%s"%s></path>' % (x - bw / 2, mid + 1, h2 - 3, bw - 6, 3 - h2, opp['color'], EDGE))
        o.append('<text x="%.1f" y="%.1f" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">%d</text>' % (x, mid - h1 - 6, g['GF']))
        o.append('<text x="%.1f" y="%.1f" text-anchor="middle" font-size="11" fill="#A9B6D3">%d</text>' % (x, mid + h2 + 13, g['GA']))
        o.append(('<text x="%.1f" y="%.1f" font-size="11" fill="%s">&#9733;</text>' % (x + 7, mid - h1 - 6, ORANGE) if g['final'] else '') + '</g>')
    o.append('<line x1="0" y1="%d" x2="%.1f" y2="%d" stroke="rgba(255,255,255,.35)"></line>' % (mid, n * step, mid))
    return '<svg viewBox="0 0 452 116" width="452" height="116" role="img" aria-label="Game by game: %s" style="display:block;overflow:visible">%s</svg>' % (
        ', '.join('%s %d-%d' % (g['result'], g['GF'], g['GA']) for g in gs), ''.join(o))


def others(t, by):
    """The season's other teams in the order of the standings: their record, and this team's record against each."""
    ts = sorted((o for o in by.values() if o['season_id'] == t['season_id'] and o['id'] != t['id']), key=lambda o: (
        o['role'] != 'Champion', o['place'] or 9, -(2 * (o['W'] or 0) + (o['T'] or 0)), -(o['GF'] - (o['GA'] or 0)), o['name']))
    half = (len(ts) + 1) // 2; out = []
    for part in (ts[:half], ts[half:]):
        body = ''
        for o in part:
            rs = [g['result'] for g in t['games'] if g['opp'] == o['id']]
            last = ('%d-%d-%d' % tuple(rs.count(r) for r in 'WLT') if rs else '&ndash;') if t['GP'] else '%d' % o['GF']
            body += '<tr><td title="%s"><i style="display:inline-block;width:10px;height:10px;border-radius:50%%;border:1px solid rgba(255,255,255,.65);background:%s;margin-right:7px;vertical-align:-1px"></i><span%s%s>%s</span></td><td class="n" style="color:#A9B6D3">%s</td><td class="n">%s</td></tr>' % (
                E(o['name']) + (', champions' if o['role'] == 'Champion' else ''), o['color'], go('#profile/teams/%d' % o['id']), ' style="font-weight:700"' if o['role'] == 'Champion' else '', E(o['name']), record(o) or '&ndash;', last)
        if part: out.append('<table><colgroup><col><col style="width:46px"><col style="width:46px"></colgroup><thead><tr><th>OTHER TEAMS</th><th class="n" style="letter-spacing:0">W-L-T</th><th class="n" title="%s">%s</th></tr></thead><tbody>%s</tbody></table>' % (
            ("This team's record against them", 'VS', body) if t['GP'] else ('Goals', 'G', body)))
    return '<div style="--r:20px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 18px;align-items:start">%s</div>' % ''.join(out)


def roster_table(t, order):
    half = max((len(order) + 1) // 2, 1); out = []
    for part in (order[:half], order[half:]):
        body = ''
        for p in part:
            tag = (' <b style="color:%s" title="Captain">C</b>' % ORANGE if p['captain'] else '') + (' <span class="z" title="Games in net">net %d</span>' % p['net'] if p['net'] else '')
            body += '<tr><td><span%s>%s</span>%s</td>%s</tr>' % (go(profile_link(p['name'])), E(p['name']), tag, ''.join('<td class="n%s">%d</td>' % ('' if v else ' z', v) for v in (p['G'], p['A'], p['G'] + p['A'])))
        out.append('<table><colgroup><col><col style="width:22px"><col style="width:22px"><col style="width:24px"></colgroup><thead><tr><th>PLAYER</th><th class="n">G</th><th class="n">A</th><th class="n">P</th></tr></thead><tbody>%s</tbody></table>' % body)
    free = 232 + (0 if t['badges'] else 50) - (30 if len(t['badges']) > 4 else 0) + (0 if t['GP'] else 210)   # rows breathe when there is room
    return '<div style="--r:%dpx;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 18px;align-items:start">%s</div>' % (min(27 if t['GP'] else 36, max(19, (free - 60) // half)), ''.join(out))


def totals(order):
    """Older seasons, instead of the chart: goals and assists of the players with the most points."""
    top = sorted((p for p in order if p['G'] + p['A']), key=lambda p: -(p['G'] + p['A']))[:9]; mx = max([p['G'] + p['A'] for p in top] + [1]); o = ''
    for p in top:
        bars = ''.join('<i style="width:%.1f%%;background:%s;border-radius:3px"></i>' % (v / mx * 100, col) for v, col in ((p['G'], CHALK), (p['A'], SLATE)) if v)
        o += ('<div style="display:grid;grid-template-columns:140px 1fr 64px;gap:12px;align-items:center;height:27px;font-size:12.5px"><span%s style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">%s</span>'
              '<span style="display:flex;gap:2px;height:12px">%s</span><span style="text-align:right;color:#C3CDE4">%d G, %d A</span></div>') % (go(profile_link(p['name'])), E(p['name']), bars, p['G'], p['A'])
    return o


def team_card(K, t, by):
    order = [p for p in t['people'] if p['rostered']]; cap = [p for p in order if p['captain']]
    subs = [p for p in t['people'] if not p['rostered']] if t['GP'] else []; n = len(t['name']); season = go('#profile/seasons/%d' % t['season_id']); own = go('#profile/teams/%d' % t['id'])
    size = 46 if n <= 16 else (40 if n <= 26 else 34)
    if size == 46 and n > 11 and ' ' in t['name']: size = 42
    size = min(size, int(440 / (.6 * max(len(w) for w in t['name'].split()))))
    style = 'style="--t:%s;--i:%s"' % (t['color'], ink(t['color']))
    chips = ([('Champions' if t['role'] == 'Champion' else 'Finalists', 'Won the season' if t['role'] == 'Champion' else 'Played in the championship game', 'badges')] if t['role'] else []) + [(a, b, 'styles') for a, b, _ in t['styles']]
    chips = ''.join('<span class="chip%s" title="%s"%s>%s</span>' % (' on' if i == 0 else '', E(w + formula_tip(K, nm, sec)), go(GLOSSARY + sec), E(nm.upper())) for i, (nm, w, sec) in enumerate(chips))
    stat = lambda v, k: '<div><div class="num">%s</div><div class="k">%s</div></div>' % (v, k)
    line = E(t['season']) + (' &middot; in progress' if t['in_progress'] else '') + (' &middot; Captain%s %s' % ('s' if len(cap) > 1 else '', E(' and '.join(p['name'] for p in cap))) if cap else '')
    front = '''<div class="tc" %s><div class="head" style="height:206px;padding:20px 24px 18px;display:flex;flex-direction:column">%s
<div style="position:relative;display:flex;justify-content:space-between"><span class="k">TEAM</span><span class="k">BB DASH</span></div>
<div style="position:relative;margin-top:auto;display:flex;flex-direction:column;gap:9px"><h2%s style="font-size:%dpx;line-height:1.02;text-wrap:balance">%s</h2>
<div%s style="font-size:13.5px;font-weight:500">%s</div><div style="display:flex;gap:6px;min-height:24px">%s</div></div></div>
<div class="stats">%s</div>''' % (style, ART, own, size, E(t['name']), season, line, chips,
        stat(record(t) or '&ndash;', 'W-L-T') + stat(t['GF'], 'GOALS FOR' if t['GP'] else 'GOALS') + (stat(t['GA'], 'AGAINST') if t['GP'] else stat(t['A'], 'ASSISTS')) + stat(t['players'], 'PLAYERS'))
    if t['GP']:
        key = 'display:inline-block;width:14px;margin-right:6px;'
        front += '''<div style="padding:12px 24px 0"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><span class="k"%s style="color:#DCE3F2">TEAM STYLE</span><span class="tnote" style="font-size:11px">outer ring: top teams of any season</span></div>%s
<div class="tnote" style="display:flex;gap:16px;font-size:11px;margin-top:6px"><span><i style="%sheight:8px;border-radius:2px;background:rgba(230,236,250,.26);border:1px solid %s"></i>this team</span><span><i style="%sborder-top:2px dotted %s;vertical-align:3px"></i>average of the season's %d teams</span></div>%s</div>''' % (
            go(GLOSSARY + 'card-chart'), chart(K, t), key, CHALK, key, SEASON_AVG, t['league'],
            '<div class="tnote" style="font-size:11px;font-style:italic;color:#DCE3F2;margin-top:2px">Early read: %d game%s so far.</div>' % (t['GP'], '' if t['GP'] == 1 else 's') if t['GP'] < K['chart']['early_games'] and t['in_progress'] else '')
    else:
        front += '<div style="padding:16px 24px 0"><div style="display:flex;justify-content:space-between;margin-bottom:12px"><span class="k" style="color:#DCE3F2">ON THE SCORESHEET</span><span class="tnote" style="font-size:11px">goals, then assists</span></div>%s</div>' % totals(order)
    front += '</div>'
    sec = lambda title, body, right='': '<div style="display:flex;flex-direction:column;gap:8px"><div style="display:flex;justify-content:space-between;align-items:center"><span class="k" style="color:#DCE3F2">%s</span><span class="tnote" style="font-size:11px">%s</span></div>%s</div>' % (title, right, body)
    back = '<div class="tc" %s><div class="head" style="padding:15px 24px 13px;display:flex;justify-content:space-between;align-items:baseline;gap:16px"><h2%s style="font-size:%dpx;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">%s</h2><span class="k"%s style="flex:none">%s</span></div><div style="flex:1;min-height:0;padding:16px 24px 18px;display:flex;flex-direction:column;gap:14px">' % (
        style, own, 22 if n <= 24 else 17, E(t['name']), season, E(t['season'].upper()))
    if t['GP']:
        back += sec('GAME BY GAME', strip(t, by) + others(t, by), 'goals for above, against below' + ('; <span style="color:%s">&#9733;</span> championship game' % ORANGE if any(g['final'] for g in t['games']) else ''))
    else: back += others(t, by)
    if t['badges']: back += sec('BADGES EARNED', '<div style="display:flex;flex-wrap:wrap;gap:6px">%s</div>' % ''.join('<span class="badge" title="%s"%s>%s%s</span>' % (E(b['description'] + formula_tip(K, b['name'], 'badges')), go(GLOSSARY + 'badges'), CHECK, E(b['name'])) for b in t['badges']))
    back += sec('ROSTER', roster_table(t, order), 'goals and assists for this team' if t['GP'] else 'season totals')
    foot = [] if t['GP'] else ['Games were not recorded one by one this season, so there is no game-by-game chart. Net is the number of wins and losses in goal.']
    if subs:
        names = ['<span%s>%s</span>' % (go(profile_link(p['name'])), E(p['name'])) for p in subs]
        foot.append('<b style="color:#DCE3F2">Subs</b> ' + ', '.join(names[:6]) + (', and %d more' % (len(names) - 6) if len(names) > 6 else ''))
    if t['styles']: foot.append(' &middot; '.join('<b style="color:%s">%s</b> %s' % (ORANGE if i == 0 else '#DCE3F2', E(a), E(b)) for i, (a, b, _) in enumerate(t['styles'])))
    back += '<div class="tnote" style="margin-top:auto;display:flex;flex-direction:column;gap:4px">%s</div></div></div>' % ''.join('<div>%s</div>' % f for f in foot)
    return front, back


def record(t):
    return '%d-%d-%d' % (t['W'], t['L'], t['T']) if t['W'] is not None else ''


def main(argv):
    config = None
    if len(argv) > 1 and argv[0] == '--config': config = argv[1]; argv = argv[2:]
    flags = [a for a in argv if a in ('--html', '--flower')]; argv = [a for a in argv if a not in flags]
    if len(argv) < 2: sys.exit(__doc__)
    db, out, names = argv[0], argv[1], [x.strip().lower() for x in argv[2:]]
    K = cards_config.load(config)['team']; conn = cards_config.open_db(db); teams, by = load_teams(conn, K); os.makedirs(out, exist_ok=True); done = []
    started = {r[0] for r in conn.execute('SELECT season_id FROM v_season_games WHERE started')}
    css = CSS + ('.tc .chart-flower{display:inline}.tc .chart-radar{display:none}\n' if '--flower' in flags else '')
    for t in teams:
        if names and t['name'].lower() not in names or t['season_id'] not in started: continue   # a season that is only set up has no cards yet
        f, b = team_card(K, t, by)
        done.append(dict(id=t['id'], name=t['name'], season=t['season'], sid=t['season_id'], color=t['color'], ink=ink(t['color']), record=record(t), role=t['role'] or '', front=f, back=b))
        if '--html' in flags:
            stem = '%d-%s' % (t['id'], ''.join(ch for ch in t['name'] if ch.isalnum()))
            for sd, h in (('Front', f), ('Back', b)):
                with open(os.path.join(out, 'T1-%s-%s.html' % (stem, sd)), 'w', encoding='utf-8') as fh:
                    fh.write('<!doctype html><meta charset="utf-8"><title>%s</title><style>body{margin:0}%s</style>%s' % (E(t['name']), css, h))
    with open(os.path.join(out, 'cards.json'), 'w', encoding='utf-8') as fh:
        fh.write('{"teams":[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in done) + '\n]}\n')
    with open(os.path.join(out, 'cards.css'), 'w', encoding='utf-8') as fh: fh.write(css)
    print(len(done), 'teams')


if __name__ == '__main__':
    main(sys.argv[1:])
