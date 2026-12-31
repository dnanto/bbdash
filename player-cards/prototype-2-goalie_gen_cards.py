"""prototype-2-goalie cards: a goalie's own style and progress, no league ranks.
Usage: python3 prototype-2-goalie_gen_cards.py [--config cards.json] [--flower] [--no-typical] [--no-highs] stats.sdb OUTDIR "Goalie Name" ...
       python3 prototype-2-goalie_gen_cards.py stats.sdb --issues    (lists goalie games whose team can't be told)
The style chart, the styles and the badges are defined in cards.json (next to this script unless --config names
another file); the same file drives the Cards page of bbdash.html. The chart options are those of
prototype-2-runner_gen_cards.py. Works on Python 3.8+.

Which team a goalie played for in a game: point.team is always the scoring side (1 home, 2 away), so a goalie
who allowed a goal defended the other side. shot.team is the goalie's own side up to season id 25 (Winter 2018)
and the shooting side from season id 26 (Summer 2019) on. A game is unclear when these disagree or there is no
goal or shot for that goalie; unclear games count toward nothing in wins and ties."""
import sqlite3, math, html, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards_config
CONFIG = None
if len(sys.argv) > 2 and sys.argv[1] == '--config': CONFIG = sys.argv[2]; del sys.argv[1:3]
FLAGS = set(a for a in sys.argv[1:] if a in ('--flower', '--typical', '--no-typical', '--no-highs'))
sys.argv = [a for a in sys.argv if a not in FLAGS]
DB, OUT = sys.argv[1], sys.argv[2].rstrip('/') + '/'
ISSUES = sys.argv[2] == '--issues'
if not ISSUES: os.makedirs(OUT, exist_ok=True)
c = cards_config.open_db(DB); c.row_factory = sqlite3.Row
for v in ("v_goalie_total", "v_goalie_season", "v_goalie_game", "v_runner_season", "v_result"):
    c.execute("create temp table t_%s as select * from %s" % (v, v))
SHOT_TEAM_FLIPS_AFTER = 25  # last season id where shot.team is the goalie's own side

def goalie_sides():
    """{(match_id, goalie name): (side or None, reason)} for every goalie game."""
    name = dict(c.execute("select id, name from player"))
    pts, shs = {}, {}
    for m, g, t in c.execute("select match, goalie, team from point where goalie is not null"):
        pts.setdefault((m, name[g]), set()).add(3 - t)
    for m, g, t, se in c.execute("select s.match, s.goalie, s.team, m.season from shot s join match m on m.id = s.match where s.goalie is not null"):
        shs.setdefault((m, name[g]), set()).add(t if se <= SHOT_TEAM_FLIPS_AFTER else 3 - t)
    out = {}
    for k in c.execute("select match_id, goalie from t_v_goalie_game"):
        k = tuple(k); a = pts.get(k, set()); b = shs.get(k, set())
        if len(a) > 1 or len(b) > 1: out[k] = (None, 'entered on both sides within one table')
        elif a and b and a != b: out[k] = (None, 'goals and shots put the goalie on different sides')
        elif a or b: out[k] = (next(iter(a or b)), '')
        else: out[k] = (None, 'no goals or shots recorded for the goalie')
    return out

SEAS = {21: 'Spring', 22: 'Summer', 23: 'Autumn', 24: 'Winter'}
E = lambda s: html.escape(str(s).replace('\xa0', ' ').strip())
one = lambda q, *a: c.execute(q, a).fetchone()

# the style chart, styles and badges come from cards.json (see cards_config.py); wins there use the same rule
CFG = cards_config.load(CONFIG); K = CFG['goalie']
def traits(name):
    r = GRES.get(name)
    return r['traits'] if r else None
SIDES = goalie_sides()

