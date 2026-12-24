# The database

`stats.sdb` is the league's record. It is edited directly (update.R and the season workbooks were retired in December
2026). The four SQL files describe it, and running them in order on an empty file gives the same schema:

| File | What it holds |
|:--|:--|
| `table.sql` | The tables, with their keys and CHECK constraints. |
| `view.sql` | The base views the statistics start from (v_matchup, v_point, v_shot, v_penalty, v_played). |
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
- A match is between two different teams of the season it is recorded under. (`match_team_check`, `match_season_check`)
- A player is on one team per season; FREE AGENT counts as a team. (`roster_season_check`)

**Old season totals** (`legacy`)
- Only for seasons without game records. Always give the roster id; left empty, SQLite picks the next free number.
  (`legacy_season_insert`, `legacy_season_update`)

### How strength is judged
The clock counts down: a time is the time left in the period (`MM:SS.fff`). A penalty is running at a goal when it was
called earlier in the same period and hasn't expired, and a power-play goal ends a two-minute minor early. More running
penalties on the conceding side means PP, more on the scoring side SH, an equal number (one each, say) EV. At the exact
second a penalty starts or ends, either reading is accepted. Goals with no time or period, games with a penalty that
has no time, and goals in a period that a penalty from the previous period may reach are not judged (period lengths
aren't recorded). `v_point_strength` shows the expected strength of every goal.

## Entering a game
Enter the match, then its penalties, then its goals in clock order (period 1 first, the largest time first). A goal is
checked against the penalties already there, and a power-play goal can end a minor early, which changes the next
goal's strength. A correction that needs a penalty and a goal changed together is refused whichever goes first:
do both in one transaction with the triggers dropped, then run `trigger.sql` again and check that
`SELECT COUNT(*) FROM v_point_strength_issue` is 0.

Placeholders: UNKNOWN for a player who wasn't written down, BENCH (player 34) as the offender of a bench penalty.
`penalty.scored` is 1 when a goal by either team was scored while the penalty ran.
`shot.team` is the side that took the shots (since Summer 2019; up to Winter 2018 it is the goalie's own side, and `v_shot`
turns those around). `penalty.goalie` is the penalised team's own goalie.

## Tools (in `../tools`)
    python3 tools/test_triggers.py db/stats.sdb                  # tries 21 good and bad edits on a copy; all should PASS
    python3 tools/audit_findings.py db/stats.sdb audit.csv       # errors no rule catches yet, and the record-keeping gaps
    python3 tools/strength_report.py db/stats.sdb strength.csv   # goals whose strength doesn't fit (0 today)
    python3 tools/rebuild_db.py db/stats.sdb /tmp/new db         # new /tmp/new/stats.sdb from the SQL files + this data
All of them leave `stats.sdb` unchanged. Use `rebuild_db.py` after changing a table in `table.sql` (SQLite can't add a
CHECK to an existing table): it creates the tables, copies every row, then adds the triggers. The output folder must
not be `db/` itself. A new column needs adding to the copy step by hand.

To change the statistics, edit `stats.sql` and run it against the database (it drops and recreates its views); then
rebuild the site with `site-source/build.py`.
