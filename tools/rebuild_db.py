# rebuild_db.py SRC_DB OUT_DIR SCHEMA_DIR
# Makes a new OUT_DIR/stats.sdb from the schema files in SCHEMA_DIR (table.sql, view.sql, stats.sql) and the data of
# SRC_DB, then adds trigger.sql last (the triggers check each row, so they go in after a bulk load).
# Use it after changing a table definition: SQLite cannot add a CHECK to an existing table.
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
    assert cols == scols, (t, cols, scols)
    c.execute('INSERT INTO stats."%s" SELECT * FROM src."%s"' % (t, t))
c.execute('DELETE FROM stats.sqlite_sequence'); c.execute('INSERT INTO stats.sqlite_sequence SELECT * FROM src.sqlite_sequence')
c.execute('COMMIT')
c.executescript(open(os.path.join(sch, 'trigger.sql')).read())
print('integrity', c.execute('pragma stats.integrity_check').fetchone(), 'fk', c.execute('pragma stats.foreign_key_check').fetchall()[:3])
c.execute('DETACH src')
c.execute('VACUUM stats')