HEAD = '''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>%s</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;700&display=swap">
<style>
body{margin:0;font-family:Inter,system-ui,sans-serif;background:transparent}
.k{font-size:11px;font-weight:700;letter-spacing:.12em;color:#A9B6D3}
.num{font-family:'Space Grotesk',Inter,sans-serif;font-variant-numeric:tabular-nums}
.tile{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.10);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;min-width:0}
.tile .k{font-size:10px}
.badge{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;color:#DCE3F2;background:rgba(165,180,252,.10);border:1px solid rgba(165,180,252,.40);border-radius:999px;padding:4px 10px}
.bar{height:6px;border-radius:999px;background:rgba(255,255,255,.10);overflow:hidden}
.bar i{display:block;height:100%%;background:#A5B4FC;border-radius:999px}
table{border-collapse:collapse;width:100%%;font-size:12px;table-layout:fixed}
th{text-align:left;font-size:10.5px;font-weight:700;letter-spacing:.12em;color:#A9B6D3;padding:0 4px 6px;border-bottom:1px solid rgba(255,255,255,.18)}
td{padding:6px 4px;border-bottom:1px solid rgba(255,255,255,.08);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.n{text-align:right;font-variant-numeric:tabular-nums}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%%;margin-right:6px;vertical-align:0;box-shadow:0 0 0 1px rgba(255,255,255,.45)}
__CHART_CSS__
</style>
</helmet>
'''
HEAD = HEAD.replace('__CHART_CSS__', cards_config.chart_css(flower='--flower' in FLAGS, highs='--no-highs' not in FLAGS, typical='--no-typical' not in FLAGS))
TAIL = '''</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":500,"height":700}}'>
class Component extends DCLogic {
renderVals() { return {}; }
}
</script>
</body>
</html>
'''
CHECK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#A5B4FC" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
LAD_SV = [10, 50, 100, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000]
LAD_GP = [5, 10, 25, 50, 75, 100, 150, 200, 250, 300]
nxt = lambda v, lad: next((x for x in lad if x > v), None)
prv = lambda v, lad: max([0] + [x for x in lad if x <= v])
pct = lambda sv, sh: ('%d%%' % round(100 * sv / sh)) if sh else 'N/A'

