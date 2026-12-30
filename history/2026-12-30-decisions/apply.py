"""The data corrections of version 0.30.3: suggested answers for 28 open issues, approved by SD on December 30, 2026. The O numbers
are those of league-email-findings.xlsx. Four of the 28 keep the record (O87, O143, O210, and O228), and O92 is not in the database.
Usage: python3 apply.py stats.sdb changes.csv. It changes nothing unless every change fits."""
import csv
import sqlite3
import sys

db, log = sys.argv[1:3]
c = sqlite3.connect(db, isolation_level=None)
c.execute("PRAGMA foreign_keys = ON")
c.execute("BEGIN IMMEDIATE")
rows = []
PEOPLE = {"shooter", "assist1", "assist2", "goalie", "offender", "server"}
if c.execute("SELECT assist1 FROM point WHERE id = 1856").fetchone()[0] is None:
    sys.exit("this database already has these changes; nothing changed")


def pid(name):
    r = c.execute("SELECT id FROM player WHERE name = ?", (name,)).fetchone()
    if not r:
        sys.exit("no player %s; nothing changed" % name)
    return r[0]


def show(column, value):
    if value is not None and column in PEOPLE:
        return c.execute("SELECT name FROM player WHERE id = ?", (value,)).fetchone()[0]
    if value is not None and column == "foul":
        return c.execute("SELECT call FROM foul WHERE id = ?", (value,)).fetchone()[0]
    return value


def fix(o, table, record, match=None, **new):
    """Change some columns of one row. Players and fouls are given by name."""
    values = {}
    for column, value in new.items():
        if value is not None and column in PEOPLE:
            value = pid(value)
        if value is not None and column == "foul":
            value, = c.execute("SELECT id FROM foul WHERE call = ?", (value,)).fetchone()
        r = c.execute('SELECT "%s"%s FROM "%s" WHERE id = ?' % (column, ", match" if match else "", table), (record,)).fetchone()
        if r is None or r[0] == value or (match and r[1] != match):
            sys.exit("%s: %s %s %s is not as expected; nothing changed" % (o, table, record, column))
        values[column] = value
        rows.append((o, table, record, column, show(column, r[0]), show(column, value)))
    c.execute('UPDATE "%s" SET %s WHERE id = ?' % (table, ", ".join('"%s" = ?' % k for k in values)), (*values.values(), record))


def add(o, table, **new):
    v = {k: (pid(x) if k in PEOPLE and x else x) for k, x in new.items()}
    if "foul" in v:
        v["foul"], = c.execute("SELECT id FROM foul WHERE call = ?", (v["foul"],)).fetchone()
    i = c.execute('INSERT INTO "%s" (%s) VALUES (%s)' % (table, ", ".join('"%s"' % k for k in v), ", ".join("?" * len(v))), list(v.values())).lastrowid
    rows.append((o, table, i, "row", None, "; ".join("%s %s" % (k, x) for k, x in new.items() if x is not None and k != "recap")))
    return i


def drop(o, table, record, why):
    c.execute('DELETE FROM "%s" WHERE id = ?' % table, (record,))
    if c.execute("SELECT changes()").fetchone()[0] != 1:
        sys.exit("%s: no %s %s; nothing changed" % (o, table, record))
    rows.append((o, table, record, "row", why, None))


def reorder(o, match, order):
    """Goals count in the order of their ids: put these goals in this order on the same ids."""
    names = [x[1] for x in c.execute("PRAGMA table_info(point)")][1:]
    data = {i: c.execute("SELECT %s FROM point WHERE id = ? AND match = ?" % ", ".join(names), (i, match)).fetchone() for i in order}
    for new, old in zip(sorted(order), order):
        if new != old:
            c.execute("UPDATE point SET %s WHERE id = ?" % ", ".join(n + " = ?" for n in names), data[old] + (new,))
            rows.append((o, "point", old, "id", old, new))


