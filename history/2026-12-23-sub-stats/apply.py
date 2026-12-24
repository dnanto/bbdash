"""Moves the sub stats out of legacy row 1647 (version 0.9.1). Usage: python3 apply.py stats.sdb
unmatched-lines.csv lists the 20 lines migrate.R summed into that row. Each line with a roster id is added to that legacy row;
the lines without one (Ryan Schradin) are not stored. Stops without a change if row 1647 is not that sum, so it can't run twice."""
import csv, os, sqlite3, sys
COLS = 'G A PIM PPG PPA SHG SHA GWG W L OTL SH GA SHO'.split()
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'unmatched-lines.csv'), encoding='utf-8') as f:
    lines = [r for r in csv.DictReader(f) if not r['player'].startswith('TOTAL')]
c = sqlite3.connect(sys.argv[1], isolation_level=None); c.execute('PRAGMA foreign_keys = ON'); c.execute('BEGIN')
row = c.execute('SELECT %s FROM legacy WHERE roster = 1647' % ', '.join(COLS)).fetchone()
if row != tuple(sum(int(r[k]) for r in lines) for k in COLS): sys.exit('legacy row 1647 is not the sum of the lines; nothing changed')
c.execute('DELETE FROM legacy WHERE roster = 1647')
moved = 0
for r in lines:
    if not r['own roster id']: continue
    who = c.execute('SELECT p.name, t.name FROM roster r JOIN player p ON p.id = r.player JOIN team t ON t.id = r.team WHERE r.id = ?', (r['own roster id'],)).fetchone()
    if who != (r['player'], r['own team']): sys.exit('roster %s is %s, not %s; nothing changed' % (r['own roster id'], who, r['player']))
    n = c.execute('UPDATE legacy SET %s WHERE roster = ?' % ', '.join('%s = %s + ?' % (k, k) for k in COLS), [int(r[k]) for k in COLS] + [r['own roster id']]).rowcount
    if n != 1: sys.exit('no legacy row for roster %s; nothing changed' % r['own roster id'])
    moved += 1
c.execute('COMMIT'); print(moved, 'lines moved,', len(lines) - moved, 'not stored')
