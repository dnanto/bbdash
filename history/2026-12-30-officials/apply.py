"""Version 0.31.0: the referees and scorekeepers of the games, from officials.csv (made from the sheet "Referees and scorekeepers"
of league-email-findings.xlsx). Usage: python3 apply.py stats.sdb, a database that has the columns match.referee1 to scorekeeper3
(tools/rebuild_db.py adds them to an older one). Rows are found by match.id and people by name. All or nothing.
Where a scoresheet names the people, it is followed; otherwise the assignment in the league email. An emailed name is left out
when it was only a backup or an option, or when that person has a goal, assist, penalty, or time in net in the same game."""
import csv, os, sqlite3, sys
c = sqlite3.connect(sys.argv[1]); c.execute('PRAGMA foreign_keys = ON')
ids = dict(c.execute('SELECT name, id FROM player')); F = ['referee1', 'referee2', 'scorekeeper1', 'scorekeeper2', 'scorekeeper3']; n = 0
with c:
    for r in csv.DictReader(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'officials.csv'), encoding='utf-8')):
        n += c.execute('UPDATE match SET ' + ', '.join(f + ' = ?' for f in F) + ' WHERE id = ? AND played = 1', [ids[r[f]] if r[f] else None for f in F] + [int(r['match'])]).rowcount
print(n, 'games')
