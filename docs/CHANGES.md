# Versioning

BB Dash has a version number, MAJOR.MINOR.PATCH, starting at 0.0.1 on 2026-12-19. It is kept in
`site-source/VERSION`, and the site shows it in the footer of every page and beside "data updated". The version goes up
by one part with each published change. Raise PATCH for data corrections, new games and renames. Raise MINOR for
new pages, statistics or features. Raise MAJOR for a schema change that old tools or bookmarks can't handle. After
changing VERSION, rebuild the site and start a `# Version X.Y.Z (date)` section at the end of this file. Entries
before 0.0.1 have no version.

# Fix list

## Database
- `table.sql`: `match.time` check used `strftime('%H:%S', ...)`, now `'%H:%M'`.
- `table.sql`: new `ck_point_en_goalie` check: `EN == 0 OR goalie IS NULL` (empty-net goals have no opposing goalie).
- `trigger.sql`: `match_season_check` compared `team.name` to an integer id and never fired. It now checks both teams' season against `match.season`.
- `trigger.sql` / `post_migrate.sql`: new `roster_season_check` trigger blocks a second team for the same player in a season (created after the repairs).
- `view.sql`: `v_matchup` no longer uses `SELECT *` inside the `UNION`; now `UNION ALL` with explicit columns.
- `post_migrate.sql` (new, run from `update.sh` after `migrate.R`): roster repairs (see ROSTER_CHANGES.md) and nulling the goalie on EN goals.
- `stats.sdb`: upgraded in place to the new schema. 89 EN goals had their goalie cleared; 1 team added (id 1000, because the workbooks hard-code team ids from 191 up); 1 roster row removed; 1 team moved to session 2.

## Pipeline
- `migrate.R`: FREE AGENT teams keep the session in their name; EN goals get a NULL goalie.
- `update.R` / `update.Rmd`: EN goals get a NULL goalie (the 2025-2027 workbooks have 21 EN goals with a goalie; the workbooks themselves were not edited).
- `update.sh`: runs `post_migrate.sql` after `migrate.R`.

## Site code
- `season.Rmd`, `index.Rmd`, `career.Rmd`: game-winning goal is the winning team's (loser's total + 1)th goal; tied games have none.
  Old logic gave 543 GWGs for 475 decided games, many to the losing team; new logic gives 475, one per decided game.
- `season.Rmd`: RECORD table gains an OTL column (a loss where the game-winning goal was after period 2; L still counts every loss).
- `index.Rmd`: PPP and SHP now include legacy PPG/PPA/SHG/SHA.
- All three: goal-type labels (PP/SH/EN) are built with explicit logical indexing.

## Tested / not tested
- Tested: the whole `update.sh` rebuild, including all nine `update.R` runs, with integrity and foreign-key checks; the result matches the shipped `stats.sdb` in row counts, goal and shot totals and rosters. `update.R` was run with a small stand-in for `openxlsx2` (read via `readxl`), which trims trailing spaces in team names; your real run keeps them. Also tested: re-running `post_migrate.sql`, the GWG/OTL/label logic in R against the real data, and that all `.R`/`.Rmd` files parse.
- Not tested: rendering the site (needs `huxtable` and `visNetwork`, so the `.Rmd` changes were only run piecewise). `site/` is the old build and is stale until you run `build.sh`.

## Noticed, not changed
- 11 goals have no goal-type flag and 2 are flagged both EV and PP.
- `point` has no unique key, so re-running `update.R` for a season you already loaded would duplicate its points; the full rebuild avoids this.
- `career.Rmd` looks like an older scratch copy of the career tab in `index.Rmd` and still sums goal-type flags to get G.

# Site redesign

New files: `site.R` (shared helpers), `site.css`, `head.html`, `nav-root.html`, `nav-season.html`, `footer.html`, `glossary.Rmd`.

- Header bar (Home, Seasons, Glossary), breadcrumb and previous/next season links, real page titles, language and favicon.
- Home page (`index.Rmd`): current-season standings, latest results, points leaders and season chips, above the season grid and all-time tabs.
- Season tabs are one bar: Standings, Results, Matches, Runners, Goalies, Penalties, Assist network. Week and game tabs read "Week 1" and "Game 1".
- Team colours are a dot next to the team name; text on coloured cells is light or dark automatically (`footer.html`).
- Match cards: title is "Rink | Tue, Dec 1, 9:30 PM", game clock is `0:09`, no internal match id.
- Season pages share one asset folder (`site/season/lib`), the home and glossary pages use `site/lib`; `site.css` is copied to `site/`. `build.sh` does all of this. Keep the `site/` folder together when moving it.
- `build.R` sets each page's title. `build.sh` also builds the glossary and now calls `Rscript` (was `RScript`, which only works on case-insensitive file systems).

Not changed: the match card keeps its old table layout; the assist network is unchanged. Its edge labels are the order of each assist (1 to 14 in Winter 2027), not assist counts, and every edge has the same width. That was already the case before the redesign.

# Statistics, champion ordering and tab names

New file: `stats.R` (all statistics, as plain functions over the `v_*` views). `site.R` loads it.

- **Standings** (`RECORD` tab): GP, W, T, L, OTL, GF, GA, DIFF. The champion and runner-up (winner and loser of the championship game, the second-to-last game of seasons with 8+ games) are listed first with a label, then the rest by wins, fewest losses, most ties, goal difference. No champion is shown while a season is in progress (last game less than 21 days ago) or when the championship game was tied. The `RESULTS` tab labels the championship and consolation games. The home page standings follow the same rules.
- **Team stats** tab: record in one-goal games, record when scoring first, comeback wins, shots for/against, shot share, shooting %, save %, PDO, power-play goals/opportunities/%, penalty kill %.
- **Runners**: `BASIC`/`POINT` is now `SUMMARY` and `ADVANCED` is now `SITUATIONAL` (season view and home page). New `MOMENTS` (primary points, opening, tying and go-ahead goals, unassisted goals, games with a point, multi-goal games, hat tricks, multi-point games) and `PER GAME` (G, A, P, primary points and PIM per game, share of games with a point) tabs.
- **Goalies**: GP, shots, saves, goals against, save %, GAA, shots per game, shutouts. Save % is total saves over total shots, not the average of game percentages.
- Column headings show a short definition when hovered. The glossary lists every new stat and an "Assumptions" section; each new table also carries its own assumptions note.

Assumptions (also on the site): per-game rates assume every player played every game of their assigned team (free agents get none; the share of games with a point is capped at 100%); goals were entered in the order they were scored; unassisted means no assist recorded; shot stats use only games with shots recorded for both teams; power-play stats use only games with a recorded penalty and count each penalty as one opportunity; a goalie played a game if the shot, goal or penalty tables name them; legacy season totals are not part of game-by-game stats.

Checked against independent SQL: champions and runners-up for all 32 decided championships, hat-trick and two-goal-game counts, power-play opportunities. Of the 41 season pages: 32 show a champion, 2 have a tied championship game, 6 are short seasons and 1 is in progress.

# Paging, N/A, glossary formulas and games played

- **PK% header:** the column help text contained an apostrophe that broke the quoted `title` attribute, so the header rendered garbled. `abbr()` in `site.R` now escapes the text and double-quotes the attribute.
- **Paging:** every stats table (`dt_opts()` in `site.R`) pages at 25 rows with a 10/25/50/100/All selector and keeps search and sorting.
- **0 and N/A:** a count that was not recorded is 0 (goals, assists, points, penalty minutes, moments). A value that cannot be calculated is N/A: rates with zero games, shot and save figures for games without shot rows, percentages with a zero denominator, unknown game times, and teams with no name or colour. Empty cells in DataTables display "N/A" and sort lowest. The footer says "A count of 0 means none was recorded; N/A means the value cannot be calculated."
- **Assists:** a goal with no assists listed is treated as unassisted. The site no longer suggests an assist may have been forgotten (notes, glossary and the "Share of goals with no assists" stat).
- **Games played:** new view `v_played` (in `view.sql` and added to `stats.sdb`): a player's games are the union of every game of their assigned team and every game where they are named in a goal, assist, goalie, shot or penalty record. This counts substitute games, and free agents now get per-game rates. The share of games with a point is no longer capped, and none exceeds 100%. Minimum-games cutoffs are 50% of the longest team schedule (season pages) and 20 games (home page).
- **Glossary:** each table has a "Calculation" column with the formula in MathML (sums, Iverson brackets, ratios); no JavaScript or CDN is needed. The Assumptions section was rewritten for the new definitions.
- **Build:** season and home pages no longer load MathJax from a CDN, and pandoc no longer reads `$` as math, which had produced warnings.
- **Seasons grid:** no champion is shown (unchanged).

Checked: all 41 season pages, home and glossary build with no warnings; no broken links; no old tab names; per-game GP matches `v_played` for every player in every season; no PT% above 100; free agents appear in per-game tables. Not checked: phone layout of the new tabs.

# Audit of the stats tables

- Recomputed the home-page tables (summary, situational with legacy PP/SH totals, game-winning, moments, per game, goalies, penalty minutes) and the per-season summary and game-winning tables from the raw `v_point`, `v_shot` and `v_penalty` rows, independently of R. All values match (one per-game rate differs only by a rounding tie: 0.325).
- Goals are now read in entry order explicitly (`ORDER BY rowid` in `index.Rmd`, `arrange()` in `stats.R`, and `ORDER BY` in the `v_point` view). This did not change any value here.
- Legacy `GWG`, `W`, `L`, `OTL`, `SH`, `GA` and `SHO` columns are not used by any table (as in the original site). The game-winning tab counts game-by-game data only.

# Build fixes

- **Packaging:** the previous zip left out `old.stats.sdb`, which `migrate.R` reads, so a fresh `update.sh` failed with "no such table: player". The zip now contains every project file except `.git`. `migrate.R` stops with a clear message if `old.stats.sdb` is missing.
- **Parallel build:** page renders share `site/season/lib` and can collide ("lib/jquery-3.6.0: No such file or directory"). `build.sh` now re-renders any page that failed, one at a time.

# Seasons played, championships and per-season stats

- **Home page, RUNNERS > SUMMARY:** new columns SZN (seasons played) and CH (championships won).
- **Home page, RUNNERS > BY SEASON (new):** one row per player and season with team (and champion or runner-up label), GP, P, G, A, A1, A2 and PIM. Goals, assists, points and PIM include that season's legacy totals; the rows add up to the all-time totals for every player.
- **Definitions:** seasons played = seasons (sessions) with a roster spot or a recorded appearance. A championship = the player's assigned team won the championship game (second-to-last game of seasons with 8 or more games, not in progress, not tied). Substitutes for the finalists are not counted.
- **Glossary:** new "Seasons and championships" section with formulas.
- **Checked:** SZN and CH for all 429 players against an independent SQL calculation (32 champion seasons found); BY SEASON totals equal the SUMMARY totals for all 429 players; full build of 41 season pages, home and glossary with no warnings.

# Per-season rates and date format

- **RUNNERS > PER SEASON (new):** points, goals, assists and penalty minutes per season played (totals including legacy divided by seasons played). Players with at least 3 seasons only. Glossary rows added.
- **Dates:** "Tue, Dec -d, -I:30 PM" came from the `%-d` and `%-I` format codes, which only work with glibc and fail on macOS. Dates and times now use portable code (`fmt_md()` and `fmt_clock()` in `site.R`), including "Data updated" in the footer.
- **Championships:** substitutes for a finalist are not credited (unchanged; only the assigned roster counts).

# Statistics as SQL views

All statistics are now defined as commented SQL views in the new file `stats.sql`; the R pages only select, order and format them. `update.sh` runs `stats.sql` after `table.sql`, `trigger.sql` and `view.sql`, and `stats.sdb` already contains the views.

- **Goals and games:** `v_goal` (running score), `v_gwg` (game-winning goals), `v_result` (one row per team per game with GF, GA, W/T/L, OTL, scored first, trailed), `v_stage`, `v_champion`, `v_standing`, `v_team_stat`.
- **Runners:** `v_runner_event`, `v_runner_game`, `v_runner_moment_season` and `v_runner_moment`, `v_runner_gw_season` and `v_runner_gw`, `v_runner_key`, `v_runner_season_stat` (game totals with goal-type splits), `v_runner_total` (all-time with legacy totals), `v_runner_rate_season` and `v_runner_rate` (games played and per-game rates), `v_runner_season` (per season with legacy totals, team and champion label), `v_runner_career` (seasons played, championships, per-season rates).
- **Goalies and penalties:** `v_goalie_game`, `v_goalie_season`, `v_goalie_total`, `v_penalty_player`, `v_penalty_call` and their `_total` versions.
- **R:** `stats.R` is gone. The original calculations are kept as `tests/stats_reference.R`; `tests/compare_views.R` checks the views against them and `tests/compare_sites.py` compares the tables of two built sites.
- **Verification:** the views match the reference calculations with no differences (results, stages, champions, standings, team stats, game-winning goals, moments, goalies). After the refactor, a table-by-table comparison with the previous build found 809 identical tables, 206 that differ only in the order of tied rows and none with different values.
- **Behaviour change:** tied rows are now ordered by name (before, the order was arbitrary). Every game in the database counts as played; there is no "scheduled game" rule.
- **Dates:** `v_stage` uses today's date to decide whether a season is still being played, so its stage labels change with the day the database is read. The two rules (8 games, 21 days) are also in `site.R` for the page notes; change both together.
- **Not moved to SQL:** the match cards, the assist network and the HTML formatting stay in R.

# Legacy seasons had 8 games

League officials confirmed that every legacy season (no game-by-game records) had 8 games.

- **`v_season_games` (new view):** games per season: the match count, or 8 for a legacy-only season (`recorded` = 0).
- **RUNNERS > BY SEASON:** GP for a player with a roster spot in a legacy season is now 8 (it was N/A), assuming the player played every game. Notes and glossary updated.
- **Unchanged:** no results, ties or champions exist for those seasons, and their games are not part of any other per-game rate (PER GAME, PER SEASON totals, per-game columns), which still use game-by-game records only.

# Legacy data in the all-time per-game rates

- **`v_runner_rate`** (home page, RUNNERS > PER GAME) now includes the legacy seasons: GP adds 8 games for every legacy-only season in which the player had a roster spot, and G, A, P and PIM include the legacy totals. 429 players are listed (315 before), including players whose seasons are all legacy. P1/GP and PT% need first assists and games with a point, so they use only the recorded games and show N/A for a player with none.
- Notes and glossary updated. Season pages are unchanged (legacy seasons have no season page).
- **Waiting for data:** champions of the legacy seasons. Until then they have no champion, so seasons played counts them and championships do not.

# Official champions and legacy game-winning goals

## Champions come from the league's official list
The champion of a season is no longer calculated from the scores. The officials' sheet is stored in the project as
`champions.xlsx`, and the database records it in two new columns (`table.sql`):

