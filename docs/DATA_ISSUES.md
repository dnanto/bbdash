# Data issues to resolve

Checked against version 0.1.0 (2026-12-19). When an issue is resolved, note the version that fixed it and remove it
from this list, and log the fix in CHANGES.md under that version.

Open problems in the database that were found when the league officials' list of champions (`champions.xlsx`) was
compared with it. Nothing below has been changed in the data: the affected seasons stay as they are until the missing
games or results are recovered. Each item says what the site shows meanwhile.

## 1. Seasons with missing games or a different result

The officials' final records count every game of the season, the championship game included.

| Season (database) | Champion in the sheet | Sheet record (W-L-T) | Database record | What is wrong |
|:--|:--|:--|:--|:--|
| 2019 Winter 1 (sheet: 2018-19 Winter) | Gubi or Not Gubi | 5-3-0 | 3-2-0 | Only weeks 1 to 6 are in the database (12 matches, 5 teams, 2018-12-02 to 2019-02-10). If all 5 teams played 8 games there would be about 20 matches, so the later weeks, including any playoffs, were never entered. Gubi is missing 3 games (2 wins and 1 loss). |
| 2018 Fall | Game Overmann | 6-1-1 | 5-1-1 | Weeks 1 to 7 are in the database (14 matches, 4 teams) and week 8 is missing. Week 8 probably held the championship and consolation games. The matches of this season also have no dates. |
| 2015-16 Winter | Communist Par-Tay | 2-4-1 | 3-4-0 | Same 7 games, but one result differs. One of the three recorded wins (week 1, 4-3 against That's No Broom; week 7, 4-3 against Sith Happens; week 8, 6-2 against That's No Broom) is a tie in the official record. Week 4 has no matches (4 teams, 14 matches); it may have been cancelled, which is not confirmed. The matches of this season also have no dates. |

What the site shows: the sheet's champion is listed first in the standings, but there is no runner-up and no game is
marked as the championship game. The stage labels (Championship, Consolation) are not shown for these seasons. Their
W, T, L and the games-played counts use only the games that are in the database.

When the data is recovered: add the missing matches, then set the three seasons' championship game in
`champions.sql` (the `INCOMPLETE` list in `tools/make_champions_sql.py` names them) and regenerate it with

    python3 -I tools/make_champions_sql.py champions.xlsx stats.sdb > champions.sql

## 2. Older seasons: game counts

The table `legacy_record` (team, W, L, T) holds the final record of a team in an older season, and the site now uses
W + L + T as the number of games that team played instead of assuming 8. The sheet only gives the champion of each older
season, so the table has 12 rows, and for every other team in those seasons the 8 games that league officials confirmed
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
  Choice Summertime Warriors). The second-to-last game (week 12) is marked as the championship game, as the old rule
  did. If week 13 was the championship, change that one line in `champions.sql`.
- **Season in progress.** 2027 Winter has no champion and no championship game until the sheet is extended.

## 4. Team names

Not changed in the database. Spelling in the sheet differs from the database for these champions (matching ignores case,
hyphens and a leading "The", and three names needed an alias in `tools/make_champions_sql.py`):

