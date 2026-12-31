"""The data changes of version 0.32.3, approved by SD on December 31, 2026: issues O275 to O278 of league-email-findings.xlsx (two
scoresheets of January 21, 2019), and SD's verified point table for match 326. Usage: python3 apply.py stats.sdb changes.csv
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
put('O275', 'point', 1117, 'period', 1, 2); put('O275', 'point', 1117, 'time', '07:08.000', '17:08.000')
put('O276', 'point', 1110, 'time', '11:00.000', '11:10.000')
put('O277', 'match', 197, 'scorekeeper1', name['Alex Homme'], name['Caleb Cobb'])
# O278: the two games trade numbers (by way of 99, because a number is unique in its week) and start times
put('O278', 'match', 197, 'game', 1, 99); put('O278', 'match', 198, 'game', 2, 1); put('O278', 'match', 197, 'game', 99, 2)
put('O278', 'match', 197, 'time', '21:15', '22:00'); put('O278', 'match', 198, 'time', '22:00', '21:15')
# match 326: SD's point table. The table's goalie on the empty net goal is left out (ck_point_en_goalie), and its
# impossible 41:00 for Garrity's goal (1828) is not used: the record keeps 05:41, as on the scoresheet.
M, K, S = name['Ryan Mullady'], name['Scott Baker'], 'S333'
for i, old, new in ((1823, None, K), (1824, K, M), (1825, None, M), (1826, None, M), (1827, name['Craig Klueber'], M), (2927, None, M)):
    put(S, 'point', i, 'assist1', old, new)
put(S, 'point', 2927, 'time', None, '00:07.000')
assert not q('PRAGMA foreign_key_check')
c.execute('COMMIT')
with open(sys.argv[2], 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['issue', 'table', 'id', 'column', 'old', 'new']); w.writerows(log)
print(len(log), 'changes')
