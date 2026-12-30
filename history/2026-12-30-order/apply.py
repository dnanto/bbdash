"""The data correction of version 0.30.4, given by SD on December 30, 2026 (O94 of league-email-findings.xlsx): Hauke's first goal in
match 198 was at 7:08, not 17:08. Usage: python3 apply.py stats.sdb changes.csv"""
import csv
import sqlite3
import sys

c = sqlite3.connect(sys.argv[1])
c.execute("UPDATE point SET time = '07:08.000' WHERE id = 1117 AND match = 198 AND time = '17:08.000'")
if c.execute("SELECT changes()").fetchone()[0] != 1:
    sys.exit("goal 1117 is not as expected; nothing changed")
c.commit()
with open(sys.argv[2], "w", newline="", encoding="utf-8") as f:
    csv.writer(f).writerows([("issue", "table", "id", "column", "old", "new"), ("O94", "point", 1117, "time", "17:08.000", "07:08.000")])
