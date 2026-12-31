"""The changes of version 0.33.2, asked for by SD on December 31, 2026: players that nobody could identify are entered as UNKNOWN. The issues
O96, O98, O99, O100, O229, and O248 of league-email-findings.xlsx stay open. changes.csv keeps the names as they were written.
Usage: python3 apply.py stats.sdb changes.csv
It changes nothing unless every change fits, and it refuses a database that already has them."""
import csv, sqlite3, sys
c = sqlite3.connect(sys.argv[1], isolation_level=None)
q = lambda s, *a: c.execute(s, a).fetchall()
c.execute('PRAGMA foreign_keys = ON'); c.execute('BEGIN')
name = dict(q('SELECT name, id FROM player')); log = []; U = name['UNKNOWN']
for o, goal, col, who in (('O98', 1257, 'assist1', 'Matt'), ('O99', 1838, 'assist1', 'Behr'), ('O99', 1841, 'assist2', 'Nolbaum'),
                          ('O100', 1802, 'assist1', 'New Guy Johnathan'), ('O100', 1806, 'assist1', 'New Guy White Helmet'),
                          ('O229', 2737, 'assist2', None)):     # "Jordan" is on the scoresheet only, as the second assist
    if who and who not in name: sys.exit(f'{o}: no player {who}; nothing changed')
    old = name[who] if who else None
    if q(f'SELECT "{col}" FROM point WHERE id = ?', goal) != [(old,)]: sys.exit(f'{o}: goal {goal} differs; nothing changed')
    c.execute(f'UPDATE point SET "{col}" = ? WHERE id = ?', (U, goal)); log.append((o, 'point', goal, col, who or '(empty; "Jordan" on the scoresheet)', 'UNKNOWN'))
# the five names had nothing but this one assist and a substitute's roster spot
fk = [(t, x[3]) for (t,) in q("SELECT name FROM sqlite_master WHERE type = 'table'") for x in q(f'PRAGMA foreign_key_list("{t}")') if x[2] == 'player']
for o, who in (('O98', 'Matt'), ('O99', 'Behr'), ('O99', 'Nolbaum'), ('O100', 'New Guy Johnathan'), ('O100', 'New Guy White Helmet')):
    i = name[who]
    spots = q('SELECT r.id, t.name FROM roster r JOIN team t ON t.id = r.team WHERE r.player = ?', i)
    if len(spots) != 1 or not spots[0][1].startswith('FREE AGENT'): sys.exit(f'{o}: {who} is on {spots}; nothing changed')
    c.execute('DELETE FROM roster WHERE id = ?', (spots[0][0],)); log.append((o, 'roster', spots[0][0], 'row', f'{who}, {spots[0][1]}', None))
    if any(q(f'SELECT 1 FROM "{t}" WHERE "{k}" = ?', i) for t, k in fk) or q('SELECT 1 FROM match WHERE recap LIKE ?', f'%player:{i})%'): sys.exit(f'{o}: {who} is still used; nothing changed')
    c.execute('DELETE FROM player WHERE id = ?', (i,)); log.append((o, 'player', i, 'row', who, None))
# Behr and Nolbaum were the only substitutes of 2023 Autumn without a team
if q("SELECT name FROM team WHERE id = 166") != [('FREE AGENT 2023-23-1',)] or any(q(f'SELECT 1 FROM "{t}" WHERE "{k}" = 166') for t, k in
   [(t, x[3]) for (t,) in q("SELECT name FROM sqlite_master WHERE type = 'table'") for x in q(f'PRAGMA foreign_key_list("{t}")') if x[2] == 'team']): sys.exit('team 166 is still used; nothing changed')
c.execute('DELETE FROM team WHERE id = 166'); log.append(('O99', 'team', 166, 'row', 'FREE AGENT 2023-23-1', None))
if q('PRAGMA foreign_key_check') or q('SELECT COUNT(*) FROM v_point_strength_issue') != [(0,)]: sys.exit('a check failed; nothing changed')
c.execute('COMMIT')
with open(sys.argv[2], 'w', newline='', encoding='utf-8') as f: csv.writer(f).writerows([('issue', 'table', 'id', 'column', 'old', 'new'), *log])
print(len(log), 'changes')
