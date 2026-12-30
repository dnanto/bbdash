-- Schema: stats
ATTACH "stats.sdb" AS "stats";
BEGIN;
CREATE TABLE "stats"."player"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "name" TEXT NOT NULL,
  CONSTRAINT "uq_player_idx"
    UNIQUE("name")
);
CREATE TABLE "stats"."foul"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "call" TEXT NOT NULL,
  CONSTRAINT "uq_foul_idx"
    UNIQUE("call")
);
CREATE TABLE "stats"."rink"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "name" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  CONSTRAINT "uq_rink_idx"
    UNIQUE("name")
);
CREATE TABLE "stats"."season"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "year" INTEGER NOT NULL,
  "season" INTEGER NOT NULL CHECK (21 <= season AND season <= 24),
  "session" INTEGER NOT NULL DEFAULT 1 CHECK (session >= 1),
  "commissioner" INTEGER,   -- the league commissioner, who need not be on a roster; empty when not known
  CONSTRAINT "uq_season_idx"
    UNIQUE("year","season","session"),
  CONSTRAINT "fk_season_commissioner"
    FOREIGN KEY("commissioner")
    REFERENCES "player"("id")
);
CREATE TABLE "stats"."team"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "season" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "color" TEXT NOT NULL,
  "champion" INTEGER NOT NULL DEFAULT 0 CHECK (champion == 0 OR champion == 1),
  CONSTRAINT "uq_team_name_idx"
    UNIQUE("season","name"),
  CONSTRAINT "uq_team_color_idx"
    UNIQUE("season","color"),
  CONSTRAINT "fk_team_season"
    FOREIGN KEY("season")
    REFERENCES "season"("id")
);
CREATE INDEX "stats"."team.fk_team_season_idx" ON "team" ("season");
-- At most one champion per season (see champions.sql).
CREATE UNIQUE INDEX "stats"."uq_team_champion_idx" ON "team" ("season") WHERE champion == 1;
CREATE TABLE "stats"."roster"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "team" INTEGER NOT NULL,
  "player" INTEGER NOT NULL,
  "captain" INTEGER NOT NULL DEFAULT 0 CHECK (captain == 0 OR captain == 1),
  CONSTRAINT "uq_roster_idx"
    UNIQUE("team","player"),
  CONSTRAINT "fk_roster_team"
    FOREIGN KEY("team")
    REFERENCES "team"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_roster_player"
    FOREIGN KEY("player")
    REFERENCES "player"("id")
    ON DELETE CASCADE
);
CREATE INDEX "stats"."roster.fk_roster_team_idx" ON "roster" ("team");
CREATE INDEX "stats"."roster.fk_roster_player_idx" ON "roster" ("player");
CREATE TABLE "stats"."match"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "season" INTEGER NOT NULL,
  "home" INTEGER NOT NULL,
  "away" INTEGER NOT NULL,
  "rink" INTEGER,
  "week" INTEGER NOT NULL CHECK (week > 0),
  "game" INTEGER NOT NULL CHECK (game >0),
  "date" TEXT CHECK (date IS NULL OR strftime('%Y-%m-%d', date) IS NOT NULL),
  "time" TEXT CHECK (time IS NULL OR strftime('%H:%M', time) IS NOT NULL),
  "meta" TEXT,
  "championship" INTEGER CHECK (championship == 0 OR championship == 1),   -- 1 championship game, 0 another game of a season that has one, NULL no championship information
  "played" INTEGER NOT NULL DEFAULT 0 CHECK (played == 0 OR played == 1),   -- 1 the game was played, 0 it is only scheduled; set to 1 by trigger.sql when a goal, shot or penalty is entered
  "recap" TEXT CHECK (recap IS NULL OR recap <> ''),   -- the league email's story of the game; a player's name is written [Kirby](player:ID), ID being player.id
  "referee1" INTEGER,       -- the referees and scorekeepers who are known by name, from the scoresheet or else the league email;
  "referee2" INTEGER,       -- filled in from the first column on, NULL when not known
  "scorekeeper1" INTEGER,
  "scorekeeper2" INTEGER,
  "scorekeeper3" INTEGER,
  CONSTRAINT "ck_match_referees"
    CHECK (referee2 IS NULL OR (referee1 IS NOT NULL AND referee1 <> referee2)),
  CONSTRAINT "ck_match_scorekeepers"
    CHECK ((scorekeeper2 IS NULL OR (scorekeeper1 IS NOT NULL AND scorekeeper1 <> scorekeeper2))
      AND (scorekeeper3 IS NULL OR (scorekeeper2 IS NOT NULL AND scorekeeper3 <> scorekeeper1 AND scorekeeper3 <> scorekeeper2))),
  CONSTRAINT "uq_match_idx"
    UNIQUE("season","week","game"),
  CONSTRAINT "fk_match_home"
    FOREIGN KEY("home")
    REFERENCES "team"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_match_away"
    FOREIGN KEY("away")
    REFERENCES "team"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_match_season"
    FOREIGN KEY("season")
    REFERENCES "season"("id"),
  CONSTRAINT "fk_match_rink"
    FOREIGN KEY("rink")
    REFERENCES "rink"("id"),
  CONSTRAINT "fk_match_referee1"
    FOREIGN KEY("referee1")
    REFERENCES "player"("id"),
  CONSTRAINT "fk_match_referee2"
    FOREIGN KEY("referee2")
    REFERENCES "player"("id"),
  CONSTRAINT "fk_match_scorekeeper1"
    FOREIGN KEY("scorekeeper1")
    REFERENCES "player"("id"),
  CONSTRAINT "fk_match_scorekeeper2"
    FOREIGN KEY("scorekeeper2")
    REFERENCES "player"("id"),
  CONSTRAINT "fk_match_scorekeeper3"
    FOREIGN KEY("scorekeeper3")
    REFERENCES "player"("id")
);
CREATE INDEX "stats"."match.fk_match_home_idx" ON "match" ("home");
CREATE INDEX "stats"."match.fk_match_away_idx" ON "match" ("away");
CREATE INDEX "stats"."match.fk_match_season_idx" ON "match" ("season");
CREATE INDEX "stats"."match.fk_match_rink_idx" ON "match" ("rink");
-- At most one championship game per season (see champions.sql).
CREATE UNIQUE INDEX "stats"."uq_match_championship_idx" ON "match" ("season") WHERE championship == 1;
-- Final record (wins, losses, ties) of a team in an older season that has no matches in the database. W + L + T is
-- the number of games the team played, which the legacy statistics need. Filled from champions.sql; add a row for
-- every team whose record becomes known.
CREATE TABLE "stats"."legacy_record"(
  "team" INTEGER PRIMARY KEY NOT NULL,
  "W" INTEGER NOT NULL CHECK (W >= 0),
  "L" INTEGER NOT NULL CHECK (L >= 0),
  "T" INTEGER NOT NULL CHECK ("T" >= 0),
  CONSTRAINT "fk_legacy_record_team"
    FOREIGN KEY("team")
    REFERENCES "team"("id")
    ON DELETE CASCADE
);
CREATE TABLE "stats"."point"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "match" INTEGER NOT NULL,
  "team" INTEGER NOT NULL CHECK (team == 1 OR team == 2),
  "shooter" INTEGER NOT NULL,
  "assist1" INTEGER,
  "assist2" INTEGER,
  "goalie" INTEGER,
  "period" INTEGER CHECK (period > 0),
  "time" TEXT CHECK (time IS NULL OR LENGTH(time) == 9 AND strftime('%H:%M:%f', '00:' || time) IS NOT NULL),
  "EV" INTEGER NOT NULL DEFAULT 0 CHECK (EV == 0 OR EV == 1),
  "PP" INTEGER NOT NULL DEFAULT 0 CHECK (PP == 0 OR PP == 1),
  "SH" INTEGER NOT NULL DEFAULT 0 CHECK (SH == 0 OR SH == 1),
  "EN" INTEGER NOT NULL DEFAULT 0 CHECK (EN == 0 OR EN == 1),
  -- Who can be on a goal. A goalie may be the shooter. An assist can't be the shooter, the other assist or the goalie
  -- scored on, and a second assist needs a first. Player 388 is UNKNOWN, which may fill several roles.
  CONSTRAINT "ck_point_people" CHECK (
    (assist1 IS NULL OR assist1 == 388 OR (assist1 IS NOT shooter AND assist1 IS NOT goalie)) AND
    (assist2 IS NULL OR (assist1 IS NOT NULL AND (assist2 == 388 OR (assist2 IS NOT shooter AND assist2 IS NOT assist1 AND assist2 IS NOT goalie))))),
  -- Exactly one of even strength, power play and short-handed; EN (empty net) may go with any of them.
  -- Whether the flag fits the penalties is checked by the strength triggers in trigger.sql.
  CONSTRAINT "ck_point_strength"
    CHECK (EV + PP + SH == 1),
  CONSTRAINT "ck_point_en_goalie"
    CHECK (EN == 0 OR goalie IS NULL),
  CONSTRAINT "fk_point_match"
    FOREIGN KEY("match")
    REFERENCES "match"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_point_shooter"
    FOREIGN KEY("shooter")
    REFERENCES "player"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_point_assist1"
    FOREIGN KEY("assist1")
    REFERENCES "player"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_point_assist2"
    FOREIGN KEY("assist2")
    REFERENCES "player"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_point_goalie"
    FOREIGN KEY("goalie")
    REFERENCES "player"("id")
    ON DELETE CASCADE
);
CREATE INDEX "stats"."point.fk_point_match_idx" ON "point" ("match");
CREATE INDEX "stats"."point.fk_point_shooter_idx" ON "point" ("shooter");
CREATE INDEX "stats"."point.fk_point_assist1_idx" ON "point" ("assist1");
CREATE INDEX "stats"."point.fk_point_assist2_idx" ON "point" ("assist2");
CREATE INDEX "stats"."point.fk_point_goalie_idx" ON "point" ("goalie");
CREATE TABLE "stats"."shot"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "match" INTEGER NOT NULL,
  "team" INTEGER NOT NULL CHECK (team == 1 OR team == 2),
  "goalie" INTEGER,
  "SH" INTEGER DEFAULT 0 CHECK (SH >= 0),
  "period" INTEGER CHECK (period > 0),
  CONSTRAINT "fk_shot_match"
    FOREIGN KEY("match")
    REFERENCES "match"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_shot_goalie"
    FOREIGN KEY("goalie")
    REFERENCES "player"("id")
    ON DELETE CASCADE
);
CREATE INDEX "stats"."shot.fk_shot_match_idx" ON "shot" ("match");
CREATE INDEX "stats"."shot.fk_shot_player_idx" ON "shot" ("goalie");
CREATE TABLE "stats"."legacy"(
  "roster" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "G" INTEGER NOT NULL DEFAULT 0 CHECK (G >= 0),
  "A" INTEGER NOT NULL DEFAULT 0 CHECK (A >= 0),
  "PIM" INTEGER NOT NULL DEFAULT 0 CHECK (PIM >= 0),
  "PPG" INTEGER NOT NULL DEFAULT 0 CHECK (PPG >= 0),
  "PPA" INTEGER NOT NULL DEFAULT 0 CHECK (PPA >= 0),
  "SHG" INTEGER NOT NULL DEFAULT 0 CHECK (SHG >= 0),
  "SHA" INTEGER NOT NULL DEFAULT 0 CHECK (SHA >= 0),
  "GWG" INTEGER NOT NULL DEFAULT 0 CHECK (GWG >= 0),
  "W" INTEGER NOT NULL DEFAULT 0 CHECK (W >= 0),
  "L" INTEGER NOT NULL DEFAULT 0 CHECK (L >= 0),
  "OTL" INTEGER NOT NULL DEFAULT 0 CHECK (OTL >= 0),
  "SH" INTEGER NOT NULL DEFAULT 0 CHECK (SH >= 0),
  "GA" INTEGER NOT NULL DEFAULT 0 CHECK (GA >= 0),
  "SHO" INTEGER NOT NULL DEFAULT 0 CHECK (SHO >= 0),
  CONSTRAINT "fk_legacy_roster"
    FOREIGN KEY("roster")
    REFERENCES "roster"("id")
    ON DELETE CASCADE
);
CREATE TABLE "stats"."penalty"(
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "match" INTEGER NOT NULL,
  "team" INTEGER NOT NULL CHECK (team == 1 OR team == 2),
  "offender" INTEGER NOT NULL,   -- BENCH (player 34) for a bench penalty; UNKNOWN (388) when not recorded
  "server" INTEGER,
  "goalie" INTEGER,
  "foul" INTEGER NOT NULL,
  "duration" INTEGER NOT NULL CHECK (duration > 0),
  "period" INTEGER CHECK (period > 0),
  "time" TEXT CHECK (time IS NULL OR LENGTH(time) == 9 AND strftime('%H:%M:%f', '00:' || time) IS NOT NULL),
  "scored" INTEGER CHECK (scored == 0 OR scored == 1),   -- 1 a goal (by either team) was scored while it ran, 0 none, NULL not recorded
  CONSTRAINT "fk_penalty_match"
    FOREIGN KEY("match")
    REFERENCES "match"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_penalty_offender"
    FOREIGN KEY("offender")
    REFERENCES "player"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_penalty_server"
    FOREIGN KEY("server")
    REFERENCES "player"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_penalty_goalie"
    FOREIGN KEY("goalie")
    REFERENCES "player"("id")
    ON DELETE CASCADE,
  CONSTRAINT "fk_penalty_foul"
    FOREIGN KEY("foul")
    REFERENCES "foul"("id")
    ON DELETE CASCADE
);
CREATE INDEX "stats"."penalty.fk_penalty_match_idx" ON "penalty" ("match");
CREATE INDEX "stats"."penalty.fk_penalty_offender_idx" ON "penalty" ("offender");
CREATE INDEX "stats"."penalty.fk_penalty_server_idx" ON "penalty" ("server");
CREATE INDEX "stats"."penalty.fk_penalty_goalie_idx" ON "penalty" ("goalie");
CREATE INDEX "stats"."penalty.fk_penalty_foul_idx" ON "penalty" ("foul");
COMMIT;