def card(name):
    t = traits(name)
    if not t: print("skip (no goalie games):", name); return
    tot = one("select * from t_v_goalie_total where goalie=?", name)
    gs = [dict(r) for r in c.execute("""select g.*, s.year, s.season, s.session, r.team, r.color, r.role from t_v_goalie_season g join season s on s.id=g.season_id
        left join t_v_runner_season r on r.season_id=g.season_id and r.name=g.goalie where g.goalie=?
        order by g.season_id desc, (r.team like 'FREE AGENT%' or r.team is null)""", (name,))]
    seen = set(); gs = [s for s in gs if not (s['season_id'] in seen or seen.add(s['season_id']))]  # one row per season, prefer a named team
    for s in gs:   # a FREE AGENT team means they never registered that season and subbed: shown as Substitute
        if (s['team'] or '').startswith('FREE AGENT'): s['team'] = s['color'] = None
    y0 = min(s['year'] for s in gs); cur = gs[0]
    r = GRES[name]; svg = cards_config.chart(K, r, '#A5B4FC'); first, last = name.split(' ', 1); stem = name.replace(' ', '')
    team = cur['team'] or 'Substitute'
    f = HEAD % ("%s: front" % E(name)) + '''<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">
<div style="height:5px;background:#A5B4FC"></div>
<div style="padding:20px 24px 24px;display:flex;flex-direction:column;gap:16px">
<div style="display:flex;justify-content:space-between;align-items:center;height:16px">
<span class="k" style="color:#A5B4FC">GOALIE</span>
<span class="k">BB DASH</span>
</div>
<div style="display:flex;gap:18px;height:160px">
<div data-picture-slot style="width:128px;height:160px;flex:none;border-radius:14px;background:#1E2F55;border:1px solid rgba(255,255,255,.14);display:flex;align-items:flex-end;justify-content:center;padding-bottom:10px;box-sizing:border-box;font-size:11px;color:#A9B6D3">Player photo</div>
<div style="display:flex;flex-direction:column;justify-content:flex-end;gap:8px;min-width:0">
%(chips)s
<h1%(prof)s style="margin:0;font-family:'Space Grotesk',Inter,sans-serif;font-size:36px;line-height:1;font-weight:700;letter-spacing:-.01em">%(first)s<br>%(last)s</h1>
<div%(curgo)s style="display:flex;align-items:center;gap:8px;font-size:13px;color:#DCE3F2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><i class="dot" style="background:%(color)s;margin-right:0;flex:none"></i>%(team)s &middot; %(cur)s</div>
<div style="font-size:13px;color:#A9B6D3">In net since %(y0)d</div>
</div>
</div>
<div%(prof)s style="display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid rgba(255,255,255,.14);border-bottom:1px solid rgba(255,255,255,.14);padding:10px 0;height:62px;box-sizing:border-box">
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">%(gp)d</div><div class="k">GAMES</div></div>
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">%(sv)d</div><div class="k">SAVES</div></div>
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">%(svp)s</div><div class="k">SAVE %%</div></div>
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">%(sho)d</div><div class="k">SHUTOUTS</div></div>
</div>
<div style="display:flex;flex-direction:column;gap:4px">
<div%(chartgo)s style="display:flex;justify-content:space-between;align-items:center;height:16px">
<span class="k" style="color:#DCE3F2">GOALTENDING STYLE</span>
<span style="font-size:11px;color:#A9B6D3">%(ring)s</span>
</div>
<svg viewBox="-28 -4 484 320" width="452" height="299" role="img" aria-label="%(aria)s" style="display:block;font-family:Inter,system-ui,sans-serif">
%(svg)s
</svg>
%(legend)s
</div>
</div>
</div>
''' % dict(prof=cards_config.go(cards_config.profile_link(name)), curgo=cards_config.go('#profile/seasons/%d' % cur['season_id']),
           chartgo=cards_config.go(cards_config.GLOSSARY + 'card-chart'), chips=cards_config.chips(r, K), ring=cards_config.ring_note(K, r), legend=cards_config.legend(K, r, '#A5B4FC', 'rgba(165,180,252,.24)'), first=E(first), last=E(last), color=E(cur['color'] or '#666'), team=E(team),
           cur="%s %d" % (SEAS[cur['season']], cur['year']), y0=y0, gp=tot['GP'], sv=tot['SV'] or 0, svp=pct(tot['SV'] or 0, tot['SH'] or 0),
           sho=tot['SHO'], svg=svg,
           aria="Goaltending style chart. %s" % cards_config.aria(K, r)) + TAIL

    bg = one("""select g.SV, g.GA, s.year, s.season, g.season_id from t_v_goalie_game g join season s on s.id=g.season_id
                where g.goalie=? and g.SV is not null order by g.SV desc, g.GA, g.season_id desc limit 1""", name)
    qual = [s for s in gs if s['SH'] and s['SGP'] >= 3] or [s for s in gs if s['SH']]
    bs = max(qual, key=lambda s: (s['SV'] / s['SH'], s['season_id'])) if qual else None
    w, ties = GRES[name]['row']['wins'], GRES[name]['row']['ties']
    earned = GRES[name]['badges']
    goals = []
    for v, lad, lab in ((tot['SV'] or 0, LAD_SV, 'saves'), (tot['GP'], LAD_GP, 'games in net')):
        n = nxt(v, lad)
        if n:
            p0 = prv(v, lad); frac = (v - p0) / (n - p0)
            goals.append('<div style="display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;font-size:12.5px"><span style="color:#DCE3F2">{:,} career {}</span><span style="color:#A9B6D3">{:,} to go</span></div><div class="bar"><i style="width:{}%"></i></div></div>'.format(n, lab, n - v, max(4, round(frac * 100))))
    rows = []
    for s in gs[:3]:
        tm = '<i class="dot" style="background:%s"></i>%s' % (E(s['color']), E(s['team'])) if s['team'] else '<span style="color:#A9B6D3">Substitute</span>'
        rows.append('<tr%s><td>%s %d%s</td><td>%s</td><td class="n">%d</td><td class="n">%s</td><td class="n">%d</td><td class="n">%s</td></tr>' % (
            cards_config.go('#profile/seasons/%d' % s['season_id']), SEAS[s['season']], s['year'], (' &middot; %d' % s['session']) if s['session'] and s['session'] > 1 else '', tm, s['GP'], s['SV'] if s['SV'] is not None else '&ndash;', s['GA'], pct(s['SV'] or 0, s['SH'] or 0)))
    tile3 = ('<span class="num" style="font-size:22px;font-weight:700">%d</span><span class="k">SHUTOUTS</span><span style="font-size:11px;color:#A9B6D3">career</span>' % tot['SHO']
             if tot['SHO'] else '<span class="num" style="font-size:15px;line-height:1.2;font-weight:700">First one ahead</span><span class="k">SHUTOUTS</span><span style="font-size:11px;color:#A9B6D3">every save counts</span>')
    tilew = ('<span class="num" style="font-size:22px;font-weight:700;color:#FB923C">%d %s</span><span class="k">WINS</span><span style="font-size:11px;color:#A9B6D3">%s</span>' % (
                w, 'win' if w == 1 else 'wins', ('plus %d %s' % (ties, 'tie' if ties == 1 else 'ties')) if ties else 'in net')
             if w else ('<span class="num" style="font-size:22px;font-weight:700;color:#FB923C">%d %s</span><span class="k">TIES</span><span style="font-size:11px;color:#A9B6D3">first win ahead</span>' % (ties, 'tie' if ties == 1 else 'ties')
             if ties else '<span class="num" style="font-size:15px;line-height:1.2;font-weight:700;color:#FB923C">First win ahead</span><span class="k">WINS</span><span style="font-size:11px;color:#A9B6D3">every save counts</span>'))
    b = HEAD % ("%s: back" % E(name)) + '''<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">
<div style="height:5px;background:#A5B4FC"></div>
<div style="height:695px;box-sizing:border-box;padding:20px 24px 22px;display:flex;flex-direction:column;gap:12px">
<div style="display:flex;justify-content:space-between;align-items:baseline">
<h1%(prof)s style="margin:0;font-family:'Space Grotesk',Inter,sans-serif;font-size:24px;font-weight:700">%(name)s</h1>
<span class="k" style="color:#A5B4FC">GOALIE</span>
</div>
<div style="display:flex;flex-direction:column;gap:8px">
<span class="k" style="color:#DCE3F2">PERSONAL BESTS</span>
<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px">
<div class="tile">%(tilew)s</div>
<div class="tile"%(bggo)s><span class="num" style="font-size:22px;font-weight:700">%(bgv)s</span><span class="k">MOST SAVES</span><span style="font-size:11px;color:#A9B6D3">%(bgs)s</span></div>
<div class="tile"%(bsgo)s><span class="num" style="font-size:22px;font-weight:700">%(bsv)s</span><span class="k">BEST SEASON</span><span style="font-size:11px;color:#A9B6D3">%(bss)s</span></div>
<div class="tile">%(tile3)s</div>
</div>
</div>
<div style="display:flex;flex-direction:column;gap:8px">
<span class="k" style="color:#DCE3F2">BADGES EARNED</span>
<div style="display:flex;flex-wrap:wrap;gap:6px">%(badges)s</div>
</div>
<div style="display:flex;flex-direction:column;gap:10px">
<span class="k" style="color:#DCE3F2">NEXT UP</span>
%(goals)s
</div>
<div style="display:flex;flex-direction:column;gap:8px">
<span class="k" style="color:#DCE3F2">RECENT SEASONS</span>
<table>
<colgroup><col style="width:104px"><col><col style="width:30px"><col style="width:36px"><col style="width:30px"><col style="width:44px"></colgroup>
<thead><tr><th>SEASON</th><th>TEAM</th><th class="n">GP</th><th class="n">SV</th><th class="n">GA</th><th class="n">SV%%</th></tr></thead>
<tbody>
%(rows)s
</tbody></table>
</div>
<div style="margin-top:auto;display:flex;flex-direction:column;gap:6px">
<div style="font-size:11.5px;line-height:1.45;color:#A9B6D3">%(styles)s</div>
<div style="font-size:10.5px;line-height:1.5;color:#A9B6D3">Save %% counts games with shots recorded; wins and ties, games with a known side.</div>
</div>
</div>
</div>
''' % dict(prof=cards_config.go(cards_config.profile_link(name)), bggo=cards_config.go('#profile/seasons/%d' % bg['season_id']) if bg else '',
           bsgo=cards_config.go('#profile/seasons/%d' % bs['season_id']) if bs else '', name=E(name), bgv=("%d saves" % bg['SV']) if bg else 'N/A', bgs=("%s %d" % (SEAS[bg['season']], bg['year'])) if bg else 'no shots recorded',
           bsv=pct(bs['SV'], bs['SH']) if bs else 'N/A', bss=("%s %d save %%" % (SEAS[bs['season']], bs['year'])) if bs else '',
           tile3=tile3, tilew=tilew, styles=cards_config.style_lines(r), badges=cards_config.badges_html(K, earned, CHECK), goals=''.join(goals), rows="\n".join(rows)) + TAIL
    open(OUT + 'P2G-%s-Front.dc.html' % stem, 'w').write(f); open(OUT + 'P2G-%s-Back.dc.html' % stem, 'w').write(b)
    print(name, [x for x, _ in r['styles']], earned)

GRES = {} if ISSUES else cards_config.compute(c, CFG, 'goalie')
if ISSUES:
    print('| Season | Week | Game | Goalie | Why the side is unclear |')
    print('|:--|--:|--:|:--|:--|')
    rows = []
    for (m, g), (sd, why) in SIDES.items():
        if sd is not None: continue
        r = one("select s.year, s.season, s.session, m.week, m.game, m.season sid from match m join season s on s.id = m.season where m.id = ?", m)
        rows.append((r['sid'], r['week'] or 0, r['game'] or 0, g, '%d %s %d' % (r['year'], SEAS[r['season']], r['session']), why))
    for sid, wk, gm, g, lab, why in sorted(rows):
        print('| %s | %s | %s | %s | %s |' % (lab, wk, gm, g, why))
else:
    for n in sys.argv[3:]: card(n)
