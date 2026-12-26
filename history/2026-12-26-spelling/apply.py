"""Team name spelling fixes of version 0.18.3, from SD's list. Usage: python3 apply.py stats.sdb"""
import sqlite3
import sys

FIXES = [
    (12, "Red Shirted Step Children", "Red-Shirted Stepchildren"),
    (19, "Tiger Upper Cut", "Tiger Uppercut"),
    (22, "Rippin and the Scorin", "Rippin' and the Scorin'"),
    (50, "Tyrannasexuals", "Tyrannosexuals"),
    (88, "Too Many Nicks on the Icefloor", "Too Many Nicks on the Ice Floor"),
    (129, "By the Power of Greyskull", "By the Power of Grayskull"),
    (152, "The Fightin Buscemis", "The Fightin' Buscemis"),
]
c = sqlite3.connect(sys.argv[1], isolation_level=None)
c.execute("BEGIN IMMEDIATE")
for team, old, new in FIXES:
    if c.execute("UPDATE team SET name = ? WHERE id = ? AND name = ?", (new, team, old)).rowcount != 1:
        sys.exit("team %d is not %r; nothing changed" % (team, old))
c.execute("COMMIT")
print(len(FIXES), "names changed")
