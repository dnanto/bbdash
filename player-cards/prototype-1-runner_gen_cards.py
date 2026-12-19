import sqlite3, math, html, json, sys
DB, OUT = sys.argv[1], sys.argv[2].rstrip('/') + '/'
import os; os.makedirs(OUT, exist_ok=True)  # usage: python3 prototype-1-runner_gen_cards.py stats.sdb OUTDIR "Player Name" ...
c=sqlite3.connect(DB); c.row_factory=sqlite3.Row
SEAS={21:'Spring',22:'Summer',23:'Autumn',24:'Winter'}
E=lambda s: html.escape(str(s).replace('\xa0',' ').strip())
one=lambda q,*a: c.execute(q,a).fetchone()
pool=[dict(r) for r in c.execute("""select r.name, r.G*1.0/r.GP g, r.A*1.0/r.GP a, r.P1*1.0/r.GPR p1, coalesce(w.GWP,0)*1.0/r.GP gw, k.CH*1.0/k.SZN ch, r.PIM*1.0/r.GP pim
 from v_runner_rate r join v_runner_career k using(name) left join v_runner_gw w using(name) where r.GP>=40 and r.GPR>0""")]
NPOOL=len(pool); NALL=one("select count(*) from v_runner_career")[0]
def pct(name):
    me=[r for r in pool if r['name']==name][0]; out=[]
    for k,inv in [('g',0),('a',0),('p1',0),('gw',0),('ch',0),('pim',1)]:
        vals=[r[k] for r in pool]; v=me[k]
        out.append(round(100*(sum(x>=v for x in vals) if inv else sum(x<=v for x in vals))/len(vals)))
    return out
