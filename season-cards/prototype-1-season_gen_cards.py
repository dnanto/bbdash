"""prototype-1-season cards: one season (year, season, session), front and back, in the style of the player and team cards.
The front is the season's assist network: every player is a dot, an arrow runs from
the first assist to the scorer, a dotted one from the second assist to the first, and a loop marks unassisted goals. That
is the assist network of the season pages, with one line for all goals of the same kind.
Usage: python3 prototype-1-season_gen_cards.py [--config cards.json] DB OUTDIR [SEASON_ID ...]
With no ids, every season. The styles are the "season" part of cards.json (in ../player-cards unless --config names another
file), which also drives the Cards page of bbdash.html; src/cards.js of the site draws the same markup, character for
character (site-source/tools/compare_season_cards.py checks). Change both together. Writes OUTDIR/cards.json ({"seasons": [{id, name, champion, colors, front, back}]}) and
OUTDIR/cards.css. Reads cards_config.py from ../player-cards. Python 3.8+, standard library only."""
import json, math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'player-cards'))
from cards_config import open_db, quantile, text, E, formula_tip, go, profile_link

SEAS = {21: 'Spring', 22: 'Summer', 23: 'Autumn', 24: 'Winter'}
PLACEHOLDERS = (34, 388)     # BENCH, UNKNOWN
CHECK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#E6ECFA" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
ORANGE, CHALK, NAVY = '#FB923C', '#E6ECFA', '#14213D'
ARGS = sys.argv[1:]
CONFIG = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'player-cards', 'cards.json')
if '--config' in ARGS: i = ARGS.index('--config'); CONFIG = ARGS[i + 1]; del ARGS[i:i + 2]
if len(ARGS) < 2: sys.exit(__doc__)
with open(CONFIG, encoding='utf-8') as fh: K = json.load(fh)['season']

# ---------------------------------------------------------------- colours (as on the team cards)
CSS_COLORS = {'black': '#17181c', 'white': '#ffffff', 'blue': '#1546d8', 'red': '#d71920', 'yellow': '#ffe100', 'green': '#0b7a3b',
              'pink': '#ff9ec4', 'orange': '#ff8a1f', 'purple': '#6b2fa8', 'gray': '#808080', 'grey': '#808080',
              'gold': '#f2c230', 'navy': '#14286b', 'brown': '#7a4a26'}
PURE = {'#ff0000': 'red', '#ffff00': 'yellow', '#008000': 'green'}


def color(raw):
    x = str(raw).strip().lower()
    if x.startswith('#'):
        x = x[:7]
        return CSS_COLORS[PURE[x]] if x in PURE else x
    return CSS_COLORS.get(x, '#808080')


def lum(h):
    ch = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    ch = [v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4 for v in ch]
    return .2126 * ch[0] + .7152 * ch[1] + .0722 * ch[2]


def on_navy(h):
    """The team colour for a line on the navy card: dark colours are mixed with white until they stand out."""
    for k in range(0, 13):
        m = '#' + ''.join('%02x' % round(int(h[i:i + 2], 16) + (255 - int(h[i:i + 2], 16)) * k * .05) for i in (1, 3, 5))
        if (lum(m) + .05) / (lum(NAVY) + .05) >= 2.2: break
    return m


# ---------------------------------------------------------------- data
c = open_db(ARGS[0])
rows = lambda q, *a: c.execute(q, a).fetchall()
clean = lambda n: n.replace('\xa0', ' ').strip()
player = dict(rows('SELECT id, name FROM player'))
playing = set(r[0] for r in rows('SELECT season_id FROM v_stage WHERE in_progress = 1'))
S = {}
for sid, y, sn, ses in rows('SELECT id, year, season, session FROM season ORDER BY year DESC, CASE season WHEN 24 THEN 20 ELSE season END DESC, session DESC, id DESC'):
    S[sid] = dict(id=sid, name='%s %d' % (SEAS[sn], y), session=ses, teams={}, roster={}, P={}, link={}, pull={}, arc={}, loop={}, G=0, A=0, solo=0, cross=0,
                  same=set(), GP=0, close=0, cb=0, sho=0, ot=0, hat=0, shg=0, ppg=0, final=None, dates=None, live=sid in playing)
for s in S.values(): s['sub'] = 'Session %d' % s['session']
for tid, sid, name, raw, ch in rows('SELECT id, season, name, color, champion FROM team ORDER BY id'):
    free = name.upper().startswith('FREE AGENT')
    S[sid]['teams'][tid] = dict(id=tid, name=clean(name), color=color(raw), champ=ch, free=free, form=[], W=0, L=0, T=0, GF=0, GA=0, A=0, rank=9, raw=(name, raw), rec=False)
for tid, sid, p in rows('SELECT t.id, t.season, r.player FROM roster r JOIN team t ON t.id = r.team'):
    if p not in PLACEHOLDERS and not S[sid]['teams'][tid]['free']: S[sid]['roster'][p] = tid
for sid, name, raw, rank in rows('SELECT season_id, name, color, rank FROM v_standing'):
    for t in S[sid]['teams'].values():
        if t['raw'] == (name, raw): t['rank'] = rank
res = {}
for mid, idx, gf, ga, r, otl, trailed in rows('SELECT match_id, idx, GF, GA, result, OTL, trailed FROM v_result'): res[mid, idx] = (gf, ga, r, otl, trailed)
where = {}
for mid, sid, week, game, home, away, ch in rows('SELECT id, season, week, game, home, away, championship FROM match WHERE played = 1 ORDER BY season, week, game, id'):
    s = S[sid]; a, b = res[mid, 1], res[mid, 2]; s['GP'] += 1; where[mid] = (sid, home, away)
    for tid, x in ((home, a), (away, b)):
        t = s['teams'][tid]; t['form'].append(x[:2] + (away if tid == home else home, week, game)); t[x[2]] += 1; t['GF'] += x[0]; t['GA'] += x[1]; t['rec'] = True
        s['cb'] += x[2] == 'W' and x[4]; s['sho'] += x[1] == 0; s['ot'] += x[3]
    s['close'] += abs(a[0] - a[1]) <= 1
    if ch == 1: s['final'] = (home, a[0], b[0], away)
