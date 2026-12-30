# BB Dash in one file

`out/bbdash.html` is the whole site in one file: double-click it, no server or internet connection needed.
It holds stats.sdb, the SQLite engine (sql.js 1.17, SQLite 3.54), the libraries (jQuery 3.6.1, DataTables 1.13.6,
vis-network 9.1, Bootstrap 3.3.5 CSS) and every page, and it computes every statistic in the browser from the views in
stats.sql, which are stored in stats.sdb.

Pages are addresses after the `#`, so the back button and bookmarks work:
`bbdash.html` (home), `#seasons` (home, scrolled to the seasons grid), `#stats`, `#cards`, `#profile`, `#reference`, `#about`,
`#season/53` (a season by its id in stats.sdb), `#cards/Tim%20Kamphaus,Patrick%20Joyce` (the cards of the players named),
`#cards/teams` (every team), `#cards/teams/220,219` (the cards of the teams with these ids),
`#cards/seasons` (every season), `#cards/seasons/52,48` (the cards of the seasons with these ids),
`#profile/Tim%20Kamphaus` (one player), `#profile/teams/220` (one team), `#profile/seasons/52` (one season), `#manage/game` (record a game),
`#manage/game/547` (a game on the schedule, by its id), `#manage/season` (set up a season), `#manage/season/53` (edit a season), `#reference/design` (a tab of the Reference page) and `#reference/glossary/badges`
(a section of a tab). The Reference page holds the Glossary and Design tabs; old `#glossary` and `#design` addresses
still work and go to their tab, and old `#new-season` addresses go to `#manage/season`.

The Lab page, team chemistry (CHEM), its model evaluation and the bibliography were taken off the site on December 18,
2026 and kept for later in the project files under `experimental/lab/` (its README says how to put them back).

## Rebuild after a database update
    python3 build.py path/to/stats.sdb out/bbdash.html
    python3 build.py --cards path/to/player-cards/cards.json path/to/stats.sdb out/bbdash.html   # cards.json kept elsewhere
That is the whole publishing step. The version shown on the site comes from `VERSION` (MAJOR.MINOR.PATCH); raise it
with each published change and log it in docs/CHANGES.md. update.R (R) loaded the season workbooks into stats.sdb until December 2026; the
database is now edited directly, and its checks and triggers are described in db/README.md of the package.
The build needs only Python 3 (standard library).

## Files
- `src/app.js`: the site. A port of site.R, index.Rmd, stats.Rmd and season.Rmd: home, stats and season pages,
  the match cards (the huxtable layout of style_recap(), rule by rule), the recap above each (`recapHtml()`, from match.recap), and the assist network (the visNetwork settings
  of the R site). Views are turned into indexed tables the first time a page needs them.
- `src/cards.json`: the player cards' style chart (axes, stages, scale, season highs, typical player), styles and badges,
  as SQL expressions over one row of stats per player (its "about" entry explains the format). The same file drives the
  card scripts in player-cards (they look for cards.json beside them, or take `--config`). build.py checks every
  expression against the database and stops with a message naming the axis, style or badge if one is wrong, and writes
  the glossary's Card chart, Styles and Badges tables from the descriptions in the file. To add a badge or a style, add
  an entry where it should appear.
- `src/cards.js`: the Cards page. Reads cards.json; the card layout is the scripts' layout, character for character
  (cards.js ports cards_config.py). Each card holds its chart as a radar and as a flower with all three series; the
  page's Radar / Flower switch and the Best seasons and Typical player checkboxes only show or hide them (classes
  `cv-*` in app.css). If a card script's layout changes, change this file to match and run the card check below.
  The Teams tab is in the same file (`teamData()`, `teamCard()`, `renderTeamCards()`) and reads the "team" part of
  cards.json: one row of stats per team, compared with every team of 5+ games and with the average of its own season.
  The Seasons tab too (`seasonData()`, `seasonCard()`, `renderSeasonCards()`). `seasonLayout()` places the players with the
  script's own arithmetic, rounded the same way at every step, so both draw the same picture. The "season" part of cards.json
  holds only the styles.
- `src/card-save.js`: the PNG and SVG buttons under each card on the Cards page (`cardSide()` draws a card with its buttons).
  `cardSvg()` measures the card on the page and redraws it as plain SVG; the PNG is that SVG drawn at three times the size
  (1500 x 2100). It knows the CSS the cards use today; if a card design adds something else (a gradient, a `::before`), add it there.
- `src/refs.bib`: the bibliography (BibTeX). build.py renders it in APA style (7th edition) as Reference > Bibliography,
  with a doi link for every article and paper (web pages have their address), and turns `[@key]` or `[@key1; @key2]` in
  the written pages into in-text citations linking to it. The build stops if a mark names a key that is not in refs.bib
  and notes entries nobody cites. The page also offers refs.bib for download.
