BEGIN;

-- v_matchup: one row per team per match, scheduled games included (played = 0).
CREATE VIEW "stats"."v_matchup" AS
SELECT
  season.id AS season_id,
  match.id AS match_id,
  match.week,
  match.game,
  match.date,
  rink.name AS rink,
  match.time,
  team.name,
  team.color,
  iif(match.home == team.id, 1, 2) AS idx,
  match.played
FROM (
  SELECT id, season, home, away, rink, week, game, date, time, meta, played, home AS team FROM match
  UNION ALL
  SELECT id, season, home, away, rink, week, game, date, time, meta, played, away AS team FROM match
) AS match
LEFT JOIN season ON match.season == season.id
LEFT JOIN team ON match.team == team.id
LEFT JOIN rink ON match.rink == rink.id
ORDER BY match.id, match.week, match.game, idx;

-- v_shot: color is the team that took the shots, like the scoring team in v_point. shot.team means that from Summer 2019
-- (season id 26) on. Up to Winter 2018 it is the goalie's own side, so it is turned around here (docs/DATA_ISSUES.md, 6).
CREATE VIEW "stats"."v_shot" AS
SELECT
  season_id,
  match_id,
  color,
  shot.period,
  shot.SH,
  goalie.name AS goalie
FROM shot
LEFT JOIN v_matchup AS matchup ON match == matchup.match_id
  AND matchup.idx == CASE WHEN matchup.season_id <= 25 THEN 3 - shot.team ELSE shot.team END
LEFT JOIN player AS goalie ON goalie == goalie.id;

CREATE VIEW "stats"."v_point" AS
SELECT
  point.rowid AS rowid,
  season_id,
  match_id,
  color,
  idx AS is_home,
  shooter.name AS shooter,
  assist1.name AS assist1,
  assist2.name AS assist2,
  goalie.name AS goalie,
  point.period,
  COALESCE(point.time, '??:??.???') AS time,
  point.EV,
  point.PP,
  point.SH,
  point.EN
FROM point
LEFT JOIN v_matchup AS matchup ON match == matchup.match_id AND team == matchup.idx
LEFT JOIN player AS shooter ON shooter == shooter.id
LEFT JOIN player AS assist1 ON assist1 == assist1.id
LEFT JOIN player AS assist2 ON assist2 == assist2.id
LEFT JOIN player AS goalie ON goalie == goalie.id
ORDER BY point.rowid;

CREATE VIEW "stats"."v_penalty" AS
SELECT
  penalty.rowid AS rowid,
  season_id,
  match_id,
  color,
  offender.name AS offender,
  server.name AS server,
  goalie.name AS goalie,
  call,
  penalty.duration,
  penalty.period,
  COALESCE(penalty.time, '??:??.???') AS time,
  penalty.scored
FROM penalty
LEFT JOIN v_matchup AS matchup ON match == matchup.match_id AND team == matchup.idx
LEFT JOIN player AS offender ON offender == offender.id
LEFT JOIN player AS server ON server == server.id
LEFT JOIN player AS goalie ON goalie == goalie.id
LEFT JOIN foul ON foul == foul.id;

-- Games a player is known to have played: every game played by the team they are rostered on, plus every other
-- game in which they appear in a goal, shot or penalty record (substitutes and free agents).
CREATE VIEW "stats"."v_played" AS
SELECT played.season_id, played.match_id, player.name AS player
FROM (
  SELECT team.season AS season_id, match.id AS match_id, roster.player AS player
  FROM roster
  JOIN team ON team.id == roster.team
  JOIN match ON match.played == 1 AND (match.home == team.id OR match.away == team.id)
  UNION SELECT match.season, point.match, point.shooter FROM point JOIN match ON match.id == point.match
  UNION SELECT match.season, point.match, point.assist1 FROM point JOIN match ON match.id == point.match WHERE point.assist1 IS NOT NULL
  UNION SELECT match.season, point.match, point.assist2 FROM point JOIN match ON match.id == point.match WHERE point.assist2 IS NOT NULL
  UNION SELECT match.season, point.match, point.goalie FROM point JOIN match ON match.id == point.match WHERE point.goalie IS NOT NULL
  UNION SELECT match.season, shot.match, shot.goalie FROM shot JOIN match ON match.id == shot.match WHERE shot.goalie IS NOT NULL
  UNION SELECT match.season, penalty.match, penalty.offender FROM penalty JOIN match ON match.id == penalty.match
  UNION SELECT match.season, penalty.match, penalty.server FROM penalty JOIN match ON match.id == penalty.match WHERE penalty.server IS NOT NULL
  UNION SELECT match.season, penalty.match, penalty.goalie FROM penalty JOIN match ON match.id == penalty.match WHERE penalty.goalie IS NOT NULL
) AS played
JOIN player ON player.id == played.player;

-- The referees and scorekeepers of the games played, one row per person and game, as far as they are known by name.
CREATE VIEW "stats"."v_official" AS
SELECT o.season_id, o.match_id, o.role, o.slot, player.name
FROM (
  SELECT season AS season_id, id AS match_id, 'Referee' AS role, 1 AS slot, referee1 AS player FROM match WHERE played == 1
  UNION ALL SELECT season, id, 'Referee', 2, referee2 FROM match WHERE played == 1
  UNION ALL SELECT season, id, 'Scorekeeper', 1, scorekeeper1 FROM match WHERE played == 1
  UNION ALL SELECT season, id, 'Scorekeeper', 2, scorekeeper2 FROM match WHERE played == 1
  UNION ALL SELECT season, id, 'Scorekeeper', 3, scorekeeper3 FROM match WHERE played == 1
) AS o
JOIN player ON player.id == o.player;

COMMIT;
