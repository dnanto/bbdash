-- Statistics as SQL views.
--
-- Every statistic shown on the site is defined here, so the R pages only select from these views and format
-- the result. The views are layered; each one is built on the ones above it:
--
--   goals and games   v_goal -> v_gwg, v_result -> v_stage -> v_champion -> v_standing, v_team_stat
--   runners           v_runner_event -> v_runner_game -> v_runner_moment_season -> v_runner_moment
--                     v_runner_key -> v_runner_season_stat -> v_runner_total, v_runner_rate_season -> v_runner_rate
--                     v_runner_gw_season -> v_runner_gw, v_runner_cw_season -> v_runner_cw
--                     v_season_games, v_legacy_game -> v_runner_season (with legacy totals) -> v_runner_career
--   goalies           v_goalie_game -> v_goalie_season -> v_goalie_total
--   penalties         v_penalty_player -> v_penalty_player_total, v_penalty_call -> v_penalty_call_total
--   roles             v_runner_career, v_runner_rate, v_goalie_season, roster.captain, season.commissioner, v_official -> v_player_role
--   data checks       v_point_strength -> v_point_strength_issue -> v_point_strength_issue_penalty
--                     (goal strength against the penalties; used by the triggers in trigger.sql, not by the site)
--
-- Conventions
--   * A "season" is one row of the season table (year, season, session), identified by season_id.
--   * Goals are assumed to have been entered in the order they were scored; "order" means point.rowid.
--   * Counts that were not recorded are 0. A value that cannot be calculated (for example a rate with no games,
--     or a shot count for a game without shot rows) is NULL; the site shows NULL as N/A.
--   * Percentages are in the range 0-100 and are not rounded; rounding is left to the page.
--   * The "legacy" table holds older totals without game detail. They are added only where a view says so
--     (v_runner_total, v_runner_season, v_runner_career); every game-by-game view ignores them.
--   * Champions are not calculated. The league's official list (champions.xlsx) is stored in the database:
--     team.champion marks the champion of a season and match.championship marks the championship game (see
--     champions.sql). v_stage and v_champion only read those flags.
--   * One setting is written into v_stage: a season that has started and whose last game (scheduled games included) is not
--     more than 21 days ago is treated as still being played ('in_progress'). It changes with the date the view is read.
--   * A game counts only once it was played (match.played = 1), and a season's rosters only once a game was played in it, so
--     a season that is set up ahead of time changes no statistic (v_season_games.started).
--
-- This file is run after table.sql, trigger.sql and view.sql (see update.sh). Inside a view the tables are named without
-- the "stats" schema, because a view that names its schema cannot be opened later without it.

BEGIN;

-- Drop in reverse dependency order so the file can be re-run on an existing database.
DROP VIEW IF EXISTS "stats"."v_point_strength_issue_penalty";
DROP VIEW IF EXISTS "stats"."v_point_strength_issue";
DROP VIEW IF EXISTS "stats"."v_point_strength";
DROP VIEW IF EXISTS "stats"."v_player_role";
DROP VIEW IF EXISTS "stats"."v_penalty_call_total";
DROP VIEW IF EXISTS "stats"."v_penalty_player_total";
DROP VIEW IF EXISTS "stats"."v_penalty_call";
DROP VIEW IF EXISTS "stats"."v_penalty_player";
DROP VIEW IF EXISTS "stats"."v_goalie_total";
DROP VIEW IF EXISTS "stats"."v_goalie_season";
DROP VIEW IF EXISTS "stats"."v_goalie_game";
DROP VIEW IF EXISTS "stats"."v_runner_career";
DROP VIEW IF EXISTS "stats"."v_runner_season";
DROP VIEW IF EXISTS "stats"."v_legacy_game";
DROP VIEW IF EXISTS "stats"."v_season_games";
DROP VIEW IF EXISTS "stats"."v_runner_rate";
DROP VIEW IF EXISTS "stats"."v_runner_rate_season";
DROP VIEW IF EXISTS "stats"."v_runner_total";
DROP VIEW IF EXISTS "stats"."v_runner_season_stat";
DROP VIEW IF EXISTS "stats"."v_runner_key";
DROP VIEW IF EXISTS "stats"."v_runner_cw";
DROP VIEW IF EXISTS "stats"."v_runner_cw_season";
DROP VIEW IF EXISTS "stats"."v_runner_gw";
DROP VIEW IF EXISTS "stats"."v_runner_gw_season";
DROP VIEW IF EXISTS "stats"."v_runner_moment";
DROP VIEW IF EXISTS "stats"."v_runner_moment_season";
DROP VIEW IF EXISTS "stats"."v_runner_game";
DROP VIEW IF EXISTS "stats"."v_runner_event";
DROP VIEW IF EXISTS "stats"."v_team_stat";
DROP VIEW IF EXISTS "stats"."v_standing";
DROP VIEW IF EXISTS "stats"."v_champion";
DROP VIEW IF EXISTS "stats"."v_stage";
DROP VIEW IF EXISTS "stats"."v_result";
DROP VIEW IF EXISTS "stats"."v_gwg";
DROP VIEW IF EXISTS "stats"."v_goal";

-- ================================================================================================
-- Goals and games
-- ================================================================================================

-- v_goal: every goal with the running score after it.
--   n_goal          1 for the first goal of the match, 2 for the second, ...
--   score1, score2  goals of the home (idx 1) and away (idx 2) team up to and including this goal
--   final1, final2  final score of the match
--   own, opp        goals of the scoring team and of the other team after this goal
CREATE VIEW "stats"."v_goal" AS
SELECT
  g.*,
  n_goal,
  score1,
  score2,
  final1,
  final2,
  CASE WHEN is_home == 1 THEN score1 ELSE score2 END AS own,
  CASE WHEN is_home == 1 THEN score2 ELSE score1 END AS opp
FROM (
  SELECT
    p.*,
    ROW_NUMBER() OVER running AS n_goal,
    SUM(is_home == 1) OVER running AS score1,
    SUM(is_home == 2) OVER running AS score2,
    SUM(is_home == 1) OVER whole AS final1,
    SUM(is_home == 2) OVER whole AS final2
  FROM v_point AS p
  WINDOW
    running AS (PARTITION BY match_id ORDER BY rowid ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW),
    whole AS (PARTITION BY match_id)
) AS g;

