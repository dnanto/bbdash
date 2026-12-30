"""The data corrections of version 0.30.8, decided by SD on December 30, 2026. The O numbers are those of league-email-findings.xlsx.
O103 and O122 keep the record, O118 to O120 are about referees, who are not in the database, and both players of O121 were in it already.
Usage: python3 apply.py stats.sdb changes.csv. It changes nothing unless every change fits."""
import csv
import sqlite3
import sys

c = sqlite3.connect(sys.argv[1], isolation_level=None)
c.execute("BEGIN IMMEDIATE")
rows = []


def pid(name):
    return c.execute("SELECT id FROM player WHERE name = ?", (name,)).fetchone()[0]


def fix(o, record, match, **new):
    """Change some columns of one goal. Every column is given as (old, new), and players by name."""
    values = {}
    for k, pair in new.items():
        old, value = pair if k == "time" else map(pid, pair)
        if c.execute('SELECT "%s" FROM point WHERE id = ? AND match = ?' % k, (record, match)).fetchone() != (old,):
            sys.exit("%s: goal %s, %s is not as expected; nothing changed" % (o, record, k))
        values[k] = value
        rows.append((o, "point", record, k, *pair))
    c.execute("UPDATE point SET %s WHERE id = ?" % ", ".join('"%s" = ?' % k for k in values), (*values.values(), record))


def link(o, match, text, name, player):
    """Link a name in a recap to its player."""
    new = text.replace(name, "[%s](player:%d)" % (name, pid(player)))
    recap = c.execute("SELECT recap FROM match WHERE id = ?", (match,)).fetchone()[0]
    if recap.count(text) != 1:
        sys.exit("%s: the recap of match %s is not as expected; nothing changed" % (o, match))
    c.execute("UPDATE match SET recap = ? WHERE id = ?", (recap.replace(text, new), match))
    rows.append((o, "match", match, "recap", text, new))


fix("O57", 534, 84, time=("06:24.000", "00:24.000"))
fix("O70", 1682, 296, shooter=("Brett Schneider (Bort)", "Ryan Mullady"), assist1=("Ryan Mullady", "Brett Schneider (Bort)"))
fix("O71", 1305, 231, shooter=("Dai Tran-Trong", "Charlie Sun"), assist1=("Charlie Sun", "Dai Tran-Trong"))
fix("O74", 1226, 219, shooter=("Kasey Kirby", "Colin Barrett"))
link("O116", 268, "on heavy shots from Kirby and", "Kirby", "Kasey Kirby")
link("O117", 211, ", Nudi and", "Nudi", "Joe Nudi III")   # that email calls Michelle Nudi "Lafromboise"

bad = c.execute("SELECT match, id FROM v_point_strength WHERE checked = 1 AND (strength_ok = 0 OR combo_ok = 0)").fetchall()
if bad:
    sys.exit("these no longer fit; nothing changed: %s" % bad)
c.execute("COMMIT")
with open(sys.argv[2], "w", newline="", encoding="utf-8") as f:
    csv.writer(f).writerows([("issue", "table", "id", "column", "old", "new"), *rows])
print(len(rows), "changes")
