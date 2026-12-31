# test_triggers.py stats.sdb : tries edits that the checks and triggers must block or allow, on a copy, and undoes each.
# Prints PASS/FAIL per test; exits 1 if any fail. The database file is not changed.
import sqlite3, sys, shutil, tempfile, os
tmp = os.path.join(tempfile.mkdtemp(), 'test.sdb'); shutil.copy(sys.argv[1], tmp)
c = sqlite3.connect(tmp, isolation_level=None); c.execute('PRAGMA foreign_keys = ON')
one = lambda q, *a: c.execute(q, a).fetchone()
UNKNOWN = one("SELECT id FROM player WHERE name = 'UNKNOWN'")[0]
# a checked power-play goal, and the penalty it depends on
pp = one("SELECT s.id, s.match FROM v_point_strength s JOIN point p ON p.id = s.id WHERE s.checked = 1 AND p.PP = 1 AND s.expected = 'PP' LIMIT 1")
pen = one("""SELECT q.id FROM penalty q JOIN point p ON p.match = q.match AND p.period = q.period
             WHERE p.id = ? AND q.team != p.team ORDER BY q.id LIMIT 1""", pp[0])
ev = one("SELECT s.id FROM v_point_strength s JOIN point p ON p.id = s.id WHERE s.checked = 1 AND s.expected = 'EV' AND p.assist1 IS NOT NULL AND p.assist2 IS NOT NULL AND p.goalie IS NOT NULL AND p.goalie != ? LIMIT 1", UNKNOWN)[0]
g = one("SELECT id, match, team, period, goalie FROM point WHERE id = ?", ev)
pair = one("""SELECT a.id, b.goalie FROM point a JOIN point b ON b.match = a.match AND b.period = a.period AND b.team != a.team
              WHERE a.goalie IS NOT NULL AND b.goalie IS NOT NULL AND b.goalie != ? AND a.goalie != b.goalie LIMIT 1""", UNKNOWN)
team_a, team_b = one("SELECT home, away FROM match WHERE id = ?", g[1])
roster = one("SELECT r.player, t.season FROM roster r JOIN team t ON t.id = r.team WHERE t.id = ? LIMIT 1", team_a)
other_team = one("SELECT id FROM team WHERE season = ? AND id NOT IN (SELECT team FROM roster WHERE player = ?) LIMIT 1", roster[1], roster[0])[0]
tests = [
  # (name, SQL, should it be allowed?)
  ('two strength flags',             f'UPDATE point SET EV = 1, PP = 1 WHERE id = {ev}', False),
  ('no strength flag',               f'UPDATE point SET EV = 0 WHERE id = {ev}', False),
  ('empty net with a goalie',        f'UPDATE point SET EN = 1 WHERE id = {ev}', False),
  ('assist1 = shooter',              f'UPDATE point SET assist1 = shooter WHERE id = {ev}', False),
  ('assist2 = assist1',              f'UPDATE point SET assist2 = assist1 WHERE id = {ev}', False),
  ('assist1 = goalie scored on',     f'UPDATE point SET assist1 = goalie WHERE id = {ev}', False),
  ('assist2 without assist1',        f'UPDATE point SET assist1 = NULL WHERE id = {ev}', False),
  ('goalie may be the shooter',      f'UPDATE point SET goalie = shooter WHERE id = {ev}', True),
  ('UNKNOWN in several roles',       f'UPDATE point SET shooter = {UNKNOWN}, assist1 = {UNKNOWN}, assist2 = {UNKNOWN} WHERE id = {ev}', True),
  ('drop the second assist',         f'UPDATE point SET assist2 = NULL WHERE id = {ev}', True),
  ('EV goal marked PP',              f'UPDATE point SET EV = 0, PP = 1 WHERE id = {ev}', False),
  ('PP goal marked EV',              f'UPDATE point SET EV = 1, PP = 0 WHERE id = {pp[0]}', False),
  ('delete the penalty a PP needs',  f'DELETE FROM penalty WHERE id = {pen[0]}', False),
  ('EN added to a goal with no goalie', f'UPDATE point SET goalie = NULL, EN = 1 WHERE id = {ev}', True),
]
tests += [
  ('goalie scored on by both teams', f'UPDATE point SET goalie = {pair[1]} WHERE id = {pair[0]}', False),
  ('UNKNOWN goalie on both sides',   f'UPDATE point SET goalie = {UNKNOWN} WHERE match = {g[1]} AND period = {g[3]} AND EN = 0', True),
  ('match with the same team twice', f'INSERT INTO match (season, home, away, week, game) VALUES ({roster[1]}, {team_a}, {team_a}, 99, 1)', False),
  ('player on two teams in a season', f'INSERT INTO roster (team, player) VALUES ({other_team}, {roster[0]})', False),
]
game_spot = one("SELECT r.id FROM roster r JOIN team t ON t.id = r.team WHERE t.season IN (SELECT season FROM match) ORDER BY r.id LIMIT 1")[0]
old_spot = one("""SELECT r.id FROM roster r JOIN team t ON t.id = r.team WHERE t.season NOT IN (SELECT season FROM match)
                  AND r.id NOT IN (SELECT roster FROM legacy) LIMIT 1""")
