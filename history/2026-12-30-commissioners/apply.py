"""The data change of version 0.32.0. Usage: apply.py stats.sdb (a database already rebuilt with the 0.32.0 schema)
Sean Greeney was the commissioner of Autumn 2016 (season 18), without a roster spot. rebuild_db.py moved the other marks."""
import csv, os, sqlite3, sys
c = sqlite3.connect(sys.argv[1]); c.execute('PRAGMA foreign_keys = ON')
pid = c.execute("SELECT id FROM player WHERE name = 'Sean Greeney'").fetchone()[0]
old = c.execute('SELECT commissioner FROM season WHERE id = 18').fetchone()[0]
assert old is None, old
c.execute('UPDATE season SET commissioner = ? WHERE id = 18', (pid,)); c.commit()
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'changes.csv'), 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['table', 'id', 'column', 'old', 'new', 'issue', 'reason'])
    w.writerow(['season', 18, 'commissioner', '', pid, 'O265', 'Autumn 2016: the welcome email has the same first-person text as the seasons before and after, and its writer refereed the games that list S. Greeney'])
