"""The data corrections of version 0.30.1: the "Ready to fix" issues of league-email-findings.xlsx, as approved by SD on
December 29, 2026. The O numbers are the issue numbers in that workbook. Usage: python3 apply.py stats.sdb changes.csv
It changes nothing unless every change fits, and it refuses a database that already has them."""
import csv
import re
import sqlite3
import sys

db, log = sys.argv[1:3]
c = sqlite3.connect(db, isolation_level=None)
c.execute("PRAGMA foreign_keys = ON")
c.execute("BEGIN IMMEDIATE")
rows = []
PEOPLE = {"shooter", "assist1", "assist2", "goalie", "offender", "server"}
if c.execute("SELECT MAX(id) FROM match").fetchone()[0] != 546 or c.execute("SELECT EN FROM point WHERE id = 1328").fetchone()[0]:
    sys.exit("this is not the database of version 0.30.0; nothing changed")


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

# Final scores ------------------------------------------------------------------------------------------------------------
drop("O1", "penalty", 662, "Not a penalty: Bowman's goal at 1:45")
drop("O1", "penalty", 663, "Not a penalty: Getches's goal at 0:37")
add("O1", "point", match=369, team=1, shooter="John Bowman", period=2, time="01:45.000", EV=1, EN=1)
add("O1", "point", match=369, team=2, shooter="Lindsey Getches", period=2, time="00:37.000", EV=1)
drop("O2", "penalty", 687, "Not a penalty: Fastovsky's goal at 3:30")
drop("O2", "penalty", 688, "Not a penalty: Connor Rattey's goal at 1:55")
add("O2", "point", match=408, team=1, shooter="Oleg Fastovsky", goalie="Nathan Centofanti", period=2, time="03:30.000", EV=1)
add("O2", "point", match=408, team=2, shooter="Connor Rattey", goalie="AJ Bolyard", period=2, time="01:55.000", EV=1)
fix("O6", "point", 1797, 320, team=2, goalie="Patrick Joyce")
fix("O7", "point", 1716, 301, team=1, goalie="Nathan Centofanti")
# Spring 2026, week 8, game 2: the missing goal, no goalies, periods, and order
for g in (2735, 2736, 2739):
    fix("O18", "point", g, 512, goalie=None)
for g in range(2735, 2741):
    fix("O18", "point", g, 512, EN=1)
for g, p in ((2736, 1), (2737, 1), (2738, 2), (2739, 2), (2740, 2)):
    fix("O236", "point", g, 512, period=p)
new = add("O4", "point", match=512, team=1, shooter="John Bowman", assist1="Kasey Kirby", period=2, EV=1, EN=1)
reorder("O4, O236", 512, [2739, 2738, new, 2740])
# Empty net ---------------------------------------------------------------------------------------------------------------
for o, g, m in (("O8", 1328, 233), ("O9", 1500, 261), ("O10", 1638, 288), ("O11", 1645, 289), ("O13", 2091, 391), ("O14", 2459, 459),
                ("O15", 2002, 368), ("O16", 1860, 336), ("O17", 2213, 413), ("O211", 2268, 424)):
    fix(o, "point", g, m, goalie=None, EN=1)
for o, m, goalie, goals in (("O48", 539, "John Ormonde", (2873, 2874, 2876, 2879)), ("O48", 539, "Patrick Joyce", (2875, 2877, 2878)),
                            ("O49", 540, "John Ormonde", (2880, 2881, 2882)), ("O52", 498, "David Cook", (2663,)),
                            ("O54", 367, "John Ormonde", (1995,))):
    for g in goals:
        fix(o, "point", g, m, EN=0, goalie=goalie)