for sid, a, b in rows('SELECT season, MIN(SUBSTR(date, 1, 10)), MAX(SUBSTR(date, 1, 10)) FROM match WHERE played = 1 AND date IS NOT NULL GROUP BY season'): S[sid]['dates'] = (a, b)
hats = {}
for mid, side, g, a1, a2, pp, sh in rows('SELECT match, team, shooter, assist1, assist2, PP, SH FROM point ORDER BY id'):
    sid, home, away = where[mid]; s = S[sid]; tid = home if side == 1 else away
    s['G'] += 1; s['ppg'] += pp; s['shg'] += sh; s['solo'] += a1 is None
    for j, p in enumerate((g, a1, a2)):
        if p and p not in PLACEHOLDERS: s['P'].setdefault(p, [0, 0])[j > 0] += 1
    on = sorted({p for p in (g, a1, a2) if p and p not in PLACEHOLDERS})
    s['same'] |= {(p, r) for p in on for r in on if p < r}   # pairs on the same goal
    if g not in PLACEHOLDERS:
        k = (mid, g); hats[k] = hats.get(k, 0) + 1; s['hat'] += hats[k] == 3
    if a1 is None and a2 is None and g not in PLACEHOLDERS:
        l = s['loop'].setdefault(g, dict(n=0, team={})); l['n'] += 1; l['team'][tid] = l['team'].get(tid, 0) + 1
    for j, p in ((1, a1), (2, a2)):
        if not p: continue
        s['A'] += 1; s['teams'][tid]['A'] += 1
        if p in PLACEHOLDERS or g in PLACEHOLDERS: continue
        l = s['link'].setdefault(tuple(sorted((p, g))), dict(n=0, by={}, team={}))   # n goals this pair made together; by[helper] assists
        l['n'] += 1; l['by'][p] = l['by'].get(p, 0) + 1; l['team'][tid] = l['team'].get(tid, 0) + 1
        to = g if j == 1 else a1                                 # the ball's way: second assist, first assist, scorer
        if to not in PLACEHOLDERS:
            e = s['arc'].setdefault((p, to, j), dict(n=0, team={})); e['n'] += 1; e['team'][tid] = e['team'].get(tid, 0) + 1
            k = tuple(sorted((p, to))); s['pull'][k] = s['pull'].get(k, 0) + 1
        s['cross'] += s['roster'].get(p) != s['roster'].get(g)
for s in S.values(): s['on'] = len(s['P'])   # players with a goal or assist in a recorded game
for sid, tid, p, g, a in rows('SELECT t.season, t.id, r.player, l.G, l.A FROM legacy l JOIN roster r ON r.id = l.roster JOIN team t ON t.id = r.team'):
    s = S[sid]
    if s['GP']:   # a few games of a recorded season kept only as totals: they count for the player, as on the site
        old = s['P'].get(p, [0, 0]); s['P'][p] = [old[0] + g, old[1] + a]; continue
    if g + a and p not in PLACEHOLDERS: s['P'][p] = [g, a]
    s['G'] += g; s['A'] += a; s['teams'][tid]['GF'] += g; s['teams'][tid]['A'] += a
for tid, w, l, t in rows('SELECT team, W, L, "T" FROM legacy_record'):
    for s in S.values():
        if tid in s['teams'] and not s['teams'][tid]['rec']: s['teams'][tid].update(W=w, L=l, T=t, rec=True)
goalies = {}
for sid, name, gp, ga, sh, sv, gaa in rows('SELECT season_id, goalie, SGP, GA, SH, "SV%", GAA FROM v_goalie_season WHERE goalie NOT IN (\'BENCH\', \'UNKNOWN\')'):
    goalies.setdefault(sid, []).append((name, gp or 0, sv))

for s in S.values():
    s['table'] = sorted((t for t in s['teams'].values() if not t['free']), key=lambda t: (-t['champ'], t['rank'], -(2 * t['W'] + t['T']), t['L'], -(t['GF'] - t['GA']), t['name']))
    nb = s['nb'] = {}
    for a, b in s['link']: nb.setdefault(a, set()).add(b); nb.setdefault(b, set()).add(a)
    seen, s['web'] = set(), 0
    for p in nb:
        if p in seen: continue
        todo, k = [p], 0; seen.add(p)
        while todo:
            q = todo.pop(); k += 1
            for r in nb[q] - seen: seen.add(r); todo.append(r)
        s['web'] = max(s['web'], k)
# styles and badges: the expressions of cards.json over one row per season; styles are compared with the pool seasons
L, B = K['styles']['list'], K['badges']
c.execute('CREATE TEMP TABLE season_facts AS ' + text(K['facts']))
SQL = 'SELECT (%s), %s FROM (SELECT ? AS GP, ? AS G, ? AS A, ? AS scorers, ? AS close_games, ? AS comebacks, ? AS connected, ? AS cross_team, ? AS in_progress, ? AS players, ? AS hat_tricks, ? AS shutouts, ? AS pp_goals, ? AS sh_goals, ? AS id) LEFT JOIN season_facts ON season_id = id' % (
    K['pool'], ', '.join('(%s), (%s)' % (x['value'], x['reason']) for x in L) + ''.join(', (%s)' % x['earned'] for x in B))
