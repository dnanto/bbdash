# rebuild_db.py SRC_DB OUT_DIR SCHEMA_DIR
# Makes a new OUT_DIR/stats.sdb from the schema files in SCHEMA_DIR (table.sql, view.sql, stats.sql) and the data of
# SRC_DB, then adds trigger.sql last (the triggers check each row, so they go in after a bulk load).
# Use it after changing a table definition: SQLite cannot add a CHECK to an existing table. A column that SRC_DB doesn't
# have yet gets its default value.
import sqlite3, sys, os
src, out, sch = [os.path.abspath(a) for a in sys.argv[1:4]]
os.chdir(out)
c = sqlite3.connect(':memory:', isolation_level=None)
c.executescript(open(os.path.join(sch, 'table.sql')).read())          # attaches stats.sdb (in OUT_DIR)
c.executescript(open(os.path.join(sch, "view.sql")).read())
c.executescript(open(os.path.join(sch, "stats.sql")).read())
c.execute('PRAGMA stats.foreign_keys = OFF'); c.execute("ATTACH ? AS src", (src,))
tabs = [r[0] for r in c.execute("select name from stats.sqlite_master where type='table' and name not like 'sqlite_%'")]
c.execute('BEGIN')
for t in tabs:
    cols = [r[1] for r in c.execute('pragma stats.table_info("%s")' % t)]
    scols = [r[1] for r in c.execute('pragma src.table_info("%s")' % t)]
    gone = set(scols) - set(cols)     # a column can be added to the schema, not dropped, except the one that 0.32.0 moved to season
    assert gone <= ({'commissioner'} if t == 'roster' else set()), (t, cols, scols)
    names = ', '.join('"%s"' % x for x in cols if x in scols)
    c.execute('INSERT INTO stats."%s" (%s) SELECT %s FROM src."%s"' % (t, names, names, t))
    if set(cols) - set(scols): print(t, 'new columns, at their defaults:', ', '.join(x for x in cols if x not in scols))
    if t == 'match' and 'played' not in scols:           # a database from before 0.27.0 only had played games
        c.execute('UPDATE stats.match SET played = 1'); print('match.played set to 1 for every match')
if 'commissioner' in [r[1] for r in c.execute('pragma src.table_info("roster")')]:     # a database from before 0.32.0
    c.execute('''UPDATE stats.season SET commissioner = (SELECT r.player FROM src.roster r JOIN src.team t ON t.id = r.team
                 WHERE t.season = stats.season.id AND r.commissioner = 1)'''); print('commissioners moved from roster to season')
c.execute('DELETE FROM stats.sqlite_sequence'); c.execute('INSERT INTO stats.sqlite_sequence SELECT * FROM src.sqlite_sequence')
c.execute('COMMIT')
c.executescript(open(os.path.join(sch, 'trigger.sql')).read())
print('integrity', c.execute('pragma stats.integrity_check').fetchone(), 'fk', c.execute('pragma stats.foreign_key_check').fetchall()[:3])
c.execute('DETACH src')
c.execute('VACUUM stats')