fix("O53", "point", 1599, 281, EN=0, assist1="Will Weiler", goalie="Spencer Langrock")
# Order, period, and time -------------------------------------------------------------------------------------------------
fix("O19", "point", 1760, 311, period=3)
fix("O20", "point", 2636, 493, period=3)
fix("O21", "point", 1900, 345, period=2, time="18:45.000")
fix("O22", "point", 2354, 441, period=1)
fix("O23", "point", 1442, 250, time="01:00.000")
reorder("O24", 400, [2142, 2141])
fix("O25", "point", 2474, 461, time="04:06.000")
fix("O26", "point", 2748, 514, time="00:49.000")
fix("O27", "point", 2106, 394, time="14:42.000")
fix("O28", "point", 2817, 528, time="12:55.000")
fix("O29", "point", 2378, 445, time="18:21.000")
reorder("O30", 165, [948, 946, 947])
for g in range(1077, 1081):
    fix("O31", "point", g, 189, period=2)
fix("O58", "point", 1882, 342, time="17:20.000")
fix("O131", "point", 1649, 290, time="09:12.000")
fix("O132", "point", 1651, 290, time="00:17.000")
fix("O133", "point", 1652, 290, time="19:47.000")
fix("O134", "point", 1605, 283, time="14:47.000")
fix("O147", "point", 1592, 279, time="12:10.000")
fix("O147", "point", 1593, 279, time="00:21.000")
fix("O148", "point", 1597, 281, time="19:10.000", assist1="Brad Sarnell")
fix("O156", "point", 1921, 352, period=2, time=None)
fix("O156", "point", 1922, 352, time="02:38.000")
fix("O177", "point", 1868, 338, period=2, time="16:52.000")
fix("O177", "point", 1869, 338, time="13:40.000")
fix("O177", "point", 1870, 338, time="05:25.000")
for o, g, m, t in (("O179", 1855, 334, "05:27"), ("O180", 2207, 412, "01:54"), ("O187", 2029, 376, "16:15"), ("O206", 2231, 417, "06:52"),
                   ("O207", 2270, 425, "09:27"), ("O208", 2273, 426, "02:56"), ("O209", 2430, 454, "05:59"), ("O231", 2516, 469, "05:36"),
                   ("O232", 2627, 492, "01:48"), ("O233", 2675, 501, "17:46"), ("O234", 2756, 515, "13:58"), ("O252", 2826, 530, "12:10"),
                   ("O253", 2875, 539, "18:04")):
    fix(o, "point", g, m, time=t + ".000")
# Spring 2026, week 7, game 1: times, overtime, and the two goalies
for g in (2715, 2716, 2720):
    fix("O237", "point", g, 509, goalie="David Cook")
for g in (2717, 2718, 2719):
    fix("O237", "point", g, 509, goalie="Spencer Langrock")
for s, goalie in ((1440, "Spencer Langrock"), (1441, "David Cook"), (1442, "Spencer Langrock"), (1443, "David Cook")):
    fix("O237", "shot", s, 509, goalie=goalie)
