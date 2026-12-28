-- Triggers: run after table.sql and stats.sql (the strength triggers use the view v_point_strength).
-- Safe to re-run: each trigger is dropped first.
-- When loading a whole database from another one, load the data first and run this file last.
BEGIN;

DROP TRIGGER IF EXISTS "stats"."match_team_check";
DROP TRIGGER IF EXISTS "stats"."match_season_check";
DROP TRIGGER IF EXISTS "stats"."match_team_update";
DROP TRIGGER IF EXISTS "stats"."match_season_update";
DROP TRIGGER IF EXISTS "stats"."match_played_update";
DROP TRIGGER IF EXISTS "stats"."match_played_point";
DROP TRIGGER IF EXISTS "stats"."match_played_shot";
DROP TRIGGER IF EXISTS "stats"."match_played_penalty";
DROP TRIGGER IF EXISTS "stats"."match_played_point_move";
DROP TRIGGER IF EXISTS "stats"."match_played_shot_move";
DROP TRIGGER IF EXISTS "stats"."match_played_penalty_move";
DROP TRIGGER IF EXISTS "stats"."roster_season_check";
DROP TRIGGER IF EXISTS "stats"."point_strength_insert";
DROP TRIGGER IF EXISTS "stats"."point_strength_update";
DROP TRIGGER IF EXISTS "stats"."penalty_strength_insert";
DROP TRIGGER IF EXISTS "stats"."penalty_strength_update";
DROP TRIGGER IF EXISTS "stats"."penalty_strength_delete";
DROP TRIGGER IF EXISTS "stats"."point_goalie_side_insert";
DROP TRIGGER IF EXISTS "stats"."point_goalie_side_update";
DROP TRIGGER IF EXISTS "stats"."legacy_season_insert";
DROP TRIGGER IF EXISTS "stats"."legacy_season_update";

-- Matches -----------------------------------------------------------------------------------------------------------
-- a match is between two different teams
CREATE TRIGGER "stats"."match_team_check"
BEFORE INSERT ON match
WHEN (NEW.home == NEW.away)
BEGIN
    SELECT RAISE(ABORT, 'the teams for this match are not different!');
END;

-- both teams must belong to the season the match is recorded under
CREATE TRIGGER "stats"."match_season_check"
BEFORE INSERT ON match
WHEN (
  (SELECT season FROM team WHERE id == NEW.home) IS NOT NEW.season
  OR
  (SELECT season FROM team WHERE id == NEW.away) IS NOT NEW.season
)
BEGIN
    SELECT RAISE(ABORT, 'the teams for this match are not of the same season!');
END;

-- the same two rules when a match is changed
CREATE TRIGGER "stats"."match_team_update"
BEFORE UPDATE OF home, away ON match
WHEN (NEW.home == NEW.away)
BEGIN
    SELECT RAISE(ABORT, 'the teams for this match are not different!');
END;

CREATE TRIGGER "stats"."match_season_update"
BEFORE UPDATE OF season, home, away ON match
WHEN (
  (SELECT season FROM team WHERE id == NEW.home) IS NOT NEW.season
  OR
  (SELECT season FROM team WHERE id == NEW.away) IS NOT NEW.season
)
BEGIN
    SELECT RAISE(ABORT, 'the teams for this match are not of the same season!');
END;

-- Scheduled and played games ------------------------------------------------------------------------------------------
-- A match starts as scheduled (played = 0). The first goal, shot or penalty entered for it makes it a played game, so only
-- a game with nothing to record needs UPDATE match SET played = 1 by hand.
CREATE TRIGGER "stats"."match_played_point"
AFTER INSERT ON point
BEGIN
  UPDATE match SET played = 1 WHERE id == NEW.match AND played == 0;
END;

CREATE TRIGGER "stats"."match_played_point_move"
AFTER UPDATE OF match ON point
BEGIN
  UPDATE match SET played = 1 WHERE id == NEW.match AND played == 0;
END;

CREATE TRIGGER "stats"."match_played_shot"
AFTER INSERT ON shot
BEGIN
  UPDATE match SET played = 1 WHERE id == NEW.match AND played == 0;
END;

CREATE TRIGGER "stats"."match_played_shot_move"
AFTER UPDATE OF match ON shot
BEGIN
  UPDATE match SET played = 1 WHERE id == NEW.match AND played == 0;
END;

CREATE TRIGGER "stats"."match_played_penalty"
AFTER INSERT ON penalty
BEGIN
  UPDATE match SET played = 1 WHERE id == NEW.match AND played == 0;
END;

CREATE TRIGGER "stats"."match_played_penalty_move"
AFTER UPDATE OF match ON penalty
BEGIN
  UPDATE match SET played = 1 WHERE id == NEW.match AND played == 0;
END;

-- a game with records was played
CREATE TRIGGER "stats"."match_played_update"
BEFORE UPDATE OF played ON match
WHEN NEW.played == 0 AND (
  EXISTS (SELECT 1 FROM point WHERE match == NEW.id) OR EXISTS (SELECT 1 FROM shot WHERE match == NEW.id) OR EXISTS (SELECT 1 FROM penalty WHERE match == NEW.id)
)
BEGIN
  SELECT RAISE(ABORT, 'this match has goals, shots or penalties, so it was played');
END;