| Sheet | Database |
|:--|:--|
| Mad Mach: Fuchsia Road | Mad Mach: Fuschia Road (trailing space) |
| RED (William's Version) | William's Version |
| Gold Team | gold |
| The Grapes of Lust | GRAPES OF LUST |
| Frank's Bar All Stars | FRANK'S BAR ALL-STARS |
| Yellow Bellied Chickens | Yellow-Bellied Chickens |

Several team names also end in spaces, and one ends in a non-breaking space ("Red Red Wine(d up and shoot)", 2024 Fall).
`champions.sql` trims both. Cleaning the names would be safer.

## 5. Possible use of the sheet's rink column (not done)

The sheet gives the rink for each season. 206 matches have no rink in the database, so the season's rink could fill
many of them. This was not done because it is not a statistic and the sheet names one rink per season.

## 6. Goalie games where the goalie's team is unclear

The goalie cards (`prototype-2-goalie`) count wins and ties, which needs the side each goalie defended. That side is
read from the goals and shots recorded against the goalie:

- `point.team` is always the scoring side (1 home, 2 away), so a goalie who allowed a goal was on the other side.
- `shot.team` changed meaning: up to Winter 2018 (season id 25) it is the goalie's own side; from Summer 2019
  (season id 26) on it is the shooting side, like `point.team`. Nothing in the database records the change.

With that rule the side is known for 1,023 of 1,074 goalie games (894 of them agree with the goalie's roster team; in
114 the goalie is on neither team's roster, as a substitute would be; 15 point to the other team). The 51 games below
are left out of wins and ties (53 before the December 2026 cleanup, which fixed some goalies). Regenerate the list with
`python3 prototype-2-goalie_gen_cards.py stats.sdb --issues`.

- **Entered on both sides (7):** the goalie's goals or shots are on both sides in the same game. In 2021 Autumn 2 this
  is every Patrick Joyce game, so he may have been the only goalie and played for both teams.
- **Goals and shots disagree (36):** all from Summer 2019 on; probably an entry error in one of them.
- **Nothing recorded (8):** no goals or shots against the goalie, so there is no side to read. One of them is UNKNOWN, the
  goalie of an estimated penalty (2023 Autumn week 8 game 2).

| Season | Week | Game | Goalie | Why the side is unclear |
|:--|--:|--:|:--|:--|
| 2019 Autumn 1 | 2 | 2 | Jesse Lehman | goals and shots put the goalie on different sides |
| 2021 Autumn 2 | 1 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 2 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 3 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 4 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 5 | 1 | Patrick Joyce | entered on both sides within one table |
| 2021 Autumn 2 | 5 | 1 | Sean Greeney | entered on both sides within one table |
| 2022 Spring 1 | 1 | 1 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2022 Spring 1 | 1 | 1 | Paul Seiffert | goals and shots put the goalie on different sides |
| 2022 Spring 1 | 4 | 1 | AJ Bolyard | goals and shots put the goalie on different sides |
| 2022 Spring 1 | 4 | 1 | Paul Seiffert | goals and shots put the goalie on different sides |
| 2022 Autumn 1 | 1 | 1 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2022 Autumn 1 | 1 | 1 | Spencer Langrock | goals and shots put the goalie on different sides |
| 2022 Autumn 1 | 7 | 1 | Patrick Joyce | no goals or shots recorded for the goalie |
| 2023 Spring 1 | 2 | 2 | Nathan Centofanti | no goals or shots recorded for the goalie |
| 2023 Autumn 1 | 3 | 1 | AJ Bolyard | goals and shots put the goalie on different sides |
| 2023 Autumn 1 | 8 | 1 | Spencer Langrock | goals and shots put the goalie on different sides |
| 2023 Autumn 1 | 8 | 2 | UNKNOWN | no goals or shots recorded for the goalie |
| 2023 Winter 1 | 1 | 2 | John Ormonde | goals and shots put the goalie on different sides |
| 2023 Winter 1 | 1 | 2 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2023 Winter 1 | 4 | 1 | Nathan Centofanti | no goals or shots recorded for the goalie |
| 2023 Winter 1 | 4 | 2 | Jesse Lehman | no goals or shots recorded for the goalie |
| 2024 Summer 1 | 11 | 1 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2024 Summer 1 | 11 | 1 | Spencer Langrock | goals and shots put the goalie on different sides |
| 2024 Autumn 1 | 6 | 1 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2024 Autumn 1 | 6 | 1 | Ryan Schradin | goals and shots put the goalie on different sides |
| 2024 Winter 1 | 7 | 2 | Spencer Langrock | no goals or shots recorded for the goalie |
| 2024 Winter 1 | 8 | 2 | Spencer Langrock | no goals or shots recorded for the goalie |
| 2025 Winter 1 | 1 | 2 | Catherine Szkop | goals and shots put the goalie on different sides |
| 2025 Winter 1 | 1 | 2 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2025 Winter 1 | 5 | 2 | Catherine Szkop | goals and shots put the goalie on different sides |
| 2025 Winter 1 | 5 | 2 | Jesse Lehman | goals and shots put the goalie on different sides |
| 2025 Spring 1 | 6 | 1 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2025 Spring 1 | 6 | 1 | Spencer Langrock | goals and shots put the goalie on different sides |
| 2025 Spring 1 | 8 | 2 | Phil Karash | goals and shots put the goalie on different sides |
| 2025 Spring 1 | 8 | 2 | Simon Guggenheim | goals and shots put the goalie on different sides |
| 2025 Summer 1 | 1 | 1 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2025 Summer 1 | 1 | 1 | Simon Guggenheim | entered on both sides within one table |
| 2025 Summer 1 | 6 | 1 | Simon Guggenheim | no goals or shots recorded for the goalie |
| 2025 Autumn 1 | 1 | 1 | David Cook | goals and shots put the goalie on different sides |
| 2025 Autumn 1 | 1 | 1 | Phil Karash | goals and shots put the goalie on different sides |
| 2026 Winter 1 | 1 | 1 | David Cook | goals and shots put the goalie on different sides |
| 2026 Winter 1 | 1 | 1 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2026 Winter 1 | 1 | 1 | Spencer Langrock | goals and shots put the goalie on different sides |
| 2026 Winter 1 | 5 | 1 | Simon Guggenheim | goals and shots put the goalie on different sides |
| 2026 Spring 1 | 3 | 1 | David Cook | goals and shots put the goalie on different sides |
| 2026 Spring 1 | 3 | 1 | Patrick Joyce | goals and shots put the goalie on different sides |
| 2026 Spring 1 | 6 | 2 | David Cook | goals and shots put the goalie on different sides |
| 2026 Spring 1 | 6 | 2 | Simon Guggenheim | goals and shots put the goalie on different sides |
| 2026 Spring 1 | 7 | 2 | David Cook | goals and shots put the goalie on different sides |
| 2026 Spring 1 | 7 | 2 | Simon Guggenheim | goals and shots put the goalie on different sides |

## 7. Gaps in record-keeping (kept as they are)

These are things that were not written down. They are not errors, and the database keeps what is available
(`python3 tools/audit_findings.py stats.sdb audit.csv` counts them): 446 goals have no time and 16 no period, 108 goals
that are not empty-net have no goalie, 168 penalties have no time, 676 penalties have no `scored` value, 190 matches have
no date and 54 games have no shots. A time without a period is kept as recorded.

Goals the strength check can't judge (no time, a game with an untimed penalty, or a period a previous-period penalty
may reach) keep the flag that was entered.

## 8. Estimated penalties

Penalties 828 to 837 were added in the December 2026 cleanup for goals marked PP or SH with no penalty to explain them
(offender UNKNOWN, MINOR, 2 minutes, goalie inferred from the game, time placed so the goal falls in the middle). Their
times are estimates; replace them if the real penalties turn up. See `history/2026-12-18-cleanup/added_penalties.csv`.
