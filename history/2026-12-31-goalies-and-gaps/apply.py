"""The changes of version 0.33.1, approved by SD on December 31, 2026: issues O102, O105, O123, and O124 of league-email-findings.xlsx
(O115 needed no change). Usage: python3 apply.py stats.sdb changes.csv
It changes nothing unless every change fits, and it refuses a database that already has them."""
import csv, sqlite3, sys
from collections import defaultdict
c = sqlite3.connect(sys.argv[1], isolation_level=None)
q = lambda s, *a: c.execute(s, a).fetchall()
c.execute('PRAGMA foreign_keys = ON'); c.execute('BEGIN')
name = dict(q('SELECT name, id FROM player')); log = []

def put(o, table, key, col, old, new):
    r = q(f'SELECT "{col}" FROM "{table}" WHERE id = ?', key)
    if r != [(old,)]: sys.exit(f'{o}: {table} {key} {col} is {r}, not {old}; nothing changed')
    c.execute(f'UPDATE "{table}" SET "{col}" = ? WHERE id = ?', (new, key)); log.append((o, table, key, col, old, new))

CE, OR, GU, LA = (name[n] for n in ('Nathan Centofanti', 'John Ormonde', 'Simon Guggenheim', 'Spencer Langrock'))
# O105, match 346: Centofanti in Orange's net. A shot row without a number of shots records the side (team = the shooting side, White, at home)
if q('SELECT COUNT(*) FROM shot WHERE match = 346') != [(0,)]: sys.exit('O105: match 346 has shots; nothing changed')
i = c.execute('INSERT INTO shot (match, team, goalie, SH) VALUES (346, 1, ?, NULL)', (CE,)).lastrowid
log.append(('O105', 'shot', i, 'row', None, f'match 346; team 1; goalie {CE}; SH not known'))
put('O105', 'penalty', 614, 'goalie', CE, OR)                                   # match 302
for k in range(2214, 2219): put('O102', 'point', k, 'goalie', None, GU)         # match 414, goals on Blue
put('O102', 'point', 2219, 'goalie', None, LA)                                  # match 414, goal on Yellow
put('O105', 'penalty', 693, 'goalie', LA, GU)                                   # match 414, Blue's penalty
# O123, match 540: the halves that the recap gives
for k, p in ((2880, 1), (2881, 1), (2882, 2)): put('O123', 'point', k, 'period', None, p)
# O124: penalty.scored from the recorded times. 1 = a goal by either team while the penalty ran, 0 = none. Left empty: no time or period, a goal in
# the very second when the penalty starts or ends, a goal of that period without a time, or a penalty that runs into a later period with goals
sec = lambda t: None if t is None else int(t.split(':')[0]) * 60 + float(t.split(':')[1])
goals = defaultdict(list)
for m, p, t in q('SELECT match, period, time FROM point'): goals[m].append((p, sec(t)))
same = 0
for k, m, p, t, d, old in q('SELECT id, match, period, time, duration, scored FROM penalty WHERE time IS NOT NULL AND period IS NOT NULL AND duration IS NOT NULL ORDER BY id'):
    start = sec(t); end = start - d * 60; near = [x for g, x in goals[m] if g == p]
    if any(x is not None and end < x < start for x in near): new = 1
    elif any(x in (start, end) for x in near if x is not None) or None in near or any(g is None for g, _ in goals[m]): continue
    elif end < 0 and any(g > p for g, _ in goals[m]): continue
    else: new = 0
    if old is None: put('O124', 'penalty', k, 'scored', None, new)
    elif old == new: same += 1
    else: sys.exit(f'O124: penalty {k} says {old}, not {new}; nothing changed')
n = [sum(r[0] == 'O124' and r[5] == v for r in log) for v in (1, 0)]
if n != [103, 268]: sys.exit(f'O124: {n}, not 103 and 268; nothing changed')
if q('PRAGMA foreign_key_check') or q('SELECT COUNT(*) FROM v_point_strength_issue') != [(0,)]: sys.exit('a check failed; nothing changed')
c.execute('COMMIT')
with open(sys.argv[2], 'w', newline='', encoding='utf-8') as f: csv.writer(f).writerows([('issue', 'table', 'id', 'column', 'old', 'new'), *log])
print(len(log), 'changes; scored: 103 yes, 268 no;', same, 'recorded answers agree')
