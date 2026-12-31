# BB Dash 0.34.2, December 31, 2026

- `bbdash.html`: the whole site in one file. Double-click it; no server or internet connection needed.
- `db/`: the database (`stats.sdb`) and the SQL that defines it: tables and checks, views, statistics and triggers.
  `db/README.md` says what the database refuses, how to add a season, and how to enter a game.
- `tools/`: checks to run on the database (trigger tests, audit, strength report, diagram check) and the rebuild script.
- `site-source/`: what builds the site. `python3 site-source/build.py db/stats.sdb bbdash.html` (see site-source/README.md).
- `player-cards/`: the card scripts. The prototype-2 runner and goalie scripts read `cards.json` beside them
  (style chart, styles and badges); `cards_config.py` is their shared helper. `--flower`, `--no-typical`, and
  `--no-highs` choose what the chart shows. prototype-1-runner is unchanged.
- `team-cards/`: the team card script (one team in one season). It reads the "team" part of `player-cards/cards.json`
  and uses `cards_config.py`, so keep the two folders side by side. `--flower` shows the flower chart.
- `season-cards/`: the season card script (one season with its assist network). It reads the "season" part of
  `player-cards/cards.json` and uses `cards_config.py` too.
- `docs/`: CHANGES.md (every change to the data and schema) and DATA_ISSUES.md (what is still open).
- `history/`: the row-by-row record of the December 2026 cleanup and of the sub stats moved in 0.9.1, of the corrections in 0.11.2, and of the team names in 0.18.1 and 0.18.3; the game recaps added in 0.30.0; the referees and scorekeepers added in 0.31.0; the recaps, referees, and scorekeepers of 2014 to 2016 added in 0.31.2, and of 2017 to 2022 in 0.31.3; the dates, start times, rinks, captains, and commissioners added in 0.31.4; the commissioner added in 0.32.0; and the corrections from the scoresheets and emails in 0.30.1 to 0.30.8, 0.32.2, 0.32.3, 0.33.0, 0.33.1, and 0.33.2.

The database is now the record: update.R and the season workbooks are no longer used. After editing it:

    python3 tools/test_triggers.py db/stats.sdb          # the checks and triggers still work
    python3 tools/check_diagram.py db/stats.sdb          # the ER diagram shows every table, column, and link
    python3 tools/audit_findings.py db/stats.sdb audit.csv
    python3 site-source/build.py db/stats.sdb bbdash.html

The version is in `site-source/VERSION` and shows in the site's footer. Raise it with each published change
(see "Versioning" at the top of docs/CHANGES.md).

`site-source/src/cards.json` and `player-cards/cards.json` are the same file today. To build the site from the
scripts' copy, so there is only one to edit: `python3 site-source/build.py --cards player-cards/cards.json db/stats.sdb bbdash.html`.

## Publishing on GitHub Pages
`.github/workflows/pages.yml` rebuilds the site from `db/stats.sdb` and publishes it at every push to `main`
(it runs the trigger tests first and stops if one fails). Once, in the repository: Settings > Pages >
Build and deployment > Source: GitHub Actions. The site is then at `https://<user>.github.io/<repository>/`.