fix("O230", "point", 2719, 509, time="08:49.000")
fix("O230", "point", 2720, 509, time="06:10.000")
fix("O32", "point", 2721, 509, period=3, time=None, goalie=None, EN=1, assist1="Alex Fletcher", assist2="John Bowman")   # SD: add Fletcher
# Scorers and assists -----------------------------------------------------------------------------------------------------
fix("O34", "point", 1859, 336, shooter="Will Eger")
fix("O35", "point", 2184, 408, shooter="John Lemen")
fix("O62", "point", 1890, 343, shooter="Brett Schneider")
fix("O65", "point", 1909, 349, shooter="Tim Kamphaus", assist1="Alex Fletcher")
fix("O65", "point", 1910, 349, shooter="Connor Rattey", assist1=None)
fix("O66", "point", 1559, 272, shooter="Jay Shalaty", period=2, time="09:33.000")
fix("O72", "point", 2151, 402, shooter="Vincent Angotti", assist1="David Horner", assist2="Brad Lintner")
fix("O77", "point", 1854, 334, shooter="Kasey Kirby")
fix("O135", "point", 1497, 261, assist1="Brett Schneider")
fix("O136", "point", 1619, 286, assist2="Connor Rattey")
fix("O154", "point", 1908, 349, assist1="Aaron Bill")
fix("O162", "point", 1751, 310, assist1="Tara Laux")
fix("O163", "point", 1761, 312, assist1="Alex Fletcher", assist2="Jay Shalaty")
fix("O166", "point", 1809, 324, assist1="Dan Negr\u00f3n")
fix("O166", "point", 1810, 324, assist1="Alex Fletcher")
fix("O166", "point", 1811, 324, assist1="Dave Laux")
fix("O166", "point", 1812, 324, assist1="Adam Goldstein")
fix("O168", "point", 1823, 326, assist1=None)
fix("O168", "point", 1824, 326, assist1="Scott Baker")
fix("O171", "point", 1832, 329, shooter="Adam Goldstein", time="12:26.000")
fix("O172", "point", 1879, 341, assist1="Spencer Langrock")
fix("O178", "point", 1869, 338, assist2="Vincent Angotti")
fix("O181", "point", 2144, 401, assist2="Mike Campbell")
fix("O182", "point", 1995, 367, assist1="Scott Baker", assist2="John Bowman")
fix("O183", "point", 2032, 377, assist1="Nathan Centofanti", assist2="Scott Baker")
fix("O185", "point", 2026, 375, assist2="Connor Rattey")
fix("O201", "point", 2105, 394, assist2="Vincent Angotti")
fix("O202", "point", 2277, 426, assist1=None)
fix("O203", "point", 2407, 451, assist1="Michelle Nudi")
fix("O204", "point", 2454, 459, assist2=None)
fix("O204", "point", 2455, 459, assist2="Mike Campbell")
fix("O224", "point", 2495, 466, assist1="Katy Meyvn")
fix("O225", "point", 2707, 507, assist2="Brad Sarnell")
fix("O225", "point", 2709, 507, assist2="Vincent Angotti")
fix("O242", "point", 2807, 524, assist2="Char Saintilus")
fix("O243", "point", 2323, 435, assist2="Kasey Kirby")
fix("O36", "penalty", 657, 363, offender="Colin Barrett")
for o, name in (("O34", "Will"), ("O36", "Collon?")):   # nothing refers to them now but their FREE AGENT roster spot
    p = pid(name)
    for table, columns in (("point", ("shooter", "assist1", "assist2", "goalie")), ("shot", ("goalie",)), ("penalty", ("offender", "server", "goalie"))):
        for column in columns:
            if c.execute('SELECT 1 FROM "%s" WHERE "%s" = ?' % (table, column), (p,)).fetchone():
                sys.exit("%s is still used; nothing changed" % name)
    drop(o, "player", p, name)
# Dates, times, and game numbers ------------------------------------------------------------------------------------------
for m in range(191, 203):
    fix("O37", "match", m, time="21:15" if m % 2 else "22:00")
for o, m, d in (("O38", 364, "2024-03-26"), ("O38", 365, "2024-03-26"), ("O39", 368, "2024-04-16"), ("O39", 369, "2024-04-16"), ("O216", 449, "2025-05-27")):
    fix(o, "match", m, date=d)
for o, a, b in (("O40", 346, 347), ("O41", 350, 351)):
    c.execute("UPDATE match SET game = 99 WHERE id = ?", (a,))   # a week can't have two games 2, even for a moment
    fix(o, "match", b, game=1)
    c.execute("UPDATE match SET game = 1 WHERE id = ?", (b,))
    c.execute("UPDATE match SET game = 2 WHERE id = ?", (a,))
    rows.append((o, "match", a, "game", 1, 2))
