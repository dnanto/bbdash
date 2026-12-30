"""The data changes of version 0.31.4, approved by SD on December 30, 2026: issues O110, O127, O128, O255 to O260, O265, and O267 to O269
of league-email-findings.xlsx. dates.csv and captains.csv hold the long lists. Usage: python3 apply.py stats.sdb changes.csv
It changes nothing unless every change fits, and it refuses a database that already has them."""
import csv, os, sqlite3, sys
here = os.path.dirname(os.path.abspath(__file__))
read = lambda f: list(csv.DictReader(open(os.path.join(here, f), encoding='utf-8', newline='')))
c = sqlite3.connect(sys.argv[1], isolation_level=None)
q = lambda s, *a: c.execute(s, a).fetchall()
c.execute('PRAGMA foreign_keys = ON'); c.execute('BEGIN')
if q('SELECT MAX(id) FROM match') != [(548,)]: sys.exit('this is not the database of version 0.31.3; nothing changed')
name = dict(q('SELECT name, id FROM player')); log = []

def put(o, table, key, col, old, new, where='id'):
    r = q(f'SELECT "{col}" FROM "{table}" WHERE "{where}" = ?', key)
    if r != [(old,)]: sys.exit(f'{o}: {table} {key} {col} is {r}, not {old}; nothing changed')
    if old != new:
        c.execute(f'UPDATE "{table}" SET "{col}" = ? WHERE "{where}" = ?', (new, key)); log.append((o, table, key, col, old, new))

def add(o, table, **v):
    i = c.execute(f'INSERT INTO "{table}" ({", ".join(chr(34)+k+chr(34) for k in v)}) VALUES ({", ".join("?" * len(v))})', list(v.values())).lastrowid
    log.append((o, table, i, 'row', None, '; '.join(f'{k} {x}' for k, x in v.items() if x is not None and k != 'recap'))); return i

# O256: W, L, and overtime losses, playoffs included
for t, w, l, x in ((49, 5, 2, 1), (48, 5, 3, 0), (51, 4, 3, 2), (50, 3, 3, 2), (52, 2, 4, 2)): add('O256', 'legacy_record', team=t, W=w, L=l, T=x)
put('O257', 'point', 410, 'period', 3, 4)
c.execute('UPDATE point SET EV = 0, PP = 1 WHERE id = 327 AND match = 51 AND EV = 1'); assert q('SELECT changes()') == [(1,)]
log += [('O258', 'point', 327, 'EV', 1, 0), ('O258', 'point', 327, 'PP', 0, 1)]
put('O259', 'penalty', 156, 'foul', 7, 22)
put('O260', 'match', 107, 'game', 1, 99); put('O260', 'match', 108, 'game', 2, 1); put('O260', 'match', 107, 'game', 99, 2)
put('O267', 'point', 1469, 'shooter', name['Paul Seiffert'], name['Dan Pall'])

# O268: the goal moves behind the other two; goals count in id order
K = [r[1] for r in q('PRAGMA table_info(point)') if r[1] != 'id']
g = {i: q(f'SELECT {", ".join(K)} FROM point WHERE id = ? AND match = 165', i)[0] for i in (946, 947, 948)}
assert g[946][K.index('shooter')] == name['Spencer Langrock']
c.execute('DELETE FROM point WHERE id IN (946, 947, 948)')
put('O268', 'penalty', 448, 'period', 1, 2)
last = list(g[946]); last[K.index('period')] = 2
for i, row in ((946, g[947]), (947, g[948]), (948, last)): c.execute(f'INSERT INTO point (id, {", ".join(K)}) VALUES (?{", ?" * len(K)})', (i, *row))
log += [('O268', 'point', '946, 947, 948', 'order', 'Langrock, Byrd, LaViolet', 'Byrd, LaViolet, Langrock'), ('O268', 'point', 948, 'period (Langrock)', 1, 2)]

# O269: Langrock in Black's net, Guggenheim in Yellow's
L, G, P = name['Spencer Langrock'], name['Simon Guggenheim'], name['Phil Karash']
for i in (2518, 2519, 2520, 2521): put('O269', 'point', i, 'goalie', L, G)
for i in (1281, 1283): put('O269', 'shot', i, 'goalie', L, G)
for i in (1282, 1284): put('O269', 'shot', i, 'goalie', P, L)
for i in (758, 759): put('O269', 'penalty', i, 'goalie', P, G)   # the penalised team's own goalie, as in most rows