def shots(o, match, **by_id):
    for k, v in by_id.items():
        fix(o, "shot", int(k[1:]), match, SH=v)


triggers = c.execute("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND (name LIKE '%strength%' OR name LIKE 'point_goalie_side%')").fetchall()
for name, _ in triggers:   # goals and penalties change together; the same rules are checked at the end
    c.execute('DROP TRIGGER "%s"' % name)

# Scorers and assists
fix("O193", "point", 1856, 335, assist1=None)
fix("O73", "point", 1306, 232, shooter="Lauren Kirby")
fix("O75", "point", 1469, 256, shooter="Paul Seiffert")
fix("O63", "point", 1974, 363, shooter="Colin Barrett")
fix("O64", "point", 1140, 205, shooter="Dai Tran-Trong", assist1="Nathan Centofanti")
fix("O67", "point", 632, 102, assist1="Mike Pawlo")
fix("O69", "point", 2375, 445, shooter="Paul Fajman", assist1=None, assist2=None)
fix("O78", "point", 1525, 266, shooter="Brett Schneider")
fix("O80", "point", 956, 168, assist1="Mike Pawlo")
fix("O145", "point", 1611, 285, shooter="Ben Overmann", assist1="Tom Zohlen")
fix("O205", "point", 2110, 395, assist1="Sarah Schradin")
fix("O227", "point", 2642, 495, assist1="Hillary Howse")
# Empty net
fix("O12", "point", 1846, 331, EN=1, goalie=None)
fix("O47", "point", 1581, 276, EN=1, goalie=None)
# Order of the goals
reorder("O56", 220, (1227, 1229, 1228, 1230, 1231))
# Game numbers
for o, a, b in (("O85", 249, 250), ("O86", 356, 357)):
    c.execute("UPDATE match SET game = 99 WHERE id = ?", (a,))   # a week can't have two games 2, even for a moment
    fix(o, "match", b, game=1)
    c.execute("UPDATE match SET game = 2 WHERE id = ?", (a,))
    rows.append((o, "match", a, "game", 1, 2))
# Penalties, and the strength of the goals that depended on them
add("O140", "penalty", match=285, team=1, offender="Lindsey Getches", goalie="Spencer Langrock", foul="MINOR", duration=2, period=None, time="13:23.000")
fix("O141", "penalty", 511, 194, server="Caleb Cobb")
fix("O174", "penalty", 645, 346, time="05:30.000")
fix("O174", "point", 1904, 346, SH=0, EV=1)
fix("O175", "penalty", 601, 275, time="01:10.000")
# Bort's power-play goal has no time on the sheet. It came after 1:10 and before 0:52, and it ended the penalty: the middle is an estimate
fix("O175", "point", 1573, 275, time="01:01.000")
fix("O192", "point", 1872, 339, SH=0, EV=1)
drop("O192", "penalty", 835, "Estimated penalty; goal 1872 was at even strength")
# Shots: the two teams' shots were the wrong way around
shots("O144", 249, s568=3, s569=4, s570=8, s571=5)

for _, sql in triggers:
    c.execute(sql)
bad = c.execute("SELECT * FROM v_point_strength WHERE checked = 1 AND (strength_ok = 0 OR combo_ok = 0)").fetchall()
bad += c.execute("""SELECT 'goalie', p.id, q.id FROM point p JOIN point q ON q.match = p.match AND q.period = p.period AND q.goalie = p.goalie AND q.team > p.team
                    WHERE p.goalie != 388""").fetchall()
bad += c.execute("PRAGMA foreign_key_check").fetchall()
if bad:
    sys.exit("these no longer fit; nothing changed: %s" % bad)
c.execute("COMMIT")
with open(log, "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(("issue", "table", "id", "column", "old", "new"))
    w.writerows(rows)
print(len(rows), "changes for", len({x for r in rows for x in r[0].split(", ")}), "issues")
