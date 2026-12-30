# Data issues to resolve

Checked against version 0.32.2 (2026-12-30). When an issue is resolved, note the version that fixed it and remove it
from this list, and log the fix in CHANGES.md under that version. The O numbers are those of the issues workbook
(`league-email-findings.xlsx`, not in this package), which is the master list: it has the evidence for each issue, and the solved ones.

Open problems in the database that were found when the league officials' list of champions (`champions.xlsx`) was
compared with it. Nothing below has been changed in the data: the affected seasons stay as they are until the missing
games or results are recovered. Each item says what the site shows meanwhile.

## 1. Seasons with missing games or a different result

The officials' final records count every game of the season, the championship game included.

| Season (database) | Champion in the sheet | Sheet record (W-L-T) | Database record | What is wrong |
|:--|:--|:--|:--|:--|
| 2019 Winter 1 (sheet: 2018-19 Winter) | Gubi or Not Gubi | 5-3-0 | 3-2-0 | Only weeks 1 to 6 are in the database (12 matches, 5 teams, 2018-12-02 to 2019-02-10). If all 5 teams played 8 games there would be about 20 matches, so the later weeks, including any playoffs, were never entered. Gubi is missing 3 games (2 wins and 1 loss). |
| 2015-16 Winter | Communist Par-Tay | 2-4-1 | 3-4-0 | Same 7 games, but one result differs. One of the three recorded wins (week 1, 4-3 against That's No Broom; week 7, 4-3 against Sith Happens; week 8, 6-2 against That's No Broom) is a tie in the official record. Week 4 has no matches (4 teams, 14 matches); the league emails say that it was cancelled, and it was never made up. They also make week 1, an overtime win, the likely "tie" (O111), so the record is kept. |

What the site shows: the sheet's champion is listed first in the standings, but there is no runner-up and no game is
marked as the championship game. The stage labels (Championship, Consolation) are not shown for these seasons. Their
W, T, L and the games-played counts use only the games that are in the database.

When the data is recovered: add the missing matches, then set the three seasons' championship game in
`champions.sql` (the `INCOMPLETE` list in `tools/make_champions_sql.py` names them) and regenerate it with

    python3 -I tools/make_champions_sql.py champions.xlsx stats.sdb > champions.sql

## 2. Older seasons: game counts

The table `legacy_record` (team, W, L, T) holds the final record of a team in an older season, and the site now uses
W + L + T as the number of games that team played instead of assuming 8. The sheet only gives the champion of each older
season, so the table has 17 rows (five more for 2014 Spring, from the league emails), and for every other team in those seasons the 8 games that league officials confirmed
are still assumed until its record is added:

    INSERT INTO legacy_record (team, W, L, "T") VALUES (<team id>, 5, 3, 0);

| Season | Champion | Record | Games used |
|:--|:--|:--|--:|
| 2010 Fall | Frank's Bar All Stars | 3-1-2 | 6 |
| 2012-13 Winter | Kasey & The Sunshine Band | 4-2-0 | 6 |
| 2014 Spring | Lemon Partied Out | 6-2-1 | 9 |
| 2013-14 Winter | Connect Four Loko | 7-2-0 | 9 |
| the other eight older seasons | | | 8 |

Open questions: whether the 9-game records include a playoff game, and whether the other teams of the 6- and 9-game
seasons also played that many games. Until their records are added, a player on one of those other teams is shown with
8 games, so the per-game rates of players from the 6-game seasons are probably understated and those from the 9-game
seasons overstated. Whether any older game ended in a tie is only known through these records.

## 3. Judgement calls made with the sheet

- **Regular-season winners.** The sheet names a champion with the note "No championship game; regular season winner"
  for 2026 Summer, 2025 Summer, 2023 Summer and 2017 Summer. They are counted as champions (CH on the runner pages),
  but no game is marked as a championship game and there is no runner-up.
- **No championship.** 2022 Summer and 2021 Fall (two teams), 2019-20 Winter (pandemic) and 2016-17 Winter (Tucker Road
  fire) have no champion, no runner-up and no championship game: all their matches have an empty `match.championship`.
  Both sessions of the two-session seasons are covered.
- **Seasons where the old rule was wrong.** The earlier rule (second-to-last game is the championship) picked the wrong
  champion in 2025 Fall, 2022 Fall, 2019 Fall, 2017-18 Winter and 2014-15 Winter. In each the official champion won the
  last game of the season, so that game is the championship. The sheet decides the winner; the game is the last game
  that the champion won.
- **2024 Summer.** The champion, Post Nut Garrity, won both of the last two games (weeks 12 and 13, both against Joyce's
  Choice Summertime Warriors). Since 0.30.1 the last one (week 13, August 13) is the championship game: the league emails say that
  the regular season ended on August 6.
- **Season in progress.** 2027 Winter has no champion and no championship game until the sheet is extended.