for s in S.values(): s['row'] = c.execute(SQL, [int(v) for v in (s['GP'], s['G'], s['A'], len(s['P']), s['close'], s['cb'], s['web'], s['cross'], s['live'], len(set(s['roster']) | set(s['P'])), s['hat'], s['sho'], s['ppg'], s['shg'], s['id'])]).fetchone()
POOL = [s['row'] for s in S.values() if s['row'][0]]
for s in S.values():
    ok = []
    for i, x in enumerate(L if s['row'][0] else []):
        v = s['row'][1 + 2 * i]; vs = [o[1 + 2 * i] for o in POOL if o[1 + 2 * i] is not None]
        if v is None: continue
        p = sum((o > v) if x.get('lower_is_better') else (o < v) for o in vs) / len(vs)
        if p >= K['styles']['min_pct']: ok.append((-p, i))
    s['styles'] = [(L[i]['name'], s['row'][2 + 2 * i]) for _, i in sorted(ok)[:K['styles']['max_chips']]]
    s['badges'] = [x for i, x in enumerate(B) if s['row'][1 + 2 * len(L) + i]][:K['max_badges']]

# ---------------------------------------------------------------- the network
W = 452
radius = lambda pts: 7.6 + 1.15 * math.sqrt(pts)          # every dot has room for initials


def initials(name):
    """First letters of the first and last name: Paul Fajman is PF. Nicknames in brackets and Jr, II, III are left out."""
    w = [x for x in name.split() if x[0].isalnum() and x.rstrip('.').upper() not in ('JR', 'SR', 'II', 'III', 'IV')] or [name]
    return (w[0][0] + (w[-1][0] if len(w) > 1 else '')).upper()


def ink(h):
    """Navy or white, whichever reads better on the team colour."""
    l, n = lum(h), lum('#0F1A33')
    return '#0F1A33' if (l + .05) / (n + .05) >= 1.05 / (l + .05) else '#FFFFFF'


snap = lambda x: math.floor(x * 1048576 + .5) / 1048576    # steps of 2^-20, so every computer and the site's JavaScript agree


def layout(s, H):
    """Where the dots go: pairs pull together, dots push apart, and each team is drawn to its own part of the picture.
    No random numbers, so a season always gets the same picture."""
    ps = sorted(set(s['roster']) | set(s['P']), key=lambda p: (player[p], p)); T = [t['id'] for t in s['table']]; n = len(T)
    ring = {t: (snap(math.cos(2 * math.pi * i / n - 2.5)), snap(math.sin(2 * math.pi * i / n - 2.5))) for i, t in enumerate(T)}
    home = {p: (ring[s['roster'][p]][0] * 150, ring[s['roster'][p]][1] * 98) if p in s['roster'] else (0., 0.) for p in ps}
    rad = {p: radius(sum(s['P'].get(p, (0, 0)))) for p in ps}
    pos = {p: [snap(home[p][0] + 34 * math.cos(i * 2.39996) * math.sqrt(i % 13 + 1) / 3), snap(home[p][1] + 34 * math.sin(i * 2.39996) * math.sqrt(i % 13 + 1) / 3)] for i, p in enumerate(ps)}
    steps = 260
    for k in range(steps):
        cool = 1 - k / steps; f = {p: [0., 0.] for p in ps}
        for i, a in enumerate(ps):
            ax, ay = pos[a]
            for b in ps[i + 1:]:
                dx, dy = ax - pos[b][0], ay - pos[b][1]; d2 = dx * dx + dy * dy + .01
                if d2 > 16000: continue
                d = math.sqrt(d2); push = 330 / d2; gap = rad[a] + rad[b] + 5 - d
                if gap > 0: push += gap * .5 / d
                f[a][0] += dx * push; f[a][1] += dy * push; f[b][0] -= dx * push; f[b][1] -= dy * push
            f[a][0] += (home[a][0] - ax) * .055; f[a][1] += (home[a][1] - ay) * .055
        for (a, b), m in s['pull'].items():
            dx, dy = pos[b][0] - pos[a][0], pos[b][1] - pos[a][1]; d = math.sqrt(dx * dx + dy * dy) + .01
            pull = .035 * math.sqrt(min(m, 4)) * (d - 30) / d
            f[a][0] += dx * pull; f[a][1] += dy * pull; f[b][0] -= dx * pull; f[b][1] -= dy * pull
        for p in ps:
            m = math.sqrt(f[p][0] * f[p][0] + f[p][1] * f[p][1]); lim = 1.5 + 12 * cool; q = min(1, lim / m) if m else 0
            pos[p] = [snap(pos[p][0] + f[p][0] * q), snap(pos[p][1] + f[p][1] * q)]
    for ax, size in ((0, W), (1, H)):                                   # fill the picture
        lo = min(pos[p][ax] - rad[p] for p in ps); hi = max(pos[p][ax] + rad[p] for p in ps)
        k = (size - 4) / (hi - lo)
        for p in ps: pos[p][ax] = min(max((pos[p][ax] - lo) * k + 2, rad[p] + 2), size - rad[p] - 2)
    for _ in range(60):                                                 # no dot on top of another
        for i, a in enumerate(ps):
            for b in ps[i + 1:]:
                dx, dy = pos[b][0] - pos[a][0], pos[b][1] - pos[a][1]; d = math.sqrt(dx * dx + dy * dy) or .01; gap = rad[a] + rad[b] + 3 - d
                if gap > 0:
                    for p, sg in ((a, -1), (b, 1)):
                        pos[p][0] = min(max(pos[p][0] + sg * dx / d * gap / 2, rad[p] + 2), W - rad[p] - 2)
                        pos[p][1] = min(max(pos[p][1] + sg * dy / d * gap / 2, rad[p] + 2), H - rad[p] - 2)
    return ps, pos, rad


