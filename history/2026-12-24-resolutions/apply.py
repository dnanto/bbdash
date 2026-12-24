"""The data corrections of version 0.11.2, from SD's answers to the error list. Usage: python3 apply.py stats.sdb changes.csv"""
import csv
import sqlite3
import sys

db, log = sys.argv[1:3]
c = sqlite3.connect(db, isolation_level=None)
c.execute("PRAGMA foreign_keys = ON")
c.execute("BEGIN IMMEDIATE")
rows = []


def player(name):
    return c.execute("SELECT id FROM player WHERE name = ?", (name,)).fetchone()[0]


def change(table, record, column, old, new, why):
    sql = 'UPDATE "%s" SET "%s" = ? WHERE id = ? AND "%s" IS ?' % (table, column, column)
    if c.execute(sql, (new, record, old)).rowcount != 1:
        sys.exit("%s %d: %s is not %r; nothing changed" % (table, record, column, old))
    rows.append((table, record, column, old, new, why))


def swap_goalies(match, on_home_goals, on_away_goals, why, penalties=True):
    """The first goalie allowed the home team's goals (team 1), the second the away team's; a penalty has the other way round."""
    net = {1: player(on_home_goals), 2: player(on_away_goals)}
    goals = c.execute("SELECT id, team, goalie FROM point WHERE match = ? ORDER BY id", (match,)).fetchall()
    # the triggers check each goal by itself, so the goalies are cleared first
    c.execute("UPDATE point SET goalie = NULL WHERE match = ?", (match,))
    for goal, team, old in goals:
        if old != net[3 - team]:
            sys.exit("point %d is not as expected; nothing changed" % goal)
        change("point", goal, "goalie", None, net[team], why)
        rows[-1] = ("point", goal, "goalie", old, net[team], why)
    if not penalties:   # already right
        return
    for penalty, team, old in c.execute("SELECT id, team, goalie FROM penalty WHERE match = ? ORDER BY id", (match,)).fetchall():
        change("penalty", penalty, "goalie", net[team], net[3 - team], why)


change("point", 2400, "team", 2, 1, "Adam Kleven from Greg Conway, both on Nathan's Famous Shotdogs")
change("point", 1869, "team", 1, 2, "Brad Lintner from Mike Pawlo, both on The Brad Boys III")
change("penalty", 206, "team", 1, 2, "Mariam Mehter plays for GANGREEN")
change("penalty", 207, "team", 2, 1, "Chris Matroniano plays for THE MOOSE IS LOOSE")
# team and goalie together: the triggers refuse a goal on the scoring team's own goalie
old, new = player("David Cook"), player("Phil Karash")
if c.execute("UPDATE point SET team = 2, goalie = ? WHERE id = 2475 AND team = 1 AND goalie = ?", (new, old)).rowcount != 1:
    sys.exit("point 2475 is not as expected; nothing changed")
rows.append(("point", 2475, "team", 1, 2, "John Bowman's goal is for Death to Squirrels (orange)"))
rows.append(("point", 2475, "goalie", old, new, "Karash was in the other net on every orange goal"))
# no goal during Zohlen's penalty: 5 seconds earlier, it ends as Baker scores (12:15), so the triggers accept an even-strength goal
change("penalty", 742, "time", "14:10.000", "14:15.000", "No goal during this penalty; Scott Baker scored at 12:15")
if c.execute("UPDATE point SET EV = 1, PP = 0 WHERE id = 2408 AND EV = 0 AND PP = 1").rowcount != 1:
    sys.exit("point 2408 is not as expected; nothing changed")
rows.append(("point", 2408, "strength", "PP", "EV", "No goal during Tom Zohlen's penalty; as first entered"))
change("penalty", 742, "team", 2, 1, "Tom Zohlen plays for blue")
change("penalty", 742, "scored", 1, 0, "No goal during this penalty; as first entered")
# row 3: goals and penalties of two games change together, which the strength triggers can't check halfway
triggers = c.execute("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name LIKE '%strength%'").fetchall()
for name, _ in triggers:
    c.execute('DROP TRIGGER "%s"' % name)
why = "Penalties of 1-800-382-5633, who played game 1"
for penalty in (525, 526, 527, 528):
    change("penalty", penalty, "match", 202, 201, why)