- `src/profile.js`, `src/profile.css`: the Profile page (`#profile/Tim%20Kamphaus`): one player's roles, teams, career
  numbers, personal bests and card badges; charts of their numbers season by season (the stats to plot are picked on the
  page, goals, assists and points to begin with, or save %, goals against average and games in net for a goalie; each
  season or career to date, with their own career average dashed; as separate charts or as series on one chart); who they set up and who sets them up (goals in recorded
  games, filterable by season); and every season in a table. Own numbers only, no ranks.
  Player names in every statistics table, and the match cards' STATS side link here
  (`playerLink()` in app.js; a new table gets the links if its player column is named in `PLAYER_COLS`).
- `src/profile-teams.js`: the Profile page's Teams and Seasons tabs. A team's page follows its season game by game: record,
  team numbers, charts, every game, the record against each opponent, roster, subs and who set up whom. A season's page has
  the standings, charts week by week, leaders, the assist network and the duos; it also covers the older seasons, which have no
  `#season` page. The data comes from `teamData()` and `seasonData()` in cards.js. The charts are those of profile.js:
  `PF.ctx` says what a point is (a season, a game or a week) and which stats there are.
  `teamLink()` and `seasonLink()` in app.js link team and season names everywhere to these pages.
- `src/new-season.js`, `src/new-season.css`: the New season page. It keeps a draft in the browser (localStorage), checks it, and
  writes the SQL file (`nsSql()`), which either applies completely or not at all; `nsDiff()` finds the changes when a season
  is edited. Preview and "Download updated database" run that same SQL on a copy of the database in the browser, and
  `useDatabase()` in app.js switches the site to the copy and back. The colors offered are the ones the site can draw.
- `src/new-game.js`, `src/new-game.css`: the Record a game page, the first tab of Manage. It uses the New season page's helpers and
  works the same way: drafts in the browser, one for each game, and a SQL file (`gmSql()`) that applies completely or not at all.
  `gmStrengths()` works out EV, PP, and SH by the rules of `v_point_strength` (db/stats.sql); if those rules change, change both.
- `src/pages/`: the glossary, design and about pages as HTML. These were R Markdown; edit the HTML from now on.
  In design.html, `data-count` spans are filled with live counts from the database.
- `src/assets/`: the entity-relationship diagram (light and dark SVG, Mermaid source). After a change to `er.mmd`, draw both SVGs again with Mermaid 11 and its ELK layout, themes `neutral` and `dark`; `tools/check_diagram.py` in the package compares the source with the database.
- `src/site.css`: the R site's stylesheet (with the home page's gallery of cards, drawn by `homeGallery()` in app.js). `src/app.css`: the few styles R Markdown, DT and huxtable added, the match card header bands and the Cards page.
- `src/head.html`, `src/footer.html`: the theme script (light by default, remembered per browser).
- `src/template.html`: the page skeleton the build fills in.
- `lib/`: the libraries, copied from the R site's lib folder, sql.js, and the Space Grotesk font of the cards
  (latin subset, SIL Open Font License in `SpaceGrotesk-OFL.txt`).
- `tools/`: the checks against the R-built site.

## Checking against the R-built site
    node tools/export_tables.js /abs/path/out/bbdash.html tables.json      # needs Playwright and Chrome
    python3 tools/compare_season_tables.py path/to/site tables.json         # standings, results, runners, goalies, penalties
    python3 tools/compare_cards.py path/to/site tables.json                 # match cards: spans, borders, styles, colours, text
    python3 tools/compare_networks.py path/to/site tables.json              # assist networks: nodes and edges in order
    python3 tools/compare_other_pages.py path/to/site tables.json           # stats page, home page, design counts
    node tools/export_player_cards.js /abs/path/out/bbdash.html cards.json
    python3 tools/compare_player_cards.py stats.sdb path/to/player-cards cards.json   # every card against the card scripts
    node tools/export_team_cards.js /abs/path/out/bbdash.html teams.json
    python3 tools/compare_team_cards.py stats.sdb path/to/team-cards teams.json       # every team card against its script
    node tools/export_season_cards.js /abs/path/out/bbdash.html seasons.json
    python3 tools/compare_season_cards.py stats.sdb path/to/season-cards seasons.json  # every season card against its script
The GAME-WINNING tab now holds the R site's GAME-WINNING and CHAMPIONSHIP-WINNING tables side by side, so the table
counts differ from the R site by one per page (the values were checked to match). Match cards now have coloured header bands (classes hx-title, hx-sec, hx-sub and hx-cols in app.css); the card
check compares structure, borders and team colours, so the bands don't count as differences. The compare scripts fold away the R build's own text defects (curly apostrophes, dropped accents, emoji and
non-breaking spaces) so they don't count as differences.

## Writing

Text on the site uses the Oxford comma: goals, assists, and points.