def radar(p):
    ax=[("GOALS","per game"),("ASSISTS","per game"),("PRIMARY","pts per game"),("GAME-WINNING","pts per game"),("TITLES","per season"),("DISCIPLINE","fewer PIM")]
    cx,cy,R=222,166,108
    pt=lambda i,r:(cx+r*math.cos(math.radians(-90+60*i)), cy+r*math.sin(math.radians(-90+60*i)))
    o=[]
    for f in (.25,.5,.75,1):
        q=" ".join("%.1f,%.1f"%pt(i,R*f) for i in range(6))
        o.append(f'<polygon points="{q}" fill="none" stroke="#8FB4FF" stroke-width="1.5" stroke-dasharray="4 4"></polygon>' if f==.5 else f'<polygon points="{q}" fill="{"rgba(255,255,255,.03)" if f==1 else "none"}" stroke="rgba(255,255,255,.16)" stroke-width="1"></polygon>')
    for i in range(6):
        x,y=pt(i,R); o.append(f'<line x1="{cx}" y1="{cy}" x2="{x:.1f}" y2="{y:.1f}" stroke="rgba(255,255,255,.16)" stroke-width="1"></line>')
    q=" ".join("%.1f,%.1f"%pt(i,R*max(v,2)/100) for i,v in enumerate(p))
    o.append(f'<polygon points="{q}" fill="rgba(251,146,60,.30)" stroke="#FB923C" stroke-width="2.5" stroke-linejoin="round"></polygon>')
    for i,v in enumerate(p):
        x,y=pt(i,R*max(v,2)/100); o.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4.5" fill="#FB923C" stroke="#14213D" stroke-width="2"></circle>')
    for i,((n,s),v) in enumerate(zip(ax,p)):
        x,y=pt(i,R+18); a="middle" if i in (0,3) else ("start" if i in (1,2) else "end")
        y+={0:-22,3:12,1:-4,5:-4,2:4,4:4}[i]
        o.append(f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{a}" font-size="11" font-weight="700" letter-spacing="1" fill="#DCE3F2">{n} <tspan fill="#FB923C" font-weight="800">{v}</tspan></text>')
        o.append(f'<text x="{x:.1f}" y="{y+14:.1f}" text-anchor="{a}" font-size="10.5" fill="#A9B6D3">{s}</text>')
    return "\n".join(o)
HEAD='''<!doctype html>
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
.tile .k{font-size:10px}
.tile{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.10);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
table{border-collapse:collapse;width:100%%;font-size:12px;table-layout:fixed}
th{text-align:left;font-size:10.5px;font-weight:700;letter-spacing:.12em;color:#A9B6D3;padding:0 4px 6px;border-bottom:1px solid rgba(255,255,255,.18)}
td{padding:6px 4px;border-bottom:1px solid rgba(255,255,255,.08);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.n{text-align:right;font-variant-numeric:tabular-nums}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%%;margin-right:6px;vertical-align:0;box-shadow:0 0 0 1px rgba(255,255,255,.45)}
.tag{font-size:9px;font-weight:800;letter-spacing:.06em;padding:2px 5px;border-radius:999px;margin-left:5px;vertical-align:1px}
</style>
</helmet>
'''
TAIL='''</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":500,"height":700}}'>
class Component extends DCLogic {
renderVals() { return {}; }
}
</script>
</body>
</html>
'''
latest=one("select max(season_id) from v_runner_season")[0]
lr=one("select year,season from season where id=?",latest); THRU=f"{SEAS[lr['season']].upper()} {lr['year']}"
def rank(view,col,name):
    v=one(f"select {col} from {view} where name=?",name); v=v[0] if v else 0
    return 1+one(f"select count(*) from {view} where {col}>?",v)[0]
def card(name):
    rt=dict(one("select * from v_runner_rate where name=?",name)); k=dict(one("select * from v_runner_career where name=?",name))
    gw=one("select * from v_runner_gw where name=?",name); gw=dict(gw) if gw else dict(GWP=0,GWG=0,GWA=0)
    cw=one("select * from v_runner_cw where name=?",name); cw=dict(cw) if cw else dict(CWP=0,CWG=0,CWA=0)
    mo=one("select * from v_runner_moment where name=?",name); mo=dict(mo) if mo else dict(GAG=0,HAT=0,G2=0)
    seas=[dict(r) for r in c.execute("select * from v_runner_season where name=? order by season_id desc",(name,))]
    y0=min(s['year'] for s in seas); y1=max(s['year'] for s in seas)
    cur=next((s for s in seas if s['team']), seas[0])
    curlabel=f"{SEAS[cur['season']]} {cur['year']}"
    p=pct(name); first,last=name.split(' ',1)
    stem=name.replace(' ','')
    f=HEAD%f"{E(name)}: front"+f'''<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden;position:relative">
<div style="height:5px;background:#FB923C"></div>
<div style="padding:20px 24px 24px;display:flex;flex-direction:column;gap:16px">
<div style="display:flex;justify-content:space-between;align-items:center;height:16px">
<span class="k" style="color:#FB923C">RUNNER</span>
<span class="k">BB DASH &middot; THROUGH {THRU}</span>
</div>
<div style="display:flex;gap:18px;height:160px">
<div data-picture-slot style="width:128px;height:160px;flex:none;border-radius:14px;background:#1E2F55;border:1px solid rgba(255,255,255,.14);display:flex;align-items:flex-end;justify-content:center;padding-bottom:10px;box-sizing:border-box;font-size:11px;color:#A9B6D3">Player photo</div>
<div style="display:flex;flex-direction:column;justify-content:flex-end;gap:8px;min-width:0">
<h1 style="margin:0;font-family:'Space Grotesk',Inter,sans-serif;font-size:36px;line-height:1;font-weight:700;letter-spacing:-.01em">{E(first)}<br>{E(last)}</h1>
<div style="display:flex;align-items:center;gap:8px;font-size:13px;color:#DCE3F2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><i class="dot" style="background:{E(cur['color'] or '#666')};margin-right:0;flex:none"></i>{E(cur['team'] or 'Substitute')} &middot; {curlabel}</div>
<div style="font-size:13px;color:#A9B6D3">Active {y0}&ndash;{y1} &middot; {k['SZN']} seasons &middot; {rt['GP']} GP</div>
</div>
</div>
<div style="display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid rgba(255,255,255,.14);border-bottom:1px solid rgba(255,255,255,.14);padding:10px 0;height:62px;box-sizing:border-box">
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05;color:#FB923C">{k['P']}</div><div class="k">POINTS</div></div>
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">{k['G']}</div><div class="k">GOALS</div></div>
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">{k['A']}</div><div class="k">ASSISTS</div></div>
<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">{k['CH']}</div><div class="k">TITLES</div></div>
</div>
<div style="display:flex;flex-direction:column;gap:4px">
<div style="display:flex;justify-content:space-between;align-items:center;height:16px">
<span class="k" style="color:#DCE3F2">PERCENTILE PROFILE</span>
<span style="display:flex;align-items:center;gap:6px;font-size:11px;color:#A9B6D3"><svg width="18" height="4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" stroke="#8FB4FF" stroke-width="1.5" stroke-dasharray="4 3"></line></svg>league median</span>
</div>
<svg viewBox="-4 0 452 324" width="452" height="324" role="img" aria-label="Radar chart of percentiles against {NPOOL} runners with 40 or more games: goals per game {p[0]}, assists per game {p[1]}, primary points per game {p[2]}, game-winning points per game {p[3]}, titles per season {p[4]}, discipline {p[5]}" style="display:block;font-family:Inter,system-ui,sans-serif">
{radar(p)}
</svg>
</div>
</div>
</div>
'''+TAIL
    rows=[]
    for s in seas[:6]:
        tag=''
        if s['role']=='Champion': tag='<span class="tag" style="background:#FB923C;color:#14213D">CHAMP</span>'
        elif s['role']=='Runner-up': tag='<span class="tag" style="background:rgba(143,180,255,.18);color:#BBD2FF">2ND</span>'
        team=f'<i class="dot" style="background:{E(s["color"])}"></i>{E(s["team"])}' if s['team'] else '<span style="color:#A9B6D3">Substitute</span>'
        rows.append(f'<tr><td>{SEAS[s["season"]]} {s["year"]}{tag}</td><td>{team}</td><td class="n">{s["GP"]}</td><td class="n">{s["G"]}</td><td class="n">{s["A"]}</td><td class="n">{s["P"]}</td></tr>')
    rk=[('POINTS',rank('v_runner_career','P',name)),('GOALS',rank('v_runner_career','G',name)),('GWP',rank('v_runner_gw','GWP',name)),('TITLES',rank('v_runner_career','CH',name)),('SEASONS',rank('v_runner_career','SZN',name))]
    best=min(r for _,r in rk)
    rkhtml="\n".join(f'<div><div class="num" style="font-size:20px;font-weight:700{";color:#FB923C" if r==best else ""}">#{r}</div><div class="k">{l}</div></div>' for l,r in rk)
    b=HEAD%f"{E(name)}: back"+f'''<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">
<div style="height:5px;background:#FB923C"></div>
<div style="height:695px;box-sizing:border-box;padding:20px 24px 22px;display:flex;flex-direction:column;gap:16px">
<div style="display:flex;justify-content:space-between;align-items:baseline">
<h1 style="margin:0;font-family:'Space Grotesk',Inter,sans-serif;font-size:24px;font-weight:700">{E(name)}</h1>
<span class="k" style="color:#FB923C">RUNNER</span>
</div>
<div style="display:flex;flex-direction:column;gap:8px">
<span class="k" style="color:#DCE3F2">CLUTCH AND CHAMPIONSHIP</span>
<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">
<div class="tile"><span class="num" style="font-size:24px;font-weight:700;color:#FB923C">{gw['GWP']}</span><span class="k">GWP</span><span style="font-size:11px;color:#A9B6D3">{gw['GWG']} G &middot; {gw['GWA']} A</span></div>
<div class="tile"><span class="num" style="font-size:24px;font-weight:700">{cw['CWP']}</span><span class="k">CWP</span><span style="font-size:11px;color:#A9B6D3">{cw['CWG']} G &middot; {cw['CWA']} A</span></div>
<div class="tile"><span class="num" style="font-size:24px;font-weight:700">{mo['GAG']}</span><span class="k">GO-AHEAD</span><span style="font-size:11px;color:#A9B6D3">goals</span></div>
<div class="tile"><span class="num" style="font-size:24px;font-weight:700">{mo['HAT']}</span><span class="k">HAT TRICKS</span><span style="font-size:11px;color:#A9B6D3">{mo['G2']} two-goal</span></div>
</div>
</div>
<div style="display:flex;flex-direction:column;gap:8px">
<span class="k" style="color:#DCE3F2">ALL-TIME RANK <span style="font-weight:500;letter-spacing:0;color:#A9B6D3">of {NALL} runners</span></span>
<div style="display:grid;grid-template-columns:repeat(5,1fr);border-top:1px solid rgba(255,255,255,.14);border-bottom:1px solid rgba(255,255,255,.14);padding:8px 0">
{rkhtml}
</div>
</div>
<div style="display:flex;flex-direction:column;gap:8px">
<span class="k" style="color:#DCE3F2">RECENT SEASONS</span>
<table>
<colgroup><col style="width:146px"><col><col style="width:30px"><col style="width:30px"><col style="width:30px"><col style="width:30px"></colgroup>
<thead><tr><th>SEASON</th><th>TEAM</th><th class="n">GP</th><th class="n">G</th><th class="n">A</th><th class="n">P</th></tr></thead>
<tbody>
{chr(10).join(rows)}
</tbody></table>
</div>
<div style="margin-top:auto;font-size:10.5px;line-height:1.5;color:#A9B6D3">Percentiles on the front compare {NPOOL} runners with 40 or more games. Primary points use games with game-by-game records. Discipline is the share of those runners with at least as many penalty minutes per game. GWP includes legacy game-winning goals; CWP counts only championship games on record. Career totals include legacy seasons. Tied ranks share a number.</div>
</div>
</div>
'''+TAIL
    open(OUT+f'Card-{stem}-Front.dc.html','w').write(f); open(OUT+f'Card-{stem}-Back.dc.html','w').write(b)
    print(name, p, rk, len(seas), cur['team'], curlabel)
for n in sys.argv[3:]: card(n)
