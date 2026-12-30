"""The data changes of version 0.32.2, approved by SD on December 30, 2026: issues O261, O262, O270, O271, and O274 of
league-email-findings.xlsx. Usage: python3 apply.py stats.sdb changes.csv
It changes nothing unless every change fits, and it refuses a database that already has them."""
import csv, sqlite3, sys
c = sqlite3.connect(sys.argv[1], isolation_level=None)
q = lambda s, *a: c.execute(s, a).fetchall()
c.execute('PRAGMA foreign_keys = ON'); c.execute('BEGIN')
name = dict(q('SELECT name, id FROM player')); log = []
def put(o, table, key, col, old, new):
    r = q(f'SELECT "{col}" FROM "{table}" WHERE id = ?', key)
    if r != [(old,)]: sys.exit(f'{o}: {table} {key} {col} is {r}, not {old}; nothing changed')
    c.execute(f'UPDATE "{table}" SET "{col}" = ? WHERE id = ?', (new, key)); log.append((o, table, key, col, old, new))
# O261, O262: the two games of a week trade numbers (by way of 99, because a number is unique in its week); O262's start times follow
for o, a, b in (('O261', 43, 44), ('O262', 95, 96)):
    put(o, 'match', a, 'game', 1, 99); put(o, 'match', b, 'game', 2, 1); put(o, 'match', a, 'game', 99, 2)
put('O262', 'match', 95, 'time', '20:25', '21:25'); put('O262', 'match', 96, 'time', '21:25', '20:25')
# O270: the two teams' shots
for i, old, new in ((377, 5, 1), (378, 7, 2), (379, 1, 5), (380, 2, 7)): put('O270', 'shot', i, 'SH', old, new)
# O271: Bair was in net for Mullady's goal
W, L = name['Theo Weber'], name['Logan Bair']
put('O271', 'point', 803, 'goalie', W, L); put('O271', 'shot', 253, 'SH', 15, 14)
i = c.execute('INSERT INTO shot (match, team, goalie, SH, period) VALUES (131, 1, ?, 1, NULL)', (L,)).lastrowid
log.append(('O271', 'shot', i, 'row', None, f'match 131; team 1; goalie {L}; SH 1'))
# O274: overtime without goalies
for i, g in ((268, 'Paul Fajman'), (2137, 'Catherine Szkop'), (2394, 'Simon Guggenheim')):
    c.execute('UPDATE point SET goalie = NULL, EN = 1 WHERE id = ? AND goalie = ? AND EN = 0', (i, name[g])); assert q('SELECT changes()') == [(1,)], i
    log += [('O274', 'point', i, 'goalie', name[g], None), ('O274', 'point', i, 'EN', 0, 1)]
assert not q('PRAGMA foreign_key_check')
c.execute('COMMIT')
with open(sys.argv[2], 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['issue', 'table', 'id', 'column', 'old', 'new']); w.writerows(log)
print(len(log), 'changes')
