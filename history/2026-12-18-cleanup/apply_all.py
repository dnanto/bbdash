# apply_all.py ORIG_DB OUT_DB ISSUES_CSV OUTDIR
# Applies the agreed goal-strength cleanup to a copy of ORIG_DB.
import sqlite3, sys, csv, shutil, collections, os
orig, out, issues_csv, outdir = sys.argv[1:5]
SQL = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'strength.sql')).read()
KEEP = {1452, 1571}                      # SD trusts the recorded PP on these
TRIGGERS = ['point_strength_insert', 'point_strength_update', 'penalty_strength_insert', 'penalty_strength_update', 'penalty_strength_delete']
shutil.copy(orig, out)
c = sqlite3.connect(out, isolation_level=None); c.execute("attach ? as stats", (out,))
c.executescript(SQL)
for t in TRIGGERS: c.execute('DROP TRIGGER "%s"' % t)
sec = lambda t: int(t[:2]) * 60 + float(t[3:])
fmt = lambda s: '%02d:%06.3f' % (s // 60, s % 60)
c.execute('BEGIN')
# 1. shift near-miss penalties when the shifted strength matches the recorded flag
shifts = []
rows = [r for r in csv.reader(open(issues_csv)) if r]; h = rows[0]; I = h.index; cur = None
for r in rows[1:]:
    if r[0]: cur = r
    if not r[I('shifted_time')] or int(cur[0]) in KEEP: continue
    if int(cur[I('EV')]) + int(cur[I('PP')]) + int(cur[I('SH')]) != 1: continue
    rec = 'PP' if cur[I('PP')] == '1' else 'SH' if cur[I('SH')] == '1' else 'EV'
    if cur[I('expected_if_shifted')].replace(' & EN', '') != rec: continue
    pid = int(cur[0]); m = c.execute('select match from point where id=?', (pid,)).fetchone()[0]
    q = c.execute("select id, time from penalty where match=? and period=? and substr(time,1,5)=?", (m, int(r[I('pen_period')]), r[I('pen_time')])).fetchall()
    assert len(q) == 1, (pid, q)
    new = r[I('shifted_time')] + q[0][1][5:]
    c.execute('update penalty set time=? where id=?', (new, q[0][0]))
    shifts.append((q[0][0], pid, q[0][1], new, cur[I('near_miss')]))
# 2. goal flags, one goal per game per pass, in clock order
NOPEN = lambda m: c.execute('select count(*) from penalty where match=?', (m,)).fetchone()[0] == 0
kept = set(KEEP); flags = []
def label(EV, PP, SH):
    n = EV + PP + SH
    return 'none' if n == 0 else 'EV+' + ('PP' if PP else 'SH') if n > 1 else 'PP' if PP else 'SH' if SH else 'EV'
for rnd in range(1, 100):
    todo = []; seen = set()
    for pid, m, EV, PP, SH, combo, chk, exp in c.execute('''select s.id, s.match, s.EV, s.PP, s.SH, s.combo_ok, s.checked, s.expected
            from v_point_strength s where s.combo_ok = 0 or (s.checked = 1 and s.strength_ok = 0)
            order by s.match, s.period, s.time desc''').fetchall():
        if pid in kept or m in seen: continue
        if not combo:
            if EV + PP + SH > 1: new = 'PP' if PP else 'SH'; why = 'two flags: dropped EV, kept ' + new; kept.add(pid)
            else: new = exp if chk and exp in ('PP', 'SH', 'EV') else 'EV'; why = 'no flag: set ' + new
        elif NOPEN(m): kept.add(pid); continue
        else: new = exp.split(' or ')[0]; why = 'set to match the penalties'
        todo.append((pid, label(EV, PP, SH), new, why, rnd)); seen.add(m)
    if not todo: break
    for pid, old, new, why, r in todo:
        c.execute('update point set EV=?, PP=?, SH=? where id=?', (int(new == 'EV'), int(new == 'PP'), int(new == 'SH'), pid))
        flags.append((pid, old, new, why, r))
# 3. estimated penalties for goals whose recorded PP/SH flag is kept
UNK = c.execute("select id from player where name='UNKNOWN'").fetchone()[0]
MINOR = c.execute("select id from foul where call='MINOR'").fetchone()[0]
name = lambda i: c.execute('select name from player where id=?', (i,)).fetchone()[0]
added = []
for (pid,) in c.execute('select point from v_point_strength_issue order by point').fetchall():
    m, team, per, t, PP = c.execute('select match, team, period, time, PP from point where id=?', (pid,)).fetchone()
    pteam = 3 - team if PP else team; gt = sec(t)
    others = [sec(g[0]) for g in c.execute('select time from point where match=? and period=? and id!=? and time is not null', (m, per, pid))]
    ok = [gt + k for k in range(0, 121) if not any(gt + k - 120 <= o <= gt + k for o in others)]
    ps = min(ok, key=lambda x: abs(x - (gt + 60)))
    gl = c.execute('select goalie, period == ? from point where match=? and team!=? and goalie is not null', (per, m, pteam)).fetchall()
    gl = sorted(collections.Counter(gl).items(), key=lambda x: (-x[0][1], -x[1]))
    gid = gl[0][0][0] if gl else UNK
    cur = c.execute('insert into penalty (match, team, offender, server, goalie, foul, duration, period, time, scored) values (?,?,?,NULL,?,?,2,?,?,NULL)',
                    (m, pteam, UNK, gid, MINOR, per, fmt(ps)))
    added.append((cur.lastrowid, pid, m, pteam, per, fmt(ps), round(100 * (ps - gt) / 120), name(gid)))
assert c.execute('select count(*) from v_point_strength_issue').fetchone()[0] == 0
c.execute('COMMIT')
# 4. rebuild point with CHECK (EV + PP + SH == 1)
c.execute('detach stats')
for v in ('v_point_strength_issue_penalty', 'v_point_strength_issue', 'v_point_strength'): c.execute('DROP VIEW "%s"' % v)
psql = c.execute("select sql from sqlite_master where name='point'").fetchone()[0]
vsql = c.execute("select sql from sqlite_master where name='v_point'").fetchone()[0]
isql = [r[0] for r in c.execute("select sql from sqlite_master where type='index' and tbl_name='point' and sql is not null")]
newsql = psql.replace('CREATE TABLE "point"(', 'CREATE TABLE "point_new"(', 1)
newsql = newsql.replace('  "EN" INTEGER NOT NULL DEFAULT 0 CHECK (EN == 0 OR EN == 1),',
                        '  "EN" INTEGER NOT NULL DEFAULT 0 CHECK (EN == 0 OR EN == 1),\n  CONSTRAINT "ck_point_strength"\n    CHECK (EV + PP + SH == 1),', 1)
assert 'ck_point_strength' in newsql
n0 = c.execute('select count(*) from point').fetchone()[0]
c.execute("PRAGMA foreign_keys = OFF"); c.execute("PRAGMA legacy_alter_table = ON"); c.execute("BEGIN")
pass
c.execute(newsql)
c.execute('INSERT INTO point_new SELECT * FROM point')
c.execute('DROP TABLE point')
c.execute('ALTER TABLE point_new RENAME TO point')
for s in isql: c.execute(s)
pass
assert c.execute('select count(*) from point').fetchone()[0] == n0
assert c.execute('PRAGMA foreign_key_check').fetchall() == []
c.execute('COMMIT')
# 5. views and triggers
c.execute("attach ? as stats", (out,)); c.executescript(SQL); c.execute('detach stats')
print('integrity', c.execute('PRAGMA integrity_check').fetchone())
c.execute('VACUUM')
os.makedirs(outdir, exist_ok=True)
for fn, hd, data in (('shifted_penalties.csv', ['penalty', 'for_goal', 'old_time', 'new_time', 'near_miss'], shifts),
                     ('goal_flag_changes.csv', ['point', 'old', 'new', 'reason', 'pass'], flags),
                     ('added_penalties.csv', ['penalty', 'for_goal', 'match', 'team', 'period', 'time', 'goal_at_pct', 'goalie'], added)):
    w = csv.writer(open(os.path.join(outdir, fn), 'w', newline='')); w.writerow(hd); w.writerows(data)
print('shifts', len(shifts), 'flag changes', len(flags), 'passes', max(f[4] for f in flags), 'added', len(added))
print(collections.Counter(f[3].split(':')[0] + (':' + f[2] if ':' in f[3] else '') for f in flags))
