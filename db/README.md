# The database

`stats.sdb` is the league's record. It is edited directly (update.R and the season workbooks were retired in December
2026). The four SQL files describe it, and running them in order on an empty file gives the same schema:

| File | What it holds |
|:--|:--|
| `table.sql` | The tables, with their keys and CHECK constraints. |
| `view.sql` | The base views the statistics start from (v_matchup, v_point, v_shot, v_penalty, v_played, v_official). |
| `stats.sql` | Every statistic on the site as a view (its first comment block explains the layers), plus the goal strength views used by the triggers. |
| `trigger.sql` | The triggers. Run it last; it can be re-run. |

## What the database refuses

A change that breaks one of these rules is refused with a message, and nothing is saved.

**Goals** (`point`)
- Exactly one of EV, PP and SH; EN (empty net) may go with any of them. (`ck_point_strength`)
- An empty-net goal has no goalie. (`ck_point_en_goalie`)
- An assist can't be the shooter, the other assist or the goalie scored on, and a second assist needs a first. A goalie
  may be the shooter. UNKNOWN (player 388) may fill several roles. (`ck_point_people`)
- A goalie can't be scored on by both teams in the same period of a game. Switching sides between periods, and several
  goalies for one team, are fine. UNKNOWN is exempt. (`point_goalie_side_insert`, `point_goalie_side_update`)
- The strength must fit the penalties running at that moment. (`point_strength_insert`, `point_strength_update`)

**Penalties** (`penalty`)
- Adding, moving or deleting a penalty can't leave a goal in that game with a strength the penalties no longer support.
  (`penalty_strength_insert`, `penalty_strength_update`, `penalty_strength_delete`)

**Matches and rosters**
- A match is between two different teams of the season it is recorded under. (`match_team_check`, `match_season_check`,
  and `match_team_update`, `match_season_update` for a match that is changed)
- `match.played` is 0 or 1, and can't go back to 0 while the game has goals, shots, or penalties. (`match_played_update`)
- `match.recap` is empty (NULL) or has text, never an empty string.
- `match.referee1`, `referee2`, and `scorekeeper1` to `scorekeeper3` are players or empty, filled in from the first column on, and
  nobody twice in one role. (`ck_match_referees`, `ck_match_scorekeepers`) A player named there can't be deleted: when two players
  are merged, change these columns first.
- A player is on one team per season; FREE AGENT counts as a team. (`roster_season_check`)

**Old season totals** (`legacy`)
- Only for seasons without game records. Always give the roster id; left empty, SQLite picks the next free number.
  (`legacy_season_insert`, `legacy_season_update`)

### How strength is judged
The clock counts down: a time is the time left in the period (`MM:SS.fff`). A penalty is running at a goal when it was
called earlier in the same period and hasn't expired, and a power-play goal ends one two-minute minor early (the one that
would run out first). More running
penalties on the conceding side means PP, more on the scoring side SH, an equal number (one each, say) EV. At the exact
second a penalty starts or ends, either reading is accepted. Goals with no time or period, games with a penalty that
has no time, and goals in a period that a penalty from the previous period may reach are not judged (period lengths
aren't recorded). `v_point_strength` shows the expected strength of every goal.

## Adding or changing a season
The site's New season page (under Manage) makes a SQL file from the teams, rosters, captains, and schedule someone fills in. To run it:

    cp stats.sdb stats-backup.sdb
    sqlite3 stats.sdb < spring-2027-session-1.sql

It ends with "Done: ... is added." If something doesn't fit (the season exists already, a player's name was changed since
the file was made), it says why and changes nothing. The checks and triggers above apply to it too. It works the same in DB Browser
for SQLite (Execute SQL, then Write Changes). Read the file first: it is plain SQL with a comment on each step. Then
rebuild the site.

## Scheduled and played games
A new match has `played` = 0: the site lists it as "Upcoming", or "Awaiting result" once its date has passed, and no
statistic counts it. The first goal, shot, or penalty entered for it sets `played` to 1, so there is nothing else to do. Only
a game with nothing to record needs it by hand: `UPDATE match SET played = 1 WHERE id = ...`. If a game is called off, change its
date or delete the match.

## Entering a game
The site's Record a game page (under Manage) makes a SQL file from one game's goalies, shots, penalties, and goals. Run it like a
season's file, one file for each game, in any order:

    cp stats.sdb stats-backup.sdb
    sqlite3 stats.sdb < winter-2027-session-1-week-4-game-1.sql

It adds the game if it isn't on the schedule, adds new players, and sets `played`. It refuses a game that is already recorded. For a
championship game it also sets `match.championship` and `team.champion`; add the champion to champions.xlsx too. Then rebuild the site.

### By hand
Find the match in the schedule (or add it), then enter its penalties, then its goals in clock order (period 1 first, the largest time first). A goal is
checked against the penalties already there, and a power-play goal can end a minor early, which changes the next
goal's strength. A correction that needs a penalty and a goal changed together is refused whichever goes first:
do both in one transaction with the triggers dropped, then run `trigger.sql` again and check that
`SELECT COUNT(*) FROM v_point_strength_issue` is 0.

Placeholders: UNKNOWN for a player who wasn't written down, BENCH (player 34) as the offender of a bench penalty.
`penalty.scored` is 1 when a goal by either team was scored while the penalty ran.
`shot.team` is the side that took the shots (since Summer 2019; up to Winter 2018 it is the goalie's own side, and `v_shot`
turns those around). `penalty.goalie` is the penalised team's own goalie.

### A game's referees and scorekeepers

The Record a game page asks for them. By hand:

    UPDATE match SET referee1 = (SELECT id FROM player WHERE name = 'Tom Zohlen') WHERE id = 548;

### A game's recap
`match.recap` holds the story of the game from the league email; the site shows it above the match card. Write a player's name as
`[Kirby](player:ID)`, ID being `player.id`, to link it to their profile. A blank line starts a new paragraph. For one game:

    UPDATE match SET recap = '[Kirby](player:ID) opened the scoring ...' WHERE id = 545;

For several, make a table like `history/2026-12-29-recaps/recaps.csv` (match, email_date, recap) and run
`python3 history/2026-12-29-recaps/apply.py db/stats.sdb new-recaps.csv`. It refuses a game or player that doesn't exist. If a player is
merged into another, change their ID in the recaps too; a name whose ID is gone shows as plain text.

## Tools (in `../tools`)
    python3 tools/test_triggers.py db/stats.sdb                  # tries 31 good and bad edits on a copy; all should PASS
    python3 tools/audit_findings.py db/stats.sdb audit.csv       # errors no rule catches yet, and the record-keeping gaps
    python3 tools/strength_report.py db/stats.sdb strength.csv   # goals whose strength doesn't fit (0 today)
    python3 tools/rebuild_db.py db/stats.sdb /tmp/new db         # new /tmp/new/stats.sdb from the SQL files + this data
All of them leave `stats.sdb` unchanged. Use `rebuild_db.py` after changing a table in `table.sql` (SQLite can't add a
CHECK to an existing table): it creates the tables, copies every row, then adds the triggers. The output folder must
not be `db/` itself. A column that the old database doesn't have gets its default value.

To change the statistics, edit `stats.sql` and run it against the database (it drops and recreates its views); then
rebuild the site with `site-source/build.py`.
