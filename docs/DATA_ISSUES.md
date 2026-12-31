# Data issues to resolve

Checked against version 0.34.2 (2026-12-31). When an issue is resolved, note the version that fixed it and remove it
from this list, and log the fix in CHANGES.md under that version. The O numbers are those of the issues workbook
(`league-email-findings.xlsx`, not in this package), which is the master list: it has the evidence for each issue, and the solved ones.

Open problems in the database that were found when the league officials' list of champions (`champions.xlsx`) was
compared with it. Nothing below has been changed in the data: the affected seasons stay as they are until the missing
games or results are recovered. Each item says what the site shows meanwhile.

## 1. Seasons with missing games or a different result

The officials' final records count every game of the season, the championship game included.

| Season (database) | Champion in the sheet | Sheet record (W-L-T) | Database record | What is wrong |
|:--|:--|:--|:--|:--|
| 2019 Winter 1 (sheet: 2018-19 Winter) | Gubi or Not Gubi | 5-3-0 | 3-3-0 | Weeks 1 to 6 are in the database, and one game each of weeks 7 and 8 (14 matches, 5 teams, 2018-12-02 to 2019-02-24). Five games are missing because their scores are not known: one of 2019-02-17, the semifinals of 2019-03-04, and the final and the consolation game of 2019-03-10 (O109). Gubi is missing 2 games, both wins. |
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
season, so the table has 21 rows (with five more for 2014 Spring and three for 2014 Winter, from the league emails, and one for a substitute), and for every other team in those seasons the 8 games that league officials confirmed
are still assumed until its record is added:

    INSERT INTO legacy_record (team, W, L, "T") VALUES (<team id>, 5, 3, 0);

| Season | Champion | Record | Games used |
|:--|:--|:--|--:|
| 2010 Fall | Frank's Bar All Stars | 3-1-2 | 6 |
| 2012-13 Winter | Kasey & The Sunshine Band | 4-2-0 | 6 |
| 2014 Spring | Lemon Partied Out | 6-2-1 | 9 |
| 2013-14 Winter | Connect Four Loko | 7-2-0 | 9 |
| the other eight older seasons | | | 8 |

For 2014 Winter, the finalists (Connect Four Loko and Black Is the New Black) played 9 games and the other teams 8, 25 games in all, the same as in the
goalies' totals. For 2010 Fall and 2012-13 Winter, the goalies' totals add up to about 8 games per team, so 8 is kept for the teams without a
record. Whether any older game ended in a tie is only known through these records.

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

With that rule the side is known for all but 6 goalie games. Those below
are left out of wins and ties (53 before the December 2026 cleanup, 51 before 0.11.2, 12 before 0.30.1, 11 before 0.30.2, 10 before 0.30.3, 9 before 0.33.1). Regenerate the list with
`python3 prototype-2-goalie_gen_cards.py stats.sdb --issues`.

- **Entered on both sides (6):** the goalie's goals or shots are on both sides in the same game. In 2021 Autumn 2 this
  is every Patrick Joyce game, so he may have been the only goalie and played for both teams.

| Season | Week | Game | Goalie | Why the side is unclear |
|:--|--:|--:|:--|:--|
| 2021 Autumn 2 | 1 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 2 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 3 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 4 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 5 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 5 | 1 | Sean Greeney | entered on both sides within one table |

## 7. Gaps in record-keeping (kept as they are)

These are things that were not written down. They are not errors, and the database keeps what is available
(`python3 tools/audit_findings.py stats.sdb audit.csv` counts them): 470 goals have no time and 17 no period, 32 goals
that are not empty-net have no goalie (15 of them in the two games of March 1, 2020), 166 penalties have no time, 223 penalties have
no `scored` value, 33 matches have no start time, 54 games have no shots, and 13 more have no number of shots. A time without a period is kept as recorded.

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