-- Rosters -----------------------------------------------------------------------------------------------------------
-- a player is on one team per season (FREE AGENT counts as a team)
CREATE TRIGGER "stats"."roster_season_check"
BEFORE INSERT ON roster
WHEN EXISTS (
  SELECT 1
  FROM roster r
  JOIN team t ON t.id = r.team
  WHERE r.player = NEW.player
    AND r.team != NEW.team
    AND t.season = (SELECT season FROM team WHERE id = NEW.team)
)
BEGIN
  SELECT RAISE(ABORT, 'this player is already assigned to another team in this season!');
END;

-- Old season totals --------------------------------------------------------------------------------------------------
-- legacy holds totals of seasons without game records only. The roster column numbers itself when it is left empty,
-- so without this check a total with no roster spot lands on whichever spot has the next number.
CREATE TRIGGER "stats"."legacy_season_insert"
AFTER INSERT ON legacy
BEGIN
  SELECT RAISE(ABORT, 'this season has game records, so it cannot have an old season total (legacy)')
  WHERE EXISTS (SELECT 1 FROM roster r JOIN team t ON t.id == r.team JOIN match m ON m.season == t.season WHERE r.id == NEW.roster);
END;

CREATE TRIGGER "stats"."legacy_season_update"
AFTER UPDATE OF roster ON legacy
BEGIN
  SELECT RAISE(ABORT, 'this season has game records, so it cannot have an old season total (legacy)')
  WHERE EXISTS (SELECT 1 FROM roster r JOIN team t ON t.id == r.team JOIN match m ON m.season == t.season WHERE r.id == NEW.roster);
END;

-- Goal strength (EV/PP/SH) against the penalties -------------------------------------------------------------------
-- Triggers: every change to a goal or a penalty is checked against the whole game. If any checked
-- goal in the game is left with a strength the penalties don't support, the statement is undone.
-- The flag combination (exactly one of EV, PP, SH) is the point table's CHECK ck_point_strength.
-- Entering a new game: penalties first, then goals in clock order (a power-play goal can end a
-- minor early, which changes the strength of the next goal).
-- A fix that needs a penalty and a goal changed together is blocked whichever is changed first.

CREATE TRIGGER "stats"."point_strength_insert"
AFTER INSERT ON point
BEGIN
  SELECT RAISE(ABORT, 'goal strength (EV/PP/SH) does not match the penalties at that time')
  WHERE EXISTS (SELECT 1 FROM v_point_strength AS s
                WHERE s.match == NEW.match AND s.checked == 1 AND s.combo_ok == 1 AND s.strength_ok == 0);
END;

CREATE TRIGGER "stats"."point_strength_update"
AFTER UPDATE OF match, team, period, time, EV, PP, SH ON point
BEGIN
  SELECT RAISE(ABORT, 'goal strength (EV/PP/SH) does not match the penalties at that time')
  WHERE EXISTS (SELECT 1 FROM v_point_strength AS s
                WHERE s.match IN (NEW.match, OLD.match) AND s.checked == 1 AND s.combo_ok == 1 AND s.strength_ok == 0);
END;

CREATE TRIGGER "stats"."penalty_strength_insert"
AFTER INSERT ON penalty
BEGIN
  SELECT RAISE(ABORT, 'this penalty leaves a goal strength (EV/PP/SH) in this game that the penalties do not support')
  WHERE EXISTS (SELECT 1 FROM v_point_strength AS s
                WHERE s.match == NEW.match AND s.checked == 1 AND s.combo_ok == 1 AND s.strength_ok == 0);
END;

CREATE TRIGGER "stats"."penalty_strength_update"
AFTER UPDATE OF match, team, duration, period, time ON penalty
BEGIN
  SELECT RAISE(ABORT, 'this penalty change leaves a goal strength (EV/PP/SH) in this game that the penalties do not support')
  WHERE EXISTS (SELECT 1 FROM v_point_strength AS s
                WHERE s.match IN (NEW.match, OLD.match) AND s.checked == 1 AND s.combo_ok == 1 AND s.strength_ok == 0);
END;

CREATE TRIGGER "stats"."penalty_strength_delete"
AFTER DELETE ON penalty
BEGIN
  SELECT RAISE(ABORT, 'deleting this penalty leaves a goal strength (EV/PP/SH) in this game that the penalties do not support')
  WHERE EXISTS (SELECT 1 FROM v_point_strength AS s
                WHERE s.match == OLD.match AND s.checked == 1 AND s.combo_ok == 1 AND s.strength_ok == 0);
END;

-- Goalies -----------------------------------------------------------------------------------------------------------
-- A goalie can't be scored on by both teams in the same period of a game. Switching sides between periods is
-- allowed, and so are several goalies for one team. Player 388 is UNKNOWN and is exempt.
CREATE TRIGGER "stats"."point_goalie_side_insert"
AFTER INSERT ON point
WHEN NEW.goalie IS NOT NULL AND NEW.goalie != 388 AND NEW.period IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'this goalie was scored on by the other team in the same period')
  WHERE EXISTS (SELECT 1 FROM point q WHERE q.match == NEW.match AND q.period == NEW.period AND q.goalie == NEW.goalie AND q.team != NEW.team);
END;

CREATE TRIGGER "stats"."point_goalie_side_update"
AFTER UPDATE OF match, team, period, goalie ON point
WHEN NEW.goalie IS NOT NULL AND NEW.goalie != 388 AND NEW.period IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'this goalie was scored on by the other team in the same period')
  WHERE EXISTS (SELECT 1 FROM point q WHERE q.match == NEW.match AND q.period == NEW.period AND q.goalie == NEW.goalie AND q.team != NEW.team);
END;

COMMIT;