-- v_gwg: the game-winning goal of every match that was not tied. It is the winning team's goal number
-- (losing team's final total + 1), the goal that broke what would otherwise have been a tie.
-- A tied match has no game-winning goal.
CREATE VIEW "stats"."v_gwg" AS
SELECT *
FROM v_goal
WHERE final1 != final2
  AND is_home == CASE WHEN final1 > final2 THEN 1 ELSE 2 END   -- scored by the winning team
  AND own == MIN(final1, final2) + 1;                          -- the goal that went one past the loser's total

-- v_result: one row per team per match played (two rows per match, idx 1 = home, 2 = away). A game that is only scheduled
-- (match.played = 0) has no row, so it counts nowhere: not in the standings, the team statistics or the games played.
--   GF, GA        goals for and against
--   result        'W', 'L' or 'T'
--   OTL           1 when the team lost and the game-winning goal was scored after period 2, else 0
--   scored_first  1 when the team scored the first goal of the match
--   trailed       1 when the team was behind at some point after a goal
CREATE VIEW "stats"."v_result" AS
WITH
  goals AS (
    SELECT m.*, (SELECT COUNT(*) FROM v_point AS p WHERE p.match_id == m.match_id AND p.color == m.color) AS GF
    FROM v_matchup AS m WHERE m.played == 1
  ),
  lead AS (
    -- home lead after each goal: the lowest and highest value tell whether either side ever trailed
    SELECT match_id, MIN(score1 - score2) AS min1, MAX(score1 - score2) AS max1
    FROM v_goal
    GROUP BY match_id
  )
SELECT
  a.season_id, a.match_id, a.week, a.game, a.date, a.rink, a.time, a.name, a.color, a.idx,
  a.GF,
  b.GF AS GA,
  CASE WHEN a.GF > b.GF THEN 'W' WHEN a.GF < b.GF THEN 'L' ELSE 'T' END AS result,
  CASE WHEN a.GF < b.GF AND EXISTS (SELECT 1 FROM v_gwg AS w WHERE w.match_id == a.match_id AND w.period > 2)
       THEN 1 ELSE 0 END AS OTL,
  COALESCE(a.color == (SELECT g.color FROM v_goal AS g WHERE g.match_id == a.match_id AND g.n_goal == 1), 0) AS scored_first,
  CASE WHEN a.idx == 1 THEN COALESCE(lead.min1, 0) < 0 ELSE COALESCE(lead.max1, 0) > 0 END AS trailed
FROM goals AS a
JOIN goals AS b ON b.match_id == a.match_id AND b.idx != a.idx
LEFT JOIN lead ON lead.match_id == a.match_id
ORDER BY a.season_id, a.week, a.game, a.match_id, a.idx;

-- v_stage: the stage of every match.
--   'Championship'  the match flagged match.championship (the official championship game, see champions.sql).
--   'Consolation'   every other game played in the week of the championship game or after it.
-- A season without a flagged game has no stages: an older season without matches, a season without a championship
-- game, a season whose games are incomplete (see DATA_ISSUES.md) or the season in progress.
-- n and pos are the number of matches of the season and the match's position in it, scheduled games included;
-- 'in_progress' is 1 when a game has been played and the last dated game of the season, played or scheduled, is not more
-- than 21 days ago.
CREATE VIEW "stats"."v_stage" AS
SELECT
  season_id, match_id, week, game, date, n, pos, last_date, in_progress,
  CASE
    WHEN championship == 1 THEN 'Championship'
    WHEN week >= championship_week THEN 'Consolation'
  END AS stage
FROM (
  SELECT
    s.*,
    COALESCE(any_played AND last_date >= date('now', 'localtime', '-21 days'), 0) AS in_progress
  FROM (
    SELECT
      m.season AS season_id, m.id AS match_id, m.week, m.game, m.date, m.championship,
      COUNT(*) OVER (PARTITION BY m.season) AS n,
      ROW_NUMBER() OVER (PARTITION BY m.season ORDER BY m.week, m.game, m.id) AS pos,
      MAX(SUBSTR(m.date, 1, 10)) OVER (PARTITION BY m.season) AS last_date,
      MAX(m.played) OVER (PARTITION BY m.season) AS any_played,
      MAX(CASE WHEN m.championship == 1 THEN m.week END) OVER (PARTITION BY m.season) AS championship_week
    FROM match AS m
  ) AS s
);

-- v_champion: the champion of each season and the runner-up.
--   Champion    the team flagged team.champion: the official champion, also for an older season without matches and for
--               a season decided without a championship game (the regular-season winner).
--   Runner-up   the loser of the flagged championship game, when the database has that game.
CREATE VIEW "stats"."v_champion" AS
SELECT team.season AS season_id, team.color, team.name, 'Champion' AS role
FROM team AS team
WHERE team.champion == 1
UNION ALL
SELECT r.season_id, r.color, r.name, 'Runner-up' AS role
FROM v_result AS r
JOIN v_stage AS s ON s.match_id == r.match_id AND s.stage == 'Championship'
WHERE r.result == 'L';

-- v_standing: record of each team in each season, in the order the teams placed (rank).
--   1, 2          the champion and the runner-up, whatever their record (no rank 2 without a championship game)
--   3 and later   the others by wins, fewest losses, ties and goal difference (seed), except that the winner of a
--                 consolation game comes right before its loser, at the better seed of the two. A tie there leaves them
--                 in order of record. A team without a consolation game keeps its place by record.
CREATE VIEW "stats"."v_standing" AS
WITH
  record AS (
    SELECT
      season_id, name, color,
      COUNT(*) AS GP,
      SUM(result == 'W') AS W,
      SUM(result == 'T') AS "T",
      SUM(result == 'L') AS L,
      SUM(OTL) AS OTL,
      SUM(GF) AS GF,
      SUM(GA) AS GA,
      SUM(GF) - SUM(GA) AS DIFF
    FROM v_result
    GROUP BY season_id, name, color
  ),
  seeded AS (
    SELECT
      t.*, c.role,
      ROW_NUMBER() OVER (PARTITION BY t.season_id, c.role ORDER BY t.W DESC, t.L, t."T" DESC, t.DIFF DESC, t.name) AS seed
    FROM record AS t
    LEFT JOIN v_champion AS c ON c.season_id == t.season_id AND c.name == t.name AND c.color == t.color
  ),
  consolation AS (
    SELECT r.season_id, r.match_id, r.name, r.color, r.result
    FROM v_result AS r
    JOIN v_stage AS s ON s.match_id == r.match_id AND s.stage == 'Consolation'
  ),
  paired AS (
    SELECT
      t.*, k.result AS consolation,
      CASE WHEN k.match_id IS NULL THEN t.seed ELSE MIN(t.seed) OVER (PARTITION BY k.match_id) END AS pair_seed
    FROM seeded AS t
    LEFT JOIN consolation AS k ON t.role IS NULL AND k.season_id == t.season_id AND k.name == t.name AND k.color == t.color
  )
SELECT
  season_id, name, color, GP, W, "T", L, OTL, GF, GA, DIFF, role,
  CASE role
    WHEN 'Champion' THEN 1
    WHEN 'Runner-up' THEN 2
    ELSE 2 + ROW_NUMBER() OVER (
      PARTITION BY season_id, role
      ORDER BY pair_seed, CASE consolation WHEN 'W' THEN 0 WHEN 'L' THEN 2 ELSE 1 END, seed)
  END AS rank
FROM paired
ORDER BY season_id, rank;

-- v_team_stat: game-flow, shot and special-teams statistics of each team in each season.
--   Game flow    OGW/OGL  wins and losses in one-goal games; SFW/SFL/SFT  record when scoring first;
--                CB  wins after trailing (comebacks)
--   Shots        use only games where both teams' shots were recorded (SGP games); v_shot gives the shooting team
--                SF/SA shots for/against, SF% share of shots, SH% shooting %, SV% save %, PDO = SH% + SV%
--   Special      use only games with at least one recorded penalty (PGP games); every penalty is one power play
--   teams        for the other team. PPG/PPO power-play goals and opportunities, PP% = PPG/PPO,
--                PPGA goals allowed on the penalty kill, PK% = 100 - PPGA/PEN
CREATE VIEW "stats"."v_team_stat" AS
WITH
  shots AS (   -- shots taken by each team in each match (rows without a shot count are skipped)
    SELECT match_id, color, SUM(SH) AS SF FROM v_shot WHERE SH IS NOT NULL GROUP BY match_id, color
  ),
  pens AS (    -- penalties taken by each team
    SELECT match_id, color, COUNT(*) AS PEN FROM v_penalty GROUP BY match_id, color
  ),
  ppg AS (     -- power-play goals scored by each team
    SELECT match_id, color, COUNT(*) AS PPG FROM v_point WHERE PP == 1 GROUP BY match_id, color
  ),
  g AS (       -- one row per team per match with its own and the opponent's figures side by side
    SELECT
      a.season_id, a.match_id, a.name, a.color, a.result, a.GF, a.GA, a.scored_first, a.trailed,
      s1.SF AS SF, s2.SF AS SA,
      COALESCE(p1.PEN, 0) AS PEN, COALESCE(p2.PEN, 0) AS PPO,
      COALESCE(g1.PPG, 0) AS PPG, COALESCE(g2.PPG, 0) AS PPGA,
      COALESCE(p1.PEN, 0) + COALESCE(p2.PEN, 0) > 0 AS pen_ok,       -- at least one penalty in the match
      s1.SF IS NOT NULL AND s2.SF IS NOT NULL AS shots_ok,           -- both teams' shots recorded
      ABS(a.GF - a.GA) == 1 AS one_goal
    FROM v_result AS a
    JOIN v_result AS b ON b.match_id == a.match_id AND b.idx != a.idx
    LEFT JOIN shots AS s1 ON s1.match_id == a.match_id AND s1.color == a.color
    LEFT JOIN shots AS s2 ON s2.match_id == b.match_id AND s2.color == b.color
    LEFT JOIN pens AS p1 ON p1.match_id == a.match_id AND p1.color == a.color
    LEFT JOIN pens AS p2 ON p2.match_id == b.match_id AND p2.color == b.color
    LEFT JOIN ppg AS g1 ON g1.match_id == a.match_id AND g1.color == a.color
    LEFT JOIN ppg AS g2 ON g2.match_id == b.match_id AND g2.color == b.color
  ),
  t AS (
    SELECT
      season_id, name, color,
      SUM(one_goal AND result == 'W') AS OGW, SUM(one_goal AND result == 'L') AS OGL,
      SUM(scored_first AND result == 'W') AS SFW, SUM(scored_first AND result == 'L') AS SFL,
      SUM(scored_first AND result == 'T') AS SFT,
      SUM(result == 'W' AND trailed) AS CB,
      SUM(shots_ok) AS SGP,
      COALESCE(SUM(CASE WHEN shots_ok THEN SF END), 0) AS SFs,
      COALESCE(SUM(CASE WHEN shots_ok THEN SA END), 0) AS SAs,
      COALESCE(SUM(CASE WHEN shots_ok THEN GF END), 0) AS GFs,
      COALESCE(SUM(CASE WHEN shots_ok THEN GA END), 0) AS GAs,
      SUM(pen_ok) AS PGP,
      COALESCE(SUM(CASE WHEN pen_ok THEN PPG END), 0) AS PPG,
      COALESCE(SUM(CASE WHEN pen_ok THEN PPO END), 0) AS PPO,
      COALESCE(SUM(CASE WHEN pen_ok THEN PEN END), 0) AS PEN,
      COALESCE(SUM(CASE WHEN pen_ok THEN PPGA END), 0) AS PPGA
    FROM g
    GROUP BY season_id, name, color
  )
SELECT
  season_id, name, color,
  OGW, OGL, SFW, SFL, SFT, CB,
  SGP,
  CASE WHEN SGP > 0 THEN SFs END AS SF,      -- no game with shots recorded: unknown, not zero
  CASE WHEN SGP > 0 THEN SAs END AS SA,
  GFs, GAs,
  PGP, PPG, PPO, PEN, PPGA,
  CASE WHEN SFs + SAs > 0 THEN 100.0 * SFs / (SFs + SAs) END AS "SF%",
  CASE WHEN SFs > 0 THEN 100.0 * GFs / SFs END AS "SH%",
  CASE WHEN SAs > 0 THEN 100.0 - 100.0 * GAs / SAs END AS "SV%",
  CASE WHEN SFs > 0 AND SAs > 0 THEN 100.0 * GFs / SFs + 100.0 - 100.0 * GAs / SAs END AS PDO,
  CASE WHEN PPO > 0 THEN 100.0 * PPG / PPO END AS "PP%",
  CASE WHEN PEN > 0 THEN 100.0 - 100.0 * PPGA / PEN END AS "PK%"
FROM t;

-- ================================================================================================
-- Runners
-- ================================================================================================

-- v_runner_event: one row for every credit on a goal: the shooter ('G'), first assist ('A1') or
-- second assist ('A2'), with the goal type flags (EV, PP, SH, EN) of that goal.
CREATE VIEW "stats"."v_runner_event" AS
SELECT season_id, match_id, shooter AS name, 'G' AS role, EV, PP, SH, EN FROM v_point WHERE shooter IS NOT NULL
UNION ALL
SELECT season_id, match_id, assist1, 'A1', EV, PP, SH, EN FROM v_point WHERE assist1 IS NOT NULL
UNION ALL
SELECT season_id, match_id, assist2, 'A2', EV, PP, SH, EN FROM v_point WHERE assist2 IS NOT NULL;

-- v_runner_game: goals, first assists, second assists and points of every runner in every match
-- (only matches in which the runner has at least one point).
CREATE VIEW "stats"."v_runner_game" AS
SELECT
  season_id, match_id, name,
  SUM(role == 'G') AS G,
  SUM(role == 'A1') AS A1,
  SUM(role == 'A2') AS A2,
  COUNT(*) AS P
FROM v_runner_event
GROUP BY season_id, match_id, name;

-- v_runner_moment_season: scoring moments per runner and season.
--   P1   primary points (goals + first assists)        OPEN  opening goals (first goal of a match)
--   TYG  game-tying goals                              GAG   go-ahead goals (goals that broke a tie)
--   UNA  unassisted goals (no assist listed)           PTG   games with at least one point
--   G2   games with two or more goals                  HAT   hat tricks (three or more goals)
--   P2   games with two or more points
--   G    goals scored (game-by-game records only) and UNA% = UNA / G, the share of the runner's goals that were
--        unassisted (NULL for a runner with no goals)
CREATE VIEW "stats"."v_runner_moment_season" AS
SELECT
  g.season_id, g.name,
  g.G, g.P1, COALESCE(m.OPEN, 0) AS OPEN, COALESCE(m.TYG, 0) AS TYG, COALESCE(m.GAG, 0) AS GAG, COALESCE(m.UNA, 0) AS UNA,
  CASE WHEN g.G > 0 THEN 100.0 * COALESCE(m.UNA, 0) / g.G END AS "UNA%",
  g.PTG, g.G2, g.HAT, g.P2
FROM (
  SELECT
    season_id, name,
    SUM(G) AS G, SUM(G + A1) AS P1, SUM(P >= 1) AS PTG, SUM(G >= 2) AS G2, SUM(G >= 3) AS HAT, SUM(P >= 2) AS P2
  FROM v_runner_game
  GROUP BY season_id, name
) AS g
LEFT JOIN (
  SELECT
    season_id, shooter AS name,
    SUM(n_goal == 1) AS OPEN,
    SUM(own == opp) AS TYG,                 -- the score was level after the goal
    SUM(own - opp == 1) AS GAG,             -- the scorer's team went from level to one ahead
    SUM(assist1 IS NULL AND assist2 IS NULL) AS UNA
  FROM v_goal
  WHERE shooter IS NOT NULL
  GROUP BY season_id, shooter
) AS m ON m.season_id == g.season_id AND m.name == g.name;

-- v_runner_moment: the same moments over every season (the sums of the seasons).
CREATE VIEW "stats"."v_runner_moment" AS
SELECT
  m.*,
  CASE WHEN G > 0 THEN 100.0 * UNA / G END AS "UNA%"
FROM (
  SELECT name, SUM(G) AS G, SUM(P1) AS P1, SUM(OPEN) AS OPEN, SUM(TYG) AS TYG, SUM(GAG) AS GAG, SUM(UNA) AS UNA,
         SUM(PTG) AS PTG, SUM(G2) AS G2, SUM(HAT) AS HAT, SUM(P2) AS P2
  FROM v_runner_moment_season
  GROUP BY name
) AS m;

-- v_runner_gw_season: game-winning goals (GWG), first assists (GWA1) and second assists (GWA2) on them.
-- GWA = GWA1 + GWA2 and GWP = GWG + GWA.
CREATE VIEW "stats"."v_runner_gw_season" AS
SELECT
  season_id, name,
  SUM(role == 'G') AS GWG,
  SUM(role == 'A1') AS GWA1,
  SUM(role == 'A2') AS GWA2,
  SUM(role != 'G') AS GWA,
  COUNT(*) AS GWP
FROM (
  SELECT season_id, shooter AS name, 'G' AS role FROM v_gwg WHERE shooter IS NOT NULL
  UNION ALL SELECT season_id, assist1, 'A1' FROM v_gwg WHERE assist1 IS NOT NULL
  UNION ALL SELECT season_id, assist2, 'A2' FROM v_gwg WHERE assist2 IS NOT NULL
)
GROUP BY season_id, name;

-- v_runner_gw: game-winning goals and assists over every season, INCLUDING the legacy game-winning goals (GWG).
-- The legacy table has no game-winning assists, so GWA, GWA1 and GWA2 come from the games only; GWP = GWG + GWA.
-- A player whose only game-winning goals are legacy ones is listed too.
CREATE VIEW "stats"."v_runner_gw" AS
SELECT name, SUM(GWG) AS GWG, SUM(GWA1) AS GWA1, SUM(GWA2) AS GWA2, SUM(GWA) AS GWA, SUM(GWP) AS GWP
FROM (
  SELECT name, GWG, GWA1, GWA2, GWA, GWP FROM v_runner_gw_season
  UNION ALL
  SELECT player.name, SUM(legacy.GWG), 0, 0, 0, SUM(legacy.GWG)
  FROM legacy AS legacy
  JOIN roster AS roster ON roster.id == legacy.roster
  JOIN player AS player ON player.id == roster.player
  GROUP BY player.name
  HAVING SUM(legacy.GWG) > 0
)
GROUP BY name;

-- v_runner_cw_season: the championship-winning goal (CWG) and the first (CWA1) and second (CWA2) assists on it.
-- It is the game-winning goal (see v_gwg) of the championship game, the match flagged match.championship = 1.
-- CWA = CWA1 + CWA2 and CWP = CWG + CWA. A season without a championship game in the database has no rows.
CREATE VIEW "stats"."v_runner_cw_season" AS
SELECT
  season_id, name,
  SUM(role == 'G') AS CWG,
  SUM(role == 'A1') AS CWA1,
  SUM(role == 'A2') AS CWA2,
  SUM(role != 'G') AS CWA,
  COUNT(*) AS CWP
FROM (
  SELECT g.season_id, g.shooter AS name, 'G' AS role FROM v_gwg AS g JOIN match AS m ON m.id == g.match_id AND m.championship == 1 WHERE g.shooter IS NOT NULL
  UNION ALL SELECT g.season_id, g.assist1, 'A1' FROM v_gwg AS g JOIN match AS m ON m.id == g.match_id AND m.championship == 1 WHERE g.assist1 IS NOT NULL
  UNION ALL SELECT g.season_id, g.assist2, 'A2' FROM v_gwg AS g JOIN match AS m ON m.id == g.match_id AND m.championship == 1 WHERE g.assist2 IS NOT NULL
)
GROUP BY season_id, name;

-- v_runner_cw: championship-winning goals and assists over every season. The legacy table has none.
CREATE VIEW "stats"."v_runner_cw" AS
SELECT name, SUM(CWG) AS CWG, SUM(CWA1) AS CWA1, SUM(CWA2) AS CWA2, SUM(CWA) AS CWA, SUM(CWP) AS CWP
FROM v_runner_cw_season
GROUP BY name;

-- v_runner_key: every (season, player) pair with a roster spot or a recorded appearance, in the seasons that have
-- started (v_season_games.started). It is the list of
-- rows that the per-season runner tables are built on. A recorded appearance is a game of the player's
-- assigned team, or any game in which the player is named in a goal, assist, goalie, shot or penalty record
-- (see v_played).
CREATE VIEW "stats"."v_runner_key" AS
SELECT team.season AS season_id, player.name AS name
FROM roster AS roster
JOIN team AS team ON team.id == roster.team
JOIN player AS player ON player.id == roster.player
JOIN v_season_games AS sg ON sg.season_id == team.season AND sg.started
UNION
SELECT season_id, player FROM v_played;

-- v_runner_season_stat: game-by-game totals of each runner in each season (the legacy totals are NOT included).
--   G, A1, A2, A = A1 + A2, P = G + A, PEN penalties and PIM penalty minutes
--   EVG, EVA1, ..., ENA2: goals and assists split by goal type, with the sums EVA, EVP, PPA, PPP, SHA, SHP, ENA, ENP
CREATE VIEW "stats"."v_runner_season_stat" AS
WITH
  e AS (
    SELECT
      season_id, name,
      SUM(role == 'G') AS G, SUM(role == 'A1') AS A1, SUM(role == 'A2') AS A2,
      SUM(role == 'G'  AND EV == 1) AS EVG,  SUM(role == 'A1' AND EV == 1) AS EVA1, SUM(role == 'A2' AND EV == 1) AS EVA2,
      SUM(role == 'G'  AND PP == 1) AS PPG,  SUM(role == 'A1' AND PP == 1) AS PPA1, SUM(role == 'A2' AND PP == 1) AS PPA2,
      SUM(role == 'G'  AND SH == 1) AS SHG,  SUM(role == 'A1' AND SH == 1) AS SHA1, SUM(role == 'A2' AND SH == 1) AS SHA2,
      SUM(role == 'G'  AND EN == 1) AS ENG,  SUM(role == 'A1' AND EN == 1) AS ENA1, SUM(role == 'A2' AND EN == 1) AS ENA2
    FROM v_runner_event
    GROUP BY season_id, name
  ),
  pen AS (
    SELECT season_id, offender AS name, COUNT(*) AS PEN, SUM(duration) AS PIM
    FROM v_penalty WHERE offender IS NOT NULL GROUP BY season_id, offender
  ),
  s AS (
    SELECT
      k.season_id, k.name,
      COALESCE(e.G, 0) AS G, COALESCE(e.A1, 0) AS A1, COALESCE(e.A2, 0) AS A2,
      COALESCE(e.EVG, 0) AS EVG, COALESCE(e.EVA1, 0) AS EVA1, COALESCE(e.EVA2, 0) AS EVA2,
      COALESCE(e.PPG, 0) AS PPG, COALESCE(e.PPA1, 0) AS PPA1, COALESCE(e.PPA2, 0) AS PPA2,
      COALESCE(e.SHG, 0) AS SHG, COALESCE(e.SHA1, 0) AS SHA1, COALESCE(e.SHA2, 0) AS SHA2,
      COALESCE(e.ENG, 0) AS ENG, COALESCE(e.ENA1, 0) AS ENA1, COALESCE(e.ENA2, 0) AS ENA2,
      COALESCE(pen.PEN, 0) AS PEN, COALESCE(pen.PIM, 0) AS PIM
    FROM v_runner_key AS k
    LEFT JOIN e ON e.season_id == k.season_id AND e.name == k.name
    LEFT JOIN pen ON pen.season_id == k.season_id AND pen.name == k.name
  )
SELECT
  s.*,
  A1 + A2 AS A,
  G + A1 + A2 AS P,
  EVA1 + EVA2 AS EVA, EVG + EVA1 + EVA2 AS EVP,
  PPA1 + PPA2 AS PPA, PPG + PPA1 + PPA2 AS PPP,
  SHA1 + SHA2 AS SHA, SHG + SHA1 + SHA2 AS SHP,
  ENA1 + ENA2 AS ENA, ENG + ENA1 + ENA2 AS ENP
FROM s;

-- v_runner_total: all-time totals of every player, INCLUDING the legacy totals. The legacy table does not
-- separate first and second assists, so A can be larger than A1 + A2. Legacy PPG, PPA, SHG and SHA are added to
-- the power-play and short-handed columns; PPP and SHP are recomputed after that.
CREATE VIEW "stats"."v_runner_total" AS
WITH
  s AS (
    SELECT
      name,
      SUM(G) AS G, SUM(A1) AS A1, SUM(A2) AS A2, SUM(PEN) AS PEN, SUM(PIM) AS PIM,
      SUM(EVG) AS EVG, SUM(EVA1) AS EVA1, SUM(EVA2) AS EVA2,
      SUM(PPG) AS PPG, SUM(PPA1) AS PPA1, SUM(PPA2) AS PPA2,
      SUM(SHG) AS SHG, SUM(SHA1) AS SHA1, SUM(SHA2) AS SHA2,
      SUM(ENG) AS ENG, SUM(ENA1) AS ENA1, SUM(ENA2) AS ENA2
    FROM v_runner_season_stat
    GROUP BY name
  ),
  l AS (
    SELECT
      player.name,
      SUM(legacy.G) AS G, SUM(legacy.A) AS A, SUM(legacy.PIM) AS PIM,
      SUM(legacy.PPG) AS PPG, SUM(legacy.PPA) AS PPA, SUM(legacy.SHG) AS SHG, SUM(legacy.SHA) AS SHA
    FROM legacy AS legacy
    JOIN roster AS roster ON roster.id == legacy.roster
    JOIN player AS player ON player.id == roster.player
    GROUP BY player.name
  ),
  t AS (
    SELECT
      player.name,
      COALESCE(s.G, 0) + COALESCE(l.G, 0) AS G,
      COALESCE(s.A1, 0) AS A1, COALESCE(s.A2, 0) AS A2,
      COALESCE(s.A1, 0) + COALESCE(s.A2, 0) + COALESCE(l.A, 0) AS A,
      COALESCE(s.PEN, 0) AS PEN,
      COALESCE(s.PIM, 0) + COALESCE(l.PIM, 0) AS PIM,
      COALESCE(s.EVG, 0) AS EVG, COALESCE(s.EVA1, 0) AS EVA1, COALESCE(s.EVA2, 0) AS EVA2,
      COALESCE(s.PPG, 0) + COALESCE(l.PPG, 0) AS PPG, COALESCE(s.PPA1, 0) AS PPA1, COALESCE(s.PPA2, 0) AS PPA2,
      COALESCE(s.PPA1, 0) + COALESCE(s.PPA2, 0) + COALESCE(l.PPA, 0) AS PPA,
      COALESCE(s.SHG, 0) + COALESCE(l.SHG, 0) AS SHG, COALESCE(s.SHA1, 0) AS SHA1, COALESCE(s.SHA2, 0) AS SHA2,
      COALESCE(s.SHA1, 0) + COALESCE(s.SHA2, 0) + COALESCE(l.SHA, 0) AS SHA,
      COALESCE(s.ENG, 0) AS ENG, COALESCE(s.ENA1, 0) AS ENA1, COALESCE(s.ENA2, 0) AS ENA2
    FROM player AS player
    LEFT JOIN s ON s.name == player.name
    LEFT JOIN l ON l.name == player.name
  )
SELECT
  t.*,
  G + A AS P,
  EVG + EVA1 + EVA2 AS EVP, EVA1 + EVA2 AS EVA,
  PPG + PPA AS PPP,
  SHG + SHA AS SHP,
  ENG + ENA1 + ENA2 AS ENP, ENA1 + ENA2 AS ENA
FROM t;

-- v_runner_rate_season: per-game figures of each runner in each season (the legacy totals are NOT included).
-- GP is the number of games played: every game of the assigned team plus every other game the player is named in
-- (v_played), so substitute games count and free agents get a count too.
-- Rates are NULL when GP is 0. PT% is the share of games played with at least one point.
CREATE VIEW "stats"."v_runner_rate_season" AS
SELECT
  r.*,
  CASE WHEN GP > 0 THEN 1.0 * G / GP END AS "G/GP",
  CASE WHEN GP > 0 THEN 1.0 * A / GP END AS "A/GP",
  CASE WHEN GP > 0 THEN 1.0 * P / GP END AS "P/GP",
  CASE WHEN GP > 0 THEN 1.0 * P1 / GP END AS "P1/GP",
  CASE WHEN GP > 0 THEN 1.0 * PIM / GP END AS "PIM/GP",
  CASE WHEN GP > 0 THEN 100.0 * PTG / GP END AS "PT%"
FROM (
  SELECT
    s.season_id, s.name,
    COALESCE(gp.GP, 0) AS GP,
    s.G, s.A, s.P, s.PIM,
    COALESCE(m.P1, 0) AS P1, COALESCE(m.PTG, 0) AS PTG
  FROM v_runner_season_stat AS s
  LEFT JOIN (SELECT season_id, player AS name, COUNT(*) AS GP FROM v_played GROUP BY season_id, player) AS gp
    ON gp.season_id == s.season_id AND gp.name == s.name
  LEFT JOIN v_runner_moment_season AS m ON m.season_id == s.season_id AND m.name == s.name
) AS r;

-- v_runner_rate: all-time per-game figures of each player with at least one game, INCLUDING the legacy seasons.
--   GP   games played: the recorded games (GPR, as in v_runner_rate_season) plus the games of the assigned team in every
--        legacy-only season in which the player had a roster spot (assumed to have played them all, see v_legacy_game)
--   G, A, P and PIM include the legacy totals (as in v_runner_total), so G/GP, A/GP, P/GP and PIM/GP cover every season
--   P1/GP and PT% need first assists and games with a point, which the legacy totals do not have, so they use only
--   the recorded games (GPR) and are NULL for a player with none
CREATE VIEW "stats"."v_runner_rate" AS
SELECT
  r.*,
  CASE WHEN GP > 0 THEN 1.0 * G / GP END AS "G/GP",
  CASE WHEN GP > 0 THEN 1.0 * A / GP END AS "A/GP",
  CASE WHEN GP > 0 THEN 1.0 * P / GP END AS "P/GP",
  CASE WHEN GPR > 0 THEN 1.0 * P1 / GPR END AS "P1/GP",
  CASE WHEN GP > 0 THEN 1.0 * PIM / GP END AS "PIM/GP",
  CASE WHEN GPR > 0 THEN 100.0 * PTG / GPR END AS "PT%"
FROM (
  SELECT
    t.name,
    COALESCE(g.GPR, 0) + COALESCE(l.GP, 0) AS GP,
    COALESCE(g.GPR, 0) AS GPR,
    t.G, t.A, t.P, t.PIM,
    COALESCE(g.P1, 0) AS P1, COALESCE(g.PTG, 0) AS PTG
  FROM v_runner_total AS t
  LEFT JOIN (SELECT name, SUM(GP) AS GPR, SUM(P1) AS P1, SUM(PTG) AS PTG FROM v_runner_rate_season GROUP BY name) AS g
    ON g.name == t.name
  LEFT JOIN (   -- games of the legacy-only seasons
    SELECT name, SUM(GP) AS GP
    FROM v_runner_season
    WHERE season_id IN (SELECT season_id FROM v_season_games WHERE recorded == 0)
    GROUP BY name
  ) AS l ON l.name == t.name
) AS r
WHERE GP > 0;

-- v_season_games: the number of matches played in each season.
--   recorded  1 when the season is kept game by game, 0 for an older season that only has legacy totals (no matches), whose
--             game counts come from v_legacy_game. A new season is recorded even before it has any matches.
--   started   1 once a game was played (always 1 for an older season with totals only)
CREATE VIEW "stats"."v_season_games" AS
SELECT
  season.id AS season_id,
  g.games,
  g.recorded,
  g.games > 0 OR NOT g.recorded AS started
FROM season
JOIN (
  SELECT
    s.id,
    (SELECT COUNT(*) FROM match AS m WHERE m.season == s.id AND m.played == 1) AS games,
    EXISTS (SELECT 1 FROM match AS m WHERE m.season == s.id) OR NOT EXISTS (
      SELECT 1 FROM legacy AS l JOIN roster AS r ON r.id == l.roster JOIN team AS t ON t.id == r.team WHERE t.season == s.id
    ) AS recorded
  FROM season AS s
) AS g ON g.id == season.id;

-- v_legacy_game: the number of games each team played in an older season (a season with no matches).
--   games     W + L + T of the team's row in legacy_record (its final record, see champions.sql)
--   recorded  1 when legacy_record has the team. A team without a row is assumed to have played 8 games, the length
--             league officials confirmed for the older seasons, until its record is added to legacy_record.
CREATE VIEW "stats"."v_legacy_game" AS
SELECT
  team.id AS team_id, team.season AS season_id,
  COALESCE(record.W + record.L + record."T", 8) AS games,
  record.team IS NOT NULL AS recorded
FROM team AS team
LEFT JOIN legacy_record AS record ON record.team == team.id
WHERE team.season IN (SELECT season_id FROM v_season_games WHERE recorded == 0);

-- v_runner_season: one row per player and season INCLUDING the legacy totals of that season, with the team of the
-- season and its result there ('Champion' when the assigned team is the official champion, 'Runner-up' when it lost the
-- championship game; substitutes for a finalist are not labelled). GP is the games played; for a legacy-only season it is the games of the assigned team (see v_legacy_game).
CREATE VIEW "stats"."v_runner_season" AS
SELECT
  k.season_id, k.name,
  season.year, season.season, season.session,
  team.name AS team, team.color,
  CASE WHEN sg.recorded THEN COALESCE(gp.GP, 0) ELSE lg.games END AS GP,   -- legacy-only season: every game of the assigned team
  s.G + COALESCE(l.G, 0) AS G,
  s.A1, s.A2,
  s.A1 + s.A2 + COALESCE(l.A, 0) AS A,
  s.G + s.A1 + s.A2 + COALESCE(l.G, 0) + COALESCE(l.A, 0) AS P,
  s.PIM + COALESCE(l.PIM, 0) AS PIM,
  c.role
FROM v_runner_key AS k
JOIN season AS season ON season.id == k.season_id
JOIN v_season_games AS sg ON sg.season_id == k.season_id
JOIN v_runner_season_stat AS s ON s.season_id == k.season_id AND s.name == k.name
LEFT JOIN (
  SELECT team.season AS season_id, player.name AS name, MIN(team.id) AS team_id
  FROM roster AS roster
  JOIN team AS team ON team.id == roster.team
  JOIN player AS player ON player.id == roster.player
  GROUP BY team.season, player.name
) AS assigned ON assigned.season_id == k.season_id AND assigned.name == k.name
LEFT JOIN team AS team ON team.id == assigned.team_id
LEFT JOIN v_legacy_game AS lg ON lg.team_id == assigned.team_id
LEFT JOIN (SELECT season_id, player AS name, COUNT(*) AS GP FROM v_played GROUP BY season_id, player) AS gp
  ON gp.season_id == k.season_id AND gp.name == k.name
LEFT JOIN (
  SELECT team.season AS season_id, player.name AS name, SUM(legacy.G) AS G, SUM(legacy.A) AS A, SUM(legacy.PIM) AS PIM
  FROM legacy AS legacy
  JOIN roster AS roster ON roster.id == legacy.roster
  JOIN team AS team ON team.id == roster.team
  JOIN player AS player ON player.id == roster.player
  GROUP BY team.season, player.name
) AS l ON l.season_id == k.season_id AND l.name == k.name
LEFT JOIN v_champion AS c ON c.season_id == k.season_id AND c.name == team.name AND c.color == team.color;

-- v_runner_career: seasons played, championships won and per-season rates of each player.
--   SZN  number of seasons (sessions) in v_runner_season          CH  seasons in which the assigned team was the official champion
--   P/SZN, G/SZN, A/SZN, PIM/SZN  totals (including legacy) divided by SZN
CREATE VIEW "stats"."v_runner_career" AS
SELECT
  c.*,
  1.0 * P / SZN AS "P/SZN", 1.0 * G / SZN AS "G/SZN", 1.0 * A / SZN AS "A/SZN", 1.0 * PIM / SZN AS "PIM/SZN"
FROM (
  SELECT
    name,
    COUNT(*) AS SZN,
    COALESCE(SUM(role == 'Champion'), 0) AS CH,   -- 0 when no season of the player has a champion
    SUM(P) AS P, SUM(G) AS G, SUM(A) AS A, SUM(PIM) AS PIM
  FROM v_runner_season
  GROUP BY name
) AS c;

-- ================================================================================================
-- Goalies
-- ================================================================================================

-- v_goalie_game: one row per goalie per match in which a shot, goal or penalty record names them as the goalie.
--   GA  goals against (goals scored on them, an empty net has no goalie)
--   SH  shots faced, NULL when no shot count was recorded;  SV = SH - GA saves
CREATE VIEW "stats"."v_goalie_game" AS
SELECT
  a.season_id, a.match_id, a.goalie,
  COALESCE(ga.GA, 0) AS GA,
  sh.SH AS SH,
  sh.SH - COALESCE(ga.GA, 0) AS SV
FROM (
  SELECT season_id, match_id, goalie FROM v_shot WHERE goalie IS NOT NULL
  UNION SELECT season_id, match_id, goalie FROM v_point WHERE goalie IS NOT NULL
  UNION SELECT season_id, match_id, goalie FROM v_penalty WHERE goalie IS NOT NULL
) AS a
LEFT JOIN (SELECT match_id, goalie, COUNT(*) AS GA FROM v_point WHERE goalie IS NOT NULL GROUP BY match_id, goalie) AS ga
  ON ga.match_id == a.match_id AND ga.goalie == a.goalie
LEFT JOIN (SELECT match_id, goalie, SUM(SH) AS SH FROM v_shot WHERE goalie IS NOT NULL AND SH IS NOT NULL GROUP BY match_id, goalie) AS sh
  ON sh.match_id == a.match_id AND sh.goalie == a.goalie;

-- v_goalie_season: goalie totals per season.
--   GP games played, SHO shutouts (games with no goal against), SGP games with shots recorded,
--   GA goals against, SH shots and SV saves (both NULL when no game has shots recorded; they only use the SGP games),
--   SV% = SV / SH, GAA = GA / GP (goals against per game), SH/GP = shots per game with shots recorded
CREATE VIEW "stats"."v_goalie_season" AS
SELECT
  t.season_id, t.goalie, t.GP, t.SHO, t.SGP, t.GA,
  CASE WHEN t.SGP > 0 THEN t.SHs END AS SH,
  CASE WHEN t.SGP > 0 THEN t.SVs END AS SV,
  CASE WHEN t.SHs > 0 THEN 100.0 * t.SVs / t.SHs END AS "SV%",
  1.0 * t.GA / t.GP AS GAA,
  CASE WHEN t.SGP > 0 THEN 1.0 * t.SHs / t.SGP END AS "SH/GP"
FROM (
  SELECT
    season_id, goalie,
    COUNT(*) AS GP,
    SUM(GA == 0) AS SHO,
    SUM(SH IS NOT NULL) AS SGP,
    SUM(GA) AS GA,
    COALESCE(SUM(SH), 0) AS SHs,
    COALESCE(SUM(SV), 0) AS SVs
  FROM v_goalie_game
  GROUP BY season_id, goalie
) AS t;

-- v_goalie_total: the same over every season.
CREATE VIEW "stats"."v_goalie_total" AS
SELECT
  t.goalie, t.GP, t.SHO, t.SGP, t.GA,
  CASE WHEN t.SGP > 0 THEN t.SHs END AS SH,
  CASE WHEN t.SGP > 0 THEN t.SVs END AS SV,
  CASE WHEN t.SHs > 0 THEN 100.0 * t.SVs / t.SHs END AS "SV%",
  1.0 * t.GA / t.GP AS GAA,
  CASE WHEN t.SGP > 0 THEN 1.0 * t.SHs / t.SGP END AS "SH/GP"
FROM (
  SELECT
    goalie,
    COUNT(*) AS GP,
    SUM(GA == 0) AS SHO,
    SUM(SH IS NOT NULL) AS SGP,
    SUM(GA) AS GA,
    COALESCE(SUM(SH), 0) AS SHs,
    COALESCE(SUM(SV), 0) AS SVs
  FROM v_goalie_game
  GROUP BY goalie
) AS t;

-- ================================================================================================
-- Penalties
-- ================================================================================================

-- v_penalty_player: penalties (PEN) and penalty minutes (PIM) of each player by call and season.
CREATE VIEW "stats"."v_penalty_player" AS
SELECT season_id, offender, call, COUNT(*) AS PEN, SUM(duration) AS PIM
FROM v_penalty
WHERE offender IS NOT NULL
GROUP BY season_id, offender, call;

-- v_penalty_call: penalties and penalty minutes by call and season.
CREATE VIEW "stats"."v_penalty_call" AS
SELECT season_id, call, COUNT(*) AS PEN, SUM(duration) AS PIM
FROM v_penalty
GROUP BY season_id, call;

-- v_penalty_player_total and v_penalty_call_total: the same over every season.
CREATE VIEW "stats"."v_penalty_player_total" AS
SELECT offender, call, SUM(PEN) AS PEN, SUM(PIM) AS PIM FROM v_penalty_player GROUP BY offender, call;

CREATE VIEW "stats"."v_penalty_call_total" AS
SELECT call, SUM(PEN) AS PEN, SUM(PIM) AS PIM FROM v_penalty_call GROUP BY call;

-- ================================================================================================
-- Roles
-- ================================================================================================

-- v_player_role: how often each player was a runner, a goalie, a captain, a commissioner, a referee, and a scorekeeper.
--   SZN    seasons with a roster spot (as in v_runner_career, including legacy seasons)
--   GP     games played (as in v_runner_rate; attendance is not recorded, so this includes any games in net)
--   GSZN   seasons with at least one game in net               GGP    games in net (as in v_goalie_total)
--   CAP    seasons as captain or co-captain of a team (roster.captain; not recorded for every team; started seasons only)
--   CAPCH  of those, seasons in which the team was the official champion
--   COM    seasons as league commissioner (season.commissioner, on a roster or not; not known for every season; started seasons only)
--   REF    games as referee, and SK games as scorekeeper (v_official; not known for every game)
CREATE VIEW "stats"."v_player_role" AS
SELECT
  p.name,
  COALESCE(k.SZN, 0) AS SZN,
  COALESCE(r.GP, 0) AS GP,
  COALESCE(g.GSZN, 0) AS GSZN,
  COALESCE(g.GGP, 0) AS GGP,
  COALESCE(c.CAP, 0) AS CAP,
  COALESCE(c.CAPCH, 0) AS CAPCH,
  COALESCE(m.COM, 0) AS COM,
  COALESCE(o.REF, 0) AS REF,
  COALESCE(o.SK, 0) AS SK
FROM player AS p
LEFT JOIN v_runner_career AS k ON k.name == p.name
LEFT JOIN v_runner_rate AS r ON r.name == p.name
LEFT JOIN (SELECT goalie, COUNT(*) AS GSZN, SUM(GP) AS GGP FROM v_goalie_season GROUP BY goalie) AS g ON g.goalie == p.name
LEFT JOIN (
  SELECT ro.player,
         SUM(ro.captain == 1) AS CAP,
         SUM(ro.captain == 1 AND t.champion == 1) AS CAPCH
  FROM roster AS ro JOIN team AS t ON t.id == ro.team
  JOIN v_season_games AS sg ON sg.season_id == t.season AND sg.started
  GROUP BY ro.player
) AS c ON c.player == p.id
LEFT JOIN (
  SELECT s.commissioner AS player, COUNT(*) AS COM
  FROM season AS s JOIN v_season_games AS sg ON sg.season_id == s.id AND sg.started
  WHERE s.commissioner IS NOT NULL GROUP BY s.commissioner
) AS m ON m.player == p.id
LEFT JOIN (
  SELECT name, SUM(role == 'Referee') AS REF, SUM(role == 'Scorekeeper') AS SK FROM v_official GROUP BY name
) AS o ON o.name == p.name
WHERE k.SZN > 0 OR g.GGP > 0 OR m.COM > 0 OR o.REF > 0 OR o.SK > 0;


-- ---------------------------------------------------------------------------------------------------------------
-- Data checks: goal strength
-- Strength check for goals (point.EV / PP / SH) against the penalty table.
-- Clock counts DOWN within a period (time = time remaining, 'MM:SS.fff'); times are compared in ms.
-- A penalty is running at a goal when it was called in the same period and the goal falls inside
-- [call, expiry], both ends inclusive (penalty clock >= goal clock >= penalty clock - duration).
-- A power-play goal by the other side (a point row with PP = 1) ends one running 2-minute minor early: the one that would
-- run out first. A second minor keeps running, so a team two players short can concede two power-play goals.
-- Expected: PP if the conceding side has more running penalties, SH if the scoring side has more,
-- EV otherwise (so one penalty each = even strength).
-- Goals at the exact second a penalty is called or expires: the window is neither inclusive nor
-- exclusive there. Either reading is accepted (the penalty counts, or it doesn't), so the
-- recorded flag decides; expected shows e.g. 'PP or EV'.
-- Combination rule: exactly one of EV, PP, SH is 1; EN may be added to any of them.
-- Not judged against penalties ("checked" = 0): goals with no period/time, matches with a penalty
-- that has no period/time, and goals in a period that a penalty from the previous period may
-- carry into (period lengths are not recorded). Combination errors are reported for every goal.


CREATE VIEW "stats"."v_point_strength" AS
WITH RECURSIVE g AS (
  SELECT p.*, CAST(ROUND((CAST(substr(p.time, 1, 2) AS INTEGER) * 60 + CAST(substr(p.time, 4) AS REAL)) * 1000) AS INTEGER) AS gs FROM point AS p
), pe AS (
  SELECT q.*, CAST(ROUND((CAST(substr(q.time, 1, 2) AS INTEGER) * 60 + CAST(substr(q.time, 4) AS REAL)) * 1000) AS INTEGER) AS ps, CAST(ROUND((CAST(substr(q.time, 1, 2) AS INTEGER) * 60 + CAST(substr(q.time, 4) AS REAL)) * 1000) AS INTEGER) - q.duration * 60000 AS pend FROM penalty AS q
), h AS (   -- the power-play goals of each period, in clock order
  SELECT g.match, g.period, g.team, g.gs, ROW_NUMBER() OVER (PARTITION BY g.match, g.period ORDER BY g.gs DESC, g.id) AS n
  FROM g WHERE g.PP == 1 AND g.gs IS NOT NULL AND g.period IS NOT NULL
), early AS (   -- the minor that each of them ends (pen; empty when none is recorded); gone lists those that ended before
  SELECT h.match, h.period, 0 AS n, NULL AS gs, NULL AS pen, ',' AS gone FROM h WHERE h.n == 1
  UNION ALL
  SELECT h.match, h.period, h.n, h.gs, COALESCE((   -- one that is clearly running, or else one that starts or ends at that very second
      SELECT pe.id FROM pe
      WHERE pe.match == h.match AND pe.period == h.period AND pe.team != h.team AND pe.duration == 2
        AND pe.ps > h.gs AND pe.pend < h.gs AND instr(early.gone || COALESCE(early.pen || ',', ''), ',' || pe.id || ',') == 0
      ORDER BY pe.pend DESC, pe.id LIMIT 1), (
      SELECT pe.id FROM pe
      WHERE pe.match == h.match AND pe.period == h.period AND pe.team != h.team AND pe.duration == 2
        AND pe.ps >= h.gs AND pe.pend <= h.gs AND instr(early.gone || COALESCE(early.pen || ',', ''), ',' || pe.id || ',') == 0
      ORDER BY pe.pend DESC, pe.id LIMIT 1)),
    early.gone || COALESCE(early.pen || ',', '')
  FROM early JOIN h ON h.match == early.match AND h.period == early.period AND h.n == early.n + 1
), act AS (
  SELECT g.id,
    SUM(pe.team == g.team) AS own, SUM(pe.team != g.team) AS opp,
    SUM(pe.team == g.team AND (pe.pend == g.gs OR pe.ps == g.gs)) AS own_end, SUM(pe.team != g.team AND (pe.pend == g.gs OR pe.ps == g.gs)) AS opp_end
  FROM g JOIN pe ON pe.match == g.match AND pe.period == g.period
   AND pe.ps >= g.gs AND pe.pend <= g.gs
   AND NOT EXISTS (SELECT 1 FROM early WHERE early.pen == pe.id AND early.gs > g.gs)
  GROUP BY g.id
), s AS (
  SELECT g.*, COALESCE(act.own, 0) AS own, COALESCE(act.opp, 0) AS opp,
    COALESCE(act.own, 0) - COALESCE(act.own_end, 0) AS own_x, COALESCE(act.opp, 0) - COALESCE(act.opp_end, 0) AS opp_x
  FROM g LEFT JOIN act ON act.id == g.id
), e AS (
  SELECT s.*,
    CASE WHEN opp > own THEN 'PP' WHEN own > opp THEN 'SH' ELSE 'EV' END AS exp_in,
    CASE WHEN opp_x > own_x THEN 'PP' WHEN own_x > opp_x THEN 'SH' ELSE 'EV' END AS exp_out
  FROM s
)
SELECT e.id, e.match, e.team, e.period, e.time, e.own AS own_pen, e.opp AS opp_pen,
  e.EV, e.PP, e.SH, e.EN,
  CASE WHEN e.EV + e.PP + e.SH == 0 THEN 'none'
       WHEN e.EV + e.PP + e.SH > 1 THEN 'multiple'
       WHEN e.PP == 1 THEN 'PP' WHEN e.SH == 1 THEN 'SH' ELSE 'EV' END AS recorded,
  CASE WHEN e.exp_in == e.exp_out THEN e.exp_in ELSE e.exp_in || ' or ' || e.exp_out END AS expected,
  (e.EV + e.PP + e.SH == 1) AS combo_ok,
  CASE WHEN e.period IS NULL OR e.time IS NULL THEN 0
       WHEN EXISTS (SELECT 1 FROM penalty AS u WHERE u.match == e.match AND (u.period IS NULL OR u.time IS NULL)) THEN 0
       WHEN EXISTS (SELECT 1 FROM pe AS c WHERE c.match == e.match AND c.period == e.period - 1 AND c.pend < 0) THEN 0
       ELSE 1 END AS checked,
  CASE WHEN e.EV + e.PP + e.SH != 1 THEN 0
       WHEN (CASE WHEN e.PP == 1 THEN 'PP' WHEN e.SH == 1 THEN 'SH' ELSE 'EV' END) IN (e.exp_in, e.exp_out) THEN 1
       ELSE 0 END AS strength_ok
FROM e;

-- One row per goal with a problem: a bad flag combination (any goal), or a strength that does
-- not fit the penalties (checked goals only).
CREATE VIEW "stats"."v_point_strength_issue" AS
SELECT s.id AS point, m.season, m.week, m.game, s.match, s.team, s.period, s.time,
  s.own_pen, s.opp_pen, s.recorded,
  CASE WHEN s.checked == 1 THEN s.expected END AS expected,
  CASE WHEN s.combo_ok == 0 THEN 'combination' ELSE 'strength' END AS problem
FROM v_point_strength AS s JOIN match AS m ON m.id == s.match
WHERE s.combo_ok == 0 OR (s.checked == 1 AND s.strength_ok == 0);

-- v_point_strength_issue_penalty: each issue next to every penalty of its game (one row per pair;
-- a game with no penalties gives one row with empty penalty columns). running = 1 when that
-- penalty counts at the goal; same_side = 1 when the penalised team is the scoring team.
CREATE VIEW "stats"."v_point_strength_issue_penalty" AS
SELECT i.point, i.season, i.week, i.game, i.match,
  tg.name AS scoring_team, tg.color AS scoring_color, sp.name AS scorer, i.period AS goal_period, i.time AS goal_time,
  p.EV, p.PP, p.SH, p.EN, i.recorded, i.expected, i.problem,
  q.id AS penalty, tp.name AS penalized_team, tp.color AS penalized_color, (q.team == i.team) AS same_side,
  op.name AS offender, f.call, q.duration, q.period AS pen_period, q.time AS pen_time, q.scored,
  CASE WHEN q.id IS NULL THEN NULL
       WHEN q.period == i.period AND CAST(ROUND((CAST(substr(q.time, 1, 2) AS INTEGER) * 60 + CAST(substr(q.time, 4) AS REAL)) * 1000) AS INTEGER) >= CAST(ROUND((CAST(substr(i.time, 1, 2) AS INTEGER) * 60 + CAST(substr(i.time, 4) AS REAL)) * 1000) AS INTEGER)
        AND CAST(ROUND((CAST(substr(q.time, 1, 2) AS INTEGER) * 60 + CAST(substr(q.time, 4) AS REAL)) * 1000) AS INTEGER) - q.duration * 60000 <= CAST(ROUND((CAST(substr(i.time, 1, 2) AS INTEGER) * 60 + CAST(substr(i.time, 4) AS REAL)) * 1000) AS INTEGER) THEN 1 ELSE 0 END AS running,
  CASE WHEN q.id IS NULL OR q.period != i.period THEN NULL
       ELSE ROUND(100.0 * (CAST(ROUND((CAST(substr(q.time, 1, 2) AS INTEGER) * 60 + CAST(substr(q.time, 4) AS REAL)) * 1000) AS INTEGER) - CAST(ROUND((CAST(substr(i.time, 1, 2) AS INTEGER) * 60 + CAST(substr(i.time, 4) AS REAL)) * 1000) AS INTEGER)) / (q.duration * 60000)) END AS pct_into_penalty
FROM v_point_strength_issue AS i
JOIN match AS m ON m.id == i.match
JOIN team AS tg ON tg.id == CASE i.team WHEN 1 THEN m.home ELSE m.away END
JOIN point AS p ON p.id == i.point
JOIN player AS sp ON sp.id == p.shooter
LEFT JOIN penalty AS q ON q.match == i.match
LEFT JOIN team AS tp ON tp.id == CASE q.team WHEN 1 THEN m.home ELSE m.away END
LEFT JOIN player AS op ON op.id == q.offender
LEFT JOIN foul AS f ON f.id == q.foul
ORDER BY i.season, i.week, i.game, i.period, i.time DESC, i.point, q.period, q.time DESC;

COMMIT;
