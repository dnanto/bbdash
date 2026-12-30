# usage: python3 audit_findings.py stats.sdb audit-findings.csv   (read-only)
# Lists data that looks wrong but no check or trigger blocks (errors and things to review), then counts the gaps in
# record-keeping. Player 388 is UNKNOWN.
import sqlite3, sys, csv
c = sqlite3.connect('file:%s?mode=ro' % __import__('os').path.abspath(sys.argv[1]), uri=True)
c.executescript('''CREATE TEMP VIEW side AS SELECT id AS match, season, 1 AS idx, home AS team, away AS opp FROM match
  UNION ALL SELECT id, season, 2, away, home FROM match;''')
N=['Spring','Summer','Autumn','Winter']
lab={i:'%s %s, Session %s'%(N[x-21],y,ss) for i,y,x,ss in c.execute('select id,year,season,session from season')}
mi={m:(lab[s],w,g,d,h,a) for m,s,w,g,d,h,a in c.execute('select m.id,m.season,m.week,m.game,m.date,th.name,ta.name from match m join team th on th.id=m.home join team ta on ta.id=m.away')}
nm=dict(c.execute('select id,name from player'))
out=[]
def add(kind, check, table, rid, match, detail):
    s,w,g,d,h,a = mi.get(match, ('',)*6)
    out.append([kind, check, table, rid, s, w, g, d, h, a, detail])
for r in c.execute("select id, match, shooter, assist1, assist2, goalie from point where (assist1 != 388 and (assist1=shooter or assist1=goalie)) or (assist2 != 388 and (assist2=shooter or assist2=assist1 or assist2=goalie)) or (assist2 is not null and assist1 is null)"):
    add('error','assist repeats the shooter, other assist or goalie / assist2 without assist1 (UNKNOWN exempt)','point',r[0],r[1],'shooter %s, assist1 %s, assist2 %s, goalie %s'%tuple(nm.get(x) for x in r[2:]))
for r in c.execute("select id, match, goalie from point where EN=1 and goalie is not null"):
    add('error','empty-net goal has a goalie','point',r[0],r[1],'goalie %s'%nm.get(r[2]))
# (a time without a period is kept as recorded; SD: keep what is available)
for m, g, per, teams in c.execute("select match, goalie, period, group_concat(distinct team) from point where goalie is not null and goalie != 388 and period is not null group by 1,2,3 having count(distinct team)>1"):
    add('error','same goalie scored on by both teams in one period','point','',m,'%s, period %s'%(nm.get(g),per))
for m, g, sh, ga in c.execute("select s.match, s.goalie, sum(s.SH), (select count(*) from point p where p.match=s.match and p.goalie=s.goalie) from shot s where s.goalie is not null group by 1,2 having (select count(*) from point p where p.match=s.match and p.goalie=s.goalie) > sum(s.SH)"):
    add('error','goalie conceded more goals than shots recorded','shot','',m,'%s: %s goals, %s shots'%(nm.get(g),ga,sh))
# (with five teams there were three games a night, so one team played twice: that is no error)
for a,b,d in c.execute("select a.id, b.id, a.date from match a join match b on a.id<b.id and a.date=b.date and (select count(*) from match x where x.date=a.date and x.season=a.season)<3 and (a.home in (b.home,b.away) or a.away in (b.home,b.away))"):
    add('error','team plays twice on one date','match',a,a,'also match %s (week %s), %s'%(b, mi[b][1], d))
for a,b,da,db in c.execute("select a.id, b.id, a.date, b.date from match a join match b on a.season=b.season and a.week<b.week and a.date>b.date where a.date is not null and b.date is not null"):
    add('review','later week dated before an earlier week','match',a,a,'week %s on %s, but week %s on %s'%(mi[a][1],da,mi[b][1],db))
# penalty.scored = a goal (by either team) happened while the penalty ran; a goal exactly at the call or
# expiry second can be read either way, so the recorded value stands
ms = "CAST(ROUND((CAST(substr(%s,1,2) AS INTEGER)*60 + CAST(substr(%s,4) AS REAL))*1000) AS INTEGER)"
P = ms % ('p.time', 'p.time'); Q = ms % ('q.time', 'q.time')
inside = f"p.match=q.match and p.period=q.period and p.time is not null and {P} < {Q} and {P} > {Q} - q.duration*60000"
edge = f"p.match=q.match and p.period=q.period and p.time is not null and ({P} = {Q} or {P} = {Q} - q.duration*60000)"
for qid, m, sc, ins, edg in c.execute(f"""select q.id, q.match, q.scored, exists(select 1 from point p where {inside}),
        exists(select 1 from point p where {edge}) from penalty q where q.time is not null and q.scored is not null"""):
    if not ins and edg: continue
    if bool(sc) != bool(ins): add('error','penalty.scored disagrees with the goals','penalty',qid,m,'scored=%s, goal during it: %s'%(sc,'yes' if ins else 'no'))
# (scorers and penalised players on the other team's roster are substitutes; SD confirmed, not flagged)
for a, d in c.execute("select id, date from match where played = 0 and date < date('now', '-7 days')"):
    add('review','scheduled game over a week old without a result','match',a,a,'enter its result, set played = 1 if nothing was recorded, or move or delete it')
# (a side can use more than one goalie in a game, even in one period, so that is not flagged)
for name, se, teams in c.execute("select p.name, t.season, group_concat(t.name, ' | ') from roster r join team t on t.id=r.team join player p on p.id=r.player group by r.player, t.season having count(*)>1"):
    add('review','player on two teams in one season','roster','', None, '%s, %s: %s'%(name, lab[se], teams))
w=csv.writer(open(sys.argv[2],'w',newline='')); w.writerow(['kind','check','table','id','season','week','game','date','home','away','detail']); w.writerows(out)
import collections; print(collections.Counter((o[0],o[1]) for o in out))
# gaps
q=lambda s: c.execute(s).fetchone()[0]
print('gaps: goals no time', q("select count(*) from point where time is null"), 'no period', q("select count(*) from point where period is null"),
      'non-EN no goalie', q("select count(*) from point where EN=0 and goalie is null"),
      'penalties no time', q("select count(*) from penalty where time is null"), 'scored null', q("select count(*) from penalty where scored is null"),
      'matches no date', q("select count(*) from match where date is null"), 'matches without shots', q("select count(*) from match m where played = 1 and not exists (select 1 from shot s where s.match=m.id)"))