change("penalty", 528, "scored", 0, 1, "Nathan Hauke scored at 01:55, during this penalty")
for penalty in (829, 830):   # estimated on December 18
    clock, = c.execute("SELECT time FROM penalty WHERE id = ? AND match = 201 AND offender = ?", (penalty, player("UNKNOWN"))).fetchone()
    c.execute("DELETE FROM penalty WHERE id = ?", (penalty,))
    rows.append(("penalty", penalty, "row", "Estimated penalty, period 2, " + clock[:5], None, "The real penalty is on record"))
if c.execute("UPDATE point SET EV = 1, SH = 0 WHERE id = 1129 AND EV = 0 AND SH = 1").rowcount != 1:
    sys.exit("point 1129 is not as expected; nothing changed")
rows.append(("point", 1129, "strength", "SH", "EV", "No penalty in this game; as first entered"))
# row 10: week 6 was blue v black and week 7 black v red (SD)
why = "Week 6 was blue v black, week 7 black v red"
for penalty in (743, 744, 745, 746):
    change("penalty", penalty, "match", 454, 455, why)
change("penalty", 743, "team", 2, 1, "Dan Negr\u00f3n plays for black")
change("penalty", 745, "team", 2, 1, "Dave Laux plays for black")
change("penalty", 744, "time", "12:00.000", "11:25.000", "It covers John Bowman's short-handed goal at 09:25")
change("penalty", 744, "scored", 0, 1, "It covers John Bowman's short-handed goal at 09:25")
change("penalty", 746, "scored", 1, 0, "No goal during this penalty; as first entered")
if c.execute("DELETE FROM penalty WHERE id = 836 AND match = 455 AND offender = ?", (player("UNKNOWN"),)).rowcount != 1:
    sys.exit("penalty 836 is not as expected; nothing changed")
rows.append(("penalty", 836, "row", "Estimated penalty, period 2, 10:25", None, "The real penalty (William R. Yurasko) is on record"))
if c.execute("UPDATE point SET EV = 1, SH = 0 WHERE id = 2431 AND EV = 0 AND SH = 1").rowcount != 1:
    sys.exit("point 2431 is not as expected; nothing changed")
rows.append(("point", 2431, "strength", "SH", "EV", "No penalty in this game; as first entered"))
for _, sql in triggers:
    c.execute(sql)
if c.execute("SELECT COUNT(*) FROM v_point_strength WHERE checked = 1 AND strength_ok = 0").fetchone()[0]:
    sys.exit("a goal no longer fits the penalties; nothing changed")
# found with row 5: the penalty running at 11:58 is on THAT'S NO BROOM
if c.execute("UPDATE point SET PP = 1, SH = 0 WHERE id = 653 AND PP = 0 AND SH = 1").rowcount != 1:
    sys.exit("point 653 is not as expected; nothing changed")
rows.append(("point", 653, "strength", "SH", "PP", "Scored during Shane Mitchell's penalty for That's No Broom"))
# row 17: down 1-0 with 8 seconds left, likely a pulled goalie (SD)
change("point", 1123, "EN", 0, 1, "Likely an empty net: The Fighting Mongooses had probably pulled their goalie")
# row 17: the shots name one goalie in that net in the same period (SD). Not goal 1716: 1:45 left and a goal down, so maybe an empty net
for goalie, goals in (("Patrick Joyce", (1583, 2050, 2053, 2054,)),
                      ("Spencer Langrock", (1584, 1710, 1712, 1713, 1714,)),
                      ("Nathan Centofanti", (1709, 1711, 1715,)),
                      ("David Horner", (1778,)),
                      ("John Ormonde", (1998,)),
                      ("Simon Guggenheim", (2046, 2047, 2049, 2051, 2052, 2055, 2056, 2122, 2151,)),
                      ("Ryan Schradin", (2123, 2124,)),
                      ("AJ Bolyard", (2150,))):
    for goal in goals:
        change("point", goal, "goalie", None, player(goalie), "The shots name only %s in that net in that period" % goalie)
