"""prototype-2-runner player cards: a player's own style and progress, no league ranks.
Usage: python3 prototype-2-runner_gen_cards.py [--config cards.json] [--flower] [--no-typical] [--no-highs] DB OUTDIR "Player Name" ...
The style chart, the styles and the badges are defined in cards.json (next to this script unless --config names
another file); the same file drives the Cards page of bbdash.html. Each card holds the chart both as a radar and as a
flower, with three series (career, season highs, the typical player of their first style); the card's CSS shows the
radar with all three. --flower shows the flower, --no-typical leaves out the typical player, and --no-highs leaves
out the season highs. Works on Python 3.8+."""
import sqlite3, math, html, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards_config
CONFIG = None
if len(sys.argv) > 2 and sys.argv[1] == '--config': CONFIG = sys.argv[2]; del sys.argv[1:3]
FLAGS = set(a for a in sys.argv[1:] if a in ('--flower', '--typical', '--no-typical', '--no-highs'))
sys.argv = [a for a in sys.argv if a not in FLAGS]
DB, OUT = sys.argv[1], sys.argv[2].rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
c = cards_config.open_db(DB); c.row_factory = sqlite3.Row
# materialise the slow views once
for v in ("v_runner_rate", "v_runner_career", "v_runner_gw", "v_runner_season", "v_standing", "v_penalty", "v_runner_game", "v_runner_moment"):
    c.execute(f"create temp table t_{v} as select * from {v}")
c.execute("create index temp.ix_s on t_v_runner_season(name)"); c.execute("create index temp.ix_st on t_v_standing(season_id, name)")
c.execute("create index temp.ix_p on t_v_penalty(offender)"); c.execute("create index temp.ix_g on t_v_runner_game(name)")
SEAS = {21: 'Spring', 22: 'Summer', 23: 'Autumn', 24: 'Winter'}
E = lambda s: html.escape(str(s).replace('\xa0', ' ').strip())
one = lambda q, *a: c.execute(q, a).fetchone()

