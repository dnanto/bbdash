"""The data correction of version 0.30.5, approved by SD on December 30, 2026 (O144 of league-email-findings.xlsx): Orange had 9 shots in
the first period of match 249, not 8. Usage: python3 apply.py stats.sdb changes.csv"""
import csv
import sqlite3
import sys

c = sqlite3.connect(sys.argv[1])
c.execute("UPDATE shot SET SH = 9 WHERE id = 570 AND match = 249 AND SH = 8")
if c.execute("SELECT changes()").fetchone()[0] != 1:
    sys.exit("shot 570 is not as expected; nothing changed")
c.commit()
with open(sys.argv[2], "w", newline="", encoding="utf-8") as f:
    csv.writer(f).writerows([("issue", "table", "id", "column", "old", "new"), ("O144", "shot", 570, "SH", 8, 9)])
