"""The data corrections of version 0.30.2, decided by SD on December 29, 2026: goalies and empty net marks. The S numbers are those of
the sheet "Solved issues" in league-email-findings.xlsx. Usage: python3 apply.py stats.sdb changes.csv
It changes nothing unless every change fits."""
import csv
import sqlite3
import sys

db, log = sys.argv[1:3]
c = sqlite3.connect(db, isolation_level=None)
c.execute("PRAGMA foreign_keys = ON")
c.execute("BEGIN IMMEDIATE")
rows = []
L, J, G, O, C, B = "Spencer Langrock", "Patrick Joyce", "Simon Guggenheim", "John Ormonde", "Nathan Centofanti", "AJ Bolyard"
# issue, table, id, match, EN before, EN after, goalie before, goalie after
FIXES = [("S12", "point", i, 489, 0, 0, B, L) for i in (2608, 2609, 2610)] + [
    ("S12", "shot", 1358, 489, None, None, B, L),
    ("S23", "point", 1593, 279, 1, 0, None, C),
    ("S24", "point", 1596, 280, 1, 0, None, J),
    ("S25", "point", 1779, 316, 1, 0, None, L),
    ("S26", "point", 2003, 368, 1, 0, None, O),
    ("S27", "point", 2227, 416, 1, 0, None, G),
    ("S27", "point", 2228, 416, 1, 0, None, G),
    ("S28", "point", 2784, 520, 1, 0, None, J),
    ("S30", "point", 2301, 430, 0, 1, J, None)]
for o, table, i, match, en0, en1, g0, g1 in FIXES:
    en = "p.EN" if table == "point" else "NULL"
    r = c.execute("SELECT p.match, %s, g.name FROM %s p LEFT JOIN player g ON g.id = p.goalie WHERE p.id = ?" % (en, table), (i,)).fetchone()
    if r != (match, en0, g0):
        sys.exit("%s: %s %s is not as expected; nothing changed" % (o, table, i))
    gid = c.execute("SELECT id FROM player WHERE name = ?", (g1,)).fetchone()[0] if g1 else None
    if table == "point":
        c.execute("UPDATE point SET EN = ?, goalie = ? WHERE id = ?", (en1, gid, i))
    else:
        c.execute("UPDATE shot SET goalie = ? WHERE id = ?", (gid, i))
    if en0 != en1:
        rows.append((o, table, i, "EN", en0, en1))
    rows.append((o, table, i, "goalie", g0, g1))
c.execute("COMMIT")
with open(log, "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(("issue", "table", "id", "column", "old", "new"))
    w.writerows(rows)
print(len(rows), "changes")