# the style chart, styles and badges come from cards.json (see cards_config.py)
CFG = cards_config.load(CONFIG); K = CFG['runner']; RES = cards_config.compute(c, CFG, 'runner')
def traits(name):
    r = RES.get(name)
    return r['traits'] if r else None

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
.badge{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;color:#DCE3F2;background:rgba(94,234,212,.10);border:1px solid rgba(94,234,212,.35);border-radius:999px;padding:4px 10px}
.bar{height:6px;border-radius:999px;background:rgba(255,255,255,.10);overflow:hidden}
.bar i{display:block;height:100%%;background:#5EEAD4;border-radius:999px}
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
CHECK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#5EEAD4" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
LAD_P = [1, 5, 10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500]
LAD_GP = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500]
nxt = lambda v, lad: next((x for x in lad if x > v), None)
prv = lambda v, lad: max([0] + [x for x in lad if x <= v])

# assist partners: for each runner, the scorers of the goals they assisted and the assisters on their goals, as
# [first assists, second assists] (a goal counts once for each assist on it; games with full records)
SETS_UP, SET_BY = {}, {}
for s_, a1_, a2_ in c.execute("select shooter, assist1, assist2 from v_point"):
    for j_, a_ in enumerate((a1_, a2_)):
        if a_ and s_ and a_ != s_:
            SETS_UP.setdefault(a_, {}).setdefault(s_, [0, 0])[j_] += 1
            SET_BY.setdefault(s_, {}).setdefault(a_, [0, 0])[j_] += 1
top2 = lambda d: sorted(d.items(), key=lambda x: (-sum(x[1]), x[0]))[:2]
G = cards_config.go; GL = cards_config.GLOSSARY

def season_bars(seas, rt):
    """In place of the chart for players without a recorded game: per-game rates, then goals and assists by season, oldest first."""
    tile = lambda v, k: '<div class="tile"><span class="num" style="font-size:22px;font-weight:700">%.2f</span><span class="k">%s A GAME</span></div>' % (v or 0, k)
    ss = sorted(seas, key=lambda s: s['season_id']); wide = len(ss) <= 6; mx = max([1] + [s['P'] for s in ss]); o = []
    for s in ss:
        team = E(s['team'] or 'Substitute')
        label = '<i class="dot" style="background:%s;flex:none;margin-right:8px"></i><span style="min-width:0"><span style="display:block">%s %d</span>%s</span>' % (E(s['color'] or '#666'), SEAS[s['season']], s['year'],
            '<span style="display:block;font-size:11px;color:#A9B6D3;overflow:hidden;text-overflow:ellipsis">%s</span>' % team if wide else '')
        bars = ''.join('<i style="width:%.1f%%;background:%s;border-radius:3px"></i>' % (v / mx * 100, col) for v, col in ((s['G'], '#5EEAD4'), (s['A'], 'rgba(94,234,212,.38)')) if v)
        o.append('<div%s title="%s" style="display:grid;grid-template-columns:170px 1fr 62px;gap:12px;align-items:center;height:%dpx;font-size:12.5px;line-height:1.3;white-space:nowrap"><span style="display:flex;align-items:center;min-width:0">%s</span><span style="display:flex;gap:2px;height:12px">%s</span><span style="text-align:right;color:#C3CDE4">%d G, %d A</span></div>'
                 % (G('#profile/seasons/%d' % s['season_id']), team, 34 if wide else 19, label, bars, s['G'], s['A']))
    return ('<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:6px 0 8px">%s</div>\n%s\n<div style="font-size:11px;line-height:1.45;color:#A9B6D3;margin-top:8px">These seasons have totals only, not game-by-game records, so there is no style chart. '
            'Without a record of the team\'s games, a season counts as 8.</div>') % (tile(rt['P/GP'], 'POINTS') + tile(rt['G/GP'], 'GOALS') + tile(rt['A/GP'], 'ASSISTS'), '\n'.join(o))


def card(name):
    t = traits(name)
    if not t: print("skip", name); return
    rt = one("select * from t_v_runner_rate where name=?", name); k = one("select * from t_v_runner_career where name=?", name)
    seas = [dict(r) for r in c.execute("select * from t_v_runner_season where name=? order by season_id desc", (name,))]
    for s in seas:   # a FREE AGENT team means they never registered that season and subbed: shown as Substitute
        if (s['team'] or '').startswith('FREE AGENT'): s['team'] = s['color'] = None
    y0 = min(s['year'] for s in seas); cur = next((s for s in seas if s['team']), seas[0])
    r = RES[name]; old = not rt['GPR']; svg = '' if old else cards_config.chart(K, r, '#5EEAD4'); first, last = name.split(' ', 1); stem = name.replace(' ', '')
    if old: picture = '''<div%s style="display:flex;justify-content:space-between;align-items:center;height:16px">
<span class="k" style="color:#DCE3F2">SEASON BY SEASON</span>
<span style="font-size:11px;color:#A9B6D3">goals, then assists</span>
</div>
%s''' % (G(cards_config.profile_link(name)), season_bars(seas, rt))
    else: picture = f'''<div{G(GL + 'card-chart')} style="display:flex;justify-content:space-between;align-items:center;height:16px">
<span class="k" style="color:#DCE3F2">PLAYING STYLE</span>
<span style="font-size:11px;color:#A9B6D3">{cards_config.ring_note(K, r)}</span>
</div>
<svg viewBox="-28 -4 484 320" width="452" height="299" role="img" aria-label="Playing style chart. {cards_config.aria(K, r)}" style="display:block;font-family:Inter,system-ui,sans-serif">
{svg}
</svg>
{cards_config.legend(K, r, '#5EEAD4', 'rgba(94,234,212,.24)')}'''
    f = HEAD % f"{E(name)}: front" + f'''<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">
<div style="height:5px;background:#5EEAD4"></div>
<div style="padding:20px 24px 24px;display:flex;flex-direction:column;gap:16px">
<div style="display:flex;justify-content:space-between;align-items:center;height:16px">
<span class="k" style="color:#5EEAD4">RUNNER</span>
<span class="k">BB DASH</span>
</div>
<div style="display:flex;gap:18px;height:160px">
<div data-picture-slot style="width:128px;height:160px;flex:none;border-radius:14px;background:#1E2F55;border:1px solid rgba(255,255,255,.14);display:flex;align-items:flex-end;justify-content:center;padding-bottom:10px;box-sizing:border-box;font-size:11px;color:#A9B6D3">Player photo</div>
<div style="display:flex;flex-direction:column;justify-content:flex-end;gap:8px;min-width:0">
{cards_config.chips(r, K)}
<h1{G(cards_config.profile_link(name))} style="margin:0;font-family:'Space Grotesk',Inter,sans-serif;font-size:{36 if len(last) <= 16 else 30}px;line-height:1;font-weight:700;letter-spacing:-.01em">{E(first)}<br>{E(last)}</h1>
<div{G('#profile/seasons/%d' % cur['season_id'])} style="display:flex;align-items:center;gap:8px;font-size:13px;color:#DCE3F2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><i class="dot" style="background:{E(cur['color'] or '#666')};margin-right:0;flex:none"></i>{E(cur['team'] or 'Substitute')} &middot; {SEAS[cur['season']]} {cur['year']}</div>
<div style="font-size:13px;color:#A9B6D3">Playing since {y0}</div>
</div>
</div>
<div{G(cards_config.profile_link(name))} style="display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid rgba(255,255,255,.14);border-bottom:1px solid rgba(255,255,255,.14);padding:10px 0;height:62px;box-sizing:border-box">
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">{rt['GP']}</div><div class="k">GAMES</div></div>
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">{k['SZN']}</div><div class="k">SEASONS</div></div>
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">{k['G']}</div><div class="k">GOALS</div></div>
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">{k['A']}</div><div class="k">ASSISTS</div></div>
</div>
<div style="display:flex;flex-direction:column;gap:4px">
{picture}
</div>
</div>
</div>
''' + TAIL
    # back: personal bests, badges, next milestones, recent seasons
    bg = one("""select g.P, g.G, g.A1+g.A2 A, s.year, s.season, g.season_id from t_v_runner_game g join season s on s.id=g.season_id
                where g.name=? order by g.P desc, g.G desc, g.season_id desc limit 1""", name)
    bs = max(seas, key=lambda s: (s['P'], s['season_id']))
    earned = RES[name]['badges']
    goals = []
    for v, lad, lab in ((k['P'], LAD_P, 'points'), (rt['GP'], LAD_GP, 'games')):
        n = nxt(v, lad)
        if n:
            p0 = prv(v, lad); frac = (v - p0) / (n - p0)
            label = 'First career point' if n == 1 and lab == 'points' else '%d career %s' % (n, lab)
            goals.append(f'<div style="display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;font-size:12.5px"><span style="color:#DCE3F2">{label}</span><span style="color:#A9B6D3">{n - v} to go</span></div><div class="bar"><i style="width:{max(4, round(frac*100))}%"></i></div></div>')
    rows = []
    pu, pb = top2(SETS_UP.get(name, {})), top2(SET_BY.get(name, {}))
    for s in seas[:3]:
        team = f'<i class="dot" style="background:{E(s["color"])}"></i>{E(s["team"])}' if s['team'] else '<span style="color:#A9B6D3">Substitute</span>'
        rows.append(f'<tr{G("#profile/seasons/%d" % s["season_id"])}><td>{SEAS[s["season"]]} {s["year"]}</td><td>{team}</td><td class="n">{s["GP"]}</td><td class="n">{s["G"]}</td><td class="n">{s["A"]}</td><td class="n">{s["P"]}</td></tr>')
    prow = []
    for i in range(max(len(pu), len(pb))):
        cell = []
        for lst, tip in ((pu, '%s scored %d %s they assisted (%d as first assist, %d as second)'), (pb, '%s assisted %d of their %s (%d first assists, %d second)')):
            if i < len(lst):
                who, (x1, x2) = lst[i]; n_ = x1 + x2
                cell.append(f'<td title="{E(tip % (who, n_, "goal" if n_ == 1 and "scored" in tip else "goals", x1, x2))}"{G(cards_config.profile_link(who))} style="padding:4px">{E(who)}</td><td class="n" style="padding:4px;color:#A9B6D3">{x1}</td><td class="n" style="padding:4px;color:#A9B6D3">{x2}</td><td class="n" style="padding:4px">{n_}</td>')
            else:
                cell.append('<td style="padding:4px;color:#A9B6D3">&ndash;</td><td style="padding:4px"></td><td style="padding:4px"></td><td style="padding:4px"></td>')
        prow.append('<tr>' + cell[0] + '<td style="padding:4px;border:0"></td>' + cell[1] + '</tr>')
    partners = (f'''<div style="display:flex;flex-direction:column;gap:6px">
<table>
<colgroup><col><col style="width:26px"><col style="width:26px"><col style="width:26px"><col style="width:16px"><col><col style="width:26px"><col style="width:26px"><col style="width:26px"></colgroup>
<thead><tr><th style="color:#DCE3F2;letter-spacing:.1em">MOST ASSISTS TO</th><th class="n">A1</th><th class="n">A2</th><th class="n">A</th><th style="border:0"></th><th style="color:#DCE3F2;letter-spacing:.1em">MOST ASSISTED BY</th><th class="n">A1</th><th class="n">A2</th><th class="n">A</th></tr></thead>
<tbody>
{chr(10).join(prow)}
</tbody></table>
</div>
''' if prow else '')
    bgtxt = f"{bg['P']} pts" if bg and bg['P'] else "First point ahead"
    bgsub = f"{SEAS[bg['season']]} {bg['year']}" if bg and bg['P'] else "every game counts"
    bstxt = f"{bs['P']} pts" if bs['P'] else f"{bs['GP']} GP"
    tile1 = f'''<div class="tile"{G('#profile/seasons/%d' % bg['season_id']) if bg and bg['P'] else ''}><span class="num" style="font-size:{22 if bg and bg['P'] else 15}px;line-height:1.2;font-weight:700;color:#FB923C">{bgtxt}</span><span class="k">BEST GAME</span><span style="font-size:11px;color:#A9B6D3">{bgsub}</span></div>'''
    tile4 = (f'<span class="num" style="font-size:22px;font-weight:700">{k["CH"]}</span><span class="k">TITLES</span><span style="font-size:11px;color:#A9B6D3">with their team</span>'
             if k['CH'] else f'<span class="num" style="font-size:22px;font-weight:700">{round((t["pts"] or 0)*100)}%</span><span class="k">CONSISTENCY</span><span style="font-size:11px;color:#A9B6D3">games with a point</span>')
    if old:   # no recorded games: the season with the most goals, and the most assists for a player without a title
        gs, as_ = (max(seas, key=lambda s: (s[x], s['season_id'])) for x in 'GA')
        sub = '<span style="font-size:11px;color:#A9B6D3">%s</span>'
        tile1 = ('<div class="tile"%s><span class="num" style="font-size:%dpx;line-height:1.2;font-weight:700;color:#FB923C">%s</span><span class="k">MOST GOALS</span>%s</div>'
                 % (G('#profile/seasons/%d' % gs['season_id']) if gs['G'] else '', 22 if gs['G'] else 15, gs['G'] or 'No goals yet', sub % ('%s %d' % (SEAS[gs['season']], gs['year']) if gs['G'] else 'in one season')))
        if not k['CH']: tile4 = '<span class="num" style="font-size:22px;font-weight:700">%d</span><span class="k">MOST ASSISTS</span>%s' % (as_['A'], sub % ('%s %d' % (SEAS[as_['season']], as_['year']) if as_['A'] else 'in one season'))
    b = HEAD % f"{E(name)}: back" + f'''<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">
<div style="height:5px;background:#5EEAD4"></div>
<div style="height:695px;box-sizing:border-box;padding:20px 24px 22px;display:flex;flex-direction:column;gap:{14 if len(earned) > 8 else 16}px">
<div style="display:flex;justify-content:space-between;align-items:baseline">
<h1{G(cards_config.profile_link(name))} style="margin:0;font-family:'Space Grotesk',Inter,sans-serif;font-size:24px;font-weight:700">{E(name)}</h1>
<span class="k" style="color:#5EEAD4">RUNNER</span>
</div>
<div style="display:flex;flex-direction:column;gap:8px">
<span class="k" style="color:#DCE3F2">PERSONAL BESTS</span>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
{tile1}
<div class="tile"{G('#profile/seasons/%d' % bs['season_id'])}><span class="num" style="font-size:22px;font-weight:700">{bstxt}</span><span class="k">BEST SEASON</span><span style="font-size:11px;color:#A9B6D3">{SEAS[bs['season']]} {bs['year']}</span></div>
<div class="tile">{tile4}</div>
</div>
</div>
<div style="display:flex;flex-direction:column;gap:8px">
<span class="k" style="color:#DCE3F2">BADGES EARNED</span>
<div style="display:flex;flex-wrap:wrap;gap:6px">{cards_config.badges_html(K, earned, CHECK)}</div>
</div>
<div style="display:flex;flex-direction:column;gap:10px">
<span class="k" style="color:#DCE3F2">NEXT UP</span>
{''.join(goals)}
</div>
<div style="display:flex;flex-direction:column;gap:8px">
<span class="k" style="color:#DCE3F2">RECENT SEASONS</span>
<table>
<colgroup><col style="width:110px"><col><col style="width:30px"><col style="width:30px"><col style="width:30px"><col style="width:30px"></colgroup>
<thead><tr><th>SEASON</th><th>TEAM</th><th class="n">GP</th><th class="n">G</th><th class="n">A</th><th class="n">P</th></tr></thead>
<tbody>
{chr(10).join(rows)}
</tbody></table>
</div>
{partners}<div style="margin-top:auto;display:flex;flex-direction:column;gap:6px">
<div style="font-size:11.5px;line-height:1.45;color:#A9B6D3">{cards_config.style_lines(r)}</div>
</div>
</div>
</div>
''' + TAIL
    open(OUT + f'P2-{stem}-Front.dc.html', 'w').write(f); open(OUT + f'P2-{stem}-Back.dc.html', 'w').write(b)
    print(name, [x for x, _ in r['styles']], earned)

for n in sys.argv[3:]: card(n)