width = lambda n: 1.1 + .9 * (min(n, 7) - 1)              # of a line for n goals
team_of = lambda l: max(l['team'], key=lambda t: (l['team'][t], t))   # the team most of the goals were for


def arrow(tip, path, x, y, ux, uy, w, col, dots, n):
    """A line (path without its last point) whose arrowhead ends at x, y, pointing along u."""
    ln = 4.2 + w; hw = 1.9 + w * .62; bx, by = x - ux * ln, y - uy * ln; d = path + '%.1f %.1f' % (bx, by); w = max(w, 1.5) if dots else w
    return ('<g opacity="%s"><title>%s</title><path d="%s" stroke="transparent" stroke-width="9"></path><path d="%s" stroke="%s" stroke-width="%.1f"%s></path><path d="M%.1f %.1fL%.1f %.1fL%.1f %.1fz" fill="%s"></path></g>' % (
        '.7' if n == 1 else '.95', E(tip), d, d, col, w, ' stroke-dasharray="0 %.1f"' % (w * 1.4 + 1.8) if dots else '', x, y, bx - uy * hw, by + ux * hw, bx + uy * hw, by - ux * hw, col))


# the key of the picture
KEY = ''.join('<span style="display:inline-flex;align-items:center;gap:5px;margin-left:12px"><svg width="%d" height="12" viewBox="0 0 %d 12" aria-hidden="true">%s</svg>%s</span>' % (w, w, p, t) for w, p, t in (
    (24, '<path d="M1 6H17" stroke="#DCE3F2" stroke-width="1.6"></path><path d="M23 6L16 3v6z" fill="#DCE3F2"></path>', 'assist'),
    (24, '<path d="M2 6H17" stroke="#DCE3F2" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="0 4"></path><path d="M23 6L16 3v6z" fill="#DCE3F2"></path>', 'second assist'),
    (14, '<path d="M4 10A4.5 4.5 0 1 1 10 9" fill="none" stroke="#DCE3F2" stroke-width="1.5"></path><path d="M7.6 11.8L8.2 6.6L12.6 9.6z" fill="#DCE3F2"></path>', 'unassisted')))


def network(s, H):
    ps, pos, rad = layout(s, H); o = []
    fill = lambda p: s['teams'][s['roster'][p]]['color'] if p in s['roster'] else 'none'
    # first assist to scorer, and dotted from second assist to first; bowed so that the lines of a pair stay apart
    for (a, b, j), l in sorted(s['arc'].items(), key=lambda x: x[1]['n']):
        (x1, y1), (x2, y2) = pos[a], pos[b]; bend = .1 if j == 1 else .24; w = width(l['n'])
        cx, cy = (x1 + x2) / 2 - (y2 - y1) * bend, (y1 + y2) / 2 + (x2 - x1) * bend
        tip = '%s to %s: %d %s' % (player[a], player[b], l['n'], ('goal' if j == 1 else 'second assist') + ('' if l['n'] == 1 else 's'))
        d = math.sqrt((x2 - cx) * (x2 - cx) + (y2 - cy) * (y2 - cy)) or .01; ux, uy = (x2 - cx) / d, (y2 - cy) / d
        o.append(arrow(tip, 'M%.1f %.1fQ%.1f %.1f ' % (x1, y1, cx, cy), x2 - ux * (rad[b] + 1.5), y2 - uy * (rad[b] + 1.5), ux, uy, w, on_navy(s['teams'][team_of(l)]['color']), j == 2, l['n']))
    # a loop for unassisted goals, on the side of the dot with the most room
    for p, l in sorted(s['loop'].items(), key=lambda x: x[1]['n']):
        x, y = pos[p]; R = 6; best = None
        for i in range(16):
            ux, uy = snap(math.cos(i * math.pi / 8)), snap(math.sin(i * math.pi / 8)); lx, ly = x + ux * (rad[p] + 3.6), y + uy * (rad[p] + 3.6)
            room = min([lx - R, ly - R, W - R - lx, H - R - ly, 9.] + [math.sqrt((lx - pos[q][0]) * (lx - pos[q][0]) + (ly - pos[q][1]) * (ly - pos[q][1])) - rad[q] - R for q in ps if q != p])
            if best is None or room > best[0] + .01: best = (room, ux, uy, lx, ly)
        _, ux, uy, lx, ly = best; vx, vy = -uy, ux                      # u points away from the dot, v along its rim
        tip = '%s: %d unassisted goal%s' % (player[p], l['n'], '' if l['n'] == 1 else 's')
        ex, ey = lx + vx * R * .94 - ux * R * .34, ly + vy * R * .94 - uy * R * .34
        o.append(arrow(tip, 'M%.1f %.1fA%s %s 0 1 1 ' % (lx - vx * R * .8 - ux * R * .6, ly - vy * R * .8 - uy * R * .6, R, R), ex - ux * 2.4 - vx * 1.2, ey - uy * 2.4 - vy * 1.2, -ux * .9 - vx * .44, -uy * .9 - vy * .44, width(l['n']), on_navy(s['teams'][team_of(l)]['color']), False, l['n']))
    o = ['<g fill="none" stroke-linecap="round">%s</g>' % ''.join(o)]
    for p in sorted(ps, key=lambda p: -rad[p]):
        g, a = s['P'].get(p, (0, 0)); x, y = pos[p]; t = s['teams'].get(s['roster'].get(p))
        tip = '%s, %s: %d G, %d A%s' % (player[p], t['name'] if t else 'Substitute', g, a, ', %d partner%s' % (len(s['nb'][p]), '' if len(s['nb'][p]) == 1 else 's') if p in s['nb'] else '')
        o.append('<g%s><circle cx="%.1f" cy="%.1f" r="%.1f" fill="%s" stroke="%s" stroke-width="%s"%s></circle><text x="%.1f" y="%.1f" text-anchor="middle" font-size="%.1f" font-weight="700" fill="%s">%s</text><title>%s</title></g>' % (
            go(profile_link(player[p])), x, y, rad[p], fill(p) if t else NAVY, NAVY if t and lum(fill(p)) > .12 else '#A9B6D3', 1.2, '' if t else ' stroke-dasharray="2 2"',
            x, y + rad[p] * .34, min(rad[p] * .98, 11) * (.86 if set(initials(player[p])) <= set('MW') else 1), ink(fill(p)) if t else '#E6ECFA', E(initials(player[p])), E(tip)))
    say = '%d players, %d pairs who scored together, %d players with unassisted goals. Arrows run from second assist to first assist to scorer.' % (len(ps), len(s['link']), len(s['loop'])) if s['GP'] else '%d players by team; assist pairs were not recorded.' % len(ps)
    return '<svg viewBox="0 0 %d %d" width="%d" height="%d" role="img" aria-label="Assist network. %s" style="display:block">%s</svg>' % (W, H, W, H, E(say), ''.join(o))


