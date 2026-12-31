"""The changes of version 0.33.0, approved by SD on December 31, 2026: issues O100, O101, O109, O113, and O125 of
league-email-findings.xlsx. Usage: python3 apply.py stats.sdb changes.csv   (reads the new view from ../../db/stats.sql)
It changes nothing unless every change fits, and it refuses a database that already has them."""
import csv, os, re, sqlite3, sys
here = os.path.dirname(os.path.abspath(__file__))
c = sqlite3.connect(sys.argv[1], isolation_level=None)
q = lambda s, *a: c.execute(s, a).fetchall()
c.execute('PRAGMA foreign_keys = ON'); c.execute('BEGIN')
if q('SELECT MAX(id) FROM match') != [(549,)]: sys.exit('this is not the database of version 0.32.3; nothing changed')
name = dict(q('SELECT name, id FROM player')); log = []

def put(o, table, key, col, old, new):
    r = q(f'SELECT "{col}" FROM "{table}" WHERE id = ?', key)
    if r != [(old,)]: sys.exit(f'{o}: {table} {key} {col} is {r}, not {old}; nothing changed')
    c.execute(f'UPDATE "{table}" SET "{col}" = ? WHERE id = ?', (new, key)); log.append((o, table, key, col, old, new))

def add(o, table, **v):
    i = c.execute(f'INSERT INTO "{table}" ({", ".join(chr(34)+k+chr(34) for k in v)}) VALUES ({", ".join("?" * len(v))})', list(v.values())).lastrowid
    log.append((o, table, i, 'row', None, '; '.join(f'{k} {x}' for k, x in v.items() if x is not None and k != 'recap'))); return i

# O125: a power-play goal ends only one minor. The view is the one in stats.sql; no strength on record may change
want = 'SELECT id, expected, checked, strength_ok FROM v_point_strength ORDER BY id'
before = q(want)
sql = re.search(r'CREATE VIEW "stats"\."v_point_strength" AS.*?;\n', open(os.path.join(here, '..', '..', 'db', 'stats.sql'), encoding='utf-8').read(), re.S).group(0)
c.execute('DROP VIEW v_point_strength'); c.execute(sql.replace('"stats".', '', 1).rstrip().rstrip(';'))
if q(want) != before: sys.exit('O125: the strength of a goal on record would change; nothing changed')
log.append(('O125', 'v_point_strength', '', 'view', 'a power-play goal ends every running minor of the other team', 'it ends only the one that would run out first'))

# O100: New Guy Adam was Adam Kleven, who was a substitute that season
A, K = name['New Guy Adam'], name['Adam Kleven']
put('O100', 'point', 1803, 'assist1', A, K); put('O100', 'roster', 2120, 'player', A, K)
c.execute('DELETE FROM player WHERE id = ?', (A,)); log.append(('O100', 'player', A, 'row', 'New Guy Adam', None))

# O101: match 62, Zinser in the net of The Moose Is Loose (home) and Seiffert in Gangreen's. Up to season 25, shot.team is the goalie's side
Z, S = name['Ken Zinser'], name['Paul Seiffert']
for i in (386, 391, 392): put('O101', 'point', i, 'goalie', S, Z)
for i in (387, 388, 389, 390): put('O101', 'point', i, 'goalie', None, S)
put('O101', 'shot', 116, 'team', 1, 2)

# O113: 2014 Winter, W, L, and overtime losses, playoffs included
for t, w, l, x in ((58, 4, 4, 1), (61, 3, 3, 2), (62, 2, 6, 0)): add('O113', 'legacy_record', team=t, W=w, L=l, T=x)

# O109: the two games after February 10, 2019, with a known score. Not known: who scored for Gubi or Not Gubi, the order of the goals of
# February 17, which goal Weber assisted, and the goalies of Gubi or Not Gubi and Maize Rage
p = lambda n, text=None: f'[{text or n}](player:{name[n]})'
recap = (f"Week 6 started off with Gubi or Not Gubi vs. The Fighting Mongooses. This game was honestly more abotu the goalies, as they played out of their minds with a lot of "
         f"great saves. {p('Bradford Neumann', 'Bradford')} tried his best to will Gubi or not Gubi to victory, but it wasn't meant to be as they fell 2-1 off of goals by "
         f"{p('Aaron Hopkins')} and {p('Theo Trigylidas', 'Theo Tryglidas')}.")
m = add('O109', 'match', season=28, home=123, away=126, rink=1, week=7, game=1, date='2019-02-17', time='21:15', played=1, recap=recap,
        referee1=name['Aaron Bill'], referee2=name['Tom Zohlen'])
for t, s, a, g in ((1, 'Aaron Hopkins', None, None), (1, 'Theo Trigylidas', 'Theo Weber', None), (2, 'UNKNOWN', None, 'Theo Weber')):
    add('O109', 'point', match=m, team=t, shooter=name[s], assist1=a and name[a], goalie=g and name[g], EV=1)
recap = (f"Week 8 had 1-800-382-5633 and Maize Rage fighting to make it to the knockout stage. In a competitive, back and forth game, Maize Rage struck first with a goal by "
         f"{p('Tim Stoutzenberger', 'Tim Stout')}. Trying to stay alive, 1-800-382-5633 stepped up the pressure and netted a goal of their own by {p('Dave Laux')}. After those two "
         f"goals, the game stalled out, ending in a 1-1 stalemate. This moved 1-800-382-5633 into the knockout rounds off of goal differential and officially knocked out the "
         f"top-seeded Maize Rage.")
m = add('O109', 'match', season=28, home=125, away=124, rink=1, week=8, game=1, date='2019-02-24', time='22:15', played=1, recap=recap,
        referee1=name['Theo Weber'], referee2=name['Aaron Hopkins'])
for t, s, g in ((1, 'Tim Stoutzenberger', 'Sean Greeney'), (2, 'Dave Laux', None)):
    add('O109', 'point', match=m, team=t, shooter=name[s], goalie=g and name[g], EV=1)

if q('PRAGMA foreign_key_check') or q('SELECT COUNT(*) FROM v_point_strength_issue') != [(0,)]: sys.exit('a check failed; nothing changed')
c.execute('COMMIT')
with open(sys.argv[2], 'w', newline='', encoding='utf-8') as f: csv.writer(f).writerows([('issue', 'table', 'id', 'column', 'old', 'new'), *log])
print(len(log), 'changes')
