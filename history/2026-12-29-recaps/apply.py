# apply.py STATS_SDB [RECAPS_CSV]
# Puts recaps in match.recap: one line per game in recaps.csv (match, email_date, recap). It checks that the game and
# every player linked as [Name](player:ID) exist, and changes nothing if one doesn't. Safe to run again.
import csv, os, re, sqlite3, sys
db, path = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'recaps.csv')
c = sqlite3.connect(db)
rows = list(csv.DictReader(open(path, encoding='utf-8', newline='')))
games = {r[0] for r in c.execute('SELECT id FROM match')}
players = {r[0] for r in c.execute('SELECT id FROM player')}
bad = [(r['match'], x) for r in rows for x in re.findall(r'\]\(player:(\d+)\)', r['recap']) if int(x) not in players]
bad += [(r['match'], 'no such game') for r in rows if int(r['match']) not in games]
if bad: sys.exit('Nothing changed: %s' % bad)
with c:
    for r in rows: c.execute('UPDATE match SET recap = ? WHERE id = ?', (r['recap'], int(r['match'])))
print(len(rows), 'recaps stored;', c.execute('SELECT COUNT(*) FROM match WHERE recap IS NOT NULL').fetchone()[0], 'games have one')