# ---------------------------------------------------------------- the card
CSS = '''
.sc{width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden;display:flex;flex-direction:column;font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:1.35;text-align:left;letter-spacing:normal}
.sc *{box-sizing:border-box}
.sc .k{font-size:11px;font-weight:700;letter-spacing:.12em;color:#A9B6D3}
.sc .h{color:#DCE3F2}
.sc .num,.sc h2{font-family:'Space Grotesk',Inter,sans-serif}
.sc h2{margin:0;font-weight:700;letter-spacing:-.01em;color:inherit;text-transform:none}
.sc .cut{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.sc .head{position:relative;overflow:hidden;background:#1D2E55;border-bottom:1px solid rgba(255,255,255,.22);flex:none}
.sc .head>svg{position:absolute;right:0;top:0;height:100%;z-index:1;pointer-events:none}
.sc .head>svg path{pointer-events:all}
.sc .chip{font-size:11px;font-weight:700;letter-spacing:.08em;border:1.5px solid currentColor;border-radius:999px;padding:3px 10px;white-space:nowrap}
.sc .chip.on{background:#fff;border-color:#fff;color:#14213D}
.sc .bdg{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600;line-height:1.35;color:#DCE3F2;background:rgba(230,236,250,.07);border:1px solid rgba(230,236,250,.32);border-radius:999px;padding:3px 9px;white-space:nowrap}
.sc .dot{display:inline-block;flex:none;width:11px;height:11px;border-radius:50%;border:1.2px solid rgba(255,255,255,.65)}
.sc .nt{font-size:11.5px;line-height:1.45;color:#A9B6D3}
.sc .sec{display:flex;flex-direction:column;gap:7px}
.sc .bar{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.sc table{border-collapse:collapse;width:100%;font-size:12.5px;line-height:1.35;table-layout:fixed;margin:0;background:none;color:inherit}
.sc table th,.sc table th:first-child{width:auto;background:none;text-align:left;font-size:10.5px;font-weight:700;letter-spacing:.1em;color:#A9B6D3;padding:0 2px 4px;border-bottom:1px solid rgba(255,255,255,.18)}
.sc table td,.sc table td:first-child{width:auto;background:none;color:inherit;font-weight:400;padding:0 2px;height:24px;border-bottom:1px solid rgba(255,255,255,.08);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sc .n,.sc table .n{font-family:inherit;text-align:right;font-variant-numeric:tabular-nums}
'''
MONTH = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']


def dates(s):
    if not s['dates']: return ''
    (y1, m1, d1), (y2, m2, d2) = ([int(x) for x in d.split('-')] for d in s['dates'])
    return '%s %d%s to %s %d, %d' % (MONTH[m1], d1, '' if y1 == y2 else ', %d' % y1, MONTH[m2], d2, y2)


def stripes(s):
    """The league's team colours as slanted bands, champion first (rightmost and widest). Each links to its team; the clear
    outline closes the gaps between the links."""
    ts = s['table']; o = []; x = 260
    for i, t in enumerate(ts):
        w = 46 if t['champ'] else 22
        o.append('<path%s d="M%d -2h%dl-62 204h-%dz" fill="%s" stroke="transparent" stroke-width="5"><title>%s</title></path>' % (team_go(t), x - w + 62, w, w, t['color'], E(t['name']))); x -= w + 5
    return '<svg viewBox="0 0 260 200" preserveAspectRatio="xMaxYMid slice" role="group" aria-label="Teams">%s</svg>' % ''.join(o)


def both(a, b):
    x, y = ([w for w in n.split() if w[0] != '('][-1] for n in (a, b))   # surnames, without a nickname in brackets
    return '%s and %s' % ((x, y) if x != y else (a, b))


team_go = lambda t: go('#profile/teams/%d' % t['id'])
dot = lambda t: '<i class="dot" style="background:%s"></i>' % t['color']
plural = lambda n, w: '%d %s%s' % (n, w, '' if n == 1 else 's')


CONNECTS = ': on the shortest link between this share of all pairs of other players'