fix("O189", "match", 375, championship=0)
fix("O189", "match", 376, championship=1)
# Penalties ---------------------------------------------------------------------------------------------------------------
fix("O42", "penalty", 658, 366, offender="Spencer Langrock")
fix("O43", "penalty", 547, 216, offender="Bill Oehlschlager")
fix("O130", "penalty", 579, 250, time="08:31.000")
fix("O137", "penalty", 582, 253, time="11:11.000")
fix("O146", "penalty", 600, 275, period=2)
drop("O146", "penalty", 833, "Estimated penalty; the real one is Zohlen's, 600")
fix("O153", "penalty", 646, 347, foul="INTERFERENCE")
add("O155", "penalty", match=351, team=2, offender="Bill Oehlschlager", goalie="Patrick Joyce", foul="INTERFERENCE", duration=2, period=1, time="00:40.000", scored=0)
add("O157", "penalty", match=352, team=2, offender="Tom Zohlen", goalie="Patrick Joyce", foul="TRIPPING", duration=2, period=2, time="10:36.000", scored=0)
fix("O158", "penalty", 648, 353, time="04:47.000")
fix("O158", "point", 1929, 353, SH=0, EV=1)
fix("O160", "penalty", 650, 355, period=2)
fix("O161", "penalty", 613, 300, time="16:45.000")
fix("O165", "penalty", 630, 318, offender="Connor Rattey", time="10:40.000")
fix("O167", "penalty", 623, 311, server="Brad Sarnell")
fix("O167", "penalty", 631, 325, server="Dave Laux")
fix("O169", "penalty", 632, 326, time="06:20.000")
fix("O170", "penalty", 634, 327, offender="Dan Negr\u00f3n")
fix("O188", "penalty", 667, 376, period=1)
fix("O190", "penalty", 678, 385, period=1)
fix("O212", "penalty", 711, 426, period=1)
fix("O213", "penalty", 745, 455, time="03:40.000")
fix("O214", "penalty", 742, 451, time="14:30.000")
fix("O249", "penalty", 820, 541, foul="ROUGHING")
fix("O250", "penalty", 722, 436, scored=1)
fix("O251", "penalty", 837, 528, offender="BENCH", foul="TOO MANY MEN ON THE ICE")
for o, yes, no in (("O139", (579, 592, 593), (582, 587, 588, 590, 591, 594, 595)),
                   ("O173", (600, 601, 612, 616, 617, 644, 646, 649), (*range(596, 600), *range(602, 605), *range(613, 616), *range(618, 627), *range(628, 633), 635, 647, 648, 650)),
                   ("O191", (639, 643, 660, 665, 674, 681, 689, 690), (636, 637, 638, 640, 641, 659, 664, *range(666, 674), *range(675, 681))),
                   ("O215", (682, 684, 685), (683,))):
    for value, ids in ((1, yes), (0, no)):
        for p in ids:
            fix(o, "penalty", p, scored=value)
# Goalies and shots -------------------------------------------------------------------------------------------------------
for g in (2029, 2030, 2031):
    fix("O186", "point", g, 376, goalie="Patrick Joyce")
for s in (937, 938):
    fix("O186", "shot", s, 376, goalie="Patrick Joyce")
for s, goalie in ((843, "Patrick Joyce"), (844, "Patrick Joyce"), (845, "Jesse Lehman"), (846, "Jesse Lehman")):
    fix("O152", "shot", s, 347, goalie=goalie)
for o, m, team, goalie, sh, period in (("O138", 241, 1, "Sean Greeney", 23, None), ("O138", 241, 2, "Patrick Joyce", 10, None),
                                       ("O149", 281, 2, "Nathan Centofanti", 4, 1), ("O149", 281, 2, "Nathan Centofanti", 3, 2),
                                       ("O149", 281, 1, "Spencer Langrock", 11, 1), ("O149", 281, 1, "Spencer Langrock", 3, 2),
                                       ("O151", 344, 1, "Jesse Lehman", 15, None), ("O151", 344, 2, "Nathan Centofanti", 18, None),
                                       ("O220", 484, 2, None, 1, 2), ("O241", 445, 2, None, 1, 3), ("O241", 446, 1, None, 2, 3)):
    add(o, "shot", match=m, team=team, goalie=goalie, SH=sh, period=period)
