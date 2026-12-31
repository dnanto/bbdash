"""The change of version 0.34.1, asked for by SD on December 31, 2026: JJ Goodchild (141) and Janet Goodchild (151) are one player,
Janet "JJ" Goodchild (141). Usage: python3 apply.py stats.sdb changes.csv
It refuses a database where the two are not as expected, and changes nothing then."""
import csv, sqlite3, sys
c = sqlite3.connect(sys.argv[1], isolation_level=None)
q = lambda s, *a: c.execute(s, a).fetchall()
c.execute('PRAGMA foreign_keys = ON'); c.execute('BEGIN'); log = []
KEEP, GONE, NEW = 141, 151, 'Janet "JJ" Goodchild'
if q("SELECT id, name FROM player WHERE name LIKE '%goodchild%' ORDER BY id") != [(KEEP, 'JJ Goodchild'), (GONE, 'Janet Goodchild')]: sys.exit('the Goodchilds differ; nothing changed')
if q('SELECT t.season FROM roster r JOIN team t ON t.id = r.team WHERE r.player IN (?, ?) GROUP BY 1 HAVING COUNT(*) > 1', KEEP, GONE): sys.exit('both are on a roster of one season; nothing changed')
if q('SELECT 1 FROM match WHERE recap LIKE ?', f'%player:{GONE})%'): sys.exit('a recap links to the second one; nothing changed')
for t, k in [(t, x[3]) for (t,) in q("SELECT name FROM sqlite_master WHERE type = 'table'") for x in q(f'PRAGMA foreign_key_list("{t}")') if x[2] == 'player']:
    for (i,) in q(f'SELECT id FROM "{t}" WHERE "{k}" = ? ORDER BY id', GONE):
        c.execute(f'UPDATE "{t}" SET "{k}" = ? WHERE id = ?', (KEEP, i)); log.append((t, i, k, GONE, KEEP))
c.execute('DELETE FROM player WHERE id = ?', (GONE,)); log.append(('player', GONE, 'row', 'Janet Goodchild', None))
c.execute('UPDATE player SET name = ? WHERE id = ?', (NEW, KEEP)); log.append(('player', KEEP, 'name', 'JJ Goodchild', NEW))
if q('PRAGMA foreign_key_check'): sys.exit('a check failed; nothing changed')
c.execute('COMMIT')
with open(sys.argv[2], 'w', newline='', encoding='utf-8') as f: csv.writer(f).writerows([('table', 'id', 'column', 'old', 'new'), *log])
print(len(log), 'changes')