some_legacy = one("SELECT roster FROM legacy LIMIT 1")[0]
tests += [
  ('old total in a season with games', f'INSERT INTO legacy (roster, G) VALUES ({game_spot}, 1)', False),
  ('old total moved to such a season', f'UPDATE legacy SET roster = {game_spot} WHERE roster = {some_legacy}', False),
  ('old total corrected',              f'UPDATE legacy SET G = G + 1 WHERE roster = {some_legacy}', True),
]
if old_spot: tests += [('old total in a season without games', f'INSERT INTO legacy (roster, G) VALUES ({old_spot[0]}, 1)', True)]
# scheduled and played games: each test leaves a query that must be true afterwards
pl = one("SELECT player FROM roster WHERE team = ? LIMIT 1", team_a)[0]
new = f"INSERT INTO match (season, home, away, week, game) VALUES ({roster[1]}, {team_a}, {team_b}, 99, 1)"
rec = {'goal':    f"INSERT INTO point (match, team, shooter, EV) SELECT id, 1, {pl}, 1 FROM match WHERE week = 99",
       'shots':   f"INSERT INTO shot (match, team, goalie, period, SH) SELECT id, 1, {pl}, 1, 5 FROM match WHERE week = 99",
       'penalty': f"INSERT INTO penalty (match, team, offender, foul, duration) SELECT id, 1, {pl}, (SELECT MIN(id) FROM foul), 2 FROM match WHERE week = 99"}
other_season = one("SELECT id FROM team WHERE season != ? LIMIT 1", roster[1])[0]
is_played = 'SELECT played = 1 FROM match WHERE week = 99'
tests += [('new match starts as scheduled', new, True, 'SELECT played = 0 FROM match WHERE week = 99'),
          ('scheduled match is not a game played', new, True, f'SELECT COUNT(*) = 0 FROM v_result WHERE match_id = (SELECT id FROM match WHERE week = 99)')]
tests += [(f'first {k} makes it played', [new, sql], True, is_played) for k, sql in rec.items()]
tests += [
  ('played set by hand (a 0-0 game)', [new, 'UPDATE match SET played = 1 WHERE week = 99'], True, is_played),
  ('played taken off a game with goals', f'UPDATE match SET played = 0 WHERE id = {g[1]}', False),
  ('played = 2',                      f'UPDATE match SET played = 2 WHERE id = {g[1]}', False),
  ('match changed to one team twice', f'UPDATE match SET away = home WHERE id = {g[1]}', False),
  ('match moved to a team of another season', f'UPDATE match SET away = {other_season} WHERE id = {g[1]}', False),
]
# referees and scorekeepers: players, filled in from the first column on, nobody twice in the same role
p1, p2 = [r[0] for r in c.execute("SELECT id FROM player ORDER BY id LIMIT 2")]
def officials(**k):
    v = {f: k.get(f, 'NULL') for f in ('referee1', 'referee2', 'scorekeeper1', 'scorekeeper2', 'scorekeeper3')}
    return 'UPDATE match SET ' + ', '.join(f'{f} = {x}' for f, x in v.items()) + f' WHERE id = {g[1]}'
tests += [
  ('two referees and a scorekeeper',  officials(referee1=p1, referee2=p2, scorekeeper1=p1), True, f"SELECT COUNT(*) = 3 FROM v_official WHERE match_id = {g[1]}"),
  ('second referee without a first',  officials(referee2=p2), False),
  ('same referee twice',              officials(referee1=p1, referee2=p1), False),
  ('third scorekeeper without a second', officials(scorekeeper1=p1, scorekeeper3=p2), False),
  ('same scorekeeper twice',          officials(scorekeeper1=p1, scorekeeper2=p2, scorekeeper3=p1), False),
  ('referee who is not a player',     officials(referee1=999999), False),
]
# a team two players short: a power-play goal ends only the minor that would run out first
foe = one("SELECT player FROM roster WHERE team = ? LIMIT 1", team_b)[0]
minor = lambda t: f"INSERT INTO penalty (match, team, offender, foul, duration, period, time) SELECT id, 2, {foe}, (SELECT MIN(id) FROM foul), 2, 1, '{t}' FROM match WHERE week = 99"
goal = lambda t, k: f"INSERT INTO point (match, team, shooter, period, time, {k}) SELECT id, 1, {pl}, 1, '{t}', 1 FROM match WHERE week = 99"
two = [new, minor('10:00.000'), minor('09:30.000'), goal('09:00.000', 'PP')]
tests += [
  ('second power-play goal of a 5-on-3', two + [goal('08:30.000', 'PP')], True),
  ('second goal of a 5-on-3 marked EV', two + [goal('08:30.000', 'EV')], False),
  ('third power-play goal of a 5-on-3', two + [goal('08:30.000', 'PP'), goal('08:15.000', 'PP')], False),
  ('goal after both minors ended',    two + [goal('08:30.000', 'PP'), goal('08:15.000', 'EV')], True),
  ('the minor that started first ends first', two + [goal('07:45.000', 'PP')], True),
  ('goal after a single minor ended', [new, minor('10:00.000'), goal('09:00.000', 'PP'), goal('08:30.000', 'PP')], False),
]
bad = 0
for name, sql, ok, *after in tests:
    c.execute('SAVEPOINT t')
    try:
        for q in [sql] if isinstance(sql, str) else sql: c.execute(q)
        res, err = True, ''
    except sqlite3.DatabaseError as e: res, err = False, str(e)
    if res and after and not one(after[0])[0]: res, err = None, 'allowed, but the result is wrong'
    c.execute('ROLLBACK TO t'); c.execute('RELEASE t')
    good = res == ok; bad += not good
    print('PASS' if good else 'FAIL', '-', name, '(allowed)' if res else '(blocked: %s)' % err)
print('%d of %d passed' % (len(tests) - bad, len(tests)))
sys.exit(1 if bad else 0)
