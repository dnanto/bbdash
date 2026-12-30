"""Version 0.31.1: "Laux" as referee on four scoresheets is Dave Laux (SD, 2026-12-30). Usage: python3 apply.py stats.sdb"""
import sqlite3, sys
c = sqlite3.connect(sys.argv[1]); c.execute('PRAGMA foreign_keys = ON')
with c:
    for m in (306, 379, 477, 498):
        n = c.execute("UPDATE match SET referee2 = (SELECT id FROM player WHERE name = 'Dave Laux') WHERE id = ? AND referee1 IS NOT NULL AND referee2 IS NULL", (m,)).rowcount
        assert n == 1, m
        print(m, c.execute("SELECT group_concat(name, ', ') FROM v_official WHERE match_id = ? AND role = 'Referee'", (m,)).fetchone()[0])
