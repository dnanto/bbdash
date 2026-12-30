"""The data corrections of version 0.30.7, decided by SD on December 30, 2026. The O numbers are those of league-email-findings.xlsx.
O107, O108, O217, O235, and O254 keep the record, so they are not here.
Usage: python3 apply.py stats.sdb changes.csv. It changes nothing unless every change fits."""
import csv
import sqlite3
import sys

c = sqlite3.connect(sys.argv[1], isolation_level=None)
c.execute("PRAGMA foreign_keys = ON")
c.execute("BEGIN IMMEDIATE")
rows = []
PEOPLE = {"shooter", "assist1", "goalie"}


def pid(name):
    return c.execute("SELECT id FROM player WHERE name = ?", (name,)).fetchone()[0]


def fix(o, record, match, **new):
    """Change some columns of one goal. Every column is given as (old, new), and players by name."""
    values = {}
    for k, pair in new.items():
        old, value = [pid(x) if k in PEOPLE and x else x for x in pair]
        r = c.execute('SELECT "%s" FROM point WHERE id = ? AND match = ?' % k, (record, match)).fetchone()
        if r is None or r[0] != old:
            sys.exit("%s: goal %s, %s is not as expected; nothing changed" % (o, record, k))
        values[k] = value
        rows.append((o, "point", record, k, *pair))
    c.execute("UPDATE point SET %s WHERE id = ?" % ", ".join('"%s" = ?' % k for k in values), (*values.values(), record))


def add(o, **new):
    v = {k: pid(x) if k in PEOPLE and x else x for k, x in new.items()}
    i = c.execute("INSERT INTO point (%s) VALUES (%s)" % (", ".join('"%s"' % k for k in v), ", ".join("?" * len(v))), list(v.values())).lastrowid
    rows.append((o, "point", i, "row", None, "; ".join("%s %s" % (k, x) for k, x in new.items() if x is not None)))
    return i


def reorder(o, match, order):
    """Goals count in the order of their ids: put these goals in this order on the same ids."""
    names = ['"%s"' % x[1] for x in c.execute("PRAGMA table_info(point)")][1:]
    data = {i: c.execute("SELECT %s FROM point WHERE id = ? AND match = ?" % ", ".join(names), (i, match)).fetchone() for i in order}
    for new, old in zip(sorted(order), order):
        if new != old:
            c.execute("UPDATE point SET %s WHERE id = ?" % ", ".join(n + " = ?" for n in names), data[old] + (new,))
            rows.append((o, "point", old, "id", old, new))


# O3: the email has Kamphaus here, and once more at the end, with Red's goalie pulled
fix("O3", 1826, 326, shooter=("Ryan Mullady", "Tim Kamphaus"))
add("O3", match=326, team=2, shooter="Tim Kamphaus", goalie=None, period=2, time=None, EV=1, PP=0, SH=0, EN=1)
# O5: Kamphaus tied the game for White, 3-3
fix("O5", 1837, 329, team=(2, 1), goalie=(None, "Spencer Langrock"))
# O46: a Green goal, "scorekeeper notes unclear", which the email has before Cavallon's empty net goal
green = add("O46", match=288, team=2, shooter="UNKNOWN", goalie="Spencer Langrock", period=2, time=None, EV=1, PP=0, SH=0, EN=0)
reorder("O46", 288, (green, 1638, 1639))
# O50: the first two were scored before Langrock left the net, at about 10:00
for goal in (2655, 2656):
    fix("O50", goal, 496, EN=(1, 0), goalie=(None, "Spencer Langrock"))
# O55
fix("O55", 839, 139, time=("02:55.000", "12:55.000"))
# O95: "John" is not known, so the player with that name goes
fix("O95", 2182, 408, assist1=("John", "UNKNOWN"))
john = pid("John")
for spot in c.execute("SELECT id FROM roster WHERE player = ?", (john,)).fetchall():
    c.execute("DELETE FROM roster WHERE id = ?", spot)
    rows.append(("O95", "roster", spot[0], "row", "John, on FREE AGENT 2024-24-1", None))
c.execute("DELETE FROM player WHERE id = ?", (john,))
rows.append(("O95", "player", john, "row", "John", None))

bad = c.execute("SELECT match, id FROM v_point_strength WHERE checked = 1 AND (strength_ok = 0 OR combo_ok = 0)").fetchall()
bad += c.execute("PRAGMA foreign_key_check").fetchall()
if bad:
    sys.exit("these no longer fit; nothing changed: %s" % bad)
c.execute("COMMIT")
with open(sys.argv[2], "w", newline="", encoding="utf-8") as f:
    csv.writer(f).writerows([("issue", "table", "id", "column", "old", "new"), *rows])
print(len(rows), "changes")
