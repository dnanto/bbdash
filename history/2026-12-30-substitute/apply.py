"""The data addition of version 0.30.6, decided by SD on December 30, 2026 (O91 of league-email-findings.xlsx): Ryan Schradin played in
goal for four teams in 2014 Winter without a roster spot, so Schradin is entered as a substitute, on a FREE AGENT team. The four lines
are in ../2026-12-23-sub-stats/unmatched-lines.csv: Nudi Bar 1-0 (1 goal against), Red Barons 1-0 (2), Connect Four Loko 1-0 (2), and
Snowballin' 1-1 (4). The team's record in legacy_record is the sum, so that the site counts these 5 games and not the usual 8.
Usage: python3 apply.py stats.sdb changes.csv"""
import csv
import sqlite3
import sys

SEASON, PLAYER, TEAM = 13, 331, "FREE AGENT 2014-24-1"
c = sqlite3.connect(sys.argv[1])
c.execute("PRAGMA foreign_keys = ON")
if c.execute("SELECT year, season, session FROM season WHERE id = ?", (SEASON,)).fetchone() != (2014, 24, 1):
    sys.exit("season 13 is not 2014 Winter; nothing changed")
if c.execute("SELECT name FROM player WHERE id = ?", (PLAYER,)).fetchone() != ("Ryan Schradin",):
    sys.exit("player 331 is not Ryan Schradin; nothing changed")
if c.execute("SELECT 1 FROM team WHERE season = ? AND name LIKE 'FREE AGENT%'", (SEASON,)).fetchone():
    sys.exit("this season already has a FREE AGENT team; nothing changed")
team = c.execute("INSERT INTO team (season, name, color) VALUES (?, ?, 'purple')", (SEASON, TEAM)).lastrowid
spot = c.execute("INSERT INTO roster (team, player) VALUES (?, ?)", (team, PLAYER)).lastrowid
c.execute("INSERT INTO legacy (roster, W, L, GA) VALUES (?, 4, 1, 9)", (spot,))
c.execute('INSERT INTO legacy_record (team, W, L, "T") VALUES (?, 4, 1, 0)', (team,))
c.commit()
with open(sys.argv[2], "w", newline="", encoding="utf-8") as f:
    csv.writer(f).writerows([("issue", "table", "id", "column", "old", "new"), ("O91", "team", team, "row", None, "season 13; name %s; color purple" % TEAM),
                             ("O91", "roster", spot, "row", None, "team %d; player Ryan Schradin" % team),
                             ("O91", "legacy", spot, "row", None, "W 4; L 1; GA 9"), ("O91", "legacy_record", team, "row", None, "W 4; L 1; T 0")])