shots("O150", 272, s638=8, s639=4, s640=5, s641=2)
shots("O159", 355, s878=4)
shots("O164", 312, s758=4)
shots("O184", 378, s946=9)
shots("O194", 397, s1010=1, s1011=5, s1012=13, s1013=7)
shots("O195", 398, s1015=2, s1017=8)
shots("O196", 429, s1116=1, s1117=7, s1118=1, s1119=6)
shots("O197", 427, s1110=5, s1111=3)
shots("O198", 449, s1196=7, s1197=9, s1198=7, s1199=11)
shots("O199", 461, s1244=9, s1245=7, s1246=7, s1247=5)
shots("O200", 400, s1022=6, s1024=7)
shots("O218", 481, s1325=9, s1326=6, s1327=4, s1328=5)
shots("O219", 501, s1407=1, s1408=4, s1409=4, s1410=3)
shots("O220", 484, s1339=4, s1340=7)
shots("O221", 480, s1323=2)
shots("O222", 483, s1336=9)
shots("O223", 477, s1312=9)
shots("O238", 541, s1568=2, s1569=6, s1570=5, s1571=4)
shots("O239", 517, s1474=9)
shots("O240", 518, s1476=8, s1477=16)
# Winter 2020, Sunday, March 1, 2020: two games from the email of March 5 --------------------------------------------------
RECAPS = ("""Gold came out firing on all cylinders, with two goals from [Stoutzenberger](Tim Stoutzenberger) and one from [Hauke](Nathan Hauke) in the first ten minutes. [Schneider](Brett Schneider) scored once for Navy before Gold netted two more, courtesy of [M. McVay](Michael McVay) and [Pawlo](Mike Pawlo). Navy's defense tightened up in the second half, but a [Sun](Charlie Sun) goal for Navy with one minute remaining wasn't enough to close the gap.""",
          """[Kamphaus](Tim Kamphaus) scored first for White halfway through the opening period. [Ferry](Danny Ferry) chipped in another before halftime to give White a 2-0 lead. White stayed hot in the second half, as [Docter](Benny Docter) scored his first career goal followed by second goals for [Kamphaus](Tim Kamphaus) and [Ferry](Danny Ferry). In the game's back stretch, [K. Kirby](Kasey Kirby) tallied twice for Gray and [Docter](Benny Docter) scored another.""")
GAMES = ((1, 130, 128, "21:00", [(2, "Tim Stoutzenberger", 1, None), (2, "Tim Stoutzenberger", 1, None), (2, "Nathan Hauke", 1, None), (1, "Brett Schneider", 1, None),
                                 (2, "Michael McVay", 1, None), (2, "Mike Pawlo", 1, None), (1, "Charlie Sun", 2, "01:00.000")]),
         (2, 127, 129, "22:00", [(1, "Tim Kamphaus", 1, None), (1, "Danny Ferry", 1, None), (1, "Benny Docter", 2, None), (1, "Tim Kamphaus", 2, None),
                                 (1, "Danny Ferry", 2, None), (2, "Kasey Kirby", 2, None), (2, "Kasey Kirby", 2, None), (1, "Benny Docter", 2, None)]))
for (game, home, away, time, goals), recap in zip(GAMES, RECAPS):
    recap = re.sub(r"\]\(([^)]*)\)", lambda x: "](player:%d)" % pid(x[1]), recap)
    m = add("O44", "match", season=29, home=home, away=away, rink=2, week=4, game=game, date="2020-03-01", time=time, recap=recap)
    for team, shooter, period, clock in goals:
        add("O44", "point", match=m, team=team, shooter=shooter, period=period, time=clock, EV=1)
# Team names --------------------------------------------------------------------------------------------------------------
for t, name in c.execute("SELECT id, name FROM team ORDER BY id").fetchall():
    clean = " ".join(name.split())
    if clean != name:
        fix("O45", "team", t, name=clean)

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