# row 17, the likely ones (SD): two usual goalies whose shots were entered under the other team, a goalie named on a
# penalty, and an empty net
for match, goalie, goals, shots in ((90, "James Cargo", (554,), 171), (172, "Mickey Senate", (980, 985), 334), (416, "Spencer Langrock", (2224, 2225, 2226), None)):
    for goal in goals:
        change("point", goal, "goalie", None, player(goalie), "%s was likely in that net" % goalie)
    if shots:
        change("shot", shots, "team", 2, 1, "%s was likely in the other net" % goalie)
change("point", 101, "EN", 0, 1, "Likely an empty net, like the other ten goals of the game")
# row 17, nobody named (SD): the goalie who was usually in net for that team that season. Not goals 1837, 1954, 2737, 2738 and 2740, which may be empty net
for goalie, goals in (("Theo Weber", (840, 841)),
                      ("Spencer Langrock", (1832, 1834, 2206, 2735, 2736)),
                      ("Patrick Joyce", (1833, 1835, 1836, 1872, 1873, 1876, 1942, 1943, 1953, 2007, 2010)),
                      ("Nathan Centofanti", (1871, 1874, 1875)),
                      ("David Cook", (1946, 1949, 1974, 1975, 1979, 1980, 1981, 1982, 1983, 1984, 2004, 2008, 2009, 2205, 2207, 2739)),
                      ("John Ormonde", (1945, 1947, 1948, 1950, 1951, 1952, 1962, 1972, 1973, 1976, 1977, 1978)),
                      ("Simon Guggenheim", (2195, 2198))):
    for goal in goals:
        change("point", goal, "goalie", None, player(goalie), "%s was the team's usual goalie that season" % goalie)
# row 9: in these games the shots were entered under the goalie's own team, not the shooting team
for match in (222, 249, 255, 328, 374, 395, 426, 443, 448, 449, 461, 481, 501):
    for shots, team in c.execute("SELECT id, team FROM shot WHERE match = ? ORDER BY id", (match,)).fetchall():
        change("shot", shots, "team", team, 3 - team, "These shots were taken by the other team")
# row 7
swap_goalies(418, "Catherine Szkop", "Patrick Joyce", "Szkop was in net for orange, Joyce for red", penalties=False)
# row 8
for goal, goalie in ((2608, "AJ Bolyard"), (2609, "AJ Bolyard"), (2610, "AJ Bolyard"), (2611, "Spencer Langrock")):
    change("point", goal, "goalie", player("Simon Guggenheim"), player(goalie), "Guggenheim was in net for blue, who scored; the shots name " + goalie)
# rows 11 and 12
swap_goalies(341, "John Ormonde", "Patrick Joyce", "Ormonde was in net for green, Joyce for blue")
swap_goalies(508, "David Cook", "Simon Guggenheim", "Cook was in net for black, Guggenheim for blue")
swap_goalies(271, "Patrick Joyce", "Spencer Langrock", "Langrock was in net for black, Joyce for white")
swap_goalies(510, "Simon Guggenheim", "David Cook", "Cook was in net for black, Guggenheim for pink")
for match in range(191, 203):   # old.stats.sdb: 33300 seconds (9:15) for game 1, 36000 (10:00) for game 2
    change("match", match, "time", None, "09:15" if match % 2 else "10:00", "Start time from the older database")
for name, keep in (("Joe Halperin", "Jon Halperin"), ("Tony Pappas", "Anthony Pappas")):
    old, new = player(name), player(keep)
    why = "%s is %s" % (name, keep)
    for table, columns in (("roster", ["player"]), ("point", ["shooter", "assist1", "assist2", "goalie"]),
                           ("shot", ["goalie"]), ("penalty", ["offender", "server", "goalie"])):
        for column in columns:
            for (record,) in c.execute('SELECT id FROM "%s" WHERE "%s" = ?' % (table, column), (old,)).fetchall():
                change(table, record, column, old, new, why)
    c.execute("DELETE FROM player WHERE id = ?", (old,))
    rows.append(("player", old, "name", name, None, why))
if c.execute("PRAGMA foreign_key_check").fetchall():
    sys.exit("broken links; nothing changed")
c.execute("COMMIT")
with open(log, "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["table", "id", "column", "old", "new", "why"])
    w.writerows(rows)
print(len(rows), "changes;", c.execute("PRAGMA integrity_check").fetchone()[0])