The issues left from the December 2026 check, the league emails, and the scoresheets, as of 0.34.2. "Your call" is SD's to decide.
Take a line off when it is settled. Don't reorder goals blindly: some have a wrong time or period instead.
The 48 goalies filled in as the usual one are listed in `history/2026-12-24-resolutions/changes.csv`; penalty 744 (starts 11:25) was moved to fit a goal.

| No. | What it needs | Season | Match | Issue | Suggested |
|:--|:--|:--|:--|:--|:--|
| O279 | Your call | Autumn 2016 to Winter 2020 |  | Are Stephanie Berman and Stephanie Hopkins the same player? | Merge them into Stephanie Hopkins, the later name, if you know that they are the same person. |
| O280 | Your call | Winter 2011 to Winter 2015 |  | Are Kara Hendrickson and Kara Brooks the same player? | Merge them into Kara Brooks, the later name, if you know that they are the same person. |
| O97 | Needs information | Winter 2018 | 176 | Which goals were the other Brett Schneider's? | Kept open at your request (December 31, 2026). One of the two Brett Schneiders may remember. |
| O100 | Needs information | Summer 2023 | 322, 323 | Who are "New Guy Johnathan" and "New Guy White Helmet"? | Langrock (Red's captain) or Fletcher (White's captain) may remember. |
| O109 | Needs information | Winter 2019 |  | Winter 2019: five games after February 10, 2019, are missing | Enter these once their scores are found: Maize Rage vs. Bleached Ice Holes (February 17), the two semifinals (March 4), and the final and the consolation game (March 10). |
| O265 | Needs information | Autumn 2013 to today |  | Who were the commissioners of Summer 2017, Autumn 2018, and Winter 2019? | You will fill these in later. |
| O96 | Needs information | Summer 2025 | 451 | Who is the "occasional sub Matt"? | Perhaps Matthew Keane. Fajman (referee and scorekeeper) or Held (Blue's captain) may remember. |
| O229 | Needs information | Spring 2026 | 512 | Who is "Jordan"? | Bowman (Black's captain) may remember. |
| O98 | Needs information | Autumn 2019 | 225 | Who is "Matt" (one assist)? | Lauren Elwell (scorekeeper) or Blue's captains, Negrón and Shalaty, may remember. |
| O99 | Needs information | Autumn 2023 | 330 | Who are "Behr" and "Nolbaum" (one assist each)? | Getches (scorekeeper) or Baker (White's captain) may remember. |
| O248 | Needs information | Summer 2026 | 517 | Who is "Stephen"? | Rose Blanchard (scorekeeper) or Ault (Black's captain) may remember. |
| O126 | Optional | Autumn 2013, Winter 2014, and Spring 2014 |  | Autumn 2013, Winter 2014, and Spring 2014 could have real game records | Kept open at your request (December 31, 2026). Entering the games means giving up the season totals, unless the database is changed so that a season can have both. |
| O129 | Optional |  |  | 98 games have no recap | Add those two when the email is out. |

The players of O96, O98, O99, O100, O229, and O248 are entered as UNKNOWN until somebody knows who they were (SD). The names as they were
written are in `history/2026-12-31-unknown-players/changes.csv`.

Settled as not recoverable: nine penalties stay by UNKNOWN (344 to 346, 622, 641, 642, 655, 693, and 804), and the games of 2017 Winter,
week 2, were lost with the rink (SD).

## 11. Referees and scorekeepers

Since 0.31.0 a game can name its referees and scorekeepers. Of the 551 games played, 427 have a referee and 306 a scorekeeper.
- 264 of the refereed games and 208 of the scored ones rest on the assignment in the league email alone. Where a scoresheet
  names the people too, it often names others, so treat these as likely, not certain.
- Many emails name only the team that keeps score. Those games have no scorekeeper.
- Four scoresheets name only "Laux" as scorekeeper (matches 424, 429, 447, and 504): Dave or Tara, not known. Left empty (SD).
- Also not settled: "Aaron" (193), "B+O" (249), "Sun" (251), "Kirbers" (333), "Me" (444 and 513), "Hall" (482), and "CheetoHead" (542).