## 4. Team names

Settled in 0.18.1 to 0.18.3: names are in title case, seven spellings were fixed (`history/2026-12-26-spelling/`), and every
champion in champions.xlsx has the database's name, at SD's request. That includes Mad Mach: Fuschia Road (2026 Summer), which the sheet used
to spell Fuchsia. Red Borchatta may also be a typo; not changed.

The extra spaces at the end of eight names were removed in 0.30.1.

## 5. Rinks

Every game has a rink since 0.31.4. The 206 that were missing come from the league emails, one rink per season.

## 6. Goalie games where the goalie's team is unclear

The goalie cards (`prototype-2-goalie`) count wins and ties, which needs the side each goalie defended. That side is
read from the goals and shots recorded against the goalie:

- `point.team` is always the scoring side (1 home, 2 away), so a goalie who allowed a goal was on the other side.
- `shot.team` changed meaning: up to Winter 2018 (season id 25) it is the goalie's own side; from Summer 2019
  (season id 26) on it is the shooting side, like `point.team`. Nothing in the database records the change; it was worked out
  by comparing shots with goals: where both give a goalie one clear side, shots are on the goalie's side in 341 of 341 cases
  up to Winter 2018, and on the shooting side in 519 of 519 after that (25 of those were corrected in 0.11.2). Since 0.11.1 the view `v_shot` allows for it, so its
  colour is always the shooting team's. The `shot` table itself is unchanged.

With that rule the side is known for all but 9 goalie games. Those below
are left out of wins and ties (53 before the December 2026 cleanup, 51 before 0.11.2, 12 before 0.30.1, 11 before 0.30.2, 10 before 0.30.3). Regenerate the list with
`python3 prototype-2-goalie_gen_cards.py stats.sdb --issues`.

- **Entered on both sides (6):** the goalie's goals or shots are on both sides in the same game. In 2021 Autumn 2 this
  is every Patrick Joyce game, so he may have been the only goalie and played for both teams.
- **Nothing recorded (3):** no goals or shots against the goalie, so there is no side to read.

| Season | Week | Game | Goalie | Why the side is unclear |
|:--|--:|--:|:--|:--|
| 2021 Autumn 2 | 1 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 2 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 3 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 4 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 5 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 5 | 1 | Sean Greeney | entered on both sides within one table |
| 2023 Spring 1 | 2 | 2 | Nathan Centofanti | no goals or shots recorded for the goalie |
| 2023 Winter 1 | 4 | 2 | Nathan Centofanti | no goals or shots recorded for the goalie |
| 2024 Winter 1 | 7 | 2 | Spencer Langrock | no goals or shots recorded for the goalie |

## 7. Gaps in record-keeping (kept as they are)

These are things that were not written down. They are not errors, and the database keeps what is available
(`python3 tools/audit_findings.py stats.sdb audit.csv` counts them): 466 goals have no time and 15 no period, 39 goals
that are not empty-net have no goalie (15 of them in the two games of March 1, 2020), 166 penalties have no time, 594 penalties have
no `scored` value, 33 matches have no start time, and 53 games have no shots. A time without a period is kept as recorded.

The audit also lists two errors that are known: AJ Bolyard's 2 goals against on 1 shot in match 408 (O90, kept by SD), and `scored` = 1 on penalty 722 (its goal fell in the next period, O250).

Goals the strength check can't judge (no time, a game with an untimed penalty, or a period a previous-period penalty
may reach) keep the flag that was entered.

## 8. Estimated penalties

Penalties 828, 831, 832, and 834 were added in the December 2026 cleanup for goals marked PP or SH with no penalty to explain them
(offender UNKNOWN, MINOR, 2 minutes, goalie inferred from the game, time placed so the goal falls in the middle). Their
times are estimates; replace them if the real penalties turn up. See `history/2026-12-18-cleanup/added_penalties.csv`.
Of the ten, 829, 830 and 836 were deleted in 0.11.2, 833 in 0.30.1, and 835 in 0.30.3, and 837 turned out to be a bench penalty for too many men (its time is still an estimate).

## 9. Goalie results with no roster spot: Ryan Schradin, 2014 Winter

Settled in 0.30.6: Ryan Schradin (player 331) played in goal for four teams in 2014 Winter (season id 13) without a roster spot, and is now entered as a
substitute, on the team FREE AGENT 2014-24-1. The four lines are added up in `legacy` (4 wins, 1 loss, 9 goals against):

| Team | W | L | GA |
|:--|--:|--:|--:|
| Nudi Bar | 1 | 0 | 1 |
| Red Barons | 1 | 0 | 2 |
| Connect Four Loko | 1 | 0 | 2 |
| Snowballin' | 1 | 1 | 4 |

The team has a row in `legacy_record` (4-1-0), so that the site counts these 5 games and not the 8 that a team without a record gets. No table on
the site uses old goalie totals.

