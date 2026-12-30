"""Version 0.31.2: 38 recaps (recaps.csv) and the referees and scorekeepers of 90 games (officials.csv) from the second batch of league
messages, March 2014 to December 2016. Usage: python3 apply.py stats.sdb
Games are found by match.id, people by name. It only fills in what is empty, and changes nothing if a game or a player doesn't exist.
An emailed name is left out when it was only a backup or an option, or when that person has a goal, assist, penalty, or time in net
in the same game."""
import csv, os, re, sqlite3, sys
here = os.path.dirname(os.path.abspath(__file__)); read = lambda f: list(csv.DictReader(open(os.path.join(here, f), encoding='utf-8', newline='')))
c = sqlite3.connect(sys.argv[1]); c.execute('PRAGMA foreign_keys = ON')
name = dict(c.execute('SELECT name, id FROM player')); ids = set(name.values()); F = ['referee1', 'referee2', 'scorekeeper1', 'scorekeeper2', 'scorekeeper3']
recaps, officials = read('recaps.csv'), read('officials.csv')
bad = [r['match'] for r in recaps for x in re.findall(r'\]\(player:(\d+)\)', r['recap']) if int(x) not in ids] + [(r['match'], r[f]) for r in officials for f in F if r[f] and r[f] not in name]
if bad: sys.exit('Nothing changed: %s' % bad)
with c:
    for r in recaps:
        assert c.execute('UPDATE match SET recap = ? WHERE id = ? AND played = 1 AND recap IS NULL', (r['recap'], int(r['match']))).rowcount == 1, r['match']
    for r in officials:
        assert c.execute('UPDATE match SET ' + ', '.join(f + ' = ?' for f in F) + ' WHERE id = ? AND played = 1 AND referee1 IS NULL AND scorekeeper1 IS NULL', [name[r[f]] if r[f] else None for f in F] + [int(r['match'])]).rowcount == 1, r['match']
print(len(recaps), 'recaps and the officials of', len(officials), 'games entered')