| Column | Meaning |
|:--|:--|
| `match.championship` | 1 for the championship game, 0 otherwise. At most one per season (partial unique index). |
| `team.champion` | 1 for the official champion of the season, 0 otherwise. At most one per season (partial unique index). |

`team.champion` is needed because seven kinds of seasons have a champion without a championship game in the database:
the 12 older seasons (no matches), the four seasons decided by the regular-season record, and the three seasons with
missing games (see `DATA_ISSUES.md`).

- **`champions.sql`** (new) sets both columns from the sheet. It is generated by `tools/make_champions_sql.py`, is keyed
  by season, week, game and team name (so it works on a rebuilt database), can be re-run, and is run by `update.sh` after
  the `update.R` loads. Results: 46 champions, 27 championship games.
- **Existing `stats.sdb`** was upgraded with:

      ALTER TABLE team ADD COLUMN champion INTEGER NOT NULL DEFAULT 0 CHECK (champion == 0 OR champion == 1);
      ALTER TABLE match ADD COLUMN championship INTEGER NOT NULL DEFAULT 0 CHECK (championship == 0 OR championship == 1);
      CREATE UNIQUE INDEX uq_team_champion_idx ON team (season) WHERE champion == 1;
      CREATE UNIQUE INDEX uq_match_championship_idx ON match (season) WHERE championship == 1;

  `stats.mwb` (the Workbench model) was not changed; add the two columns there to keep it in step with `table.sql`.
- **`v_stage`** now labels the flagged game 'Championship' and the other game of that week 'Consolation'. There is no
  8-game rule any more. **`v_champion`** is the flagged champion plus the loser of the flagged game as runner-up. The
  standings, the BY SEASON labels and CH (championships per player) follow.
- **What changed in the results.** Champions of the 12 older seasons now exist, the five seasons where the old rule
  picked the wrong team (2025 Fall, 2022 Fall, 2019 Fall, 2017-18 Winter, 2014-15 Winter) are corrected, the regular-season
  winners count as champions, and three incomplete seasons (2019 Winter 1, 2018 Fall, 2015-16 Winter) show a champion
  but no runner-up and no stage labels.
- **Notes on the site** (standings notes, home page, glossary, BY SEASON) say where the champion comes from.
- **Not done:** the three incomplete seasons keep their data as it is. They are described in `DATA_ISSUES.md`, with
  other open questions (the 6- and 9-game older seasons, team-name spellings).

## Legacy game-winning goals
`v_runner_gw` (the all-time GAME-WINNING tab) now adds the 229 game-winning goals of the legacy table to GWG and GWP.
The legacy table has no game-winning assists, so GWA, GWA1 and GWA2 stay game-by-game. A player whose only
game-winning goals are legacy ones is now listed. Season pages are unchanged (the older seasons have no page).

## Tests
- `tests/compare_champions.py` (new) checks the flags against the sheet and exits with status 1 on any difference.
- `tests/compare_views.R` no longer compares `v_stage` and `v_champion` with the old rule; the standings are compared on
  their records only.

# Real game counts for older seasons, nullable championship field, championship-winning stats

## `legacy_record` and the game counts of older seasons
- New table **`legacy_record`** (`team`, `W`, `L`, `T`; primary key `team`, foreign key to `team`): the final record of a
  team in an older season, which has no matches. W + L + T is the number of games the team played.
- `champions.sql` fills it from the sheet's final records. That gives **12 rows, one champion per older season**: 6 games
  for 2010 Fall and 2012-13 Winter, 9 for 2014 Spring and 2013-14 Winter, 8 for the other eight.
- New view **`v_legacy_game`** gives every team of an older season its games: W + L + T from `legacy_record`, and 8 (the
  length league officials confirmed) for a team without a row until its record is added. `v_runner_season` (BY SEASON
  GP) and `v_runner_rate` (all-time PER GAME GP) use it. `v_season_games` now only says whether a season has matches.
- To add a team: `INSERT INTO legacy_record (team, W, L, "T") VALUES (<team id>, 5, 3, 0);`
- Effect: 28 player-seasons now have 6 games and 29 have 9; the other 759 stay at 8 because their team has no record yet.
  Details and open questions are in `DATA_ISSUES.md`.

## `match.championship` is nullable
- 1 = the championship game, 0 = another match of a season that has a championship game in the database, NULL = the season
  has none (the sheet names no champion, there was no championship game, the season has no matches, its games are
  incomplete, or it is the season in progress). Seasons without a champion therefore have no champion, no runner-up and no
  championship game, rather than a column of zeros.
- Result: 27 matches are 1, 409 are 0 and 108 are NULL. `champions.sql` sets this (it resets the column to NULL first).
- Existing `stats.sdb` was upgraded with `DROP INDEX uq_match_championship_idx; ALTER TABLE match DROP COLUMN championship;
  ALTER TABLE match ADD COLUMN championship INTEGER CHECK (championship == 0 OR championship == 1); CREATE UNIQUE INDEX
  uq_match_championship_idx ON match (season) WHERE championship == 1;` after dropping the views (stats.sql recreates them).
  A rebuild from `update.sh` needs none of this. `stats.mwb` was not updated.

## Championship-winning goals and assists
- **CWG** = the game-winning goal of the championship game, **CWA1** and **CWA2** = the first and second assists on it,
  **CWA** = CWA1 + CWA2 and **CWP** = CWG + CWA. Views `v_runner_cw_season` and `v_runner_cw`.
- Home page: new RUNNERS > CHAMPIONSHIP-WINNING tab (31 players; Kasey Kirby leads with 5). Season pages: a new
  CHAMPIONSHIP-WINNING tab, with a note instead of a table when the season has no championship game in the database.
  Glossary: formulas and an assumptions note. The older season totals have none, so only game-by-game records count.
- Checked against a recount from the raw goals: 27 championship games, 27 goals, 14 first and 6 second assists.

## Tests
`tests/compare_champions.py` also checks the empty and 0 values of `match.championship` and the rows of `legacy_record`.

## Page structure, Design and About pages, dark mode

- **Home (`index.Rmd`):** keeps the hero (current standings, latest results, points leaders, browse chips) and the SEASONS table, now under a "Seasons" heading that the **Seasons** nav link points to (`index.html#seasons`).
- **Stats (`stats.Rmd`, new):** RUNNERS, GOALIES and PENALTIES moved here from the home page. Every table is unchanged (checked cell by cell against the previous build). Reorganised and renamed:
  - RUNNERS tabs are now SUMMARY, SITUATIONAL, MOMENTS, GAME-WINNING, CHAMPIONSHIP-WINNING (all-time counts), then PER GAME, PER SEASON (rates) and SEASON LOG (one row per player and season).
  - `BY SEASON` is now **SEASON LOG**, so it is not confused with PER SEASON; the glossary row and the notes use the new name.
- **Design (`design.Rmd`, new):** overview, the ER diagram (light and dark versions, with links to the SVGs and the Mermaid source), a description of every table, design decisions and the workbook-to-page pipeline. Row counts in the text are read from the database when the page is built.
- **About (`about.Rmd`, new):** blank apart from the heading.
- **Navigation** (`nav-root.html`, `nav-season.html`): Home, Seasons, Stats, Glossary, Design, About on every page; the current page is marked (season pages mark Seasons). On phones the links sit on their own scrollable row.
- **Dark mode:** a Dark/Light button at the right of the header. The site is light by default; the button switches to dark and the browser remembers the choice (`head.html` sets it before the page is drawn, so there is no flash). Colours are variables in `site.css`; DataTables, huxtable, notes, badges and the ER diagram have dark versions. Team colours are kept as they are, and the assist network keeps a light panel.
- **Sort arrows:** DataTables points to arrow image files that are not shipped with the site, so the arrows are not visible (a harmless missing-file message in the browser console). An attempt to draw them in CSS was removed because the headers rendered oddly.
- **Also fixed:** wide statistics tables scroll inside their box instead of widening the phone page. The SEASONS table stripes are drawn by `site.css` instead of inline, so they follow the theme.
- **Build:** `build.sh` renders `index`, `stats`, `design`, `about` and `glossary`, and copies `assets/` (the diagram files) to `site/assets/`.
- **Not tested:** Safari and macOS rendering, a real phone, and the print layout.

# Goal strength (EV/PP/SH) cleanup, 2026-12-17

Applied to the Dec 15 database (with the fix list above, plus `roster.commissioner` and `v_player_role`), after adding
matches 545 and 546 from the newer file (10 goals, 5 penalties, 8 shot rows; the EN goal 2901 had its goalie cleared to
satisfy `ck_point_en_goalie`). 2,906 goals, 827 penalties. Files: `client-side-sqlite/strength-check/`
(`fixed/stats.sdb`, `strength.sql`, `strength-fix-plan.csv`, and the change logs in `fixed/`). The same changes applied to the
newer file without the Dec 15 fixes are in `fixed/old-schema/stats.sdb` (superseded). From now on the database is
edited directly; `update.R` is being retired, so these fixes were not made in the workbooks.

## Rules
- The clock counts down (time = time remaining in the period).
- A penalty is running at a goal when it is in the same period and the goal is between the call and the expiry. At the
  exact call or expiry second either reading is accepted, so the recorded flag stands.
- PP if the other team has more penalties running, SH if the scoring team has more, EV otherwise (one each = even).
- A power-play goal ends a 2-minute minor early.
- Exactly one of EV, PP, SH is set; EN can be added to any of them.
- Not checked against penalties: goals with no time or period, games with a penalty that has no time or period, and
  goals in a period that a penalty from the previous period may carry into (period lengths are not recorded).

## Data changes (92 goals flagged before, 0 after)
- **9 penalty times moved** so the goal is at the middle of the 2-minute penalty and its recorded PP stands
  (old time to new time; goal time in brackets): penalty 454 (goal 956, 09:15) 11:39 to 10:15, 488 (1039, 19:30)
  19:00 to 20:30, 510 (1094, 06:34) 08:48 to 07:34, 571 (1351, 05:40) 08:00 to 06:40, 646 (1905, 12:00) 14:10 to 13:00,
  681 (2095, 08:23) 10:57 to 09:23, 699 (2237, 06:02) 08:21 to 07:02, 719 (2319, 01:28) 03:50 to 02:28,
  748 (2454, 05:15) 05:00 to 06:15. These were near misses (the goal 10 to 34 s outside the penalty).
- **75 goal flags changed** (one goal per game at a time, in clock order; 7 passes), listed in `fixed/goal_flag_changes.csv`:
  - 26 had two flags: EV dropped, PP or SH kept (24 SH, 2 PP).
  - 19 had no flag: 18 set to EV, goal 1995 set to PP.
  - 30 set to match the penalties.
  - Goal 1289 needed no change once 1288 was set to PP.
- **10 estimated penalties added** (ids 828 to 837) for goals whose recorded PP or SH was kept although no penalty
  supported it. Each is MINOR, 2 minutes, offender UNKNOWN, on the other team for a PP goal and the scoring team for an SH
  goal. The call time puts the goal at the middle of the penalty (goal 1042 at 55%, so the window ends before goal 1043).
  The goalie is the penalised team's goalie from other goals in that game (UNKNOWN for 1872, where there is none):
  828 (goal 1042, P2 03:26, Theo Weber), 829 (1124, P2 07:10, Sean Greeney), 830 (1125, P2 02:55, Sean Greeney),
  831 (1138, P2 06:55, Sean Greeney), 832 (1452, P1 14:40, Paul Seiffert), 833 (1571, P2 16:00, Spencer Langrock),
  834 (1805, P1 08:28, Spencer Langrock), 835 (1872, P1 12:40, UNKNOWN), 836 (2436, P2 10:25, Simon Guggenheim),
  837 (2816, P2 16:35, Simon Guggenheim). These times are estimates; the database has no column to mark them.

## Schema
- `point`: new `CONSTRAINT ck_point_strength CHECK (EV + PP + SH == 1)` (table rebuilt; ids, indexes and `v_point` kept).
  EV, PP, SH and EN were already NOT NULL with default 0.
- Views (from `strength.sql`): `v_point_strength` (running penalties, recorded and expected strength per goal),
  `v_point_strength_issue` (goals with a problem) and `v_point_strength_issue_penalty` (each problem next to its game's penalties).
- Triggers: `point_strength_insert`, `point_strength_update`, `penalty_strength_insert`, `penalty_strength_update`,
  `penalty_strength_delete`. Any change that leaves a checked goal in that game with a strength the penalties don't
  support is undone. New games: enter the penalties first, then the goals in clock order. A fix that needs a penalty
  and a goal changed together is blocked whichever is changed first (an "edit mode" was discussed and left for later).

## Tests
- Integrity and foreign-key checks pass, and all 40 views run. Apart from matches 545 and 546, only `point.EV/PP/SH`
  (75 rows) and `penalty` (9 times, 10 new rows) differ from the Dec 15 database.
- 21 trigger tests on a copy: wrong flags, two flags, no flag, moving a goal out of its penalty, moving or deleting a
  penalty a goal depends on, and dropping a penalty onto an even-strength goal are blocked; valid edits, untimed goals,
  EN changes and new games entered in the right order (including coincidental penalties, a short-handed goal and a
  power-play goal ending a minor) are allowed. After the 9 moved penalties were centred on their goals, switching
  any of those goals to EV is blocked too.

## Noticed, not changed
- 670 goals are not checked (mostly no time recorded).
- The newer file the matches came from did not have the Dec 15 fixes (no `legacy_record`, championship or champion
  columns, `roster_season_check` or `ck_point_en_goalie`, and the old `match_season_check`).

## `penalty.scored` corrected (2026-12-18)
`penalty.scored` means a goal (by either team) happened while the penalty ran. 6 timed penalties disagreed with the goals
and were corrected (`fixed/penalty_scored_changes.csv`): 528 and 722 from 1 to 0 (no goal during them); 724, 742, 746 and
751 from 0 to 1 (goals 2331, 2408, 2431 and 2484). Penalties 518 and 705 only have a goal on the exact expiry second, so
their recorded value was kept. The 10 estimated penalties (828 to 837) were set to 1, since each was placed around a goal. Other
untimed penalties and the rest with no value were not touched. Strength issues stay at 0.

## Shots raised to the goals conceded (2026-12-18)
Two goalies had more goals against than shots recorded. The period's shots were set to the goals conceded in it:
shot 1017 (match 398, Patrick Joyce): period 2 from 2 to 5 shots; shot 1117 (match 429, Simon Guggenheim): period 1
from 1 to 3. Five other period rows have fewer shots than goals although the game totals are fine; four involve
Patrick Joyce, who switches sides between periods. They were left as recorded.

## Match dates corrected (2026-12-18)

- Winter 2024 playoffs: matches 413 and 414 (week 7) changed from 2023-01-23 to 2024-01-23, and matches 415 and 416
  (week 8) from 2023-01-30 to 2024-01-30 (wrong year). Weeks 1 to 6 already matched SD's schedule
  (2023-11-28, 12-05, 12-12, 12-19, 2024-01-09, 01-16).
- Spring 2023: match 311 (week 7, game 1) changed from 2023-09-02 to 2023-05-09, the date of the other week 7 game (312).
- Autumn 2022: match 274 (week 12, championship) changed from 2022-11-29 to 2022-12-13, per SD's schedule.
- Summer 2024: match 374 (week 11) changed from 2024-07-13 to 2024-07-30, per SD's schedule.

## Assists corrected (2026-12-18)

- Goal 2268 (Winter 2025 week 4 game 2): assist2 Vincent Angotti (also the shooter) removed, per SD.
- Match 430 (Winter 2025 week 7 game 2), per SD's corrected rows: second assists were shifted one goal down.
  2295 assist2 -> Paul Fajman, 2296 assist2 Paul Fajman -> none, 2297 assist2 -> Brad Sarnell,
  2298 assist2 Brad Sarnell -> Jenn Caulk, 2299 assist2 Jenn Caulk -> none (fixes the assist2-without-assist1 error).
- Matches 472 and 473 (Autumn 2025 weeks 6 and 7), per SD's corrected rows: goal 2526 assist1 Joe Ulerich (the
  shooter) -> none; in 473 the first assists had slipped one goal down: 2528 -> Joe Ulerich, 2529 -> Mike Campbell,
  2530 -> Joe Ulerich, 2531 -> Tim Kamphaus.