def connector(s):
    """The players most often on the shortest link between two others (betweenness; Brandes 2001), as a share of all pairs of
    other players with a goal or assist: (share, [ids]). Players are linked when they were on the same goal. None in seasons
    of fewer than 9 games or when nobody reaches 10%, as when the teams had no players in common."""
    near = {}
    for a, b in s['same']: near.setdefault(a, set()).add(b); near.setdefault(b, set()).add(a)
    ids = sorted(near); near = {p: sorted(near[p]) for p in ids}; tot = dict.fromkeys(ids, 0.); n = s['on']
    if s['GP'] < 9 or n < 3: return None
    for a in ids:
        far, ways, before, line, i = {a: 0}, {a: 1}, {a: []}, [a], 0
        while i < len(line):
            p = line[i]; i += 1
            for r in near[p]:
                if r not in far: far[r] = far[p] + 1; ways[r] = 0; before[r] = []; line.append(r)
                if far[r] == far[p] + 1: ways[r] += ways[p]; before[r].append(p)
        part = dict.fromkeys(line, 0.)
        for r in reversed(line):
            for p in before[r]: part[p] += ways[p] / ways[r] * (1 + part[r])
            if r != a: tot[r] += part[r]
    share = {p: math.floor(tot[p] / ((n - 1) * (n - 2)) * 1e9 + .5) / 1e9 for p in ids}   # each pair was counted from both ends
    m = max(share.values(), default=0)
    return (m, [p for p in ids if share[p] == m]) if m >= .1 else None


def leaders(s):
    def top(vals, fmt):
        vals = [(v, p) for v, p in vals if v]
        if not vals: return None
        m = max(v for v, _ in vals); who = sorted(p for v, p in vals if v == m)
        return fmt(m), who[0] if len(who) == 1 else (both(*who) if len(who) == 2 else '%d players' % len(who)), who
    P = [(g, a, player[p]) for p, (g, a) in s['P'].items()]
    out = [('POINTS', top([(g + a, p) for g, a, p in P], str)), ('GOALS', top([(g, p) for g, a, p in P], str)), ('ASSISTS', top([(a, p) for g, a, p in P], str))]
    gs = goalies.get(s['id'], []); most = max([g[1] for g in gs] or [0])
    out.append(('SAVE %', top([(round(g[2], 1), g[0]) for g in gs if g[2] and g[1] * 2 >= most], lambda v: '%.1f' % v)))
    k = connector(s)
    if k: out.append(('CONNECTOR', top([(math.floor(k[0] * 100 + .5), player[p]) for p in k[1]], lambda v: '%d%%' % v)))
    return [(k, v) for k, v in out if v]


def lines(s, champ, when):
    return [x for x in (when, 'Champions <b>%s</b>' % E(champ['name']) if champ else '') if x]