`legacy` can't say that a player's old points were made as a sub for another team. The 16 lines moved
in 0.9.1 count under the player's own team; `history/2026-12-23-sub-stats/unmatched-lines.csv` keeps the team they were
made for.

## 10. Still to clear up (ongoing)

The issues left from the December 2026 check, the league emails, and the scoresheets, as of 0.32.2. "Your call" is SD's to decide.
Take a line off when it is settled. Don't reorder goals blindly: some have a wrong time or period instead.
The 48 goalies filled in as the usual one are listed in `history/2026-12-24-resolutions/changes.csv`; penalty 744 (starts 11:25) was moved to fit a goal.

| No. | What it needs | Season | Match | Issue | Suggested |
|:--|:--|:--|:--|:--|:--|
| O265 | Needs information | Autumn 2013 to today |  | Who were the commissioners of Summer 2017, Autumn 2018, and Winter 2019? | You will fill these in later. |
| O96 | Needs information | Summer 2025 | 451 | Who is the "occasional sub Matt"? | None yet. The players named Matt in recent seasons are Matt Littenberg (Winter 2024) and Matt Blitz (Autumn 2026). |
| O97 | Needs information | Winter 2018 | 176 | Which goals were the other Brett Schneider's? | None yet. The week 1 box score was a Google Sheet that the email of December 10, 2017, links to. |
| O229 | Needs information | Spring 2026 | 512 | Who is "Jordan"? | Add the second assist when you know who it was. |
| O98 | Needs information | Autumn 2019 | 225 | Who is "Matt" (one assist)? | None. |
| O99 | Needs information | Autumn 2023 | 330 | Who are "Behr" and "Nolbaum" (one assist each)? | None. |
| O100 | Needs information | Summer 2023 | 322, 323 | Who are "New Guy Adam", "New Guy Johnathan", and "New Guy White Helmet"? | Perhaps Adam Kleven for the first. None for the other two. |
| O248 | Needs information | Summer 2026 | 517 | Who is "Stephen"? | Add the player when you know who it was. |
| O109 | Needs information | Winter 2019 |  | Winter 2019: the games after February 10, 2019, are missing | Enter these games once the scores are found. Two are nearly known: Mongooses 2-1 Gubi, and Maize Rage 1-1 1-800-382-5633. |
| O101 | Needs information | Winter 2015 | 62 | Four goals have no goalie | None. |
| O102 | Needs information | Winter 2024 | 414 | Six goals have no goalie | None. |
| O105 | Needs information | Autumn 2022 to Winter 2024 | 302, 346, 414 | A goalie is named, but with no goals or shots (3 goalie games) | Settle 346 this way. None for the others. |
| O113 | Needs information |  |  | Did the other teams of the 6- and 9-game seasons play as many games as the champion? | Add each team's record when it is found. Autumn 2010, Winter 2013, and Winter 2014 are left. |
| O115 | Needs information |  |  | Some goalies have more than 8 results in an 8-game season | Probably playoff games, or games for a second team. No table on the site uses these totals. |
| O123 | Needs information |  |  | 466 goals have no time, and 15 no period | Leave them. |
| O124 | Needs information |  |  | 166 penalties have no time, and 594 do not say if a goal was scored during them | Leave them. |
| O273 | Needs information | Spring 2018 |  | Spring 2018: Skewed Blue's eighth game is missing | Leave it out, unless you know the score. |
| O125 | Optional |  |  | The second power-play goal of a 5-on-3 can only be entered as even strength | Change the check when such a goal comes up. |
| O126 | Optional | Autumn 2013, Winter 2014, and Spring 2014 |  | Autumn 2013, Winter 2014, and Spring 2014 could have real game records | Enter the games, if you want them. It would also give the other teams' records. |
| O129 | Optional |  |  | 98 games have no recap | Add those two when the email is out. |

Settled as not recoverable: nine penalties stay by UNKNOWN (344 to 346, 622, 641, 642, 655, 693, and 804), and the games of 2017 Winter,
week 2, were lost with the rink (SD).

## 11. Referees and scorekeepers

Since 0.31.0 a game can name its referees and scorekeepers. Of the 549 games played, 425 have a referee and 306 a scorekeeper.
- 262 of the refereed games and 208 of the scored ones rest on the assignment in the league email alone. Where a scoresheet
  names the people too, it often names others, so treat these as likely, not certain.
- Many emails name only the team that keeps score. Those games have no scorekeeper.
- Four scoresheets name only "Laux" as scorekeeper (matches 424, 429, 447, and 504): Dave or Tara, not known. Left empty (SD).
- Also not settled: "Aaron" (193), "B+O" (249), "Sun" (251), "Kirbers" (333), "Me" (444 and 513), "Hall" (482), and "CheetoHead" (542).