# O110: the Autumn 2018 championship. Which goals Negron assisted, and the order of the first four, are not known
recap = ("The championship game was a close contest between Game Overmann and Kylo Ren's High Pants. Shots were fairly close to even with Blue having "
         "21 shots on net to Black's 20 shots. That one extra shot was the difference as [Kasey Kirby](player:%d) scored in overtime to secure the win for "
         "Game Overmann. That goal completed the hat trick for him. [Dan Negron](player:%d) had 2 assists for Blue. On the other side, Kylo Ren got goals from "
         "[Bradford Neumann](player:%d) and [Nathan Hauke](player:%d).") % (name['Kasey Kirby'], name['Dan Negrón'], name['Bradford Neumann'], name['Nathan Hauke'])
m = add('O110', 'match', season=24, home=106, away=104, rink=1, week=8, game=1, date='2018-11-04', time='21:15', championship=1, played=1, recap=recap,
        referee1=name['Paul Fajman'], referee2=name['Brett Schneider'])
for t, s, a, p in ((1, 'Kasey Kirby', 'Dan Negrón', None), (2, 'Bradford Neumann', None, None), (1, 'Kasey Kirby', 'Dan Negrón', None), (2, 'Nathan Hauke', None, None), (1, 'Kasey Kirby', None, 3)):
    add('O110', 'point', match=m, team=t, shooter=name[s], assist1=name[a] if a else None, period=p, EV=1, PP=0, SH=0, EN=0)
add('O110', 'shot', match=m, team=1, SH=20); add('O110', 'shot', match=m, team=2, SH=21)   # up to season 25, shot.team is the side of the goalie

# O255: captains, O265: commissioners
Y = {'Spring': 21, 'Summer': 22, 'Autumn': 23, 'Winter': 24}
def sid(label): s, y = label.split(); return q('SELECT id FROM season WHERE year = ? AND season = ? AND session = 1', int(y), Y[s])[0][0]
for r in read('captains.csv'):
    x = q('SELECT r.id FROM roster r JOIN team t ON t.id = r.team WHERE t.season = ? AND t.name = ? AND r.player = ?', sid(r['season']), r['team'], name[r['captain']])
    if len(x) != 1: sys.exit(f'O255: {r}: {x}; nothing changed')
    put('O255', 'roster', x[0][0], 'captain', 0, 1)
COM = {'Ryan Schradin': (9, 13), 'Phil Karash': (11, 12, 16, 14), 'Sean Greeney': (15, 19, 17, 22, 21, 25), 'Paul Fajman': (23,), 'Brett Schneider': (26, 27, *range(29, 54))}
for p, seasons in COM.items():
    for s in seasons:
        x = q('SELECT r.id FROM roster r JOIN team t ON t.id = r.team WHERE t.season = ? AND r.player = ?', s, name[p])
        if len(x) != 1: sys.exit(f'O265: {p} {s}: {x}; nothing changed')
        put('O265', 'roster', x[0][0], 'commissioner', 0, 1)

# O127: dates and start times, O128: rinks
for r in read('dates.csv'):
    for col in ('date', 'time'):
        if r[col]: put('O127', 'match', int(r['match']), col, None, r[col])
ket = add('O128', 'rink', name='Kettler Capitals Iceplex', address='627 N Glebe Rd, Arlington, VA 22203')
wel = add('O128', 'rink', name='Herbert Wells Ice Rink', address='5211 Campus Dr, College Park, MD 20740')
RINK = {**{s: 3 for s in (12, 14, 15, 16, 17, 18, 19, 22, 39)}, 20: ket, 21: 1, 25: 1, 24: 1, 23: wel}
for i, s in q('SELECT id, season FROM match WHERE rink IS NULL'): put('O128', 'match', i, 'rink', None, RINK[s])

if q('PRAGMA foreign_key_check') or q('SELECT COUNT(*) FROM match WHERE rink IS NULL OR date IS NULL') != [(0,)]: sys.exit('a check failed; nothing changed')
c.execute('COMMIT')
with open(sys.argv[2], 'w', newline='', encoding='utf-8') as f: csv.writer(f).writerows([('issue', 'table', 'id', 'column', 'old', 'new'), *log])
print(len(log), 'changes')