def cards(s):
    ts = s['table']; n = len(ts); subs = any(p not in s['roster'] for p in s['P'])
    sub = [s['sub']] if s['sub'] else []; season = go('#profile/seasons/%d' % s['id']); champ = next((t for t in ts if t['champ']), None)
    head = 98 + 18 * len(lines(s, champ, 'x' if sub or s['dates'] or s['live'] else '')) + (30 if s['styles'] else 0)
    net = network(s, (578 if s['link'] else 516) - head - 18 * math.ceil((n + subs) / 2))
    when = ' &middot; '.join(sub + ([dates(s)] if s['dates'] else []) + (['in progress'] if s['live'] else []))
    line = ''.join('<div class="cut">%s</div>' % x for x in lines(s, champ, when))
    chips = ''.join('<span class="chip%s" title="%s"%s>%s</span>' % (' on' if i == 0 else '', E(w + formula_tip(K, nm)), go('#reference/glossary/styles'), E(nm.upper())) for i, (nm, w) in enumerate(s['styles']))
    stat = lambda v, k: '<div><div class="num" style="font-size:26px;font-weight:700;line-height:1.05">%s</div><div class="k">%s</div></div>' % (v, k)
    people = len(set(s['roster']) | set(s['P']))
    stats = [stat(n, 'TEAMS'), stat(people, 'PLAYERS')] + ([stat(s['GP'], 'GAME' if s['GP'] == 1 else 'GAMES')] if s['GP'] else []) + [stat(s['G'], 'GOALS'), stat(s['A'], 'ASSISTS')]
    legend = ''.join('<div style="display:flex;align-items:center;gap:7px;min-width:0">%s<span class="cut"%s style="%s">%s</span></div>' % (dot(t), team_go(t), 'font-weight:700' if t['champ'] else 'color:#C3CDE4', E(t['name'])) for t in ts)
    if subs: legend += '<div style="display:flex;align-items:center;gap:7px"><i class="dot" style="border-style:dashed;border-color:#A9B6D3"></i><span style="color:#C3CDE4">Substitute</span></div>'
    if s['link']:
        call = ''
        how = KEY
    else:
        call = '<div class="nt" style="border-top:1px solid rgba(255,255,255,.14);padding:10px 24px 0;margin-top:auto">%s</div>' % (
            'No goals with an assist yet. A line joins two players once they score together.' if s['GP'] else 'Only season totals were kept this season, so there are no lines: who assisted whom was not recorded.')
        how = 'dot size: points'
    front = '''<div class="sc"><div class="head" style="height:%dpx;padding:18px 24px 14px;display:flex;flex-direction:column">%s
<div class="k h" style="position:relative">SEASON</div>
<div style="position:relative;margin-top:auto;display:flex;flex-direction:column;gap:5px"><h2%s style="font-size:42px;line-height:1">%s</h2><div style="font-size:13px;font-weight:500;padding-right:104px">%s</div>%s</div></div>
<div style="display:flex;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,.14);padding:10px 24px 8px">%s</div>
<div style="flex:1;min-height:0;display:flex;flex-direction:column;padding:9px 0 14px"><div class="bar" style="padding:0 24px;margin-bottom:5px;align-items:center"><span class="k h">%s</span><span class="nt" style="font-size:11px">%s</span></div>
<div style="padding:0 24px">%s</div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 16px;font-size:11.5px;padding:6px 24px 8px">%s</div>%s</div></div>''' % (
        head, stripes(s), season, E(s['name']), line, '<div style="display:flex;gap:6px;margin-top:4px">%s</div>' % chips if chips else '',
        ''.join(stats), 'ASSIST NETWORK' if s['link'] else 'WHO SCORED', how, net, legend, call)

    # back
    sec = lambda title, body, right='': '<div class="sec"><div class="bar"><span class="k h">%s</span><span class="nt" style="font-size:11px">%s</span></div>%s</div>' % (title, right, body)
    back = '''<div class="sc"><div class="head" style="padding:15px 24px 13px"><h2%s style="font-size:22px;position:relative">%s%s</h2>%s</div>
<div style="flex:1;min-height:0;padding:15px 24px 18px;display:flex;flex-direction:column;gap:%dpx">''' % (season, E(s['name']), ', session %d' % s['session'] if sub else '', stripes(s), 13)
    if champ:
        f = s['final']; extra = 'Season champions'
        if f:
            won = f if f[1] >= f[2] else f[::-1]
            if won[0] == champ['id']: extra = 'Won the final %d-%d against %s' % (won[1], won[2], E(s['teams'][won[3]]['name']))
        back += '<div style="display:flex;align-items:center;gap:12px"><i class="dot" style="width:34px;height:34px;border-width:2px;background:%s"></i><div style="min-width:0"><div class="k" style="color:%s">CHAMPIONS</div><div class="num cut" style="font-size:19px;font-weight:700;line-height:1.2">%s</div><div class="nt cut">%s</div></div></div>' % (champ['color'], ORANGE, E(champ['name']), extra)
    if s['badges']: back += '<div style="display:flex;flex-wrap:wrap;gap:6px">%s</div>' % ''.join('<span class="bdg" title="%s"%s>%s%s</span>' % (E(b['description'] + formula_tip(K, b['name'], 'badges')), go('#reference/glossary/badges'), CHECK, E(b['name'])) for b in s['badges'])
    if s['GP']:
        most = max(len(t['form']) for t in ts); step = min(15, 128 / most)
        u = 9 / (max([4] + [abs(a - b) for t in ts for a, b, *_ in t['form']]) - 1)   # one goal is 3 high, clear of the thin line; the season's widest margin fills the row
        def form(t):
            """Goal differential, game by game, coloured as on the team cards: a win goes up in the team's colour, a loss down in the
            opponent's; the other side, and both sides of a tie, is a thin line in that team's colour. Each game links to its match card; the clear box makes its
            whole column the link."""
            o = '<path d="M0 13H%.1f" stroke="rgba(255,255,255,.3)"></path>' % (len(t['form']) * step)
            for i, (a, b, opp, week, game) in enumerate(t['form']):
                opp = s['teams'][opp]; x = i * step + .5; o += '<g%s><title>%s %d-%d against %s</title>' % (go('#season/%d/matches/week-%s/game-%s' % (s['id'], week, game)), 'Won' if a > b else ('Lost' if a < b else 'Tied'), a, b, E(opp['name']))
                o += '<rect x="%.1f" y="0" width="%.1f" height="26" fill="transparent"></rect>' % (i * step, step)
                for d, up, c in ((a - b, 1, t['color']), (b - a, 0, opp['color'])):
                    h = 3 + (d - 1) * u
                    if d > 0: o += '<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="1" fill="%s" stroke="rgba(255,255,255,.65)" stroke-width=".8"></rect>' % (x, 13 - h if up else 13, step - 4, h, c)
                    else: o += '<rect x="%.1f" y="%s" width="%.1f" height="1.2" fill="%s"></rect>' % (x, '11.3' if up else '13.5', step - 4, on_navy(c))
                o += '</g>'
            return '<svg width="128" height="26" viewBox="0 0 128 26" role="group" aria-label="Goal differential by game: %s" style="display:block">%s</svg>' % (', '.join('%d' % (g[0] - g[1]) for g in t['form']), o)
        body = ''.join('<tr><td><span style="display:flex;align-items:center;gap:7px">%s<span class="cut"%s%s>%s</span></span></td><td>%s</td><td class="n">%d-%d-%d</td><td class="n">%d</td><td class="n">%d</td></tr>' % (
            dot(t), team_go(t), ' style="font-weight:700"' if t['champ'] else '', E(t['name']), form(t), t['W'], t['L'], t['T'], t['GF'], t['GA']) for t in ts)
        back += sec('STANDINGS', '<table><colgroup><col><col style="width:134px"><col style="width:48px"><col style="width:30px"><col style="width:30px"></colgroup><thead><tr><th>TEAM</th><th>GOAL DIFF.</th><th class="n">W-L-T</th><th class="n">GF</th><th class="n">GA</th></tr></thead><tbody>%s</tbody></table>' % body, 'up is the winning margin, down the losing one')
    else:
        body = ''.join('<tr><td><span style="display:flex;align-items:center;gap:7px">%s<span class="cut"%s%s>%s</span></span></td><td class="n">%s</td><td class="n">%d</td><td class="n">%d</td></tr>' % (
            dot(t), team_go(t), ' style="font-weight:700"' if t['champ'] else '', E(t['name']), '%d-%d-%d' % (t['W'], t['L'], t['T']) if t['rec'] else '&ndash;', t['GF'], t['A']) for t in ts)
        back += sec('TEAMS', '<table><colgroup><col><col style="width:60px"><col style="width:50px"><col style="width:60px"></colgroup><thead><tr><th>TEAM</th><th class="n">W-L-T</th><th class="n">G</th><th class="n">A</th></tr></thead><tbody>%s</tbody></table>' % body)
    lead = leaders(s)
    if lead:
        back += sec('SEASON LEADERS', '<div style="display:grid;grid-template-columns:repeat(%d,minmax(0,1fr));gap:12px">%s</div>' % (len(lead), ''.join(
            '<div%s title="%s"><div class="num" style="font-size:22px;font-weight:700;line-height:1.1">%s</div><div class="k" style="font-size:10px">%s</div><div style="font-size:12px;line-height:1.25;margin-top:2px;text-wrap:balance">%s</div></div>' % (
                go(profile_link(w[2][0])) if len(w[2]) == 1 else '', E(', '.join(w[2]) + (CONNECTS if k == 'CONNECTOR' else '')), w[0], k, E(w[1])) for k, w in lead)))
    if s['link']:
        pts = lambda p: sum(s['P'][p]); show = 8 - (n > 4) - (n > 5) - (len(s['styles']) > 1) - (2 if s['badges'] else 0) - (len(s['badges']) > 2)
        pairs = sorted(s['link'].items(), key=lambda x: (-x[1]['n'], -(pts(x[0][0]) + pts(x[0][1])), player[x[0][0]]))[:show]; mx = pairs[0][1]['n']; o = ''
        for (a, b), l in pairs:
            if pts(b) > pts(a): a, b = b, a
            tid = max(l['team'], key=lambda t: (l['team'][t], t)); na, nb = l['by'].get(a, 0), l['by'].get(b, 0)
            cell = 'display:flex;gap:2px;height:10px;flex:1'
            o += ('<div style="display:grid;grid-template-columns:minmax(0,1fr) 96px minmax(0,1fr) 14px;gap:10px;align-items:center;height:22px;font-size:12.5px" title="%s"><span class="cut"%s style="justify-self:end;max-width:100%%">%s</span>'
                  '<svg width="96" height="14" viewBox="0 0 96 14" aria-hidden="true"><path d="M5 7H91" stroke="%s" stroke-width="%.1f"></path><circle cx="6" cy="7" r="5" fill="%s" stroke="#fff" stroke-width="1.2"></circle><circle cx="90" cy="7" r="5" fill="%s" stroke="#fff" stroke-width="1.2"></circle></svg>'
                  '<span class="cut"%s style="justify-self:start;max-width:100%%">%s</span><b class="n">%d</b></div>') % (
                E('%s set up %d, %s set up %d' % (player[a], na, player[b], nb)), go(profile_link(player[a])), E(player[a]), on_navy(s['teams'][tid]['color']), 1.1 + 1.25 * (l['n'] - 1),
                *[s['teams'][s['roster'][p]]['color'] if p in s['roster'] else NAVY for p in (a, b)], go(profile_link(player[b])), E(player[b]), l['n'])
        back += sec('DYNAMIC DUOS', '<div>%s</div>' % o, 'goals made together')
    else:
        top = sorted(s['P'], key=lambda p: (-sum(s['P'][p]), player[p].lower()))[:(10 if n < 6 else 8) - (2 if s['badges'] else 0)]; mx = sum(s['P'][top[0]]) if top else 1; o = ''
        for p in top:
            g, a = s['P'][p]
            o += ('<div style="display:grid;grid-template-columns:11px 140px 1fr 68px;gap:8px;align-items:center;height:24px;font-size:12.5px">%s<span class="cut"%s style="justify-self:start;max-width:100%%">%s</span><span style="display:flex;gap:2px;height:10px"><i style="width:%.1f%%;background:%s;border-radius:3px"></i><i style="width:%.1f%%;background:#5D6F9B;border-radius:3px"></i></span><span class="n" style="color:#C3CDE4">%d G, %d A</span></div>') % (
                dot(s['teams'][s['roster'][p]]) if p in s['roster'] else '<i></i>', go(profile_link(player[p])), E(player[p]), g / mx * 100, CHALK, a / mx * 100, g, a)
        if top: back += sec('MOST POINTS', '<div>%s</div>' % o, 'goals, then assists')
    foot = []
    if s['GP']:
        m = [(s['hat'], 'hat trick'), (s['sho'], 'shutout'), (s['ppg'], 'power-play goal'), (s['shg'], 'short-handed goal'), (s['cb'], 'comeback win')]
        foot.append(' &middot; '.join('<span style="white-space:nowrap"><b style="color:#fff">%d</b> %s%s</span>' % (v, w, '' if v == 1 else 's') for v, w in m if v))
    else: foot.append('Games and assist pairs were not recorded one by one this season.')
    if s['styles']: foot.append(' &middot; '.join('<b style="color:%s">%s</b> %s' % (ORANGE if i == 0 else '#DCE3F2', E(a), E(b)) for i, (a, b) in enumerate(s['styles'])))
    back += '<div class="nt" style="margin-top:auto;display:flex;flex-direction:column;gap:4px;text-wrap:pretty">%s</div></div></div>' % ''.join('<div>%s</div>' % f for f in foot if f)
    return front, back


if __name__ == '__main__':
    OUT = ARGS[1]; os.makedirs(OUT, exist_ok=True); ids = [int(x) for x in ARGS[2:]]; out = []
    started = {r[0] for r in rows('SELECT season_id FROM v_season_games WHERE started')}
    for s in S.values():
        if ids and s['id'] not in ids or s['id'] not in started: continue   # a season that is only set up has no card yet
        f, b = cards(s); champ = next((t['name'] for t in s['table'] if t['champ']), '')
        out.append(dict(id=s['id'], name=s['name'] + (', session %d' % s['session'] if s['sub'] else ''), champion=champ, colors=[t['color'] for t in s['table']], network=bool(s['link']), front=f, back=b))
    with open(os.path.join(OUT, 'cards.json'), 'w', encoding='utf-8') as fh:
        fh.write('{"seasons":[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in out) + '\n]}\n')
    with open(os.path.join(OUT, 'cards.css'), 'w', encoding='utf-8') as fh: fh.write(CSS)
    print(len(out), 'seasons')
