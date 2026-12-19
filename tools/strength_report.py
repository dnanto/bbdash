# usage: python3 strength_report.py stats.sdb out.csv   (read-only)
# Goals whose EV/PP/SH flag doesn't fit the penalties (view v_point_strength_issue), each with the penalties near it.
# The triggers keep the database at 0 issues; this is for a database loaded without them.
import sqlite3, csv, sys, os
db, out = sys.argv[1], sys.argv[2]
c = sqlite3.connect('file:%s?mode=ro' % os.path.abspath(db), uri=True)
N = ['Spring','Summer','Autumn','Winter']
lab = {i: '%s %s, Session %s' % (N[s-21], y, ss) for i, y, s, ss in c.execute('select id,year,season,session from season')}
sec = lambda t: int(t[:2])*60 + float(t[3:])
iss = c.execute('''select i.point, i.match, i.season, i.week, i.game, p.period, p.time, tg.color, p.EV, p.PP, p.SH, p.EN, i.expected, m.home, m.away, i.problem
 from v_point_strength_issue i join point p on p.id=i.point join match m on m.id=i.match
 join team tg on tg.id = case p.team when 1 then m.home else m.away end
 order by i.season, i.week, i.game, p.period is null, p.period, p.time is null, p.time desc''').fetchall()
W = 60
# goals the penalty check can't judge: keep the specific flag (PP or SH) if one is set, else EV
def sugg(EV, PP, SH):
    return 'PP' if PP and not SH else 'SH' if SH and not PP else 'EV'
rows = [['point','season','week','game','period','time','scored_by','EV','PP','SH','EN','expected','problem','near_miss','expected_if_shifted','no_penalty','','pen_by','duration','pen_period','pen_time','pen_ends','running','pct_into_penalty','shifted_time','shifted_ends']]
mmss = lambda x: '%02d:%02d' % (max(0, x)//60, round(max(0, x) % 60))
prev = None
for pid, m, s, wk, g, per, t, col, EV, PP, SH, EN, exp, home, away, prob in iss:
    if prev is not None and m != prev: rows.append([])
    prev = m
    rel = []; near = []
    gs = sec(t) if t else None
    qper = per if gs is not None else -1
    for q in c.execute('''select tm.color, q.duration, q.period, q.time, q.team from penalty q join team tm on tm.id = case q.team when 1 then ? else ? end
                          where q.match=? and q.period=? and q.time is not null order by q.time desc''', (home, away, m, qper)):
        ps = sec(q[3]); pe = ps - q[1]*60
        run = ps >= gs >= pe
        if run or (pe > gs and pe - gs <= W) or (ps < gs and gs - ps <= W):
            k = len(rel)
            if not run and pe > gs: near.append((pe - gs, k, -(pe - gs), '%d s after a %s penalty ended' % (round(pe - gs), q[0])))
            if not run and ps < gs: near.append((gs - ps, k, gs - ps, '%d s before a %s penalty was called' % (round(gs - ps), q[0])))
            rel.append([q[0], q[1], q[2], q[3][:5], mmss(pe), int(run), '%.0f%%' % ((ps-gs)/(q[1]*60)*100), '', '', q[4]])
    team = c.execute('select team from point where id=?', (pid,)).fetchone()[0]
    nm = ifs = ''
    if near and not any(q[5] for q in rel):
        d, k, shift, nm = min(near)
        q = rel[k]; ps = sec(q[3] + '.000') + shift
        q[7], q[8] = mmss(ps), mmss(ps - q[1]*60)
        nm += ' (shift %+d s)' % round(shift)
        own = sum(1 for r in rel if (r[5] or r is q) and r[9] == team); opp = sum(1 for r in rel if (r[5] or r is q) and r[9] != team)
        ifs = ('PP' if opp > own else 'SH' if own > opp else 'EV') + (' & EN' if EN else '')
    ngame = c.execute('select count(*) from penalty where match=?', (m,)).fetchone()[0]
    npen = 'none in game' if ngame == 0 else 'none nearby' if not rel else ''
    left = [pid, lab[s], wk, g, per if per is not None else '', (t or '')[:5], col, EV, PP, SH, EN, (exp or sugg(EV, PP, SH) + ' (suggested)') + (' & EN' if EN else ''), prob, nm, ifs, npen]
    if not rel: rows.append(left + [''] + ['']*9)
    for k, q in enumerate(rel):
        rows.append((left if k == 0 else ['']*len(left)) + [''] + q[:9])
csv.writer(open(out, 'w', newline='')).writerows(rows)
print(len(iss), 'issues')
