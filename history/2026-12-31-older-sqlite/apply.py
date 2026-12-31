"""Version 0.34.2: v_point_strength is written so that older SQLite versions can run it too (3.45.1 on GitHub's runner stopped with "no such column: h.gs").
No data changes. Usage: python3 apply.py stats.sdb   (reads the view from ../../db/stats.sql). It changes nothing if any result would differ."""
import os, re, sqlite3, sys
here = os.path.dirname(os.path.abspath(__file__))
c = sqlite3.connect(sys.argv[1], isolation_level=None); q = lambda s: c.execute(s).fetchall()
want = 'SELECT * FROM v_point_strength ORDER BY id'
c.execute('BEGIN'); before = q(want)
sql = re.search(r'CREATE VIEW "stats"\."v_point_strength" AS.*?;\n', open(os.path.join(here, '..', '..', 'db', 'stats.sql'), encoding='utf-8').read(), re.S).group(0)
c.execute('DROP VIEW v_point_strength'); c.execute(sql.replace('"stats".', '', 1).rstrip().rstrip(';'))
if q(want) != before: sys.exit('a result would differ; nothing changed')
c.execute('COMMIT'); print(len(before), 'goals, same results')