- Goal 1702 (Spring 2023 week 1 game 2, match 300): assist1 Spencer Langrock (yellow's goalie, on a green goal) -> none, per SD. Goalies in match 300 already matched SD's note (Langrock yellow, Joyce green).
- Goal 1619 (Winter 2022 week 2 game 2): assist2 Lindsey Getches (also assist1) -> none, per SD.
- Winter 2022 goalies inferred from the season (SD approved): goal 1672 (match 295) goalie AJ Bolyard (also the shooter) -> Spencer Langrock (blue's goalie in the other 7 games); penalty 607 (match 294, yellow) goalie Nathan Centofanti -> Patrick Joyce (yellow's goalie).
- Goal 2050 (Summer 2024 week 8 game 1, match 383): shooter Tom Garrity (also assist1) -> Nathan Centofanti, per SD's rows. The rest of the game already matched.
- Goal 2053 (match 383, P2 17:20): EV + EN -> PP only (black's penalty from 18:05 was running), per SD.
- Goalies inferred from the game's shots and other goals (SD approved): goals 1751 (Spring 2023 wk 6 g 2, was Nathan Centofanti), 2601 (Winter 2026 wk 3 g 2, was Spencer Langrock), 2715 and 2716 (Spring 2026 wk 7 g 1, were David Cook) -> Patrick Joyce. Note: 'William R. Yurasko' and 'William Yurasko' are different players (SD).

## Goal guards added (2026-12-18)

- point rebuilt with CHECK `ck_point_people`: assist1 can't be the shooter or the goalie; assist2 needs an assist1
  and can't repeat the shooter, assist1 or the goalie. UNKNOWN is exempt (it may fill several roles). A goalie may be
  the shooter (SD).
- Triggers `point_goalie_side_insert` / `point_goalie_side_update`: a goalie can't be scored on by both teams in the
  same period of a game (switching sides between periods is still allowed; UNKNOWN is exempt).
- Script: strength-check/fixed/add_point_guards.py. Tested: 5 bad edits blocked, 4 valid edits allowed (incl. goalie = shooter and UNKNOWN in several roles); integrity,
  foreign keys, all views and the strength check still pass.

## Schema files and package (2026-12-18)

- The checks and triggers are now in the schema files, so a database made from them has them:
  `table.sql` (point: `ck_point_people`, `ck_point_strength`; comments on penalty.offender and penalty.scored),
  `stats.sql` (the goal strength views v_point_strength, v_point_strength_issue, v_point_strength_issue_penalty) and a
  new `trigger.sql` holding all ten triggers (match, roster, goal strength, penalty strength, goalie side).
  `view.sql` (the base views) is unchanged and now ships with them.
- `stats.sdb` was rebuilt from table.sql, view.sql, stats.sql and trigger.sql with the cleaned data. Checked against the
  cleaned database: every row of every table, all 40 views' results and the schema (apart from comments and quoting)
  are identical; integrity and foreign-key checks pass; strength issues 0; audit errors 0.
- New tools: test_triggers.py (18 edits that must be refused or allowed; all pass), rebuild_db.py, and read-only
  versions of audit_findings.py and strength_report.py.
- The site was rebuilt from this database; the design page now describes the checks, the down-counting clock, the
  placeholders and the retirement of update.R. DATA_ISSUES.md: goalie list regenerated (51 games), sections 7 and 8 added.
- Package: bbdash-2026-12-18.zip.

# Player card style chart: Consistency replaces Team wins (2026-12-18)

- Runner cards (prototype-2): the TEAM WINS axis (share of team points earned by the player's teams) is replaced by
  CONSISTENCY, the share of recorded games with at least one point (PTG / GPR, the same figure as PT% in the stats
  tables). Its signature is "Reliable" (was "Winner"). Team results mostly reflect the roster around a player; the new
  axis is about the player.
- CLEAN PLAY is renamed CLEANLINESS (same value: share of recorded games without a penalty; signature "Clean player").
- The back of the card shows CONSISTENCY ("games with a point") in the fourth personal-best tile for players without a
  title, instead of TEAM POINTS, and the note at the bottom explains cleanliness and consistency.
- cards.json (both copies): new axis, renamed axis, signature candidates, and the runner stats query (adds PTG, drops the
  team win/tie/game totals). The glossary's Signatures table is written from it. Changed with it:
  prototype-2-runner_gen_cards.py and the site's src/cards.js (back tile and note).
- Signatures of the 315 runners after the change: Clean player 107, Closer 72, Playmaker 60, Scorer 47, Reliable 18,
  Veteran 11 (before: Winner 89, Clean player 67, Scorer 53, Closer 51, Playmaker 44, Veteran 11).
- Checked: the site's 686 card sides match the scripts character for character; the runner script runs on Python 3.8.

# Lab page: hypothetical player chemistry (2026-12-18)

- New page **Lab** (`#lab`, after Cards; `#lab/Name,Name` keeps the picks). Pick players one by one, at random, or load a
  season's team, up to 20: the largest roster on record (18, THE COUCH TEST, Winter 2013) rounded up to the next ten.
  The cap is hard-coded as `LAB_MAX` in `site-source/src/lab.js`; `build.py` prints a warning if a roster ever outgrows it.
- Everything comes from each player's own all-time numbers (v_runner_rate, v_goalie_total and the card stats); no league
  ranks are shown. Players without recorded games are left out, as on the Cards page. A player with both cards counts as
  a goalie when at least half their games were in net.
- What it shows: a chemistry score out of 100 (mean of Balance, Coverage, Discipline, Consistency and Familiarity), a
  projected scoreline (runners' goals per game, filled to the average roster of 13 with league-average runners and
  calibrated to the league's 2.66 goals per team game; goals against from the goalies' GAA, calibrated the same way) with
  win/tie/loss chances (Poisson), a finishers-and-playmakers scatter, the group's style on the six card axes, each
  runner's goals and assists per game, a "who would set up whom" grid, and Runners, Goalies and Pairs tables. The Pairs
  table puts the model's link next to what really happened: seasons and games on the same team, and real set-ups.
  "How the Lab works" on the page explains every formula.
- Files: new `src/lab.js`; `app.js` (route, title, CLEAN% total-row ratio, Mix/Signature header help), `app.css` (Lab
  styles; chart colours are the validated blue/orange pair, stepped for dark mode), `template.html` (nav link),
  `build.py` (includes lab.js, roster check), README. Data and other pages unchanged.
- Checked in Chrome (light, dark, phone width): no script errors; the cap stops at 20; Cards, Stats and season pages unchanged.

# Reference page: glossary, Lab formulas, design and bibliography (2026-12-18)

- The Glossary and Design pages are now tabs of one **Reference** page (`#reference`), with two new tabs: GLOSSARY, LAB,
  DESIGN, BIBLIOGRAPHY. The main menu shows Reference in place of Glossary and Design. Each tab has its own address
  (`#reference/lab`, `#reference/glossary/badges`); old `#glossary` and `#design` links and bookmarks still work.
- **LAB tab:** a table of every calculation the Lab makes (league rates, roster fill, projected goals for and against,
  win/tie/loss, Mix, Link, the five chemistry parts), each with its formula and its source: arithmetic, the site's own
  model, or a published method. Source: `src/pages/lab-model.md` (pandoc, MathML), built into `lab-model.html`.
- **BIBLIOGRAPHY tab:** rendered by build.py in APA style (7th edition) from a new BibTeX file, `src/refs.bib`, with a
  clickable doi link for every entry and a "Download refs.bib" link. Citation marks such as `[@mullet1977]` in the pages
  and the JavaScript become linked in-text citations; the build stops on an unknown key or an entry without a doi.
- Entries: Mullet (1977) and Maher (1982) for the Poisson model of the Lab's win/tie/loss chances, and Skellam (1946)
  for the distribution of the goal difference. These are the only published methods the site uses; everything else is
  plain arithmetic or the site's own model. The Lab's "How the Lab works" panel now cites them and links to the LAB tab.
- On a phone, the wide formula tables scroll sideways inside themselves instead of widening the page (this also fixes
  the glossary, which was 720 px wide on a 390 px screen).
- Files: `app.js` (route, redirects, renderReference), `template.html` (menu), `build.py` (BibTeX reader, APA
  renderer, citations), `app.css`, `lab.js` and `cards.js` (citations and links), `pages/glossary.html` and
  `pages/design.html` (page headings dropped, links), new `refs.bib`, `pages/lab-model.md`, `pages/lab-model.html`,
  README. Data and the other pages unchanged.
- Checked in Chrome: every tab and old address opens, the citations jump to their entry, the refs.bib download works,
  no script errors; phone width checked in light and dark.

# Team chemistry in Stats > Teams (2026-12-18)

- The TEAM SEASONS table of Stats > TEAMS has a new **CHEM** column after WIN%: the Lab's chemistry score (0 to 100)
  for each team's roster, worked out as the team was formed. Only games from seasons before the team's season count:
  league rates, the card pool and each player's pool shares, rates and traits, the runner-or-goalie rule, and
  Familiarity's pairs who had already been teammates. Seasons are ordered Winter (December to February), Spring,
  Summer, Autumn within a year.
- A runner with nothing recorded before counts as a league-average runner of the time; one with only season totals keeps
  their own goals and assists per game and is league-average in the rest; a newcomer who played at least half their games
  of that season in net counts as a goalie. Placeholders (BENCH, UNKNOWN) are left out. The column has no total.
- N/A for the four Autumn 2014 teams: no earlier season has game-by-game records, which the card traits need.
- How it's built: build.py copies the database once per season, removes that season and the later ones, and runs the
  same card query and rates the Lab uses (about 5 seconds for the whole build); the results go into the page as
  `TEAM_CHEM_INPUT`, and `teamChemistry()` in lab.js scores them with the Lab's own formula (now one function,
  `labChem()`, shared by the Lab page and the table).
- Checked: for the Winter 2027 teams whose players all have earlier games, the column matches the Lab exactly (run on a
  build without Winter 2027). 150 of 154 team seasons have a score, from 61 to 83. So far it barely tracks results:
  the correlation with WIN% is 0.03 overall and 0.05 within a season.
- Reference: two new rows in the LAB tab (Team chemistry, League-average runner), a CHEM row in the glossary's Teams and
  games table and a CHEM note in its assumptions, and a CHEM note under the table.
- Files: `build.py`, `src/template.html`, `src/lab.js`, `src/app.js`, `src/pages/lab-model.md`, `lab-model.html`,
  `glossary.html`, README. Data unchanged.

# Chemistry model evaluation in Reference > Lab (2026-12-18)

- SD asked whether CHEM could be improved from results (fitting the parts' weights) and from real pair history, and for
  a report on the model evaluation on the site. The report is a new **Model evaluation** section at the end of
  Reference > LAB (`#reference/lab/lab-evaluation`): findings, two figures (WIN% against CHEM and against talent; out-of-
  sample R² of six models with the chance level), a table of every score against results and a table of the models.
- Tested on the 150 team seasons with a CHEM score, everything as of the start of each season and compared within its
  season. Pair set-ups: goals one player scored from the other's assist in earlier seasons, against the number expected
  from their assist shares, with 5 pseudo set-ups on both sides for pairs with few games. Talent: the Lab's projected
  points share from the same pre-season numbers. Models: ridge regression scored on each season left out; permutation
  test with results shuffled within seasons (500 times).
- Results: CHEM r = 0.03 with WIN% (p = 0.77); no part is clearly related (largest Coverage, r = 0.12, p = 0.17); real
  pair set-ups r = 0.02. Fitted weights make unseen seasons worse than guessing the season average (out-of-sample R²
  −6.2%, −9.6% with pair set-ups). Talent alone: r = 0.38, R² 11.9% (p = 0.004); adding chemistry lowers it to 2.3%.
  So neither idea improves CHEM, and the site's CHEM formula is unchanged. Substitutes could not be tested: the
  database counts every rostered player in every game.
- How it's made: new `tools/evaluate_chemistry.py` (standard library, about 7 s) writes `src/pages/lab-evaluation.html`;
  build.py appends it to the LAB tab and prints a note when it was made from another stats.sdb. The team chemistry inputs
  moved from build.py to a new `teamchem.py`, which both use. Links to the report from the CHEM note under the Teams table
  and from the glossary's CHEM entry. `app.css`: phone layout of the report's bar chart and tables.
- Checked in Chrome at 1280 px (light and dark) and 390 px: no script errors, no page overflow, the link scrolls to the
  report. The Python port of the parts gives the same CHEM as the site for all 150 teams.

# Profile page: one player's page (2026-12-18)

- SD asked for a Profile page like the cards, with player information, stats and performance over time as graphs where
  the stats to plot can be picked (basic ones picked to begin with), and then for stats on who they assist and who
  assists them. New nav item after Cards; address `#profile/<name>` (for example `#profile/Tim%20Kamphaus`).
- Every player with a runner or goalie season (427; BENCH and UNKNOWN left out), not only those with a card.
- **Header**: runner/goalie tags, captain seasons, commissioner, the card signature(s), latest team, playing since,
  seasons; links to their Cards and to the Lab with them picked. The Cards page links each player to their profile.
- **Career**: seasons and titles, games, goals, assists, points (per game), games with a point; for goalies games in net,
  save %, goals against average, shutouts. Personal bests (best game, best season; most saves in a game, best season
  save %) and the badges from their cards.
- **Season by season**: one small line chart per picked stat, all on the player's own seasons in order (missed seasons
  skipped), with their own career average dashed. 21 stats in Runner and Goalie groups (games, G, A, P, PIM, per-game
  rates, games with a point, PP and SH points, game-winning goals, teammates set up, set up by; games in net, saves, GA,
  save %, GAA, shutouts, shots faced per game). Picked to begin with: goals, assists, points; for a goalie (goalie games
  at least half their runner games, the Lab's rule) save %, GAA, games in net. "Each season" or "Career to date" (rates
  from summed counts, never averaged). Stats that need game records are blank before Autumn 2014. Hover, tap or arrow
  keys show each season; a table view lists the same numbers. Charts are drawn at their shown width.
- **Assist connections** (games with full records, all seasons or one season): goals they set up and how many
  scorers, assists on their goals and how many assisters, share of their goals assisted, closest link (goals together
  either way), and two bar lists, "Who they set up" and "Who sets them up", with primary-assist counts on hover. Each name
  opens that player's profile. A goal counts once per assist on it.
- **Every season**: season, team with champion/runner-up label, GP G A P PIM, and GP in net, SV, GA, SV% for goalies.
- No league ranks or percentiles anywhere on the page (the cards' ethic).
- Phone header: the nav scrolls sideways at 760 px and less instead of being cut off (it overflowed before this change too).
- Files: new `src/profile.js`, `src/profile.css`; small edits to `src/app.js` (route, title), `src/template.html` (nav),
  `src/cards.js` (profile link), `src/site.css` (phone nav), `build.py` (includes the two files), README. Data unchanged.
- Checked in Chrome at 1280 px (light) and 390 px (dark): all 427 profiles render with no script errors; Tim Kamphaus's
  assist numbers (99 goals set up for 45 scorers, 213 assists from 67 assisters, 140 of 163 goals assisted) match SQL on
  stats.sdb. Home, Stats, Cards, Lab, Reference and a season page still load without errors.

# Chemistry marked experimental; model evaluation rebuilt automatically (2026-12-18)

- SD asked to keep the Lab (a request to move it out of the site was withdrawn before anything changed), to have the
  model evaluation update with every build, and to make clear that chemistry is experimental.
- **Evaluation on every build.** build.py now runs `tools/evaluate_chemistry.py` itself whenever stats.sdb, cards.json
  or the script has changed since the report was written (about 10 seconds more for that build; an unchanged build skips
  it). The report's first line records the three sha256 sums it was made from. `evaluate_chemistry.py` takes
  `--cards`, so a build with `--cards player-cards/cards.json` evaluates with the same file. The Lab page and the CHEM
  column already used the current database on every build; only the report needed running by hand before.
- **Experimental labels.** An "exp" tag beside Lab in the menu; an "Experimental" tag beside the Lab page title and the
  Chemistry score heading; the tile is now "Chemistry (experimental)"; a callout on the Lab page and at the top of
  Reference > LAB saying it is the site's own model, does not predict results so far, and links to the evaluation;
  the CHEM column's hover text, its note under Stats > Teams and both glossary entries start with "Experimental".
  New styles `.exp-tag` and `.note.exp` in app.css (light and dark). Formulas, scores and data unchanged.
- Checked: the report rebuilt from the same database is identical apart from its first line; Lab, Stats > Teams,
  Reference > LAB and the evaluation anchor load in Chrome (light and dark) with no script errors.

# Chemistry: Core replaces Familiarity (2026-12-18)

- SD asked for a chemistry signal, pair-based if possible. A study (project files `chemistry-study/`) tried 8 new
  measures on 150 team seasons and 530 games, each from earlier seasons only. No pair measure (how long pairs had played
  together, whether a pair's teams beat expectations, a ridge model with one effect per pair, with-or-without-you
  scoring) predicted results beyond talent. One did early in the season: **Core**, the share of the roster that was on
  one earlier team together, went with first-half goal difference beyond talent (r = 0.26, p = 0.004) and not with the
  second half. It was found after about 15 other tests, so the evidence is weaker than p suggests.
- SD chose to add it to CHEM now. **Core replaces Familiarity** as the fifth part, so playing together isn't counted
  twice: 100 × (the most players who were on one team together, when at least two were) / (players). In the Lab any team
  counts (a team loaded from a season scores 100, as Familiarity nearly did); in the CHEM column only earlier seasons.
  The part's hover text names the team. CHEM over the 150 teams: mean 69.9 (was 72.2), spread 61 to 77 (was 61 to 83),
  correlation with the old score 0.84, average change 2.7 points. CHEM's correlation with WIN% is now 0.10 (p = 0.30;
  was 0.03), still not clear over a whole season.
- **Model evaluation**: Core in place of Familiarity; a new pair of columns, each score against first-half goal
  difference after talent with a permutation p; the findings paragraph is now written from the numbers (it says whether
  CHEM, its parts, the fitted models and talent are related to results), so it stays true when a build remakes it, and
  says that Core was chosen after seeing these seasons. The noise level in the table note follows the number of teams.
- The "exp" tag beside Lab in the menu was removed (SD); the other experimental labels stay.
- Files: `src/lab.js` (labCore(), labChem() takes the core, How the Lab works), `teamchem.py` (TEAM_CHEM_INPUT carries
  each team's core instead of its familiar pairs), `tools/evaluate_chemistry.py`, `src/pages/lab-model.md` and `.html`
  (Core row), `src/app.js` and `src/pages/glossary.html` (CHEM notes), `src/template.html`, `src/app.css`, README.
- Checked: the evaluation's Core result matches the study (r = 0.264); Lab, Stats > Teams and Reference > LAB load in
  Chrome with no script errors; a loaded team's Core part names its team.

# Profile page: picked stats on one chart (2026-12-18)

- SD asked for an option to draw the picked stats as series on the same graph. Season by season now has a
  **Separate charts / One chart** switch next to Each season / Career to date; the choice stays when another player is
  opened. Separate charts is still the default.
- One chart: a line per picked stat in eight fixed colours (the validated categorical set, its own light and dark steps),
  a legend, names at the line ends for up to four stats, and a tooltip listing every stat's real value for the season
  under the pointer (hover, tap or arrow keys). Up to eight stats; with more picked, the first eight are drawn and a note
  says so (the table has them all).
- Scale: stats of one kind (all counts, all per-game rates, or all percentages) share their real axis. Mixed kinds
  can't share one axis honestly, so each line is then shown as a share of the player's own highest value for that stat
  (100% = their high), and the caption says so. No second y-axis. The dashed career average is only on separate charts.
- Files: `src/profile.js`, `src/profile.css`, README. Data unchanged.
- Checked in Chrome at 1280 px (light) and 390 px (dark): all 427 profiles draw one chart in both modes with no script
  errors; separate charts, Cards, Lab, Stats, Reference and a season page still load without errors.

# Lab and chemistry moved to experimental (2026-12-18)

- SD asked to take the Lab, chemistry and everything that exists only because of them off the site, and keep them on the
  back burner for later development. Nothing was deleted: it is all in the project files under `experimental/lab/`,
  whose README says what was removed and how to put it back.
- Removed from the site: the Lab page and its menu item; the CHEM column of Stats > Teams, its hover text and note, and
  its glossary row and note; the Reference page's LAB tab (formulas and model evaluation) and BIBLIOGRAPHY tab, with
  `refs.bib` and the citation step of the build; the Profile page's "Try in the Lab" link; the "Experimental" labels;
  the Lab, bibliography, citation and evaluation styles. The Reference page now has Glossary and Design tabs. Old
  `#lab` addresses open the home page; `#reference/lab` and `#reference/bibliography` open the Glossary.
- Build: build.py no longer reads `lab.js`, `refs.bib`, `teamchem.py` or `tools/evaluate_chemistry.py` (all moved), no
  longer works out team chemistry or reruns the evaluation, so a build is about 10 to 15 seconds shorter. bbdash.html
  is 4.12 MB (was 4.36 MB).
- Kept in `experimental/lab/`: the source and built site just before the removal (`snapshot/`), `restore-lab.patch`
  (tested: on the source without the Lab it gives back the snapshot exactly), the Lab-only files on their own, the
  chemistry study (moved from `chemistry-study/`), the "What each runner brings" mockup (moved from
  `lab-inclusive-stats/`) and the four Lab and bibliography screenshots (moved from `client-side-sqlite/`).
- Kept on the site: the Profile page's role rule (a goalie when at least half their games were in net), which the Lab
  also used; the Cards and Profile pages are otherwise unchanged. Data unchanged.
- Checked in Chrome: home, seasons, Stats (all tabs, Teams without CHEM), Cards, two profiles, Reference (Glossary and
  Design), About and a season page load with no script errors; the menu is Home, Seasons, Stats, Cards, Profile,
  Reference, About; the built file has no Lab, chemistry or bibliography left in it.

# Version 0.0.1 (2026-12-19)

The first numbered version: the site, database and tools as packaged in `bbdash-2026-12-19.zip`, which includes
everything above plus the changes below.

- Versioning added: `site-source/VERSION` (0.0.1), read by `build.py`, which stops if it isn't MAJOR.MINOR.PATCH.
  The site shows "BB Dash v0.0.1" in the footer and "Version 0.0.1 · data updated ..." under the tables.
  DATA_ISSUES.md now notes the version it was last checked against.

## 2026-12-19: team names for the current season
- `stats.sdb`: the four teams of season 53 (2027, season 24, session 1) renamed from placeholders by colour: white
  Team-4 → Nathan's Famous Broomdogs, red Team-2 → Three John Night, black Team-1 → Baint in Plack, orange Team-3 →
  Extra Pulp. Team ids unchanged, so matches and rosters are unaffected; integrity check ok, 0 strength issues.
- `bbdash.html` rebuilt from the updated database (no other change; same source as 2026-12-18).

## 2026-12-19: player name accent
- `stats.sdb`: player 98 "Dan Negron" renamed to "Dan Negrón" (id unchanged, so all games, goals and rosters follow).
  No card or config file is keyed on the old name. bbdash.html rebuilt.

## 2026-12-19: Steph Hopkins merged into Stephanie Hopkins
- `stats.sdb`: player 356 "Steph Hopkins" was the same person as player 360 "Stephanie Hopkins". Her 3 roster rows
  (seasons 26, 27, 29) and 1 assist moved to 360, and 356 was deleted. No season had both, so no roster conflict.
  Stephanie Hopkins now has 6 seasons, 3 goals, 4 assists. Integrity and foreign key checks ok, 0 strength issues.
  bbdash.html rebuilt.

# Version 0.1.0 (2026-12-19)

Search ignores accents, and the search boxes suggest names as you type.

- Accents and case don't matter in any search: "negron" finds Dan Negrón and "renee" finds Renée Lariviere. Curly
  and straight apostrophes match each other. This works in the Cards and Profile pickers and in the search box of
  every statistics table. `fold()` in `src/app.js` does the matching.
- The Cards and Profile pickers have a suggestion list in place of the browser's own list (a `<datalist>`, which
  matched accents exactly and looked different in every browser). It shows up to 8 players, those whose first or last
  name starts with the typed text first, each marked Runner, Goalie or Runner and goalie. Use the arrow keys and Enter,
  or click. Typing a full name and pressing Enter still works as before.
- Each statistics table's search box suggests the player and team names in that table, labelled player or team.
  Picking one filters the table to it.
- `attachSuggest()` in `src/app.js` draws the list (styles in `src/app.css`, light and dark).
- Checked in Chrome (desktop, and phone width in dark mode): Profile and Cards pickers, Stats Runners and Teams, and
  season 53 Runners search, all with no script errors.

# Version 0.2.0 (2026-12-20)

The Cards page suggests three random players.

- With no players picked, the Cards page says "No players picked yet. Try A, B or C." The three names were the career
  points leader, the goalie with the most games and the latest season's points leader, the same every visit. They are
  now three different players drawn at random from everyone in the picker, new ones each time the empty list is shown
  (opening the page, or removing the last card). `randomTries()` in `src/cards.js`.

# Version 0.3.0 (2026-12-20)

The player cards get a new style chart (radar or flower, with best seasons and the typical player of their style)
and up to three playing styles in place of one signature. The Reference page gets a Bibliography.

- **Chart scale.** The chart shows the player's actual career values instead of pool ranks stretched to their
  strongest trait. Each axis runs from zero (an inner circle, so a player with little on the board still has a shape)
  to the 95th percentile of the pool players at the same stage: runners in 1-2, 3-5 or 6+ seasons, goalies under 30 or
  30+ games in net. For goals against the inner circle is the 95th percentile and the ring the 5th. The labels keep the
  real numbers. The line above the chart names the stage.
- **Axes.** Five: Experience (runners) and games in net (goalies) are no longer axes, since a newcomer can never fill
  them; seasons and games are in the card's header row as before. Runner: Scoring, Playmaking, Clutch, Cleanliness,
  Consistency. Goalie: Saves, Goals against, Shutouts, Workload, Steady.
- **Series.** Career (filled), best seasons (yellow, shown at first: the best single season on each axis among
  seasons with 4+ recorded games, once there are two; the label under each axis names it) and the typical player of
  their first style (pink dotted, hidden at first: the median of the pool players with that first style at the same
  stage, or all stages when fewer than 5). Points are semi-transparent and show the number on hover. A key under the
  chart; under 10 recorded games an "early read" note.
- **Radar or flower.** Every card holds both drawings. The Cards page has a Radar / Flower switch and Best seasons and
  Typical player checkboxes above the cards, remembered for the next visit where the browser allows it.
- **Styles.** Up to three chips, strongest first, at most one per family: Scorer, Playmaker, Closer, Reliable (volume,
  above the pool's middle), Finisher, Setter-up, Ice breaker, Comeback, Crunch time, Power play, Penalty killer,
  Connector, Duo (shares of the player's own points, top quarter), Clean player (no penalty in 8+ recorded games,
  always shown, last) and Veteran; goalies The wall, Stingy, Shutout artist, Workhorse, Steady, Bounce-back, Strong
  finish and Veteran. No style from a zero, a minimum sample for each, Rookie or Team player when none applies. The
  back of the card lists each style with the player's own number ("80 game-winning points", "31 points together with
  ..."); it replaces the old footnote, which is shorter now. Among the 260 pool runners: 47 have three styles, 60 two,
  112 one and 41 Rookie or Team player; Clean player is on 110. The old rule gave 10 runners "Closer" with no
  game-winning point; that can't happen now.
- **Glossary.** Signatures is replaced by Card chart (scale, stages, series, the axes table) and Styles (the rules and
  the styles table), both written from cards.json. Design gets a Player cards section with the reasons, citing the
  sources.
- **Bibliography.** Reference has a third tab, Bibliography: the 13 sources behind the cards in APA style (7th
  edition), each article and paper with its doi link, rendered by build.py from the new `src/refs.bib` (downloadable
  from the page). `[@key]` marks in the written pages become linked in-text citations. Every doi was checked against
  Crossref.
- **Profile page.** The style chips (all of them, the first filled) replace the signature chip; hovering one shows
  its number.
- **Files.** `cards.json` (both copies: axes, new `chart` and `styles` sections, `signature` removed, more columns in
  both stats queries), `player-cards/cards_config.py` (rewritten), both prototype-2 card scripts (new chart, chips,
  key, back; `--flower`, `--typical`, `--no-highs`; the runner script's `--idx` option is gone), `src/cards.js`,
  `src/profile.js`, `src/app.js` (Reference tabs), `src/app.css`, `src/profile.css`, `src/pages/glossary.html`,
  `src/pages/design.html`, new `src/refs.bib`, `build.py` (checks the new sections, writes the new tables, the
  bibliography and citations).
- **Checked.** All 684 card sides of the Cards page are identical to the scripts' (18 sides of one-word placeholder
  names are not made by the scripts); the scripts run on Python 3.8. In Chrome, for every runner and goalie and with
  all series shown: no chip row wraps, nothing runs off the front or back of a card, and no chart label leaves the
  chart. Cards, Profile and Reference pages load with no script errors.

# Version 0.4.0 (2026-12-20)

Each axis of the card chart now shows its formula under its name, in mathematical notation, at SD's request.

- **Card chart labels.** Under each axis name comes the formula of its stat in the glossary's symbols (for example
  G / GP under SCORING, PTG / GP<sub>r</sub> under CONSISTENCY, &#8721;<sub>m</sub> [GA<sub>m</sub> &#8804; 2] / GP
  under STEADY), then the player's number or the "first ... ahead" note, then the best season. Hovering over a
  formula shows the axis description in words. To make room for the extra line, the chart's radius is 102 instead
  of 108 and its centre moved 6 units right; the card's size is unchanged.
- **Ring from single seasons.** The outer ring is now the 95th percentile of single seasons (those with 4+ games)
  of the pool players at the same stage, not of their careers, at SD's request. Before, half of all best-season
  points were cut off at the ring and for 33 runners the whole best-season line was the ring; now 15 runners, and
  most of the points left on the ring are 100% clean seasons, which are the top. Career shapes get a little smaller.
- **cards.json.** Each axis has a `formula` field. `_x` or `_{xy}` writes a subscript, and HTML entities are allowed
  (`&#8721;` for the sum sign, `&#8804;` for "at most"). It is optional: an axis without one shows no formula line.
  `build.py` checks that it is text. The Workload description now says "per game with shots recorded", as SH / GP<sub>s</sub> does.
- **Glossary.** The Card chart table has a "Formula on the card" column, and the text under it explains the symbols.
- **Files.** `cards.json` (both copies), `cards_config.py`, `src/cards.js`, `build.py`, `src/pages/glossary.html`.
  The prototype-2 scripts are unchanged; they draw the line through `cards_config.py`.

# Version 0.5.0 (2026-12-21)

Card elements link to the site, badges explain themselves, runner cards name their assist partners, and the Profile
page suggests random players. All at SD's request.

- **Links on the cards.** On the Cards page, a card's name and stats row open the player's Profile; the team line,
  each Recent seasons row and the best game and best season tiles open that season's page; style chips open the
  glossary's Styles, badges its Badges table, and the chart's title and axis names its Card chart section; assist
  partners open their own Profile. The elements carry a `data-go` address in the card markup (the scripts write the
  same attribute; outside the site it does nothing). The Cards page follows it on click or Enter, shows a pointer and
  an underline or highlight on hover, and makes each one focusable.
- **Badge tooltips.** Hovering a badge on a card shows its description from cards.json.
- **Assist partners.** Runner card backs show, under Recent seasons, a table of the two players they assist most
  ("Most assists to": scorers of the goals they assisted) and the two who assist them most ("Most assisted by"), each
  with first assists (A1), second assists (A2) and the total (A), and a tooltip that says it in words. Like
  the Profile page, a goal counts once for each assist on it, in games with full records. Shown when the runner has any
  (239 of 314 runners). To make room, Recent seasons shows the last 3 seasons instead of 4, and the runner back no
  longer has the footnote about the chart (the front's ring note and the glossary say it).
- **Formulas written out.** The axis formulas on the cards are written as sums over the player's games, e.g.
  &#8721;<sub>m</sub> (A1<sub>m</sub> + A2<sub>m</sub>) / GP for Playmaking, &#8721;<sub>m</sub> [G<sub>m</sub> + A<sub>m</sub> &#8805; 1] / GP<sub>r</sub> for Consistency and
  &#8721;<sub>m</sub> (SH<sub>m</sub> &#8722; GA<sub>m</sub>) / &#8721;<sub>m</sub> SH<sub>m</sub> for Saves, instead of the glossary's abbreviations (cards.json only).
- **Profile page.** With no player picked, "Try" now names three players drawn at random each time, like the Cards
  page, instead of the career points leader and the goalie with the most games.
- **Files.** `player-cards/cards_config.py` (`go`, `profile_link`, `badges_html`), both prototype-2 scripts,
  `src/cards.js`, `src/profile.js`, `src/app.css`.
- **Checked.** All 684 card sides identical to the scripts; scripts run on Python 3.8; nothing overflows (smallest
  runner back gap 22 px); clicks on a badge, season row, partner, chip, axis name, tile and name go to the right page;
  no script errors.

# Version 0.6.0 (2026-12-21)

New card badges for subbing and for collecting every kind of goal, for runners and goalies, at SD's request.

- **Subbing (runners).** A runner subbed for a team when they scored, assisted or took a penalty for it without a roster
  spot on it (free-agent pools don't count as teams; point.team and penalty.team 1 = home). Subbed in (any such team,
  67 runners shown), Super sub (2+ such teams in one season, 42) and Journeyman (5+ different ones over a career, 40);
  the last two replace Subbed in.
- **Goal sets (runners).** Special teams (a power-play and a short-handed goal), Every situation (even-strength,
  power-play, short-handed and empty-net goals; replaces Special teams), Big moments (an opening, tying, go-ahead and
  game-winning goal; replaces Game-winner), Title clincher (a point on a championship-winning goal, 31) and Full set
  (Every situation and Big moments together, 17; replaces the four it covers).
- **Goalies.** Sub goalie (in net for a team other than their own, on games whose side is clear), Goalie for hire (2+
  such teams in one season), League goalie (5+ over a career), Penalty kill (a game in which their team took a
  penalty and they allowed no power-play goal, 19 shown), Title game win (won a championship game in net) and Full
  set (a win, a tie, a shutout, a 20-save game, a penalty kill and a title game win, 8).
- **Order.** The new badges come right after Champion and Finalist (sub badges after Game-winner, Penalty kill after
  Shutout), so on cards that hit the 8-badge limit they take the place of the more common ones (games, seasons,
  Clean season). Counts above are badges shown after that limit.
- **Files.** `cards.json` (both copies: new stats columns and badges). The glossary's Badges table lists them.
- **Checked.** All 684 card sides identical to the scripts; Python 3.8; no overflow (badge rows stay within 3).

# Version 0.6.1 (2026-12-22)

FREE AGENT teams are shown as Substitute, at SD's request (a display label only; the database keeps the names).

- A team whose name starts with FREE AGENT means the player never registered that season and subbed (34
  player-seasons, 29 players; none of these teams has a match). Wherever a player's team appears it now reads
  Substitute: the cards (team line and Recent seasons, runner and goalie), the Profile page (team line, seasons table,
  chart tips), the all-time Runners > History table and the season pages' runner and goalie tables, where players
  with no roster spot at all were labelled FREE AGENT and are now Substitute too.
- `isFreeAgentTeam()` in `src/app.js`; `cardFreeAgent()` in `src/cards.js`; the prototype-2 scripts do the same.
  The Design page's roster note says so.
- Checked: all 684 card sides identical to the scripts; no page shows FREE AGENT; no script errors.

# Version 0.7.0 (2026-12-22)

New badges and styles for runner cards, at SD's request. All of them are defined in cards.json; the glossary's
Badges and Styles tables list them.

- **"+" versions of the goal-set badges:** the same set, down to every point. A goal, a first assist (A1) and a
  second assist (A2) in each situation or moment of the set. Each replaces its base badge (and what that replaces).
  Runners who earn them: Full set+ 2, Every situation+ 2, Special teams+ 3, Big moments+ 26.
- **Guest star:** every one of their points came for a team they had no roster spot on (FREE AGENT players
  included). Players with season totals from before game-by-game records don't qualify, since those points can't
  be tied to a team. UNKNOWN and BENCH are excluded. 15 runners. Replaces Subbed in.
- **New styles (chips):** Versatile (points on 6+ of the 8 kinds of goal: EV, PP, SH, EN; opening, tying, go-ahead,
  game-winning; 21 pool runners) and Roamer (share of recorded points scored as a sub, 2+ points and 2+ teams;
  26 pool runners). New stats columns: a1_*/a2_* by situation and moment, sub_rec_P, sub_P, point_kinds.
- Goalies: no change (they don't score, so these sets don't apply to them).
- Checked: all 684 card sides identical to the scripts; no chip wraps, no overflow; Python 3.8 runs.

# Version 0.8.0 (2026-12-23)

Player names in the tables link to the player's Profile page, at SD's request.

- **Where:** every table with a player column on the Stats page (runners, goalies, penalties, roles) and the season
  pages (runners, goalies, penalties), Points leaders on the home page, and the player lists on the STATS side of the
  match cards. The placeholders BENCH and UNKNOWN have no profile and stay plain text. The match cards' scoring and
  penalty lines are still plain text.
- `playerLink()`, `isPlayer()` and `PLAYER_COLS` in `src/app.js`; `.player-link` in `src/app.css`. Only the displayed cell
  is a link, so sorting, searching and suggestions still use the plain name. No data or schema change.
- Checked: table contents, match cards and networks identical to 0.7.0 on all 41 seasons, Stats and home; all 426
  linked names open their own profile; no script errors.

# Version 0.9.0 (2026-12-23)

Team cards on the Cards page, at SD's request. A team plays one season, so a card is one team in one season.

- **Where:** Cards has a Players and a Teams tab. Teams (`#cards/teams`) has a search by team, season or year, a random
  team, and a tile for every team, newest season first. `#cards/teams/220,219` opens the cards of these team ids.
  Substitute (FREE AGENT) pools have no card. 212 teams do.
- **Front:** record, goals for and against, players, up to three styles, and a radar or flower chart of offense,
  playmaking, depth, cleanliness and defense, with that season's average team as a dotted line.
- **Back:** goals for and against in every game, badges, the full roster and the subs. Goals and assists count for this
  team only, so a player who also subbed elsewhere can have more on the season page.
- Seasons with totals only (before Autumn 2014) have no chart or games; the card shows the players' totals.
- The season, games, players, styles and badges on a card link to the season, match, profile and glossary.
- **Definitions** are in the new "team" part of cards.json (both copies). build.py checks them against the database and
  adds them to the glossary's Card chart, Styles and Badges tables. New `team-cards/` folder with the card script.
- No data or schema change. Player cards are unchanged.
- Checked: all 424 team card sides identical to the script and no overflow, radar or flower; all 684 player card sides
  identical to their scripts; the text of a sample of other pages identical to 0.8.0; no script errors; trigger tests
  pass; the script gives the same output on Python 3.8.

# Version 0.9.1 (2026-12-23)

Sub stats from 2013 and 2014 go back to the players who earned them, at SD's request.

- **What was wrong:** `legacy` row 1647, shown as Bradford Neumann's 2019 Summer, was the sum of 20 season lines of 15
  players who subbed for a team they had no roster spot on. `migrate.R` could not match those lines to a roster spot, summed
  them into one row without a roster id, and SQLite gave that row the next free number, which was Neumann's spot.
  (0.9.0 described this as a double count in DATA_ISSUES.md. That was wrong.)
- **Data:** row 1647 deleted, and 16 lines added to the `legacy` rows of 14 players. The other four lines are Ryan Schradin's,
  who had no roster spot that season; see DATA_ISSUES.md section 9. The lines and the script are in
  `history/2026-12-23-sub-stats/`.
- **On the site:** Neumann's 2019 Summer is 7 G, 2 A, 9 PIM (was 14, 10, 25) and career points 299 (was 314). Up:
  Colin MacDougall, Dan Pall, Dan Piotrowski, Jean-Luc Delpy, Kara Brooks, Lindsey Getches, Paul Fajman, Savannah
  Fetterolf, Spencer Langrock, Tara Laux and Tom Zohlen, and Ben Lacy in penalty minutes. League goals, assists
  and penalty minutes are unchanged. The points count under the player's own team that season, also on the team cards.
- **New triggers** `legacy_season_insert` and `legacy_season_update`: an old season total is refused for a season with
  game records. Three new tests in `tools/test_triggers.py`.
- Checked: `legacy` is the only table that changed; 21 of 21 trigger tests pass; all team and player card sides match
  their scripts; no script errors.

# Version 0.10.0 (2026-12-23)

Season cards on the Cards page, at SD's request. A card is one season: a year, a season and a session.

- **Where:** a Seasons tab on Cards (`#cards/seasons`), with a search by season, year or champion, a random season, and a
  tile for each of the 53 seasons, newest first. `#cards/seasons/52,48` opens the cards of these season ids.
- **Front:** champion, session and dates, up to three styles, and the assist network of the whole league. Every player is
  a dot with their initials. An arrow runs from the first assist to the scorer, a dotted one from the second assist to the
  first, and a loop marks unassisted goals, as in the network on the season pages, with one line for all goals of a kind.
- **Back:** the final, standings with every result, season leaders, Dynamic duos (the pairs who made the most goals
  together) and the reasons for the styles.
- Seasons with totals only (before Autumn 2014, and Winter 2014) show the players without lines.
- Seasons, teams, players and styles on a card link to the season page, team card, profile and glossary.
- **Definitions:** the styles are the new "season" part of cards.json (both copies). build.py checks them and adds them to
  the glossary's Styles table. The glossary has a new Season network section. New `season-cards/` folder with the script.
- No data or schema change. Player and team cards are unchanged.
- Checked: all 106 season card sides identical to the script and no overflow; all 424 team and 684 player card sides
  identical to theirs; no script errors; 21 of 21 trigger tests pass; the script gives the same output on Python 3.8.

# Version 0.11.0 (2026-12-23)

Profile pages for teams and seasons, at SD's request, and links to them wherever a team or season is named.

- **Where:** Profile has Players, Teams and Seasons tabs. `#profile/teams` and `#profile/seasons` have a search, a random pick and
  a tile for each of the 212 teams and 53 seasons; `#profile/teams/220` and `#profile/seasons/52` open one.
- **A team:** record, goals, shots, power play and penalty kill, styles and badges; charts game by game with a choice of nine
  stats; every game with a link to its match card; the record against each opponent; roster and subs with their numbers
  for this team; who made goals together; and the season's other teams.
- **A season:** counts, final and standings; charts week by week with a choice of ten stats; leaders; the assist network and
  the dynamic duos; links to every table of the season page and to the seasons before and after.
- Seasons with totals only (before Autumn 2014, and Winter 2014) have a profile too, without games. They had no page before.
- **Links:** team names in the Stats tables (Teams, Champions, History), the season page's tables, results and match cards, the home
  page and player profiles open the team's profile. Seasons in the Stats tables and player profiles, which opened the season
  page or were plain text, open the season's profile, which links on to the season page. The season page links to its profile
  and card. On the cards, team and season names open the profiles.
- **Fixed:** card elements for seasons with totals only linked to a season page that doesn't exist and landed on the home
  page. The home page's Standings table was cut off on the right with long team names.
- **Shots before Summer 2019:** team profiles count shots up to Winter 2018 for the other side than the season page's Team stats
  does, because `shot.team` meant the goalie's own side then (see DATA_ISSUES.md section 6). `v_team_stat` does not
  take that into account, so its SF, SA, SF%, SH%, SV% and PDO have the two teams swapped in those seasons. Not changed here.
- No data or schema change. Player, team and season cards changed only in where their links go (both the scripts and the site).
- Checked: all 212 team and 53 season profiles open without errors or dead links; games, goals, assists, shots and power plays of all
  154 teams with game records match the database's views (shots with the swap above); the text of the Stats page, four season
  pages and the Cards pages identical to 0.10.0; all 1,214 card sides match their scripts; phone width and dark mode.

# Version 0.11.1 (2026-12-23)

Shot statistics for Autumn 2014 to Winter 2018 are credited to the right team, at SD's request.

- **What was wrong:** in those 13 seasons `shot.team` is the goalie's own side, and from Summer 2019 on the side that took the
  shots (DATA_ISSUES.md section 6). `v_shot` read it the same way throughout, so shots for and against were swapped.
- **Fix:** `v_shot` turns the side around for season ids up to 25. Only this view changed; no data did.
- **Team stats on the season pages:** SF and SA trade places, and SF%, SH%, SV% and PDO are recalculated.
- **Match cards on the season pages:** saves and save % of a goalie subtracted the goals of the goalie's own team instead of the goals
  against. The colour beside the goalie is now the shooting team's in these seasons too, as it already was from Summer 2019 on.
- Goalie statistics, cards and team profiles were already right and are unchanged. Season page and team profile now agree.
- Checked: all 13 tables and 38 of 40 views have the same content as before (`v_shot` and `v_team_stat` differ); Summer 2019 and later are
  identical; no goalie has shots from their own side by the goal records any more up to Winter 2018 (339 of 372 before).

# Version 0.11.2 (2026-12-24)

Data corrections from SD's answers to the list of errors found on 2026-12-23. The row numbers are those of the sheet
"Errors found" in `broomball-data-check.xlsx`; every changed value is in `history/2026-12-24-resolutions/changes.csv`.

- **Row 1, goal 1869** (2023 Autumn championship): Brad Lintner's power-play goal from Mike Pawlo counts for The Brad Boys III. The
  final is 2-1, not 3-0, with the same champion. The championship-winning goal moves from Scott Baker (Adam Goldstein) to
  Dan Negrón (Kasey Kirby).
- **Row 2, goal 2400** (2025 Summer week 1 game 1): Adam Kleven's goal from Greg Conway counts for Nathan's Famous Shotdogs. The
  score is 2-4, not 1-5, with the same winner. The game-winning goal moves to John Bowman.
- **Row 3** (2019 Winter week 6): penalties 525 to 528 belong to 1-800-382-5633, who played game 1, not game 2. Two of them explain that
  game's power-play goals, so the penalties estimated for them on December 18 (829 and 830) are deleted. Scott Baker's goal 1129 in
  game 2 is even strength again and `scored` of penalty 528 is 1 again, as first entered.
- **Row 4, penalties 206 and 207** (2015 Winter championship): teams swapped. Totals are the same.
- **Row 5, penalties 314 to 317** (2016 Winter week 3 game 1): no change. SD confirmed they were for That's No Broom, although the players
  are on Sith Happens' roster. Joe Nudi III's goal 653 for Sith Happens, during penalty 317, is therefore a power-play goal, not
  short-handed (it was first entered as both even strength and short-handed).
- **Row 6, penalty 742 and goal 2408** (2025 Summer week 3 game 1, blue v black): Tom Zohlen's penalty counts for blue, and no goal was
  scored during it. Scott Baker's goal is even strength again and `scored` is 0 again, as first entered; the December 18
  cleanup had changed both. By the clock the goal (12:15) came 5 seconds before the penalty ended (14:10 to 12:10), which the
  strength check refuses, so the penalty now starts at 14:15 and ends as the goal is scored.
- **Row 7, goalies** (2025 Winter week 1 game 2): Catherine Szkop was in net for orange and Patrick Joyce for red, as the shots and
  penalties already said, so they are swapped on the eight goals. Szkop has three goals against in that game and Joyce five.
- **Row 8, goalies** (2026 Winter week 5 game 1): four blue goals were charged to blue's own goalie, Simon Guggenheim. As the shots say,
  AJ Bolyard was in the other net in period 1 (goals 2608 to 2610) and Spencer Langrock in period 2 (goal 2611).
- **Row 9, shots** (13 games from 2019 Autumn to 2026 Spring): 53 shot counts were entered under the goalie's own team instead of the
  shooting team, so they are turned around (matches 222, 249, 255, 328, 374, 395, 426, 443, 448, 449, 461, 481 and 501). The goals put 25 of the 29
  goalies in the same net as the fix, and no roster disagrees. Shot share, shooting %, save % and PDO change for 21 teams. Goalie totals
  stay the same. Match 426 has no shot numbers. From 2019 on, goals and shots now agree on every goalie's side.
- **Row 10, penalties 743 to 746** (2025 Summer): moved from week 6 (blue v black) to week 7 (black v red), as SD confirmed the teams. Dan
  Negrón's and Dave Laux's count for black, William R. Yurasko's and Jay Shalaty's for red. Yurasko's explains John Bowman's short-handed
  goal (09:25), so the penalty estimated for it on December 18 (836) is deleted, and Yurasko's starts at 11:25, not 12:00, so
  that it lasts until the goal. Connor Rattey's goal 2431 in week 6 is even strength again, as first entered.
- **Row 11, goalies** (2023 Winter week 1 game 2): John Ormonde was in net for green and Patrick Joyce for blue, as the shots already said,
  so they are swapped on the four goals. Each allowed two.
- **Row 12, goalies** (2026 Spring week 6 game 2): David Cook was in net for black and Simon Guggenheim for blue, as the shots already said,
  so they are swapped on the two goals. Each allowed one.
- **Row 13, goalies** (2022 Autumn week 1 game 1): Spencer Langrock was in net for black and Patrick Joyce for white, so they are
  swapped on the four goals and on penalty 596. Each allowed two, so totals stay the same. The shots were already right.
- **Row 14, goalies** (2026 Spring week 7 game 2): David Cook was in net for black and Simon Guggenheim for pink, so they are swapped
  on the five goals and on penalties 800 and 801. Cook now has four goals against in that game and Guggenheim one.
- **Row 15, goal 2475** (2025 Autumn week 1 game 1): John Bowman's last goal counts for Death to Squirrels (orange). The score is 3-7,
  not 4-6, with the same winner. The goalie on it is now Phil Karash, who was in the other net on the other six orange goals. The game-winning goal
  moves from Allison Whitcomb (Bowman) to Bowman (Nathan Centofanti).
- **Row 17, goal 1123** (2019 Winter week 5 game 2): Lindsey Getches's goal for Maize Rage with 8 seconds left, against a team losing 1-0, is marked as
  an empty-net goal. SD thinks the goalie had likely been pulled.
- **Row 17, goalies:** 26 goals without a goalie now have the one whose shots are recorded in that net in the same period (8 games,
  from 2022 Autumn to 2024 Winter). Goal 1716 (2023 Spring week 2 game 1) stays blank, as SD decided: it came with 1:45 left against a team one goal
  down, so the net may have been empty. The other 26 came in period 1, with more than 5 minutes left, or against a team that
  wasn't behind. Eight goalies have 1 to 9 more goals against, and 13 shutouts are gone because a goal was scored on them.
- **Row 17, likely goalies:** James Cargo is on goal 554 (2016 Autumn week 3 game 2), Mickey Senate on 980 and 985 (2018 Autumn week 6 game 1) and
  Spencer Langrock on 2224 to 2226 (2024 Winter week 8 game 2). Cargo's and Senate's shots in those games (171 and 334) were entered under
  the other team, so they move with them. The team shot stats of both games now count, because both teams have shots. Goal 101 (2014 Autumn
  week 8 game 2) is marked as an empty-net goal, like the other ten goals of that game.
- **Row 17, usual goalies:** 51 goals where nobody was named now have the goalie who was usually in net for that team that season, as SD decided
  (22 team games, 2017 Autumn to 2026 Spring). These are assumptions, not records. Nothing in those games puts the goalie elsewhere. No shots name
  them there, so games played, goals against and goals-against average change, but save % does not. 23 goals still have no goalie (DATA_ISSUES.md section 10).
- **Row 18, shutouts:** a shutout does not need the whole game in net. The site already counted them so; the glossary now says it.
- **Row 19, penalties 345 and 346:** two real penalties, one for each team. No change.
- **Row 20, start times:** 12 games of 2019 Winter have their time again, from the older database: 9:15 for game 1 and 10:00 for
  game 2. It stored them as 33300 and 36000 seconds after midnight, so they are morning times.
- **Row 21, same person:** Joe Halperin merged into Jon Halperin (190) and Tony Pappas into Anthony Pappas (31). Players 171 and
  380 are gone. No season had both names.
- **Row 22, empty-net goals by a team that was behind:** no change. 14 goals in 12 games since 2018 (1047, 1109, 1141, 1565, 1566, 1593, 1596,
  1779, 2003, 2227, 2228, 2784, 2798 and 2872) were all first entered as empty net, and SD confirmed that the mark stands. 12 of them also
  named the other team's goalie, which the empty-net fix of December 15 had already removed.
- Checked: all season and all-time stats recalculated from the raw records match the views; no win, loss, tie or champion changed;
  every checked goal still fits the penalties; 21 of 21 trigger tests; all 1,212 card sides match their scripts.
- Still open: DATA_ISSUES.md section 10.

# Version 0.12.0 (2026-12-24)

Team and season cards, at SD's request. No data or schema change.

- Team card, game by game: goals for are in the team's colour and goals against in the opponent's. The championship game now has a
  star, since orange is also a team colour. The chart is a little shorter, to make room for the list below.
- Team card, back: the season's other teams, in the order of the standings, champions in bold, with their record and this team's record against
  them. Seasons with totals only show their goals instead. Each name links to the team's profile.
- Season card, standings: each team's win, tie and loss bars are in its colour.
- `cards.json`: the team query also gives the place in the standings (`place`).
- Checked: all 424 team, 106 season and 682 player card sides are identical to the scripts, and no team card overflows.

# Version 0.12.1 (2026-12-24)

Follow-up to 0.12.0, at SD's request. No data or schema change.

- Season card, standings: each bar's height is now the goal differential of that game, up for a win and down for a loss, with a dash
  for a tie. All teams of a season share one scale. Hovering over a bar shows the score.
- Team card, back: the season's other teams are now just named on a line, each with a dot in its colour, in the order of the standings.
  Their records are gone from the card. The game-by-game bars are taller again.
- Checked: all 424 team, 106 season and 682 player card sides are identical to the scripts, and no team or season card overflows.

# Version 0.12.2 (2026-12-24)

Team card, back, at SD's request. No data or schema change.

- The row of W, L and T under the game-by-game bars is gone; hovering over a game still tells the result and the opponent. The championship
  game's star is now beside its goals. No goals for or against shows as a thin line in that team's colour.
- That made room for the table of the season's other teams again: record, and this team's record against each (VS).
- Checked: all 424 team, 106 season and 682 player card sides are identical to the scripts, and no team card overflows.

# Version 0.12.3 (2026-12-26)

Season card, at SD's request. No data or schema change.

- Goal differential bars now show the opponent, as on the team cards: a win goes up in the team's own colour, a loss down in the
  opponent's. A thin line on the other side is in the other team's colour, and a tie is two thin lines. Hovering over a bar names the opponent.
- One goal is a bar 3 units high and each further goal adds the same, so a one-goal game is not mistaken for a tie.
- Team card: the thin line for no goals has a light edge, so that black teams show.
- Checked: all 424 team, 106 season and 682 player card sides are identical to the scripts, no season card overflows, and the results and
  opponents match those on the team cards.

# Version 0.13.0 (2026-12-26)

Chips and badges that characterise a whole season, at SD's request. No data or schema change.

- **Chips (styles).** Seven new ones beside the seven there were: Tight race, Runaway, Star power, Shared load, Rough stuff, Clean play and
  Deadlocked. As before, a chip compares a season with the finished seasons of 9 or more games and needs the top quarter, and a card shows up to three.
- **Badges** are new for seasons and are facts, not comparisons: Undefeated champions, Upset title, One-goal final, No pushovers, 100 goals,
  Fireworks, Hat-trick parade, Brick walls, Short-handed heroes, Big league and Short season. A card shows at most five.
- Badges are on the back of the season card, which lists up to three fewer dynamic duos to make room, and on the season profile. The glossary defines them all.
- **Shutouts** on the season card and profile now also count a 0-0 tie, for both teams, as the glossary and the goalie tables do.
  Only Autumn 2026 changes, from 3 to 5.
- **Definitions** are in the "season" part of cards.json (both copies): `styles`, `badges`, `max_badges`, and `facts`, a query with one row
  per season that the expressions can use. build.py checks them.
- Every finished season with game records has at least one chip or badge. Of the 12 seasons with totals only, 6 have a badge.
- Checked: all 424 team, 106 season and 682 player card sides are identical to the scripts, no season card overflows, and a separate count of
  the badges from the raw tables agrees.

# Version 0.14.0 (2026-12-26)

Statistics from the assist network, at SD's request. No data or schema change. All use recorded games, from Autumn 2014 on.

- **Connector** (season card, back, and season profile): the player most often on the shortest link between two others, as a share of all
  pairs of other players with a goal or assist (betweenness centrality). Players are linked when they were on the same goal. Shown for seasons of 9 or more games
  when it reaches 10%.
- **League mixing** (season profile): share of assists where the helper and the scorer were on different rosters.
- **Degrees of separation** (player profile): how many players are 1, 2, 3... steps away, and the route to any player.
- **Two-way duos** (player profile): partners who have each set up the other, with the goals each way; follows the season filter.
- Left out: career centrality scores (betweenness, closeness, eigenvector, PageRank), which rank players almost exactly as career points do.
- The glossary has a new section, Network statistics.
- Checked: Connector and degrees of separation agree with a separate calculation in networkx; all 424 team, 106 season and 682 player card
  sides are identical to the scripts, and no season card overflows.

# Version 0.14.1 (2026-12-26)

Season card, at SD's request. No data or schema change.

- The slanted team colour stripes in the header, front and back, are now broomball sticks: one per team in its colour, heads up, with the
  champion's biggest and on the right.
- Glossary: the season's Connector is told apart from the runner style of the same name.
- Checked: all 106 season card sides are identical to the script, and no stick touches a title, line of text or chip on any season.

# Version 0.14.2 (2026-12-26)

Season card, at SD's request: the header has the slanted team colour stripes of 0.14.0 again, in place of the broomball sticks of 0.14.1.
The sticks are kept as a draft outside the package. No data or schema change.

# Version 0.15.0 (2026-12-26)

Home page, Profile pages and glossary, at SD's request. No data or schema change.

- **Home page:** a gallery of cards replaces the Standings, Latest results and Points leaders tables: the current season's card, then a card
  for each of its teams in the order of the standings, front and back side by side (one side at a time on a phone). It moves on every
  8 seconds, waits while the pointer or keyboard is on a card, stops once the reader uses a button or swipes, and does not start for readers
  who asked for less motion. Links under it lead to the latest results, the season's stats and its profile.
- **Profile pages:** the search bar is as wide as the one on the Cards page.
- **Formulas:** every style (chip) and badge has its formula, in a new column of the glossary's Styles and Badges tables and in the tooltip of
  every chip and badge. cards.json has them as `formula` and `needs`. The glossary also gives the formulas of the chart scale, the
  standing a style needs, the season network's sizes, the goal differential bars, dynamic duos and the network statistics. Column headings
  and some profile numbers show theirs in the tooltip.
- Checked: all 106 season, 424 team and 682 player card sides are identical to the scripts.

# Version 0.16.0 (2026-12-26)

- Player cards for the 113 players who only played in seasons with totals (no game-by-game records), such as
  Jason Williams (Speedy). In place of the style chart, the front shows points, goals and assists per game and a bar of goals and
  assists for each season. The back shows their most goals in one season instead of the best game, and most assists for a
  player without a title. Their profiles now show styles and badges and link to the card.
- cards.json: a runner is eligible with any games (`GPR > 0 OR GP > 0`). The comparison pool is unchanged, and so are all
  existing cards.
- Glossary: "Older seasons" under Card chart.

# Version 0.17.0 (2026-12-26)

- Runner cards: Cleanliness is now the average clean streak, clean games / (games with a penalty + 1), instead of the share of
  games without a penalty, which was close to 100% for most players.
- That axis has `career_only` in cards.json: its outer ring comes from the careers of the players at the same stage, and it has
  no best season, so the yellow line is open there.
- Team cards (share of games without a penalty), the Clean player style and CLEAN% in the Stats tables are unchanged.
- Glossary: the new formula, and a note under Card chart.

# Version 0.17.1 (2026-12-26)

- Runner cards: Cleanliness is the share of recorded games without a penalty again, as in 0.16.0. The change to the average clean
  streak in 0.17.0 is undone.

# Version 0.18.0 (2026-12-26)

- Runner cards: Cleanliness is the average of two shares, recorded games without a penalty and seasons without a penalty. The share of
  games alone was over 90% for most players. Seasons count with 4 or more recorded games for the player, except the few
  seasons with no penalties written down; a player with no such season has only the share of games.
- Team cards, the Clean player style and CLEAN% in the Stats tables are unchanged.

# Version 0.18.1 (2026-12-26)

Team names, at SD's request. No other data and no schema change.

- 126 team names are now in title case, such as Blue Bananas of Death (was BLUE BANANAS OF DEATH). Short words (a, an, the, and, or, for,
  and prepositions of up to three letters) are lower case unless they come first or last. Only capitals changed.
- Kept as they are: NAAPP (initials), GoldSchlager, KLee and Char-izard, and the FREE AGENT names, which the site shows as Substitute.
- Old and new names: `history/2026-12-26-title-case/changes.csv`.

# Version 0.18.2 (2026-12-26)

- #YELO is in capitals again, at SD's request; the other 125 names of 0.18.1 stay in title case. `changes.csv` is updated to match.
- champions.xlsx (kept outside this package): its team names follow the same title case rule. Only capitals changed.

# Version 0.18.3 (2026-12-26)

Team name spellings, at SD's request (`history/2026-12-26-spelling/apply.py`). No other data and no schema change.

- Red-Shirted Stepchildren (was Red Shirted Step Children), Tiger Uppercut (Tiger Upper Cut), Rippin' and the Scorin' (Rippin and the
  Scorin), Too Many Nicks on the Ice Floor (Icefloor), By the Power of Grayskull (Greyskull), The Fightin' Buscemis (Fightin),
  Tyrannosexuals (Tyrannasexuals).
- champions.xlsx (kept outside this package): every champion now has the same name as in the database.

# Version 0.18.4 (2026-12-26)

- The Oxford comma is used throughout the site, at SD's request: pages, notes, tooltips, search boxes, and the descriptions of styles and
  badges, and in the lists the site puts together itself, such as the suggested players and the subs on the team cards. Only text changed.

# Version 0.19.0 (2026-12-27)

Links on the back of the season cards, at SD's request. No data and no schema change.

- Dynamic duos: each name opens that player's profile. So do the names under Most points, which the seasons without assist records show instead.
- Standings: each goal differential bar opens that game's match card.

# Version 0.20.0 (2026-12-27)

The season page's assist network, at SD's request. No data and no schema change.

- It has the style of the season card's network: navy panel, card team colors, dots sized by points, a dashed dot for a substitute, dotted
  arrows for second assists. Dots start in about the same places as on the card, moved apart to make room for the names.
- As before, every goal has its own numbered arrow, names are written out, and the picture can be dragged and zoomed. Arrows between the
  same two players fan out, and a player's loops grow in size, so that the numbers can be read.
- A legend under the picture explains arrows, loops, numbers, dots, and team colors.

# Version 0.21.0 (2026-12-27)

The "Every team" and "Every season" lists on the Cards and Profile pages, at SD's request. No data and no schema change.

- Both lists run from the first season to the latest (they were newest first). Within a year the order is Winter, Spring, Summer, Autumn.
- The teams of a season are in the order they placed, the same as in the season card's standings: champion, runner-up, then by record.
  The seasons before Autumn 2014 have no full standings, so there the champion comes first and the others follow by goals scored.

# Version 0.22.0 (2026-12-27)

- Season cards, at SD's request: each colored band in the top right corner, front and back, opens that team's profile, and hovering
  over it shows the team's name. No data and no schema change.

# Version 0.23.0 (2026-12-27)

Placings settled by the consolation game, at SD's request. No data changed; two views did (`v_stage`, `v_standing` in stats.sql).

- `v_stage`: every game after the championship game is a consolation game too, not only the others of its week. This labels one more
  game, week 13 of Summer 2024.
- `v_standing`: `rank` is now the full order, 1 to the number of teams (it was 1, 2, and 3 for all others). The others still go by wins,
  fewest losses, ties, and goal difference, but the winner of a consolation game comes right before its loser. That swaps third and
  fourth in seven seasons (Spring 2015, 2016, 2022, and 2025, Winter 2023, Autumn 2024 and 2026) and fourth and fifth in Spring 2018.
- The season page, the season and team cards, the profiles, and the "Every team" lists all use this order now. The cards used to go by
  points, which put La Framboise Bleu Icee Slurpees before Nathan's Famous Shotdogs in Summer 2025; that season has no championship
  game, so it goes by wins everywhere.
- "Every team" and "Every season" are newest first again, with the teams in the order they placed.

# Version 0.23.1 (2026-12-27)

- "Every season": the latest year is still on top, but the seasons of a year now run in the order they were played, from Winter to Autumn
  and session 1 before session 2.

# Version 0.23.2 (2026-12-27)

- Home page, Seasons table: the columns run Winter, Spring, Summer, Autumn, the order the seasons are played in (Winter was last).

# Version 0.23.3 (2026-12-27)

- Home page, Seasons table: the four season columns have the same width, and the whole table fits on a phone.

# Version 0.24.0 (2026-12-27)

- Home page, Seasons table, at SD's request: under each session, a dot for every team in its color, in the order the teams placed with the
  champion first. Hovering over a dot shows the team's name, and clicking it opens the team's profile.
- Two sessions in one season are on separate lines, not separated by a bar.

# Version 0.24.1 (2026-12-28)

- The runner style "Roamer" is now called "Mercenary" (`cards.json`, so the player cards, the card script and the glossary).
  Only the name changed: the rule, the formula and the players who earn it are the same. No data changed.

# Version 0.25.0 (2026-12-28)

- Season pages, at SD's request: the tabs follow the Stats page. RUNNERS, GOALIES, TEAMS, and PENALTIES come first, in that order, then
  the tabs only a season has: RESULTS, MATCHES, and ASSIST NETWORK. The old STANDINGS tab is now TEAMS, with STANDINGS (was RECORD) and
  TEAM STATS under it. A season page now opens on RUNNERS, like the Stats page. Old `/standings` addresses go to the new tab.
  Only the tabs moved: no table, data, or schema change.

# Version 0.26.0 (2026-12-28)

- Cards page, at SD's request: every player, team, and season card can be saved as PNG or SVG, with buttons under its front and its back.
  The file shows the card as it is on the page, with the chart (radar or flower) and series picked there. A PNG is 1500 x 2100 pixels,
  which prints at 5 x 7 inches; the corners outside the card are transparent. An SVG is plain shapes and text, so drawing programs can
  open it. New file `src/card-save.js`. No data and no schema change.

# Version 0.26.1 (2026-12-28)

- Season pages, at SD's request: RESULTS, MATCHES, and ASSIST NETWORK are the first three tabs, followed by RUNNERS, GOALIES, TEAMS, and
  PENALTIES in the order of the Stats page. A season page opens on RESULTS. Only the tabs moved; addresses are unchanged.

# Version 0.27.0 (2026-12-28)

- New page, New season, at SD's request: set up a season with its teams, colors, rosters, captains, and schedule, and download the SQL
  that adds it to the database. The maintainer runs the file; the page itself changes nothing. The latest season can be edited
  too, and its file holds only the changes. The draft is kept in the browser. The season can be previewed on the site, and the
  updated `stats.sdb` can be downloaded as well. How to run a file: `db/README.md`.
- Schema: `match.played` (0 scheduled, 1 played). All existing games are 1. New matches start at 0, and the first goal, shot, or penalty
  sets 1 (`match_played_*` triggers). Only played games count in standings, records, and games played, and a season's rosters count
  from its first played game. No statistic of an existing season changed.
- Games to play show as "Upcoming", or "Awaiting result" after their date, on the home, season, match, and profile pages.
- Changing a match to one team twice, or to a team of another season, is now refused, as it already was for a new match.
- `trigger.sql`: a refused edit now undoes the whole statement (ABORT, was FAIL).
- Season order: in lists, and in the previous and next links, Winter comes before the other seasons of its year.
- `audit_findings.py` lists scheduled games more than a week old without a result; `test_triggers.py` has ten more tests.

# Version 0.28.0 (2026-12-28)

- New page, Record a game, at SD's request: enter one game's goalies, shots, substitutes, penalties, and goals, and download the SQL that adds
  it to the database. It takes games on the schedule and games that aren't. The strength of each goal (EV, PP, SH) and `penalty.scored` are worked
  out from the penalties, by the database's own rules. Drafts are kept in the browser, one for each game. A championship game also marks the
  season's champion. How to run a file: `db/README.md`.
- The menu's "New season" is now "Manage", with the tabs Record a game, New season, and Edit (the current season). Old `#new-season` addresses
  go to the new place, and saved season drafts are kept.
- No data and no schema change.

# Version 0.28.1 (2026-12-28)

- Record a game, at SD's request: a + beside each goalie adds a period to the game (it replaces the overtime checkbox), "Add a second goalie" is
  now "Add another goalie", and the checks are split into Errors, Still to fill in, and Worth a look. Only the first two hold back the
  download. Fewer shots than goals, a goal or penalty without a goalie or period, and unanswered substitutes no longer do. No data and no schema change.

# Version 0.28.2 (2026-12-28)

- Record a game: two new games begun in two browser tabs no longer overwrite each other's draft. Found while testing; the page's SQL was not
  affected. No data and no schema change.

# Version 0.29.0 (2026-12-28)

- Home page, at SD's request: the Seasons table also shows the 12 older seasons, Autumn 2010 to Winter 2014, which only have season
  totals. They have no season page, so their links open the season's profile. No data and no schema change.

# Version 0.30.0 (2026-12-29)

- Game recaps, at SD's request: the recaps in the league's emails are shown above the match cards, for 372 of the 546 recorded
  games (Autumn 2015 to Winter 2027, nearly all of them from 2018 on). A player's name in a recap links to their profile.
- Schema: new column `match.recap` (text, optional). A name is written `[Kirby](player:ID)`, ID being `player.id`. Every other table, column, and
  value is unchanged. `history/2026-12-29-recaps/` has the recaps as a table and the script that stores them; use it for new ones too.
- Where a recap and the recorded game differ, nothing was changed: the list is section 11 of DATA_ISSUES.md.
- Design page: `recap` described, and the diagram redrawn with it.

# Version 0.30.1 (2026-12-29)

- Data corrections approved by SD: 152 issues found by comparing the database with the league emails and 239 scoresheets (419 changes).
  `history/2026-12-29-scoresheets/` has every change with its issue number and the script that made them. No schema change.
- Final scores: matches 301 (4-4, was 3-5), 320 (1-6, was 2-5), 369 (2-1, was 1-0), 408 (6-5, was 5-4), and 512 (6-1, was 5-1). Two of
  the missing goals had been stored as penalties without a foul.
- Overtime: the winners of matches 311, 493, and 509 are now in overtime, so their losers get an overtime loss.
- 2024 Summer: the championship game is match 376 (week 13), not 375. Same champion and runner-up.
- 2020 Winter: the two games of March 1, 2020, are entered from the league email (matches 547 and 548), with their recaps. Few times, and no
  assists, goalies, or shots; the order of Gold's first three goals is a guess.
- Empty net: taken off 13 goals (the two games of the 2026 Autumn finals, and matches 281, 367, and 498) and put on the goals that were scored on one. In
  match 512 nobody was in net, so all seven goals are empty net.
- Shots: the two teams' shots were swapped in nine games (and in match 272), which also undoes the raises of December 18 in
  matches 398 and 429. Missing shots were added, and wrong counts corrected.
- Goals: scorers, assists, goalies, times, periods, and the order of the goals. Penalties: players, fouls, times, periods, two missing ones, and `scored`
  for 80 of them.
- Matches: dates of 364, 365, 368, 369, and 449; the evening times of 2019 Winter; games 1 and 2 the right way around for 346 and 347, and 350 and 351.
- Players "Will" (Will Eger) and "Collon?" (Colin Barrett) deleted. Extra spaces removed from eight team names.
- DATA_ISSUES.md: sections 10 and 11 are now one list of what is still open.

# Version 0.30.2 (2026-12-29)

- Data corrections decided by SD: goalies and empty net marks (`history/2026-12-29-goalies/`, 20 changes). No score and no schema change.
- Match 489: AJ Bolyard was not a goalie in this game. The first three goals and White's first-half shots are now Spencer Langrock's.
- Seven goals (1593, 1596, 1779, 2003, 2227, 2228, and 2784) are no longer empty net, because the emails say that the scoring team had pulled its
  own goalie. They are charged to the goalie in net. This replaces the earlier rule for these goals; the others kept by that rule are unchanged.
- Goal 2301, the overtime winner of match 430, is now empty net, with no goalie.

# Version 0.30.3 (2026-12-30)

- Data corrections approved by SD: the suggested answers for 28 open issues (`history/2026-12-30-decisions/`, 40 changes). Four of them keep the record,
  and one is not about the database. SD also decided to keep the record in 17 other issues. No final score, standing, or schema change.
- Scorers: goals 1140, 1306, 1469, 1525, 1611, 1974, and 2375. Assists: goals 632, 956, 1140, 1611, 1856, 2110, 2375, and 2642.
- Goals 1581 and 1846 are now empty net, with no goalie. In match 220, Gubi's goal comes before Hopkins's.
- Games 1 and 2 are the other way around in 2022 Spring week 1 (matches 249 and 250) and 2024 Spring week 1 (356 and 357).
- Penalties: 840 added (Getches, match 285: no period, and the foul is not known, so MINOR), 835 deleted (an estimate), 645 begins at 5:30, 601 at
  1:10, and Caleb Cobb served 511. Goals 1872 and 1904 are therefore even strength.
- Goal 1573 (match 275, power play) now has the time 1:01. It is an estimate: the goal ended penalty 601, and came between 1:10 and 0:52.
- Match 249: the two teams' shots were swapped.

# Version 0.30.4 (2026-12-30)

- Data correction given by SD (`history/2026-12-30-order/`): Nathan Hauke's goal 1117 (match 198) was at 7:08, not 17:08. The goals of that game are now
  in clock order. No score or game-winning goal changes.

# Version 0.30.5 (2026-12-30)

- Data correction approved by SD (`history/2026-12-30-shots/`): Orange had 9 shots in the first period of match 249, not 8, as tallied on the scoresheet.

# Version 0.30.6 (2026-12-30)

- Data addition decided by SD (`history/2026-12-30-substitute/`): Ryan Schradin is a substitute in 2014 Winter, on the new team FREE AGENT 2014-24-1
  (team 1001, roster 2868), with the four goalie lines that had no place: 4 wins, 1 loss, and 9 goals against. The site counts 5 games and one more
  season for Schradin.

# Version 0.30.7 (2026-12-30)

- Data corrections decided by SD (`history/2026-12-30-emails/`, 16 changes). Three scores change, and no champion.
- Match 329 is a 3-3 tie, not a 4-2 win for Green: goal 1837 (Kamphaus) is White's, on Langrock. Green's record in 2023 Autumn is 7-0-1.
- Match 326 is 8-0: goal 1826 is Kamphaus's, and Kamphaus's empty net goal at the end is added (2927, no time).
- Match 288 is 5-2: a Green goal by UNKNOWN is added (no time), and it comes before Cavallon's. The ids of the last goals moved.
- Match 496: goals 2655 and 2656 are no longer empty net, and are charged to Langrock.
- Goal 839 was at 12:55, not 2:55. The first assist of goal 2182 is UNKNOWN, and the player "John" (179) is deleted.

# Version 0.30.8 (2026-12-30)

- Data corrections decided by SD (`history/2026-12-30-names/`, 8 changes). No score, standing, or game-winning goal changes.
- Goal 534 was at 0:24, not 6:24. The scorer and the assist of goals 1682 and 1305 are swapped: Mullady from Bort, and Sun from Dai Tran-Trong.
  Goal 1226 is Colin Barrett's.
- Two names in the recaps now have links: Kasey Kirby (match 268) and Joe Nudi III (match 211, inferred).

# Version 0.31.0 (2026-12-30)

Referees and scorekeepers, asked for by SD, with badges for them and for the other roles.

## Database
- `match` has five new columns: `referee1`, `referee2`, and `scorekeeper1` to `scorekeeper3`. Each is a player or empty. They are
  filled in from the first column on, and nobody is named twice in one role (`ck_match_referees`, `ck_match_scorekeepers`).
  The same person can be a referee and a scorekeeper of one game. A player who is named there can't be deleted.
- 351 games have a referee and 196 a scorekeeper, from the sheet "Referees and scorekeepers" of the issues workbook. The
  scoresheet is followed where it names somebody (163 and 98 games), otherwise the assignment in the league email. An emailed name
  is left out when it was a backup or an option, and in 17 cases because the person has a goal, assist, penalty, or time
  in net in that same game. Record: `history/2026-12-30-officials/`.
- New view `v_official`: one row per person, role, and game. `v_player_role` has two new columns, `REF` and `SK`.
- `tools/test_triggers.py`: 6 new tests, 37 in all.
- No goal, shot, penalty, or score changed.

## Site
- A line above each match card names the referees and scorekeepers, with links to their profiles.
- Stats, ROLES tab: games as referee and as scorekeeper. A player's profile shows both beside their name.
- Record a game: five optional fields for them. A name must be in the database.
- 12 new badges on the runner cards: Every role, Championship captain, 5 seasons as captain, Captain, Commissioner,
  50 games as referee, 10 games as referee, 10 games as scorekeeper, Behind the scenes, Referee, Scorekeeper, and Both ends of
  the rink. Nobody has Commissioner until `roster.commissioner` is filled in.
- A runner card now shows up to ten badges, not eight, so that the new ones hide fewer of the old ones.

# Version 0.31.1 (2026-12-30)

- "Laux" as referee on four scoresheets is Dave Laux (SD): matches 306, 379, 477, and 498 name Dave as the second referee.
  "Laux" as scorekeeper on four others (424, 429, 447, and 504) stays empty, because nobody knows which Laux it was.
  Record: `history/2026-12-30-laux/`.

# Version 0.31.2 (2026-12-30)

- Recaps, referees, and scorekeepers from a second batch of league emails, March 2014 to December 2016 (`history/2026-12-30-messages/`).
- 38 more games have a recap: 412 of 548. They are in 2014 Autumn to 2017 Winter.
- 90 games of the same seasons have their referees or scorekeepers, from the assignments in the emails: 406 games now have a referee and 284
  a scorekeeper. Names that were only a backup or an option, and three people who played in the game themselves, are left out.
- Only empty fields were filled in. No goal, shot, penalty, or score changed.

# Version 0.31.3 (2026-12-30)

- Recaps, referees, and scorekeepers from a third batch of league emails, September 2013 to November 2026
  (`history/2026-12-30-messages-2/`).
- 38 more games have a recap: 450 of 548. They are from 2017 Summer to 2022 Autumn.
- 24 more games have their referees or scorekeepers, from the assignments in the emails: 424 games now have a referee and 306 a
  scorekeeper. Where a scoresheet already named the people, the scoresheet was kept.
- Only empty fields were filled in. No goal, shot, penalty, or score changed.

# Version 0.31.4 (2026-12-30)

Data from the league emails, approved by SD (`history/2026-12-30-gaps/`, with every change in `changes.csv`).

- 2018 Autumn: the championship game is added (match 549). Game Overmann beat Kylo Ren's High Pants 3-2 in overtime. The order of the
  first four goals, the times, the goalies, and which of Kirby's goals Negrón assisted are not known.
- 190 dates, 371 start times, and 206 rinks are filled in. Kettler Capitals Iceplex and Herbert Wells Ice Rink are new.
- 57 captains from 2013 Autumn to 2019 Winter, and the commissioners of all but a few seasons.
- 2014 Spring: the season records of the other five teams.
- Match 470: Langrock was in Black's net and Guggenheim in Yellow's. Karash did not play.
- Match 256: goal 1469 is Dan Pall's again (it was changed in 0.30.3). Match 165: Langrock's goal and Laux's penalty are in period 2.
- Match 65: the winner came in the second overtime. Match 51: goal 327 is a power-play goal, and penalty 156 is tripping.
- Matches 107 and 108 swapped game numbers.
- `tools/audit_findings.py` accepts a team that plays twice on a night of three games (2015 Winter and 2018 Spring, five teams).

# Version 0.32.0 (2026-12-30)

- The commissioner is now a column of the season, `season.commissioner` (a player id, empty when not known), so a commissioner need
  not be on a roster (SD's rule). `roster.commissioner` is gone, and `tools/rebuild_db.py` moves its marks when it reads an older database.
- `v_player_role` counts from the new column, and also lists a person whose only role is commissioner.
- New season page: one Commissioner field for the season replaces the "Comm." button of each player.
- Data: Sean Greeney is the commissioner of 2016 Autumn (`history/2026-12-30-commissioners/`). 2017 Summer, 2018 Autumn, and 2019 Winter
  are not known.

# Version 0.32.1 (2026-12-30)

- Reference, Design tab: the entity-relationship diagram shows `season.commissioner` and the referees and scorekeepers of a match
  (missing since 0.31.0), and the table list describes the commissioner.
- `tools/check_diagram.py` compares the diagram's source with the database. The GitHub Pages workflow runs it.

# Version 0.32.2 (2026-12-30)

Data corrections approved by SD (`history/2026-12-30-last-calls/`).

- Matches 43 and 44 (2015 Autumn, week 6) and 95 and 96 (2016 Autumn, week 6) swapped game numbers.
- Match 192: the two teams' shots were the wrong way around. Weber has 12 saves on 12 shots.
- Match 131: Logan Bair was in net for Mullady's goal, with one shot. Weber keeps the other 14 shots.
- Match cards: a goalie's saves now leave out empty net goals and goals charged to another goalie, as the goalie statistics
  always did. Before, every goal of the other team counted against each goalie.
- Goals 268, 2137, and 2394, overtime winners in games without goalies in overtime, are empty net.

# Version 0.32.3 (2026-12-31)

Data corrections approved by SD (`history/2026-12-31-sheets/`), from two scoresheets of January 21, 2019, and a point table.

- Matches 197 and 198 (2019 Winter, week 4) swapped game numbers and start times.
- Goal 1117 is in period 2, at 17:08, and goal 1110 is at 11:10.
- Caleb Cobb is a scorekeeper of match 197, instead of Alex Homme.
- Match 326 (2023 Autumn, week 2): six assists changed or added, and the empty net goal has the time 0:07.

# Version 0.33.0 (2026-12-31)

Approved by SD (`history/2026-12-31-review/`): issues O100, O101, O109, O113, and O125.

- **5-on-3 (O125):** a power-play goal now ends only one 2-minute minor of the other team, the one that would run out first, and no longer all of
  them. Changed in `v_point_strength` (`stats.sql`) and on the Record a game page, with 6 new trigger tests. No goal on record changed its strength.
- **2019 Winter (O109):** two games added. Match 550 (week 7): The Fighting Mongooses 2-1 Gubi or Not Gubi. Match 551 (week 8): Maize Rage 1-1
  1-800-382-5633. Both have their recap and referees. No goal times, shots, or scorekeepers are known. Gubi's goal is by UNKNOWN, and Theo
  Weber's assist on the game winner is a guess.
- **2015 Winter (O101):** in match 62, Ken Zinser is in the net of The Moose Is Loose and Paul Seiffert in Gangreen's.
- **2014 Winter (O113):** `legacy_record` has Black Is the New Black (4-4-1), Red Barons (3-3-2), and Nudi Bar (2-6-0). Black counts 9 games instead of 8.
- **New Guy Adam (O100)** is Adam Kleven, and is no longer a player of their own.

# Version 0.33.1 (2026-12-31)

Data corrections approved by SD (`history/2026-12-31-goalies-and-gaps/`): issues O102, O105, O123, and O124. O115 was closed with no change.

- Match 414 (2024 Winter, week 7): the six goals without a goalie have one: Simon Guggenheim in Blue's net and Spencer Langrock in Yellow's.
- Match 346 (2023 Winter, week 4): Nathan Centofanti is in Orange's net, a shutout. The number of shots is not known.
- Match 302 (2023 Spring, week 2): John Ormonde, not Nathan Centofanti, is the goalie on penalty 614.
- Match 540 (2026 Autumn, week 8): goals 2880 and 2881 are in period 1, and 2882 in period 2.
- `penalty.scored` is filled in for 371 penalties from the recorded times: 103 yes and 268 no.

# Version 0.33.2 (2026-12-31)

Players that nobody could identify are entered as UNKNOWN, at SD's request (`history/2026-12-31-unknown-players/`). Their issues stay open.

- Assists of "Matt" (goal 1257), "Behr" (1838), "Nolbaum" (1841), "New Guy Johnathan" (1802), and "New Guy White Helmet" (1806) are by UNKNOWN.
- Goal 2737 has a second assist, by UNKNOWN: the scoresheet names a "Jordan".
- The five names are no longer players. They had only that assist and a substitute's roster spot. The substitute team of 2023 Autumn, which had
  only Behr and Nolbaum, is gone too.
- The players of O96 (goal 2406) and O248 (penalty 804) were UNKNOWN already.

# Version 0.34.0 (2026-12-31)

- Player cards show the typical player of their style by default, at SD's request. The checkbox on the Cards page still hides it, and the
  browser remembers that. A choice saved before this version doesn't count, because the old default was saved with it.
- The card scripts show it too. `--no-typical` leaves it out; `--typical` is still accepted.

# Version 0.34.1 (2026-12-31)

- JJ Goodchild (2023 Spring) and Janet Goodchild (2024 Winter) are one player, now named Janet "JJ" Goodchild, at SD's request
  (`history/2026-12-31-goodchild/`). Player 141 is kept, and 151 is gone.

# Version 0.34.2 (2026-12-31)

- Fixed: "Check the database" failed on GitHub in 0.33.0 to 0.34.1, with "no such column: h.gs". The view `v_point_strength` of 0.33.0 did not
  run in the older SQLite of GitHub's runner (3.45.1). Adding or changing goals and penalties with such a version failed too. The view is rewritten
  (`history/2026-12-31-older-sqlite/`), gives the same results, and is tested in SQLite 3.36 to 3.55. No data changed.
