/* BB Dash, single-file prototype: the season page, computed in the browser from the embedded stats.sdb.
   Every statistic comes from the views in stats.sql, exactly as on the R-built site; this file only selects,
   orders and formats them (a port of season.Rmd and site.R). */
'use strict';

var BB = { db: null, timings: {} };

// ---------------------------------------------------------------- start-up
function bytesOf(id) {
  var s = atob(document.getElementById(id).textContent.trim());
  var a = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}

// Replace views by tables holding their rows (dependencies first), indexed by match and season, the first time a
// page needs them. The page then reads plain tables; the views' results are unchanged.
var VIEW_SQL = null, DONE = {};
function materialize(db, wanted) {
  if (!VIEW_SQL) {
    VIEW_SQL = {};
    db.exec("SELECT name, sql FROM sqlite_master WHERE type = 'view'")[0].values.forEach(function (v) { VIEW_SQL[v[0]] = v[1]; });
  }
  var names = Object.keys(VIEW_SQL), order = [], seen = {};
  function visit(n) {
    if (seen[n] || DONE[n]) return; seen[n] = true;
    names.forEach(function (m) { if (m !== n && new RegExp('\\b' + m + '\\b').test(VIEW_SQL[n])) visit(m); });
    order.push(n);
  }
  var t0 = performance.now();
  (wanted || names).forEach(visit);
  if (!order.length) return;
  db.exec('BEGIN');
  order.forEach(function (v) {
    db.exec('CREATE TEMP TABLE "m_' + v + '" AS SELECT * FROM "' + v + '"; DROP VIEW "' + v + '"; ' +
            'CREATE TABLE "' + v + '" AS SELECT * FROM temp."m_' + v + '"; DROP TABLE temp."m_' + v + '";');
    var cols = db.exec("SELECT name FROM pragma_table_info('" + v + "')")[0].values.map(function (r) { return r[0]; });
    ['match_id', 'season_id'].forEach(function (c) {
      if (cols.indexOf(c) >= 0) db.exec('CREATE INDEX "ix_' + v + '_' + c + '" ON "' + v + '" (' + c + ')');
    });
    DONE[v] = true;
  });
  db.exec('COMMIT');
  BB.timings.views = (BB.timings.views || 0) + performance.now() - t0;
}
// the views the season page reads
var SEASON_VIEWS = ['v_matchup', 'v_shot', 'v_point', 'v_penalty', 'v_result', 'v_stage', 'v_champion', 'v_standing', 'v_team_stat',
  'v_runner_season_stat', 'v_runner_rate_season', 'v_runner_moment_season', 'v_runner_gw_season', 'v_runner_cw_season',
  'v_goalie_season', 'v_penalty_player', 'v_penalty_call'];

function start() {
  var t0 = performance.now();
  initSqlJs({ wasmBinary: bytesOf('sqlite-wasm') }).then(function (SQL) {
    BB.SQL = SQL;
    var t1 = performance.now();
    BB.db = new SQL.Database(bytesOf('stats-db'));
    var t2 = performance.now();
    materialize(BB.db, []);   // reads the view definitions; each page computes the views it needs
    var t3 = performance.now();
    BB.timings = { engine: t1 - t0, open: t2 - t1, precompute: t3 - t2 };
    window.addEventListener('hashchange', route);
    route();
  }).catch(function (e) {
    document.getElementById('app').innerHTML = '<p class="note">The database could not be loaded: ' + esc(String(e)) + '</p>';
  });
}

// Shows another copy of the database on every page (the preview of the Manage pages, new-season.js), or the site's own
// again: whatever was worked out from the old one is forgotten.
function useDatabase(db) {
  if (BB.db) BB.db.close();
  BB.db = db || new BB.SQL.Database(bytesOf('stats-db'));
  VIEW_SQL = null; DONE = {}; CARD_PARTNERS = null;
  ['teamIds', 'cards', 'teamCards', 'seasonCards', 'pfPlayers', 'pfGames', 'pfNet', 'rosBy'].forEach(function (k) { delete BB[k]; });
  materialize(BB.db, []);
}

// ---------------------------------------------------------------- helpers (port of site.R)
function q(sql, params) {
  var st = BB.db.prepare(sql), out = [];
  if (params) st.bind(params);
  while (st.step()) out.push(st.getAsObject());
  st.free();
  return out;
}
function esc(x) {
  return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
var isNA = function (x) { return x === null || x === undefined || (typeof x === 'number' && isNaN(x)); };
var nz = function (x) { return isNA(x) ? 0 : x; };
var SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'];
var IN_PROGRESS_DAYS = 21; // also in the v_stage view (stats.sql)
function seasonName(s) { return SEASON_NAMES[s - 21]; }
function seasonLabel(s) { return seasonName(s.season) + ' ' + s.year + ', Session ' + s.session; }

// R's round(x, d), as R 4 computes it (fround.c): the two candidates are worked out as doubles and the one nearer
// to x wins; an exact tie goes to the even one. (0.525 gives 0.52 and 3.325 gives 3.33, as on the R site.)
function rround(x, d) {
  if (isNA(x)) return null;
  var sgn = x < 0 ? -1 : 1; x = Math.abs(x);
  var p10 = Math.pow(10, d), x10 = p10 * x, i10 = Math.floor(x10), xd = i10 / p10, xu = Math.ceil(x10) / p10;
  var du = xu - x, dd = x - xd;
  return sgn * ((du < dd || (du === dd && i10 % 2 === 1)) ? xu : xd);
}
// C's printf("%.1f"), which sprintf() in R uses: the exact binary value of x rounded to one decimal, exact ties to even.
function fmt1(x) {
  if (isNA(x)) return 'N/A';
  var neg = x < 0, s = Math.abs(x).toFixed(70).split('.'), n = BigInt(s[0] + s[1][0]), rest = s[1].slice(1);
  if (rest[0] > '5' || (rest[0] === '5' && (/[1-9]/.test(rest.slice(1)) || n % 2n === 1n))) n += 1n;
  var t = n.toString().padStart(2, '0');
  return (neg && n !== 0n ? '-' : '') + t.slice(0, -1) + '.' + t.slice(-1);
}

// A team whose name starts with FREE AGENT is a pool, not a team: the player never registered that season and subbed.
// The database keeps the name (queries and checks use it); pages show the player's team as Substitute.
function isFreeAgentTeam(t) { return typeof t === 'string' && t.indexOf('FREE AGENT') === 0; }
function chip(color, label) {
  label = isNA(label) ? 'N/A' : label;
  var dot = isNA(color) ? '' : "<i style='background:" + color + "'></i>";
  return "<span class='chip'>" + dot + label + '</span>';
}
// The placeholders BENCH and UNKNOWN are in capitals and have no profile. Everyone else in the records has one.
function isPlayer(name) { return typeof name === 'string' && /[a-z]/.test(name); }
// A player's name in a table, linked to their Profile page; a placeholder stays plain text.
function playerLink(name) {
  return isPlayer(name) ? "<a class='player-link' href='#profile/" + encodeURIComponent(name) + "'>" + esc(name) + '</a>' : esc(name);
}
// A team's name (html is what to show, usually its chip), linked to the team's profile. A team is one season, so the season
// says which one. FREE AGENT pools and names that are no team stay as they are.
function teamId(seasonId, name) {
  if (!BB.teamIds) { BB.teamIds = {}; q('SELECT id, season, name FROM team').forEach(function (t) { if (!isFreeAgentTeam(t.name)) BB.teamIds[t.season + '\u0001' + t.name] = t.id; }); }
  return BB.teamIds[seasonId + '\u0001' + name];
}
function teamLink(seasonId, name, html) {
  var id = teamId(seasonId, name);
  return id ? "<a class='player-link' href='#profile/teams/" + id + "'>" + html + '</a>' : html;
}
function seasonLink(id, html) { return "<a href='#profile/seasons/" + id + "'>" + html + '</a>'; }   // a season's profile
var PLAYER_COLS = ['name', 'goalie', 'offender'];   // the columns of the statistics tables that hold a player's name
function roleBadge(role) {
  return isNA(role) ? '' : " <span class='badge " + (role === 'Champion' ? 'champ' : 'runner') + "'>" + role + '</span>';
}
function note() { return "<p class='note'>" + Array.prototype.slice.call(arguments).join(' ') + '</p>\n'; }

var STAT_HELP = {
  GP: 'Games played', W: 'Wins', T: 'Ties', L: 'Losses', OTL: 'Overtime losses (also counted in L)',
  GF: 'Goals for', GA: 'Goals against', DIFF: 'Goal difference (GF minus GA)',
  '1G': 'Record in games decided by one goal (wins-losses)', SFR: 'Record when scoring the first goal (wins-losses-ties)',
  CB: 'Comeback wins: won after trailing at some point',
  SF: 'Shots for', SA: 'Shots against', 'SF%': 'Share of all shots taken by this team', 'SH%': 'Shooting percentage: goals divided by shots',
  'SV%': 'Save percentage', PDO: 'Shooting percentage plus save percentage', PPG: 'Power-play goals', PPO: 'Power-play opportunities (penalties taken by the opponent)',
  'WIN%': 'Share of possible points: wins plus half of ties, over games played', 'PP%': 'Power-play goals divided by opportunities', 'PK%': "Share of the team's own penalties without a power-play goal against",
  GSZN: 'Seasons with a game in net', GGP: 'Games in net', CAP: 'Seasons as captain or co-captain', CAPCH: 'Seasons as captain or co-captain of the champion', COM: 'Seasons as league commissioner', REF: 'Games as referee', SK: 'Games as scorekeeper',
  SZN: 'Seasons played', 'P/SZN': 'Points per season played', 'G/SZN': 'Goals per season played', 'A/SZN': 'Assists per season played', 'PIM/SZN': 'Penalty minutes per season played', CH: 'Championships won', P: 'Points', G: 'Goals', A: 'Assists', A1: 'First assists', A2: 'Second assists', PEN: 'Penalties', PIM: 'Penalty minutes',
  P1: 'Primary points: goals plus first assists', OPEN: 'Opening goals: first goal of a game', TYG: 'Game-tying goals', GAG: 'Go-ahead goals: goal that broke a tie',
  UNA: 'Unassisted goals', 'UNA%': 'Share of goals with no assists', PTG: 'Games with at least one point', G2: 'Games with two or more goals',
  HAT: 'Hat tricks: games with three or more goals', P2: 'Games with two or more points',
  'G/GP': 'Goals per game', 'A/GP': 'Assists per game', 'P/GP': 'Points per game', 'P1/GP': 'Primary points per game', 'PIM/GP': 'Penalty minutes per game',
  'PT%': 'Share of games with at least one point', 'CLEAN%': 'Share of recorded games without a penalty',
  Mix: 'Finisher, Playmaker, or Two-way: how goals and assists per game compare with the league\'s assists per goal', Signature: 'The style named on the player\'s card',
  SH: 'Shots against the goalie', SV: 'Saves', GAA: 'Goals against per game played', 'SH/GP': 'Shots against per game with shots recorded', SHO: 'Shutouts: games with no goals against'
};
// the calculation behind a column, where it is more than a plain count (all are in the glossary)
var STAT_FORMULA = {
  DIFF: 'GF − GA', 'SF%': '100 · SF / (SF + SA)', 'SH%': '100 · GF / SF', PDO: 'SH% + SV%', 'WIN%': '100 · (W + T / 2) / GP',
  'PP%': '100 · PPG / PPO', 'PK%': '100 · (1 − PPGA / PEN)', P: 'G + A', P1: 'G + A1', 'P/SZN': 'P / SZN', 'G/SZN': 'G / SZN', 'A/SZN': 'A / SZN', 'PIM/SZN': 'PIM / SZN',
  'UNA%': '100 · UNA / G', PTG: '∑ₘ [Pₘ ≥ 1]', G2: '∑ₘ [Gₘ ≥ 2]', HAT: '∑ₘ [Gₘ ≥ 3]', P2: '∑ₘ [Pₘ ≥ 2]', 'G/GP': 'G / GP', 'A/GP': 'A / GP', 'P/GP': 'P / GP', 'P1/GP': 'P1 / GPᵣ', 'PIM/GP': 'PIM / GP',
  'PT%': '100 · PTG / GPᵣ', 'CLEAN%': '100 · ∑ₘ [PENₘ = 0] / GPᵣ', SV: '∑ₘ (SHₘ − GAₘ)', 'SV%': '100 · SV / SH', GAA: 'GA / GP', 'SH/GP': 'SH / GPₛ', SHO: '∑ₘ [GAₘ = 0]'
};
function hdr(x) { return STAT_HELP.hasOwnProperty(x) ? '<abbr title="' + esc(STAT_HELP[x] + (STAT_FORMULA[x] ? '\nFormula: ' + STAT_FORMULA[x] : '')) + '">' + x + '</abbr>' : x; }

// dplyr::arrange(): keys are [column, 'asc'|'desc']; missing values last; text in C-locale order; stable.
function arrange(rows, keys) {
  return rows.map(function (r, i) { return [r, i]; }).sort(function (a, b) {
    for (var k = 0; k < keys.length; k++) {
      var c = keys[k][0], d = keys[k][1] === 'desc' ? -1 : 1, x = a[0][c], y = b[0][c];
      var nx = isNA(x), ny = isNA(y);
      if (nx || ny) { if (nx && ny) continue; return nx ? 1 : -1; }
      if (typeof x === 'boolean') { x = +x; y = +y; }
      if (x < y) return -d; if (x > y) return d;
    }
    return a[1] - b[1];
  }).map(function (p) { return p[0]; });
}
function groupBy(rows, key) {
  var m = new Map();
  rows.forEach(function (r) { var k = r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
  return Array.from(m.keys()).sort(function (a, b) { return isNA(a) ? 1 : isNA(b) ? -1 : a - b; }).map(function (k) { return [k, m.get(k)]; });
}

// "Rink | Tue, Dec 1, 9:30 PM" from whatever was recorded.
var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function fmtClock(t) {
  var m = /^(\d{1,2}):(\d{2})/.exec(t); if (!m) return t;
  var h = +m[1];
  return ((h + 11) % 12 + 1) + ':' + m[2] + ' ' + (h < 12 ? 'AM' : 'PM');
}
function matchTitle(rink, date, time) {
  var parts = [];
  if (!isNA(rink)) parts.push(rink);
  if (!isNA(date)) {
    var p = date.substr(0, 10).split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    var when = DAYS[d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate();
    if (!isNA(time)) when += ', ' + fmtClock(time);
    parts.push(when);
  }
  return parts.length ? parts.join(' | ') : 'Game details not recorded';
}
// "00:09.000" -> "0:09"; unknown -> "N/A"
function fmtTime(x) {
  if (isNA(x) || /\?/.test(x)) return 'N/A';
  return x.replace(/\.000$/, '').replace(/^0(?=\d:)/, '');
}

// A game that is only scheduled (match.played = 0): the date decides what the page says about it, nothing else.
function todayIso() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function unplayedLabel(date) { return !isNA(date) && date.slice(0, 10) < todayIso() ? 'Awaiting result' : 'Upcoming'; }
function unplayedBadge(date) { var l = unplayedLabel(date); return "<span class='badge " + (l === 'Upcoming' ? 'upcoming' : 'awaiting') + "'>" + l + '</span>'; }

function standingsNote(stages, champs) {
  var order = 'The other teams are ordered by wins, then fewest losses, most ties, and goal difference.';
  var hasChamp = champs.some(function (c) { return c.role === 'Champion'; });
  var hasRunner = champs.some(function (c) { return c.role === 'Runner-up'; });
  var hasFinal = stages.some(function (s) { return s.stage === 'Championship'; });
  if (stages.some(function (s) { return s.in_progress === 1; }))
    return note('This season is still being played, so no champion is shown yet. A season counts as in progress until', IN_PROGRESS_DAYS, 'days after its last game.', order);
  var consoled = stages.some(function (s) { return s.stage === 'Consolation'; });
  if (hasChamp && hasFinal && hasRunner)
    return note("The champion comes from the league's official list. The runner-up lost the championship game. Both are listed first whatever their record.",
                consoled ? 'The winner of a consolation game, a game played in the championship week or later, comes right before its loser.' : '', order);
  if (hasChamp)
    return note("The champion comes from the league's official list and is listed first. The database has no championship game for this season",
                '(it had none, or its games are not all recorded), so there is no runner-up.', order);
  return note("The league's official list names no champion for this season.", order);
}

// A plain statistics table, in the markup of the R site's kable tables (kableExtra, lightable-minimal).
// cols: [{key, label, align, width}]; above: [[label, span], ...] for the grouped header row.
function staticTable(rows, cols, above) {
  var h = '<table class=" lightable-minimal table kable" style="font-family: inherit; margin-left: auto; margin-right: auto;"><thead>';
  if (above) h += '<tr>' + above.map(function (a) {
    return a[0].trim() === '' ? '<th style="empty-cells: hide;border-bottom:hidden;" colspan="' + a[1] + '"></th>'
      : '<th style="border-bottom:hidden;padding-bottom:0; padding-left:3px;padding-right:3px;text-align: center; " colspan="' + a[1] + '"><div style="border-bottom: 1px solid #ddd; padding-bottom: 5px; ">' + a[0] + '</div></th>';
  }).join('') + '</tr>';
  var st = function (c) { return 'text-align:' + (c.align || 'center') + ';' + (c.width ? 'width: ' + c.width + '; ' : ''); };
  h += '<tr>' + cols.map(function (c) { return '<th style="' + st(c) + '">' + c.label + '</th>'; }).join('') + '</tr></thead><tbody>';
  rows.forEach(function (r) {
    h += '<tr>' + cols.map(function (c) { var v = r[c.key]; return '<td style="' + st(c) + '">' + (isNA(v) ? 'NA' : v) + '</td>'; }).join('') + '</tr>';
  });
  return h + '</tbody></table>';
}
// The small tables of the home page (html_table() of site.R).
function htmlTable(rows, cols) {
  return '<table class="stats"><thead><tr>' + cols.map(function (c) { return '<th style="text-align:' + c.align + ';">' + c.label + '</th>'; }).join('') +
    '</tr></thead><tbody>' + rows.map(function (r) {
      return '<tr>' + cols.map(function (c) { return '<td style="text-align:' + c.align + ';">' + (isNA(r[c.key]) ? 'NA' : r[c.key]) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table>';
}
function updatedHtml() { return '<p class="updated">Version ' + BB_VERSION + ' &middot; data updated ' + BB_BUILT + '</p>'; }

// Search that ignores accents and case: "negron" finds "Negrón", "renee" finds "Renée". Also strips HTML tags and
// treats curly apostrophes as straight ones.
var FOLD_EXTRA = { 'ø': 'o', 'Ø': 'o', 'ł': 'l', 'Ł': 'l', 'đ': 'd', 'Đ': 'd', 'ß': 'ss', 'æ': 'ae', 'Æ': 'ae', 'œ': 'oe', 'Œ': 'oe', 'ı': 'i' };
function fold(x) {
  return String(x === null || x === undefined ? '' : x).replace(/<[^>]*>/g, '').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[øØłŁđĐßæÆœŒı]/g, function (c) { return FOLD_EXTRA[c]; })
    .replace(/[\u2018\u2019\u02BC]/g, "'").replace(/\u00A0/g, ' ').toLowerCase();
}
// The suggestion list under a search box. items: [{value, note}] (or a function returning them, worked out when first
// needed); choose(value) runs when one is picked with a click, Enter or Tab. Matches at the start of a word come first.
var COMBO = 0;
function attachSuggest(input, items, choose, max) {
  max = max || 8;
  var id = 'sugg' + (COMBO++), list = document.createElement('ul'), shown = [], active = -1, folded = null;
  list.id = id; list.className = 'suggest'; list.setAttribute('role', 'listbox'); list.hidden = true;
  var wrap = document.createElement('span'); wrap.className = 'suggest-wrap';
  input.parentNode.insertBefore(wrap, input); wrap.appendChild(input); wrap.appendChild(list);
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-controls', id); input.setAttribute('autocomplete', 'off');
  function all() {
    if (!folded) folded = (typeof items === 'function' ? items() : items).map(function (it) { return { it: it, f: fold(it.value) }; });
    return folded;
  }
  function close() { list.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
  function mark(i) {
    active = i;
    Array.prototype.forEach.call(list.children, function (li, j) { li.classList.toggle('on', j === i); li.setAttribute('aria-selected', j === i ? 'true' : 'false'); });
    if (i >= 0) { input.setAttribute('aria-activedescendant', id + '-' + i); list.children[i].scrollIntoView({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  }
  function open() {
    var v = fold(input.value).trim();
    if (!v) { close(); return; }
    var start = [], inside = [];
    all().forEach(function (x) {
      var k = x.f.indexOf(v); if (k < 0) return;
      (k === 0 || /[\s\-'(.]/.test(x.f.charAt(k - 1)) ? start : inside).push(x.it);
    });
    shown = start.concat(inside);
    var more = shown.length - max; shown = shown.slice(0, max);
    if (!shown.length) { list.innerHTML = "<li class='suggest-none' role='presentation'>No match</li>"; list.hidden = false; input.setAttribute('aria-expanded', 'true'); active = -1; return; }
    list.innerHTML = shown.map(function (it, i) {
      return "<li role='option' id='" + id + '-' + i + "' aria-selected='false'><span>" + esc(it.value) + '</span>' + (it.note ? "<small>" + esc(it.note) + '</small>' : '') + '</li>';
    }).join('') + (more > 0 ? "<li class='suggest-none' role='presentation'>" + more + ' more: keep typing</li>' : '');
    list.hidden = false; input.setAttribute('aria-expanded', 'true'); mark(-1);
  }
  function pickAt(i) { var it = shown[i]; close(); if (it) choose(it.value); }
  input.addEventListener('input', open);
  input.addEventListener('focus', function () { if (input.value) open(); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (list.hidden) open();
      if (!shown.length) return;
      e.preventDefault();
      var n = shown.length; mark(e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n - 1 : active - 1));
    } else if (e.key === 'Enter' && !list.hidden && active >= 0) { e.preventDefault(); e.stopImmediatePropagation(); pickAt(active); }
    else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); close(); }
    else if (e.key === 'Tab' && !list.hidden && active >= 0) pickAt(active);
  });
  input.addEventListener('blur', function () { setTimeout(close, 150); });
  list.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keeps the focus in the box
  list.addEventListener('click', function (e) {
    var li = e.target.closest('li[role=option]'); if (li) pickAt(Array.prototype.indexOf.call(list.children, li));
  });
  return { close: close };
}
// The search box of every statistics table ignores accents too, and suggests the names (players, teams) in its table.
if (window.jQuery && $.fn.dataTable) {
  $.fn.dataTable.ext.type.search.string = function (d) { return typeof d === 'string' ? fold(d) : d; };
  $.fn.dataTable.ext.type.search.html = function (d) { return typeof d === 'string' ? fold(d) : d; };
}
function tableSuggestions(t, heads) {
  var seen = {}, out = [];
  for (var j = 0; j < t.ncol; j++) {
    var vals = t.data.map(function (r) { return r[j]; }).filter(function (v) { return v !== null && v !== ''; });
    var text = vals.filter(function (v) { return typeof v === 'string' && /[a-z]/i.test(fold(v)) && !/^\d{4}-\d\d-\d\d/.test(v); });
    if (!vals.length || text.length < vals.length * 0.8) continue;   // name columns only, not numbers or dates
    var label = (heads[j] || '').trim().toLowerCase(); if (label === 'name') label = 'player';
    text.forEach(function (v) {
      var plain = String(v).replace(/<[^>]*>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
      if (plain && plain.length <= 60 && !seen[plain]) { seen[plain] = 1; out.push({ value: plain, note: label }); }
    });
  }
  return out.sort(function (a, b) { return a.value.localeCompare(b.value, 'en'); });
}
function wireTableSearch(table, t) {
  var api = $(table).DataTable(), box = $(api.table().container()).find('.dataTables_filter input')[0];
  if (!box) return;
  $(box).off();   // DataTables' own handler searches the typed text as it is; this one folds it first
  var run = function () { var v = fold(box.value); if (api.search() !== v) api.search(v).draw(); };
  box.addEventListener('input', run);
  box.addEventListener('search', run);
  box.setAttribute('placeholder', 'Name, team ...');
  var heads = api.columns().header().toArray().map(function (h) { return h.textContent; });
  attachSuggest(box, function () { return tableSuggestions(t, heads); }, function (v) { box.value = v; run(); });
}
// A DataTables statistics table (dt_opts() of site.R): paged at 25, centred numbers from centerFrom, N/A for missing values.
var TABLES = [];
function dataTable(rows, cols, centerFrom, headHtml, opts) {
  var id = 'dt' + TABLES.length, total = !(opts && opts.total === false);
  var data = rows.map(function (r) { return cols.map(function (c) { var v = r[c]; return isNA(v) ? null : v; }); });
  TABLES.push({ id: id, data: data, centerFrom: centerFrom, ncol: cols.length, rows: rows, cols: cols, total: total });
  var head = headHtml || '<tr>' + cols.map(function (c) { return '<th>' + hdr(c) + '</th>'; }).join('') + '</tr>';
  var foot = total ? "<tfoot><tr class='total-row'>" + cols.map(function () { return '<th></th>'; }).join('') + '</tr></tfoot>' : '';
  return { html: "<div class='datatables html-widget'><table id='" + id + "' class='display' style='width:100%'><thead>" + head + '</thead>' + foot + '</table></div>', id: id, data: data, centerFrom: centerFrom };
}
// The total row at the foot of a table: counts are summed, and rates and percentages are worked out from the summed
// counts (never summed or averaged row by row). It covers the rows that match the search box.
var RATIO = {
  'G/GP': ['G', 'GP', 1, 2], 'A/GP': ['A', 'GP', 1, 2], 'P/GP': ['P', 'GP', 1, 2], 'P1/GP': ['P1', 'GPR', 1, 2], 'PIM/GP': ['PIM', 'GP', 1, 2],
  'PT%': ['PTG', 'GPR', 100, 1], 'CLEAN%': ['CG', 'GPR', 100, 1], 'P/SZN': ['P', 'SZN', 1, 2], 'G/SZN': ['G', 'SZN', 1, 2], 'A/SZN': ['A', 'SZN', 1, 2], 'PIM/SZN': ['PIM', 'SZN', 1, 2],
  'UNA%': ['UNA', 'G', 100, 1], 'SV%': ['SV', 'SH', 100, 2], GAA: ['GA', 'GP', 1, 2], 'SH/GP': ['SH', 'SGP', 1, 2], 'PP%': ['PPG', 'PPO', 100, 1]
};
var DERIVED = {
  'WIN%': function (sum) { return sum('GP') > 0 ? rround(100 * (sum('W') + 0.5 * sum('T')) / sum('GP'), 1) : null; },
  'PK%': function (sum) { return sum('PEN') > 0 ? rround(100 - 100 * sum('PPGA') / sum('PEN'), 1) : null; }
};
var LABEL_COLS = ['name', 'goalie', 'offender', 'call', 'Team', 'Season'];
function totalRow(t, idx) {
  var rows = idx.map(function (i) { return t.rows[i]; });
  var sum = function (k) { return rows.reduce(function (a, r) { var v = r[k]; return a + (typeof v === 'number' && !isNaN(v) ? v : 0); }, 0); };
  var labelAt = LABEL_COLS.map(function (c) { return t.cols.indexOf(c); }).filter(function (i) { return i >= 0; })[0];
  if (labelAt === undefined) labelAt = 0;
  return t.cols.map(function (c, i) {
    if (i === labelAt) return 'Total (' + (rows.length === t.rows.length ? rows.length : rows.length + ' of ' + t.rows.length) + ')';
    if (DERIVED[c]) { var d = DERIVED[c](sum); return isNA(d) ? 'N/A' : d; }
    if (RATIO[c]) { var x = RATIO[c], den = sum(x[1]); return den > 0 ? rround(x[2] * sum(x[0]) / den, x[3]) : 'N/A'; }
    var numeric = t.rows.length && t.rows.every(function (r) { return isNA(r[c]) || typeof r[c] === 'number'; }) && t.rows.some(function (r) { return typeof r[c] === 'number'; });
    return numeric ? sum(c) : '';
  });
}
function initTables(root) {
  $(root).find('table.display').each(function () {
    var t = TABLES.filter(function (x) { return x.id === this.id; }, this)[0];
    if (!t || $.fn.dataTable.isDataTable(this) || !$(this).is(':visible')) return;   // tables on hidden tabs are drawn when shown
    var targets = []; for (var i = t.centerFrom - 1; i < t.ncol; i++) targets.push(i);
    var players = []; t.cols.forEach(function (c, j) { if (PLAYER_COLS.indexOf(c) >= 0) players.push(j); });
    $(this).DataTable({
      data: t.data, paging: true, pageLength: 25, order: [], autoWidth: false, orderClasses: false,
      lengthMenu: [[10, 25, 50, 100, -1], ['10', '25', '50', '100', 'All']],
      columnDefs: [{ className: 'dt-center', targets: targets, render: function (d, type) {
        if (d === null || d === 'NA' || d === 'NaN') return (type === 'sort' || type === 'type') ? -1 : 'N/A';
        return d; } },
        // only the display is a link: sorting, searching and the suggestions use the plain name
        { targets: players, render: function (d, type) { return type === 'display' && typeof d === 'string' ? playerLink(d) : d; } }],
      footerCallback: t.total ? function () {
        var api = this.api(), vals = totalRow(t, api.rows({ search: 'applied' }).indexes().toArray());
        vals.forEach(function (v, i) { $(api.column(i).footer()).html(v === '' ? '' : String(v)); });
      } : null
    });
    wireTableSearch(this, t);
  });
}

// Tabs that look like the R site's tabsets. items: [{label, html}] or [{label, render: fn(el)}] (drawn on first show).
var TABSET = 0;
function tabset(items) {
  var id = 'ts' + (TABSET++);
  var nav = "<ul class='nav nav-tabs' role='tablist'>" + items.map(function (it, i) {
    return "<li role='presentation'" + (i === 0 ? " class='active'" : '') + "><a href='#' role='tab' data-tabset='" + id + "' data-i='" + i + "'>" + it.label + '</a></li>';
  }).join('') + '</ul>';
  var panes = "<div class='tab-content'>" + items.map(function (it, i) {
    return "<div class='tab-pane tabbed-pane" + (i === 0 ? ' active' : '') + "' data-pane='" + id + '-' + i + "'>" + (it.html || '') + '</div>';
  }).join('') + '</div>';
  items.forEach(function (it, i) { if (it.render) LAZY[id + '-' + i] = it.render; });
  return "<div class='tabset'>" + nav + panes + '</div>';
}
var LAZY = {};
function showPane(pane) {
  var key = pane.getAttribute('data-pane');
  if (LAZY[key]) { var f = LAZY[key]; delete LAZY[key]; f(pane); }
  // a pane shown for the first time may hold tables or other tabsets whose first tab is now visible
  $(pane).find('.tab-pane.active').addBack().each(function () {
    var k = this.getAttribute('data-pane');
    if (LAZY[k] && $(this).is(':visible')) { var g = LAZY[k]; delete LAZY[k]; g(this); }
  });
  initTables(pane);
  $(pane).find('table.display:visible').each(function () { if ($.fn.dataTable.isDataTable(this)) $(this).DataTable().columns.adjust(); });
}
document.addEventListener('click', function (e) {
  var a = e.target.closest('a[data-tabset]'); if (!a) return;
  e.preventDefault();
  var id = a.getAttribute('data-tabset'), i = a.getAttribute('data-i');
  var ul = a.closest('ul'), content = ul.nextElementSibling;
  Array.prototype.forEach.call(ul.children, function (li) { li.classList.remove('active'); });
  a.parentNode.classList.add('active');
  Array.prototype.forEach.call(content.children, function (p) { p.classList.toggle('active', p.getAttribute('data-pane') === id + '-' + i); });
  showPane(content.querySelector("[data-pane='" + id + '-' + i + "']"));
  if (!RESTORING) saveTabPath();
});

// Each tab has its own address: #stats/runners/clutch, #season/52/matches/week-3/game-2. The path names the open tab
// at each level, from the page's top tabset down.
var RESTORING = false;
function slug(x) { return String(x).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function isTabset(t) { return !!t.querySelector(':scope > ul.nav-tabs'); }
function topTabset() { var app = document.getElementById('app'); return app && Array.prototype.filter.call(app.querySelectorAll('.tabset'), isTabset)[0]; }
function childTabset(pane) {
  return pane && Array.prototype.filter.call(pane.querySelectorAll('.tabset'), function (t) { return isTabset(t) && t.parentNode.closest('.tab-pane') === pane; })[0];
}
function saveTabPath() {
  if (BB.page !== 'stats' && BB.page !== 'season' && BB.page !== 'reference') return;
  var path = [], ts = topTabset();
  while (ts) {
    var a = ts.querySelector(':scope > ul > li.active > a'); if (!a) break;
    path.push(slug(a.textContent));
    var pane = ts.querySelector(':scope > .tab-content > .tab-pane.active'); if (!pane) break;
    ts = childTabset(pane);
  }
  var base = BB.page === 'season' ? '#season/' + BB.current : '#' + BB.page, h = base + (path.length ? '/' + path.join('/') : '');
  if (location.hash !== h) history.replaceState(null, '', h);
}
function openTabPath(arg) {
  var ts = topTabset(), segs = arg ? arg.split('/') : [];
  RESTORING = true;
  try {
    segs.forEach(function (seg) {
      if (!ts) return;
      var a = Array.prototype.filter.call(ts.querySelectorAll(':scope > ul > li > a'), function (x) { return slug(x.textContent) === seg; })[0];
      if (!a) { ts = null; return; }
      a.click();
      ts = childTabset(ts.querySelector(':scope > .tab-content > .tab-pane.active'));
    });
  } finally { RESTORING = false; }
}

// ---------------------------------------------------------------- routing
// One file holds every page; the part of the address after # says which one: #seasons, #stats, #cards, #profile, #reference,
// #manage, #about or #season/<id>. Anything else is the home page. The Glossary and Design pages are tabs of #reference now;
// #glossary and #design (old bookmarks and links) go to #reference/glossary and #reference/design.
// The seasons kept game by game in the order they are played (a winter is the first season of its year), with the number of
// games played; 0 for a season that is set up but hasn't started
function seasonsPlayed() {
  materialize(BB.db, ['v_season_games']);
  return q('SELECT s.id, s.year, s.season, s.session, g.games FROM season AS s JOIN v_season_games AS g ON g.season_id = s.id WHERE g.recorded ' +
           'ORDER BY s.year, CASE s.season WHEN 24 THEN 20 ELSE s.season END, s.session');
}
var TITLES = { home: 'BB Dash: broomball league stats', stats: 'Stats - BB Dash', cards: 'Cards - BB Dash', profile: 'Profile - BB Dash', reference: 'Reference - BB Dash',
               about: 'About - BB Dash', manage: 'Manage - BB Dash' };
function route() {
  // #page or #page/<more>: a season id, the players picked on the cards page, a player's, team's or season's profile, or a section of a written page
  var h = location.hash.replace(/^#/, '');
  if (/^(glossary|design)(\/|$)/.test(h)) { h = 'reference/' + h; history.replaceState(null, '', '#' + h); }
  if (/^new-season(\/|$)/.test(h)) { h = h.replace('new-season', 'manage/season'); history.replaceState(null, '', '#' + h); }   // its address until 0.28.0
  // a season's standings were a tab of their own until 0.25.0 (STANDINGS > RECORD and TEAM STATS); they are under TEAMS now
  var old = /^(season\/\d+)\/standings(?:\/(.*))?$/.exec(h);
  if (old) { h = old[1] + '/teams/' + (old[2] === 'team-stats' ? 'team-stats' : 'standings'); history.replaceState(null, '', '#' + h); }
  var m = /^season\/(\d+)(?:\/(.*))?$/.exec(h), seasons = seasonsPlayed();
  var parts = /^([a-z-]+)(?:\/(.*))?$/.exec(h) || [], arg = (m ? m[2] : parts[2]) || '';
  var page = m ? 'season' : (['stats', 'cards', 'profile', 'reference', 'about', 'manage'].indexOf(parts[1]) >= 0 ? parts[1] : 'home');
  if (m && !seasons.some(function (s) { return s.id === +m[1]; })) page = 'home';
  if (BB.network) { BB.network.destroy(); BB.network = null; }
  TABLES = []; LAZY = {}; TABSET = 0;
  if (page === 'manage') endPreview();   // these pages always work from the site's own database
  var t = performance.now();
  if (page === 'season') { renderSeason(+m[1], seasons); BB.current = +m[1]; }
  else {
    document.title = TITLES[page];
    if (page === 'home') renderHome(seasons);
    else if (page === 'stats') renderStats();
    else if (page === 'cards') renderCards(arg);
    else if (page === 'profile') renderProfile(arg);
    else if (page === 'reference') renderReference();
    else if (page === 'manage') renderManage(arg);
    else renderStatic(page);
  }
  BB.page = page;
  BB.timings.page = performance.now() - t;
  if (BB.timings.firstPage === undefined) { BB.timings.firstPage = BB.timings.page; if (window.console) console.info('BB Dash load times (ms)', BB.timings); }
  markNav(page, h);
  colourCells(document.getElementById('app'));
  if ((page === 'stats' || page === 'season' || page === 'reference') && arg) openTabPath(arg);
  // #reference/glossary/badges: the last part after the tabs is a section of the open tab
  var segs = arg.split('/'), sec = page === 'reference' && segs.length > 1 && /^[\w-]+$/.test(segs[segs.length - 1]) && document.getElementById(segs[segs.length - 1]);
  var target = (h === 'seasons' && document.getElementById('seasons')) || sec || (page === 'about' && arg && /^[\w-]+$/.test(arg) && document.getElementById(arg));
  if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
}
function markNav(page, h) {
  document.querySelectorAll('.site-header nav a').forEach(function (a) {
    var href = a.getAttribute('href'), cur;
    if (href === '#seasons') cur = page === 'season' || h === 'seasons';
    else if (href === '#') cur = page === 'home' && h !== 'seasons';
    else cur = href === '#' + page;
    if (cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

// ---------------------------------------------------------------- the home page (port of index.Rmd and home_html() of site.R)
function renderHome(seasons) {
  materialize(BB.db, ['v_stage', 'v_champion']);
  var started = seasons.filter(function (s) { return s.games; }), cur = started[started.length - 1], P = [cur.id];
  var stages = q('SELECT * FROM v_stage WHERE season_id = ?', P), champs = q('SELECT * FROM v_champion WHERE season_id = ?', P);
  var weeks = q('SELECT MAX(week) AS n FROM match WHERE season = ? AND played = 1', P)[0].n;
  var active = stages.some(function (s) { return s.in_progress === 1; });
  var champ = champs.filter(function (c) { return c.role === 'Champion'; });
  var eyebrow = active ? 'In progress &middot; ' + weeks + (weeks === 1 ? ' week played' : ' weeks played')
              : champ.length ? 'Champion: ' + teamLink(cur.id, champ[0].name, esc(champ[0].name)) : 'Most recent season';
  var chips = seasons.slice().reverse().slice(0, 6).map(function (s) {
    return "<a class='pill' href='#season/" + s.id + "'>" + esc(seasonName(s.season) + ' ' + s.year + (s.session > 1 ? ', S' + s.session : '')) + '</a>';
  }).join('');
  var html = "<div class='home-hero'><div class='eyebrow'>" + eyebrow + '</div><h1>' + esc(seasonLabel(cur)) + '</h1></div>' +
    "<section class='gallery' id='gallery' role='region' aria-roledescription='carousel' aria-label='Cards of " + esc(seasonLabel(cur)) + "'><div class='gal-wait'></div></section>" +
    "<p class='home-links'><a href='#season/" + cur.id + "/results'>Latest results</a><a href='#season/" + cur.id + "'>Full season stats</a><a href='#profile/seasons/" + cur.id + "'>Season profile</a></p>" +
    seasons.slice(seasons.indexOf(cur) + 1).map(function (s) {   // a season that is set up but hasn't started
      var d = q('SELECT MIN(date) AS d FROM match WHERE season = ?', [s.id])[0].d;
      return "<p class='home-next'><span class='badge upcoming'>Upcoming</span> <a href='#season/" + s.id + "'>" + esc(seasonLabel(s)) + '</a>' + (d ? ' starts ' + pfDay(d) : '') + '</p>';
    }).join('') +
    "<section class='chips' aria-label='Browse seasons'><strong>Browse seasons</strong>" + chips + "<a href='#seasons'>All seasons</a></section>";

  // every season, one row per year; the older ones only have season totals and so no season page: they open the season's profile
  var years = {}, older = q('SELECT id, year, season, session FROM season WHERE id IN (SELECT t.season FROM legacy AS l JOIN roster AS r ON r.id = l.roster JOIN team AS t ON t.id = r.team)')
    .filter(function (s) { return !seasons.some(function (x) { return x.id === s.id; }); });
  older.forEach(function (s) { s.older = true; });
  seasons.concat(older).sort(function (a, b) { return a.id - b.id; }).forEach(function (s) {
    var y = years[s.year] = years[s.year] || {};
    var name = seasonName(s.season);
    y[name] = (y[name] || '') + "<span class='ses'><a href='#" + (s.older ? 'profile/seasons/' : 'season/') + s.id + "'>Session " + s.session + "</a><span class='ses-dots' data-season='" + s.id + "'></span></span>";
  });
  var ys = Object.keys(years).sort().reverse(), cols = ['year', 'Winter', 'Spring', 'Summer', 'Autumn'], n = ys.length;
  var cell = function (tag, v, r, c, cls) {
    var b = [r === 0 ? 0.4 : 0, c === 4 ? 0.4 : 0, (r === 0 || r === n) ? 0.4 : 0, c === 0 ? 0.4 : 0];
    return '<' + tag + ' class="huxtable-cell' + (cls || '') + '" style="vertical-align: middle; text-align: center; border-style: solid; border-width: ' +
           b.map(function (x) { return x + 'pt'; }).join(' ') + ';">' + v + '</' + tag + '>';
  };
  html += '<div id="seasons" class="section level2"><h2>Seasons</h2><div class="stat-panel"><table class="huxtable" style="width: 100%; margin-left: auto; margin-right: auto; table-layout: fixed;"><colgroup><col style="width: 14%"><col span="4" style="width: 21.5%"></colgroup><thead><tr>' +
    cols.map(function (c, j) { return cell('th', c, 0, j, ' huxtable-header'); }).join('') + '</tr></thead><tbody>' +
    ys.map(function (y, i) { return '<tr>' + cols.map(function (c, j) { return cell('td', j === 0 ? y : (years[y][c] || ''), i + 1, j); }).join('') + '</tr>'; }).join('') +
    '</tbody></table></div>' + "<p>The dots are the teams of each session in the order they placed, the champion first. The seasons before Autumn 2014 only have season totals: their links open the <a href='#profile/seasons'>season profile</a>, and the teams after the champion are in order of goals scored.</p></div>" + updatedHtml();
  document.getElementById('app').innerHTML = html;
  setTimeout(function () { homeDots(); homeGallery(cur.id); }, 0);   // the page shows first, then the cards
}

// The teams of every session in the seasons grid, as dots in their colors, in the order they placed (champion first)
function homeDots() {
  var by = seasonData().by;
  document.querySelectorAll('#seasons .ses-dots').forEach(function (el) {
    var ts = by[el.getAttribute('data-season')].table;
    el.innerHTML = ts.map(function (t) {
      var n = esc(t.name + (t.champ ? ', champions' : ''));
      return "<a href='#profile/teams/" + t.id + "' title='" + n + "' aria-label='" + n + "' tabindex='-1'><i style='background:" + t.color + "'></i></a>";
    }).join('');
  });
}

// The gallery: the current season's card, then a card for each of its teams in the order of the standings, front and back
// side by side (one at a time on a phone). It moves on by itself every 8 seconds until the reader takes over; it waits
// while the pointer or the keyboard is on it or the tab is hidden, and never starts for readers who asked for less motion.
var GALLERY_SECONDS = 8;
function homeGallery(id) {
  var box = document.getElementById('gallery'); if (!box) return;
  var s = seasonData().by[id], card = function (kind, name, c) {
    return ['front', 'back'].map(function (side) { return "<div class='pcard' role='group' aria-label='" + esc(name) + ' ' + kind + ' card, ' + side + "'><div class='pcard-in " + kind + "card'>" + c[side] + '</div></div>'; }).join('');
  };
  var L = [{ name: s.name, html: card('season', s.label, seasonCard(id)), color: null }].concat(s.table.map(function (t) { return { name: t.name, html: card('team', t.name, teamCard(t.id)), color: t.color }; }));
  box.innerHTML = "<div class='gal-bar'><div class='gal-tabs'>" + L.map(function (x, i) {
      return "<button type='button' data-i='" + i + "'>" + (x.color ? "<i style='background:" + x.color + "'></i>" : '') + esc(x.name) + '</button>';
    }).join('') + "</div><div class='gal-move'><button type='button' data-move='-1' aria-label='Previous card'>&lsaquo;</button><button type='button' data-play></button><button type='button' data-move='1' aria-label='Next card'>&rsaquo;</button></div></div>" +
    "<div class='gal-track' tabindex='-1'>" + L.map(function (x) { return "<div class='gal-slide' role='group' aria-roledescription='slide' aria-label='" + esc(x.name) + "'>" + x.html + '</div>'; }).join('') + '</div>';
  var track = box.querySelector('.gal-track'), slides = Array.from(box.querySelectorAll('.gal-slide')), tabs = Array.from(box.querySelectorAll('.gal-tabs button')), play = box.querySelector('[data-play]');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches, on = !still, over = false, now = 0, seen = -1;
  // where the track can stop: at every slide, or on a phone at every side of a card
  var stops = function () { return getComputedStyle(slides[0]).display === 'contents' ? Array.from(track.querySelectorAll('.pcard')) : slides; };
  var left = function (el) { return el.getBoundingClientRect().left - track.getBoundingClientRect().left + track.scrollLeft; };
  function mark() {   // which stop is showing: its slide's button is lit and only its links can be reached
    var S = stops(), best = 0, d = Infinity;
    S.forEach(function (el, i) { var x = Math.abs(left(el) - track.scrollLeft); if (x < d - 1) { d = x; best = i; } });
    now = best; var i = slides.indexOf(S[best].closest('.gal-slide')); if (i === seen) return;
    seen = i;
    slides.forEach(function (el, k) { el.inert = k !== i; });
    tabs.forEach(function (b, k) { if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    var t = tabs[i], row = t.parentNode; row.scrollLeft = t.offsetLeft - row.offsetLeft - (row.clientWidth - t.offsetWidth) / 2;
  }
  function to(k) { var S = stops(); k = (k + S.length) % S.length; track.scrollTo({ left: left(S[k]), behavior: still ? 'auto' : 'smooth' }); }
  function setPlay(v) { on = v; play.innerHTML = v ? '&#10073;&#10073;' : '&#9654;'; play.setAttribute('aria-label', v ? 'Pause' : 'Play'); play.title = v ? 'Pause' : 'Play'; }
  box.addEventListener('click', function (e) {
    var b = e.target.closest('.gal-bar button'); if (!b) return;
    if (b === play) { setPlay(!on); if (on) { over = false; to(now + 1); } return; }
    setPlay(false);
    if (b.dataset.move) to(now + +b.dataset.move); else to(stops().indexOf(stops()[0] === slides[0] ? slides[+b.dataset.i] : slides[+b.dataset.i].querySelector('.pcard')));
  });
  track.addEventListener('scroll', mark, { passive: true });
  track.addEventListener('touchstart', function () { setPlay(false); }, { passive: true });
  track.addEventListener('wheel', function (e) { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) setPlay(false); }, { passive: true });
  track.addEventListener('mouseenter', function () { over = true; }); track.addEventListener('mouseleave', function () { over = false; });
  track.querySelectorAll('[data-go]').forEach(function (el) { el.setAttribute('tabindex', '0'); el.setAttribute('role', 'link'); });
  followLinks(track); setPlay(on); fitCards(); mark();
  clearInterval(BB.gallery);
  BB.gallery = setInterval(function () {
    if (!box.isConnected) { clearInterval(BB.gallery); return; }
    if (on && !over && !document.hidden && !track.contains(document.activeElement)) to(now + 1);
  }, GALLERY_SECONDS * 1000);
  BB.galleryResize = function () { if (box.isConnected) { var i = seen; seen = -1; track.scrollLeft = left(stops()[0] === slides[0] ? slides[i] : slides[i].querySelector('.pcard')); mark(); } };
}
window.addEventListener('resize', function () { if (BB.galleryResize) BB.galleryResize(); });

// ---------------------------------------------------------------- the stats page (port of stats.Rmd)
// The game-winning table: game-winning (GW) and championship-winning (CW) points side by side
var WIN_COLS = ['GWP', 'GWG', 'GWA', 'GWA1', 'GWA2', 'CWP', 'CWG', 'CWA', 'CWA1', 'CWA2'];
function winningHead(first) {
  var cell = function (k) { return '<th>' + hdr(k) + '</th>'; };
  return '<tr><th colspan="' + first.length + '">' + 'player' + "</th><th colspan='5'>GAME-WINNING</th><th colspan='5'>CHAMPIONSHIP-WINNING</th></tr>" +
    '<tr>' + first.map(function (c) { return '<th>' + c + '</th>'; }).join('') + WIN_COLS.map(cell).join('') + '</tr>';
}
function winningRows(gw, cw, base) {
  var by = {}, rows = [];
  gw.concat(cw).forEach(function (r) { if (!by[r.name]) { by[r.name] = base(r); rows.push(by[r.name]); } });
  rows.forEach(function (o) { WIN_COLS.forEach(function (k) { o[k] = 0; }); });
  gw.concat(cw).forEach(function (r) { WIN_COLS.forEach(function (k) { if (k in r) by[r.name][k] = nz(r[k]); }); });
  return arrange(rows, WIN_COLS.map(function (k) { return [k, 'desc']; }).concat([['name', 'asc']]));
}
// The roles table: how often each player was a runner, a goalie, a captain, a commissioner, a referee, and a scorekeeper (v_player_role)
function rolesHtml() {
  if (!VIEW_SQL.v_player_role) return note('This database has no v_player_role view yet. Run the current stats.sql on it (update.sh) and build again.');
  materialize(BB.db, ['v_player_role']);
  var cols = ['name', 'SZN', 'GP', 'GSZN', 'GGP', 'CAP', 'CAPCH', 'COM', 'REF', 'SK'];
  var sub = function (k, label) { return '<th>' + (STAT_HELP[k] ? '<abbr title="' + esc(STAT_HELP[k]) + '">' + label + '</abbr>' : label) + '</th>'; };
  var head = "<tr><th>player</th><th colspan='2'>RUNNER</th><th colspan='2'>GOALIE</th><th colspan='2'>CAPTAIN</th><th>COMMISSIONER</th><th>REFEREE</th><th>SCOREKEEPER</th></tr><tr><th>name</th>" +
    sub('SZN', 'SZN') + sub('GP', 'GP') + sub('GSZN', 'SZN') + sub('GGP', 'GP') + sub('CAP', 'SZN') + sub('CAPCH', 'CH') + sub('COM', 'SZN') + sub('REF', 'GP') + sub('SK', 'GP') + '</tr>';
  var rows = arrange(q('SELECT * FROM v_player_role'), [['SZN', 'desc'], ['GGP', 'desc'], ['CAP', 'desc'], ['name', 'asc']]);
  var capTeams = q('SELECT COUNT(DISTINCT team) AS n FROM roster WHERE captain = 1')[0].n, teams = q('SELECT COUNT(*) AS n FROM team')[0].n;
  var off = q('SELECT COUNT(*) AS n, SUM(referee1 IS NOT NULL) AS ref, SUM(scorekeeper1 IS NOT NULL) AS sk FROM match WHERE played = 1')[0];
  return dataTable(rows, cols, 2, head).html + note('<strong>Assumptions.</strong>',
    'Runner seasons count every season with a roster spot, including the older seasons that only have season totals; runner games are games played as in the other tables, so they include any games in net.',
    'Goalie seasons and games count only games with game-by-game records in which a shot, goal, or penalty record names the player as the goalie.',
    'Captains and co-captains both count. Captains are recorded for ' + capTeams + ' of the ' + teams + ' teams so far, so these counts are a lower bound.',
    'Captain CH counts the seasons in which the captained team was the official champion.',
    'Commissioners are not known for every season (Summer 2017, Autumn 2018, and Winter 2019, for example), so those counts are a lower bound too.',
    'Referees are known for ' + off.ref + ' of the ' + off.n + ' games with records and scorekeepers for ' + off.sk + ', so these counts are a lower bound too. The names come from the scoresheet, or else from the assignments in the league email, which may have changed on the night.');
}
// The teams tab: every team season, and the champion of each season
function teamsHtml() {
  materialize(BB.db, ['v_standing', 'v_team_stat', 'v_champion', 'v_result', 'v_stage']);
  var seasons = {}; q('SELECT id, year, season, session FROM season').forEach(function (r) { seasons[r.id] = r; });
  var label = function (id) { var x = seasons[id]; return x.year + ' ' + seasonName(x.season) + ' ' + x.session; };
  var stat = {}; q('SELECT * FROM v_team_stat').forEach(function (r) { stat[r.season_id + '\u0001' + r.name] = r; });
  var rows = q('SELECT * FROM v_standing').map(function (r) {
    var t = stat[r.season_id + '\u0001' + r.name] || {};
    return { season_id: r.season_id, Season: seasonLink(r.season_id, label(r.season_id)), Team: teamLink(r.season_id, r.name, chip(r.color, esc(r.name))) + roleBadge(r.role),
             GP: r.GP, W: r.W, T: r.T, L: r.L, OTL: r.OTL, GF: r.GF, GA: r.GA, DIFF: r.DIFF,
             'WIN%': r.GP > 0 ? rround(100 * (r.W + 0.5 * r.T) / r.GP, 1) : null,
             'PP%': rround(t['PP%'], 1), 'PK%': rround(t['PK%'], 1), PPG: nz(t.PPG), PPO: nz(t.PPO), PPGA: nz(t.PPGA), PEN: nz(t.PEN) };
  });
  rows = arrange(rows, [['W', 'desc'], ['WIN%', 'desc'], ['DIFF', 'desc'], ['season_id', 'desc']]);
  var seasonsT = dataTable(rows, ['Season', 'Team', 'GP', 'W', 'T', 'L', 'OTL', 'GF', 'GA', 'DIFF', 'WIN%', 'PP%', 'PK%'], 3);
  var champ = q("SELECT c.season_id, c.name, c.color, s.GP, s.W, s.T, s.L, s.GF, s.GA FROM v_champion c LEFT JOIN v_standing s ON s.season_id = c.season_id AND s.name = c.name WHERE c.role = 'Champion' ORDER BY c.season_id DESC");
  var ru = {}; q("SELECT season_id, name, color FROM v_champion WHERE role = 'Runner-up'").forEach(function (r) { ru[r.season_id] = r; });
  var final = {}; q("SELECT m.season, m.id FROM match m WHERE m.championship = 1").forEach(function (r) { final[r.season] = r.id; });
  var score = {}; q('SELECT match_id, name, GF, GA FROM v_result').forEach(function (r) { score[r.match_id + '\u0001' + r.name] = r.GF + '-' + r.GA; });
  var champRows = champ.map(function (r) {
    var o = ru[r.season_id], m = final[r.season_id];
    return { Season: seasonLink(r.season_id, label(r.season_id)), Champion: teamLink(r.season_id, r.name, chip(r.color, esc(r.name))),
             Record: isNA(r.GP) ? null : r.W + '-' + r.L + '-' + r.T, 'Runner-up': o ? teamLink(r.season_id, o.name, chip(o.color, esc(o.name))) : null,
             Final: m && score[m + '\u0001' + r.name] ? score[m + '\u0001' + r.name] : null };
  });
  var champT = dataTable(champRows, ['Season', 'Champion', 'Record', 'Runner-up', 'Final'], 3, null, { total: false });
  return tabset([
    { label: 'TEAM SEASONS', html: seasonsT.html + note('<strong>Assumptions.</strong>',
      'One row per team per season with game-by-game records; teams get a new name and roster every season, so there is no all-time team total.',
      'WIN% is the share of possible points: a win counts 1 and a tie half, over games played.',
      'PP% and PK% use only games with at least one recorded penalty; every penalty is one power play for the other team. N/A means no such games.') },
    { label: 'CHAMPIONS', html: champT.html + note('Champions come from the league\'s official list, including seasons that only have season totals. ' +
      'Record is wins-losses-ties where the database has the games; Final is the score of the championship game, champion first, where it is recorded. N/A means not recorded.') }
  ]);
}
function renderStats() {
  materialize(BB.db, ['v_runner_total', 'v_runner_career', 'v_runner_season', 'v_runner_gw', 'v_runner_cw', 'v_runner_moment', 'v_runner_rate',
                      'v_goalie_total', 'v_penalty_player_total', 'v_penalty_call_total']);
  var v = function (view) { var rows = q('SELECT * FROM ' + view), k = Object.keys(rows[0] || {})[0]; return arrange(rows, [[k, 'asc']]); };
  var total = v('v_runner_total'), career = v('v_runner_career'), gw = v('v_runner_gw'), cw = v('v_runner_cw'), mom = v('v_runner_moment');
  var rate = v('v_runner_rate'), goa = v('v_goalie_total');
  var season = q('SELECT * FROM v_runner_season ORDER BY name, season_id');
  var cwSeasons = q('SELECT DISTINCT season FROM match WHERE championship = 1').length;
  var pen = q('SELECT * FROM v_penalty_player_total ORDER BY offender, call'), call = q('SELECT * FROM v_penalty_call_total ORDER BY call');
  var careerBy = {}; career.forEach(function (r) { careerBy[r.name] = r; });
  var plainHead = function (cols) { return '<tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr>'; };
  var panel = function (t) { return t.html; };

  var summary = dataTable(arrange(total.map(function (r) { var c = careerBy[r.name] || {}; return Object.assign({}, r, { SZN: isNA(c.SZN) ? null : c.SZN, CH: isNA(c.CH) ? null : c.CH }); }),
    [['P', 'desc'], ['G', 'desc'], ['A1', 'desc'], ['A2', 'desc'], ['PIM', 'asc'], ['name', 'asc']]), ['name', 'SZN', 'CH', 'P', 'G', 'A', 'A1', 'A2', 'PEN', 'PIM'], 2);
  var sitCols = ['name', 'PPP', 'PPG', 'PPA', 'PPA1', 'PPA2', 'SHP', 'SHG', 'SHA', 'SHA1', 'SHA2', 'ENP', 'ENG', 'ENA', 'ENA1', 'ENA2'];
  var situational = dataTable(arrange(total, [['PPP', 'desc'], ['SHP', 'desc'], ['ENP', 'desc'], ['name', 'asc']]), sitCols, 3,
    "<tr><th colspan='1'>player</th><th colspan='5'>POWER PLAY</th><th colspan='5'>SHORT-HANDED</th><th colspan='5'>EMPTY NET</th></tr>" +
    plainHead(['name'].concat(['P', 'G', 'A', 'A1', 'A2'], ['P', 'G', 'A', 'A1', 'A2'], ['P', 'G', 'A', 'A1', 'A2'])));
  var moments = dataTable(arrange(mom.map(function (r) { return Object.assign({}, r, { 'UNA%': rround(r['UNA%'], 1) }); }),
    [['P1', 'desc'], ['HAT', 'desc'], ['G2', 'desc'], ['PTG', 'desc'], ['name', 'asc']]), ['name', 'P1', 'OPEN', 'TYG', 'GAG', 'UNA', 'UNA%', 'PTG', 'G2', 'HAT', 'P2'], 2);
  // game-winning and championship-winning points side by side (a championship-winning goal is also game-winning)
  var winT = dataTable(winningRows(gw, cw, function (r) { return { name: r.name }; }), ['name'].concat(WIN_COLS), 2, winningHead(['name']));
  var pgMin = 20;
  var pg = arrange(rate.map(function (r) { return Object.assign({}, r, { qualified: r.GP >= pgMin }); }), [['qualified', 'desc'], ['P/GP', 'desc'], ['G/GP', 'desc'], ['name', 'asc']]);
  pg = pg.map(function (r) { var o = Object.assign({}, r); ['G/GP', 'A/GP', 'P/GP', 'P1/GP', 'PIM/GP'].forEach(function (k) { o[k] = rround(o[k], 2); }); o['PT%'] = rround(o['PT%'], 1); return o; });
  var perGame = dataTable(pg, ['name', 'GP', 'G/GP', 'A/GP', 'P/GP', 'P1/GP', 'PIM/GP', 'PT%'], 2);
  var psn = arrange(career.filter(function (r) { return r.SZN >= 3; }).map(function (r) {
    return { name: r.name, SZN: r.SZN, P: r.P, G: r.G, A: r.A, PIM: r.PIM, 'P/SZN': rround(r['P/SZN'], 2), 'G/SZN': rround(r['G/SZN'], 2), 'A/SZN': rround(r['A/SZN'], 2), 'PIM/SZN': rround(r['PIM/SZN'], 2) };
  }), [['P/SZN', 'desc'], ['G/SZN', 'desc'], ['SZN', 'desc']]);
  var perSeason = dataTable(psn, ['name', 'SZN', 'P/SZN', 'G/SZN', 'A/SZN', 'PIM/SZN'], 2);
  var log = dataTable(season.map(function (r) {
    return { name: r.name, Season: seasonLink(r.season_id, r.year + ' ' + seasonName(r.season) + ' ' + r.session), Team: isNA(r.team) ? 'N/A' : isFreeAgentTeam(r.team) ? 'Substitute' : teamLink(r.season_id, r.team, chip(r.color, esc(r.team))) + roleBadge(r.role),
             GP: r.GP, P: r.P, G: r.G, A: r.A, A1: r.A1, A2: r.A2, PIM: r.PIM };
  }), ['name', 'Season', 'Team', 'GP', 'P', 'G', 'A', 'A1', 'A2', 'PIM'], 4);
  var goalies = dataTable(arrange(goa.map(function (r) { return Object.assign({}, r, { 'SV%': rround(r['SV%'], 2), GAA: rround(r.GAA, 2), 'SH/GP': rround(r['SH/GP'], 2) }); }),
    [['GP', 'desc'], ['SV%', 'desc'], ['goalie', 'asc']]), ['goalie', 'GP', 'SH', 'SV', 'GA', 'SV%', 'GAA', 'SH/GP', 'SHO'], 2);
  var penP = dataTable(arrange(pen, [['PIM', 'desc']]), ['offender', 'call', 'PEN', 'PIM'], 3, plainHead(['offender', 'call', 'PEN', 'PIM']));
  var penC = dataTable(arrange(call, [['PIM', 'desc']]), ['call', 'PEN', 'PIM'], 2, plainHead(['call', 'PEN', 'PIM']));

  var html = '<div class="page-head"><h1>Stats</h1><p class="muted">All-time numbers for every runner, goalie, and penalty taker, including the older seasons that only have season totals. Click a column heading to sort; hover over it for a definition.</p></div>' +
    '<div class="section level2 tabset"><h2>All-time stats</h2>' + tabset([
    { label: 'RUNNERS', html: tabset([
      { label: 'TOTALS', html: tabset([
          { label: 'TOTALS', html: panel(summary) },
          { label: 'PER GAME', html: panel(perGame) + note('<strong>Assumptions.</strong>',
            'Attendance is not recorded, so a player is assumed to have played every game of their assigned team in each season.',
            'Games played (GP) also adds every other game in which the player appears in a goal, assist, shot, or penalty record, such as substitute games for another team and free-agent games.',
            'Free agents have no team, so only the games they appear in are counted; their games are likely undercounted, which overstates their rates.',
            "The older seasons that only have season totals are included: a player with a roster spot in one is assumed to have played every game of the assigned team, with goals, assists, points, and penalty minutes taken from the season totals. The team's games are its final record (wins + losses + ties) where the database has it, which is so for each season's champion, and otherwise the 8 games the league confirmed for those seasons. Those totals have no first assists or games with a point, so P1/GP and PT% use only the games with game-by-game records.",
            'Players with fewer than', pgMin, 'games are listed last. Points per game are goals plus assists; primary points are goals plus first assists.') },
          { label: 'PER SEASON', html: panel(perSeason) + note('<strong>Assumptions.</strong>',
            'Each total (including the older season totals in the legacy table) is divided by the seasons played, which counts every season with a roster spot or a recorded appearance, so seasons missed by an absent player still count.',
            'Only players with at least 3 seasons are listed.',
            'Per-game rates are on the PER GAME tab under TOTALS.') }
      ]) },
      { label: 'SPECIAL TEAMS', html: panel(situational) },
      { label: 'CLUTCH', html: tabset([
          { label: 'GAME-WINNING', html: panel(winT) + note('<strong>Assumptions.</strong>',
            "A game-winning goal is the winning team's goal number (the losing team's final goals + 1); tied games have none.",
            'GWG includes the game-winning goals in the older season totals (the legacy table).',
            'Those totals have no game-winning assists, so GWA, GWA1, and GWA2 count game-by-game records only, and GWP = GWG + GWA.') +
            note('A championship-winning goal is the game-winning goal of a championship game, and CWA1 and CWA2 are the first and second assists on it.',
            'Only the', cwSeasons, 'seasons with a championship game in the database count; seasons without a champion, decided by the regular-season record, or with missing games have none.',
            'The older season totals have no championship-winning goals or assists. CWA = CWA1 + CWA2 and CWP = CWG + CWA.') },
          { label: 'BIG MOMENTS', html: panel(moments) + note('<strong>Assumptions.</strong>',
            'Only games with game-by-game records are counted, so the older totals kept only as season totals are not included.',
            'Goals are assumed to have been entered in the order they were scored, which decides opening, tying, and go-ahead goals.',
            'A goal with no assists listed is counted as unassisted.',
            'N/A means the value cannot be calculated: the share of unassisted goals for a player with no goals.') }
      ]) },
      { label: 'HISTORY', html: panel(log) + note('<strong>Assumptions.</strong>',
        'A player has a row for every season with a roster spot or a recorded appearance (a goal, assist, penalty, shot, or goalie record).',
        "GP is the games of the player's assigned team plus other games they are recorded in; for older seasons that only have season totals, GP is the number of games in the final record of the player's assigned team (wins + losses + ties) where the database has it, which is so for each season's champion, and otherwise the 8 games the league confirmed for those seasons, assuming the player played them all.",
        'Goals, assists, points, and penalty minutes include the older season totals (the legacy table) for that season. First and second assists do not.',
        "The champion label means the player's assigned team is the league's official champion for that season (older seasons included); the runner-up label means it lost the championship game. Substitutes are not labelled.",
        'N/A in the Team column means the player had no roster spot that season.') }
    ]) },
    { label: 'GOALIES', html: panel(goalies) + note('<strong>Assumptions.</strong>',
      'Only games with game-by-game records are counted.',
      'A goalie is counted as playing a game if a shot, goal, or penalty record names them as the goalie in it, so games where nobody recorded the goalie are missing.',
      'Shots, saves, and save percentage use only games where shots were recorded; goals against and goals against per game (GAA) use every game played, with goals scored on an empty net not counted.',
      'A shutout is a game played with no goal recorded against the goalie.',
      'N/A means the value cannot be calculated: shots, saves, and the rates built on them for a goalie with no recorded shots.') },
    { label: 'TEAMS', html: teamsHtml() },
    { label: 'PENALTIES', html: tabset([{ label: 'BY PLAYER', html: panel(penP) }, { label: 'BY CALL', html: panel(penC) }]) },
    { label: 'ROLES', html: rolesHtml() }
  ]) + '</div>' + updatedHtml();
  var app = document.getElementById('app');
  app.innerHTML = html;
  initTables(app);
}

// ---------------------------------------------------------------- the reference page and about: written pages kept in the file
// Reference: the glossary, the design of the database and the bibliography (from src/refs.bib), as tabs
function renderReference() {
  var app = document.getElementById('app'), tpl = function (id) { return document.getElementById('page-' + id).innerHTML; };
  app.innerHTML = "<div class='page-head'><h1>Reference</h1><p class='muted'>What every number on this site means and how it is " +
    'calculated, how the data is stored, and the published work behind the player cards.</p></div>' +
    tabset([{ label: 'GLOSSARY', html: tpl('glossary') }, { label: 'DESIGN', html: tpl('design') }, { label: 'BIBLIOGRAPHY', html: tpl('bibliography') }]) + updatedHtml();
  fillWritten(app);
}
function renderStatic(page) {
  var app = document.getElementById('app');
  app.innerHTML = document.getElementById('page-' + page).innerHTML;
  fillWritten(app);
}
// fills the live parts of the written pages: database counts on the design tab, and the files kept in the page (diagrams, refs.bib)
function fillWritten(app) {
  if (app.querySelector('[data-count]')) {
    // the counts in the overview are read from the database, as on the R site
    var n = function (sql) { return Number(BB.db.exec(sql)[0].values[0][0]).toLocaleString('en-US'); };
    var counts = {
      all_seasons: n('SELECT COUNT(*) FROM season'), seasons: n('SELECT COUNT(DISTINCT season) FROM match WHERE played = 1'), matches: n('SELECT COUNT(*) FROM match WHERE played = 1'),
      goals: n('SELECT COUNT(*) FROM point'), shots: n('SELECT COUNT(*) FROM shot'), penalties: n('SELECT COUNT(*) FROM penalty'),
      players: n('SELECT COUNT(*) FROM player'), views: Object.keys(VIEW_SQL).length.toLocaleString('en-US')
    };
    app.querySelectorAll('[data-count]').forEach(function (el) { el.textContent = counts[el.getAttribute('data-count')]; });
  }
  // the diagram files and refs.bib are kept in the page; their links download them
  app.querySelectorAll('[data-asset]').forEach(function (el) {
    var src = document.getElementById('asset-' + el.getAttribute('data-asset'));
    var url = URL.createObjectURL(new Blob([src.textContent], { type: src.getAttribute('data-type') }));
    if (el.tagName === 'IMG') el.src = url; else el.href = url;
  });
}

// ---------------------------------------------------------------- the season page (port of season.Rmd)
function renderSeason(sid, seasons) {
  materialize(BB.db, SEASON_VIEWS);
  if (BB.network) { BB.network.destroy(); BB.network = null; }
  TABLES = []; LAZY = {}; TABSET = 0;
  var app = document.getElementById('app');
  var i = seasons.findIndex(function (s) { return s.id === sid; }), sea = seasons[i];
  document.title = seasonLabel(sea) + ' - BB Dash';

  var P = [sid];
  var mat = q('SELECT * FROM v_matchup WHERE season_id == ?', P);
  var sho = q('SELECT * FROM v_shot WHERE season_id == ?', P);
  var poi = q('SELECT * FROM v_point WHERE season_id == ? ORDER BY rowid', P);
  var pen = q('SELECT * FROM v_penalty WHERE season_id == ? ORDER BY rowid', P);
  var ros = q('SELECT team.name AS team, team.color, player.name AS player FROM roster LEFT JOIN team ON roster.team == team.id LEFT JOIN player ON roster.player == player.id WHERE team.season == ?;', P);
  // free agents: anyone named in a goal, shot or penalty record of the season without a roster spot
  var onRoster = new Set(ros.map(function (r) { return r.player; })), named = [];
  ['shooter', 'assist1', 'assist2'].forEach(function (c) { poi.forEach(function (r) { named.push(r[c]); }); });
  sho.forEach(function (r) { named.push(r.goalie); });
  ['offender', 'server', 'goalie'].forEach(function (c) { pen.forEach(function (r) { named.push(r[c]); }); });
  var fa = [];
  named.forEach(function (n) { if (!isNA(n) && !onRoster.has(n) && fa.indexOf(n) < 0) fa.push(n); });
  ros.forEach(function (r) { if (isFreeAgentTeam(r.team)) { r.team = 'Substitute'; r.color = 'azure'; } });
  fa.forEach(function (n) { ros.push({ team: 'Substitute', player: n, color: 'azure' }); });
  var rosBy = {}; ros.forEach(function (r) { if (!(r.player in rosBy)) rosBy[r.player] = r; });
  BB.rosBy = rosBy;

  var sv = function (view, order) { return q('SELECT * FROM ' + view + ' WHERE season_id = ? ' + (order || ''), P); };
  var res = sv('v_result', 'ORDER BY week, game, match_id, idx');
  var stage = sv('v_stage');
  var champ = sv('v_champion');
  var stand = sv('v_standing', 'ORDER BY rank, W DESC, L, "T" DESC, DIFF DESC, name');
  var tstat = sv('v_team_stat');
  var vSea = sv('v_runner_season_stat'), vRate = sv('v_runner_rate_season'), vMom = sv('v_runner_moment_season');
  var vGw = sv('v_runner_gw_season'), vCw = sv('v_runner_cw_season'), vGoa = sv('v_goalie_season');
  var vPen = sv('v_penalty_player'), vCall = sv('v_penalty_call');
  var hasFinal = stage.some(function (s) { return s.stage === 'Championship'; });
  // games still to play, and the teams that have not played yet: they stand at the foot of the standings with zeros
  var todo = mat.filter(function (r) { return !r.played; }), begun = res.length > 0;
  if (todo.length || !begun) q("SELECT name, color FROM team WHERE season = ? AND name NOT LIKE 'FREE AGENT%' ORDER BY name", P).forEach(function (t) {
    if (!stand.some(function (r) { return r.name === t.name; })) stand.push({ name: t.name, color: t.color, GP: 0, W: 0, T: 0, L: 0, OTL: 0, GF: 0, GA: 0, DIFF: 0, role: null });
  });
  var byName = function (rows, key) { var m = {}; rows.forEach(function (r) { m[r[key || 'name']] = r; }); return m; };

  // season bar: breadcrumb, previous and next season, heading (season_nav() of site.R)
  var prev = i > 0 ? "<a rel='prev' href='#season/" + seasons[i - 1].id + "'>&larr; " + esc(seasonLabel(seasons[i - 1])) + '</a>' : '';
  var next = i < seasons.length - 1 ? "<a rel='next' href='#season/" + seasons[i + 1].id + "'>" + esc(seasonLabel(seasons[i + 1])) + ' &rarr;</a>' : "<span class='muted'>Latest season</span>";
  var html = "<div class='season-bar'><nav aria-label='Breadcrumb' class='crumbs'><a href='#seasons'>Seasons</a> / " + sea.year + ' / ' + seasonName(sea.season) + ', Session ' + sea.session +
             "</nav><div class='season-step'>" + prev + next + '</div></div>' + "<h1 class='season-title'>" + esc(seasonLabel(sea)) + '</h1>' +
             "<p class='season-links'><a href='#profile/seasons/" + sid + "'>Season profile</a><a href='#cards/seasons/" + sid + "'>Season card</a></p>";

  // TEAMS > STANDINGS
  var record = staticTable(stand.map(function (r) {
    return { team: teamLink(sid, r.name, chip(r.color, r.name)) + roleBadge(r.role), GP: r.GP, W: r.W, T: r.T, L: r.L, OTL: r.OTL, GF: r.GF, GA: r.GA, DIFF: r.DIFF };
  }), [{ key: 'team', label: 'team', align: 'left' }].concat(['GP', 'W', 'T', 'L', 'OTL', 'GF', 'GA', 'DIFF'].map(function (k) { return { key: k, label: hdr(k) }; })));
  record = "<div class='stat-panel'>" + record + '</div>' + (begun ? standingsNote(stage, champ) : note('This season has not started yet.'));

  // TEAMS > TEAM STATS
  var ts = {}; tstat.forEach(function (r) { ts[r.name + '\u0001' + r.color] = r; });
  var tcols = ['1G', 'SFR', 'CB', 'SF', 'SA', 'SF%', 'SH%', 'SV%', 'PDO', 'PPG', 'PPO', 'PP%', 'PK%'];
  var teamStats = staticTable(stand.filter(function (s) { return ts[s.name + '\u0001' + s.color]; }).map(function (s) {
    var r = ts[s.name + '\u0001' + s.color] || {};
    var o = { team: teamLink(sid, s.name, chip(s.color, s.name)) + roleBadge(s.role), '1G': r.OGW + '-' + r.OGL, SFR: [r.SFW, r.SFL, r.SFT].join('-'), CB: r.CB,
              SF: isNA(r.SF) ? 'N/A' : String(r.SF), SA: isNA(r.SA) ? 'N/A' : String(r.SA), PPG: r.PPG, PPO: r.PPO };
    ['SF%', 'SH%', 'SV%', 'PDO', 'PP%', 'PK%'].forEach(function (k) { o[k] = fmt1(r[k]); });
    return o;
  }), [{ key: 'team', label: 'team', align: 'left', width: '15em' }].concat(tcols.map(function (k) { return { key: k, label: hdr(k) }; })),
     [[' ', 1], ['game flow', 3], ['shots', 6], ['special teams', 4]]);
  var sum = function (rows, k) { return rows.reduce(function (a, r) { return a + nz(r[k]); }, 0); };
  teamStats = !begun ? note('Team statistics appear once the first game of this season is played.') : "<div class='stat-panel'>" + teamStats + '</div>' + note(
    '<strong>Assumptions.</strong>',
    'Shot statistics (SF to PDO) use only the games where shots were recorded for both teams:', sum(tstat, 'SGP') / 2, 'of', res.length / 2, 'games.',
    'Power-play statistics use only the games with at least one recorded penalty:', sum(tstat, 'PGP') / 2, 'of', res.length / 2, 'games.',
    'Every penalty counts as one power-play opportunity for the other team, whatever its length, and overlapping penalties are not adjusted for.',
    'PDO is the shooting percentage plus the save percentage, so 100 is average.',
    'Goals are assumed to have been entered in the order they were scored, which decides who scored first and who came back.',
    'N/A means the value cannot be calculated: no game with shots recorded, or no power plays to measure.');

  // RESULTS
  var stageBy = {}; stage.forEach(function (s) { stageBy[s.match_id] = s.stage; });
  var games = [];
  groupBy(res, 'match_id').forEach(function (g) {
    var h = g[1].filter(function (r) { return r.idx === 1; })[0], a = g[1].filter(function (r) { return r.idx === 2; })[0];
    games.push({ week: h.week, game: h.game, stage: isNA(stageBy[h.match_id]) ? '' : stageBy[h.match_id],
                 name1: teamLink(sid, h.name, chip(h.color, h.name)), G1: h.GF, sign: h.GF < a.GF ? '&lt;' : h.GF > a.GF ? '&gt;' : '=', G2: a.GF, name2: teamLink(sid, a.name, chip(a.color, a.name)) });
  });
  games = arrange(arrange(games, [['week', 'asc'], ['game', 'asc']]), [['week', 'desc'], ['game', 'desc']]);
  var results = !begun ? '' : "<div class='stat-panel'>" + staticTable(games, [
    { key: 'week', label: 'week' }, { key: 'game', label: 'game' }, { key: 'stage', label: 'stage', align: 'left' }, { key: 'name1', label: 'team', align: 'left' },
    { key: 'G1', label: ' ' }, { key: 'sign', label: ' ' }, { key: 'G2', label: ' ' }, { key: 'name2', label: 'team', align: 'right' }],
    [['match', 3], ['home', 1], ['result', 3], ['away', 1]]) + '</div>';
  // the games still to play, in the order they are played
  if (todo.length) results += "<h2 class='sched-head'>" + (begun ? 'Still to play' : 'Schedule') + "</h2><div class='stat-panel'>" + staticTable(groupBy(todo, 'match_id').map(function (g) {
    var h = g[1][0], a = g[1][1];
    return { week: h.week, game: h.game, when: isNA(h.date) ? 'To be set' : matchTitle(null, h.date, h.time), rink: isNA(h.rink) ? '' : esc(h.rink), home: teamLink(sid, h.name, chip(h.color, esc(h.name))),
             status: unplayedBadge(h.date), away: teamLink(sid, a.name, chip(a.color, esc(a.name))), k: h.week * 1000 + h.game };
  }).sort(function (x, y) { return x.k - y.k; }), [{ key: 'week', label: 'week' }, { key: 'game', label: 'game' }, { key: 'when', label: 'date', align: 'left' }, { key: 'rink', label: 'rink', align: 'left' },
    { key: 'home', label: 'home', align: 'left' }, { key: 'status', label: ' ' }, { key: 'away', label: 'away', align: 'right' }]) + '</div>';
  if (!results) results = note('No games are scheduled yet.');

  // MATCHES
  var matches = !mat.length ? note('No games are scheduled yet.') : tabset(groupBy(mat, 'week').map(function (w) {
    return { label: 'Week ' + w[0], html: tabset(groupBy(w[1], 'game').map(function (g) {
      return { label: 'Game ' + g[0], html: matchCard(g[1], g[0], poi, sho, pen) };
    })) };
  }));

  // RUNNERS
  var seaBy = byName(vSea);
  var tot = ros.map(function (r) {
    var s = seaBy[r.player] || {}, o = { name: r.player, color: teamLink(sid, r.team, chip(r.color, r.color)) };
    Object.keys(s).forEach(function (k) { if (k !== 'season_id' && k !== 'name') o[k] = nz(s[k]); });
    return o;
  });
  var statCols = ['G', 'A1', 'A2', 'EVG', 'EVA1', 'EVA2', 'PPG', 'PPA1', 'PPA2', 'SHG', 'SHA1', 'SHA2', 'ENG', 'ENA1', 'ENA2', 'PEN', 'PIM', 'A', 'P', 'EVA', 'EVP', 'PPA', 'PPP', 'SHA', 'SHP', 'ENA', 'ENP'];
  tot.forEach(function (o) { statCols.forEach(function (k) { o[k] = nz(o[k]); }); });
  var noBench = tot.filter(function (r) { return r.name !== 'BENCH'; });
  var tSummary = dataTable(arrange(noBench, [['P', 'desc'], ['G', 'desc'], ['A1', 'desc'], ['A2', 'desc'], ['PIM', 'asc'], ['name', 'asc']]),
                           ['color', 'name', 'P', 'G', 'A', 'A1', 'A2', 'PEN', 'PIM'], 3);
  var sitCols = ['color', 'name', 'PPP', 'PPG', 'PPA', 'PPA1', 'PPA2', 'SHP', 'SHG', 'SHA', 'SHA1', 'SHA2', 'ENP', 'ENG', 'ENA', 'ENA1', 'ENA2'];
  var tSit = dataTable(arrange(noBench, [['PPP', 'desc'], ['SHP', 'desc'], ['ENP', 'desc'], ['name', 'asc']]), sitCols, 3,
    "<tr><th colspan='2'>player</th><th colspan='5'>POWER PLAY</th><th colspan='5'>SHORT-HANDED</th><th colspan='5'>EMPTY NET</th></tr><tr>" +
    ['color', 'name'].concat(['P', 'G', 'A', 'A1', 'A2'], ['P', 'G', 'A', 'A1', 'A2'], ['P', 'G', 'A', 'A1', 'A2']).map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr>');
  function joinCounts(view, cols) {
    var by = byName(view);
    return ros.map(function (r) {
      var s = by[r.player] || {}, o = { name: r.player, color: teamLink(sid, r.team, chip(r.color, r.color)) };
      cols.forEach(function (k) { o[k] = nz(s[k]); });
      return o;
    });
  }
  // game-winning and championship-winning points side by side, for everyone on a roster
  var win = joinCounts(vGw, ['GWP', 'GWG', 'GWA', 'GWA1', 'GWA2']), cwBy = byName(vCw);
  win.forEach(function (o) { var s = cwBy[o.name] || {}; ['CWP', 'CWG', 'CWA', 'CWA1', 'CWA2'].forEach(function (k) { o[k] = nz(s[k]); }); });
  var tWin = dataTable(arrange(win, WIN_COLS.map(function (k) { return [k, 'desc']; }).concat([['name', 'asc']])), ['color', 'name'].concat(WIN_COLS), 3,
                       winningHead(['color', 'name']));
  var momBy = byName(vMom);
  var mom = ros.filter(function (r) { return r.player !== 'BENCH'; }).map(function (r) {
    var s = momBy[r.player] || {}, o = { name: r.player, color: teamLink(sid, r.team, chip(r.color, r.color)) };
    ['P1', 'OPEN', 'TYG', 'GAG', 'UNA', 'PTG', 'G2', 'HAT', 'P2'].forEach(function (k) { o[k] = nz(s[k]); });
    o['UNA%'] = rround(s['UNA%'], 1); o.G = nz(s.G);
    return o;
  });
  var tMom = dataTable(arrange(mom, [['P1', 'desc'], ['HAT', 'desc'], ['G2', 'desc'], ['PTG', 'desc'], ['name', 'asc']]),
                       ['color', 'name', 'P1', 'OPEN', 'TYG', 'GAG', 'UNA', 'UNA%', 'PTG', 'G2', 'HAT', 'P2'], 3);
  var teamGP = {}; res.forEach(function (r) { teamGP[r.name] = (teamGP[r.name] || 0) + 1; });
  var pgMin = Math.ceil(0.5 * Math.max.apply(null, [0].concat(Object.keys(teamGP).map(function (k) { return teamGP[k]; }))));
  var rateBy = byName(vRate);
  var pg = ros.filter(function (r) { return r.player !== 'BENCH'; }).map(function (r) {
    var s = rateBy[r.player] || {}, o = { name: r.player, color: teamLink(sid, r.team, chip(r.color, r.color)), GP: nz(s.GP) };
    ['G/GP', 'A/GP', 'P/GP', 'P1/GP', 'PIM/GP', 'PT%'].forEach(function (k) { o[k] = isNA(s[k]) ? null : s[k]; });
    ['G', 'A', 'P', 'PIM', 'P1', 'PTG'].forEach(function (k) { o[k] = nz(s[k]); }); o.GPR = o.GP;   // for the total row (a season's games all have records)
    o.qualified = o.GP >= pgMin;
    return o;
  });
  pg = arrange(pg, [['qualified', 'desc'], ['P/GP', 'desc'], ['G/GP', 'desc'], ['name', 'asc']]);
  pg.forEach(function (o) { ['G/GP', 'A/GP', 'P/GP', 'P1/GP', 'PIM/GP'].forEach(function (k) { o[k] = rround(o[k], 2); }); o['PT%'] = rround(o['PT%'], 1); });
  var tPg = dataTable(pg, ['color', 'name', 'GP', 'G/GP', 'A/GP', 'P/GP', 'P1/GP', 'PIM/GP', 'PT%'], 3);

  var runners = tabset([
    { label: 'TOTALS', html: tabset([
        { label: 'TOTALS', html: "<div class='stat-panel'>" + tSummary.html + '</div>' },
        { label: 'PER GAME', html: "<div class='stat-panel'>" + tPg.html + '</div>' + note(
          '<strong>Assumptions.</strong>',
          'Attendance is not recorded, so a player is assumed to have played every game of their assigned team.',
          'Games played (GP) also adds every other game in which the player appears in a goal, assist, shot, or penalty record, such as substitute games for another team.',
          'Free agents have no team, so only the games they appear in are counted; their games are likely undercounted, which overstates their rates.',
          'Goals and assists in games for any team count toward the rates.',
          'Players with fewer than', pgMin, 'games (half of the most games played by any team) are listed last.',
          'Points per game are goals plus assists; primary points are goals plus first assists.',
          'N/A means the value cannot be calculated: a rate for a player with no games played.') }
    ]) },
    { label: 'SPECIAL TEAMS', html: "<div class='stat-panel'>" + tSit.html + '</div>' },
    { label: 'CLUTCH', html: tabset([
        { label: 'GAME-WINNING', html: "<div class='stat-panel'>" + tWin.html +
          (hasFinal ? '' : note('This season has no championship game in the database, so there are no championship-winning goals or assists.')) +
          '<p>A championship-winning goal is the game-winning goal of the championship game; CWA1 and CWA2 are the first and second assists on it, and CWA = CWA1 + CWA2, CWP = CWG + CWA.</p></div>' },
        { label: 'BIG MOMENTS', html: "<div class='stat-panel'>" + tMom.html + '</div>' + note(
          '<strong>Assumptions.</strong>',
          'Goals are assumed to have been entered in the order they were scored, which decides opening, tying, and go-ahead goals.',
          'A goal with no assists listed is counted as unassisted.',
          'N/A means the value cannot be calculated: the share of unassisted goals for a player with no goals.') }
    ]) }
  ]);

  // GOALIES
  var goa = vGoa.map(function (r) {
    var ro = rosBy[r.goalie] || {};
    return { color: teamLink(sid, ro.team, chip(isNA(ro.color) ? null : ro.color, isNA(ro.color) ? null : ro.color)), team: teamLink(sid, ro.team, chip(isNA(ro.color) ? null : ro.color, isNA(ro.team) ? null : ro.team)),
             goalie: r.goalie, GP: r.GP, SH: r.SH, SV: r.SV, GA: r.GA, 'SV%': rround(r['SV%'], 2), GAA: rround(r.GAA, 2), 'SH/GP': rround(r['SH/GP'], 2), SHO: r.SHO, SGP: r.SGP };
  });
  var tGoa = dataTable(arrange(goa, [['GP', 'desc'], ['SV%', 'desc'], ['goalie', 'asc']]), ['color', 'team', 'goalie', 'GP', 'SH', 'SV', 'GA', 'SV%', 'GAA', 'SH/GP', 'SHO'], 4);
  var goalies = "<div class='stat-panel'>" + tGoa.html + '</div>' + note(
    '<strong>Assumptions.</strong>',
    'A goalie is counted as playing a game if a shot, goal, or penalty record names them as the goalie in it, so games where nobody recorded the goalie are missing.',
    'Shots, saves, and save percentage use only games where shots were recorded; goals against and goals against per game (GAA) use every game played, with goals scored on an empty net not counted.',
    'A shutout is a game played with no goal recorded against the goalie.',
    'N/A means the value cannot be calculated: shots, saves, and the rates built on them for a goalie with no recorded shots.');

  // PENALTIES
  var pp = vPen.map(function (r) { var ro = rosBy[r.offender] || {}; return { rawcolor: isNA(ro.color) ? null : ro.color, team: ro.team, offender: r.offender, call: r.call, PEN: r.PEN, PIM: r.PIM }; });
  pp = arrange(arrange(pp, [['rawcolor', 'asc'], ['offender', 'asc'], ['call', 'asc']]), [['PIM', 'desc']]);
  pp.forEach(function (o) { o.color = teamLink(sid, o.team, chip(o.rawcolor, o.rawcolor)); });
  var pcols = ['color', 'offender', 'call', 'PEN', 'PIM'];
  var tPen = dataTable(pp, pcols, 4, '<tr>' + pcols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr>');
  var tCall = dataTable(arrange(arrange(vCall, [['call', 'asc']]), [['PIM', 'desc']]), ['call', 'PEN', 'PIM'], 2, '<tr><th>call</th><th>PEN</th><th>PIM</th></tr>');
  var penalties = tabset([
    { label: 'BY PLAYER', html: "<div class='stat-panel'>" + tPen.html + '</div>' },
    { label: 'BY CALL', html: "<div class='stat-panel'>" + tCall.html + '</div>' }
  ]);

  // the tabs only a season has, then those of the Stats page in the same order
  html += tabset([
    { label: 'RESULTS', html: results },
    { label: 'MATCHES', html: matches },
    { label: 'ASSIST NETWORK', render: function (el) { assistNetwork(el, poi, rosBy); } },
    { label: 'RUNNERS', html: runners },
    { label: 'GOALIES', html: goalies },
    { label: 'TEAMS', html: tabset([{ label: 'STANDINGS', html: record }, { label: 'TEAM STATS', html: teamStats }]) },
    { label: 'PENALTIES', html: penalties }
  ]);
  html += updatedHtml();
  app.innerHTML = html;
  initTables(app);
  colourCells(app);
}

// A match card in the layout of the R site (season.Rmd, style_recap()): one 9-column table. Columns 1-4 hold the
// match header, the scoring and the penalties by period; columns 5-9 the points of each player and the shots of
// each goalie. Merged cells, borders, bold, italics and colours follow style_recap() rule by rule.
var R_COLORS = { gray: '#BEBEBE', grey: '#BEBEBE', green: '#00FF00', maroon: '#B03060', purple: '#A020F0' };   // R (X11) colours that differ from CSS
function rColor(x) {
  if (isNA(x)) return null;
  var m = /^#([A-F0-9]{6})([A-F0-9]{2})?$/.exec(x);
  if (m) return '#' + m[1];
  if (R_COLORS.hasOwnProperty(x)) return R_COLORS[x];
  var g = /^gr[ae]y(\d{1,3})$/.exec(x);
  if (g && +g[1] <= 100) { var v = Math.round(+g[1] * 2.55).toString(16).padStart(2, '0'); return '#' + v + v + v; }
  return /^[a-z]+$/.test(x) && window.CSS && CSS.supports('color', x) ? x : null;
}
// The colour band of a match card's header cells (app.css): the title, the section heads (game, score, stats,
// scoring, penalty), the sub-heads (period, point, shot) and the column labels.
function headerClass(C, r, c) {
  var v = C[r][c];
  if (r === 0) return ' hx-title';
  if ((r === 1 && (c === 0 || c === 3 || c === 4)) || (c === 0 && /^(SCORING|PENALTY)$/.test(v))) return ' hx-sec';
  if ((c === 0 && /^PERIOD /.test(v)) || (c === 4 && r > 1 && /^(POINT|SHOT)$/.test(v))) return ' hx-sub';
  if ((c <= 2 && C[r][0] === 'time' && C[r][1] === 'color') || (c >= 4 && C[r][4] === 'color' && C[r][5] === 'player')) return ' hx-cols';
  return '';
}
// The game's recap from the league email (match.recap), shown above its card. A name written [Kirby](player:ID) becomes a link to
// that player's profile; an id that is no longer in the database leaves the name as plain text.
function recapHtml(mid) {
  var text = q('SELECT recap FROM match WHERE id == ?', [mid])[0].recap;
  if (isNA(text)) return '';
  var html = esc(text).replace(/\[([^\[\]]+)\]\(player:(\d+)\)/g, function (all, shown, id) {
    var p = q('SELECT name FROM player WHERE id == ?', [+id])[0];
    return p ? "<a class='player-link' href='#profile/" + encodeURIComponent(p.name).replace(/'/g, '%27') + "' title='" + esc(p.name) + "'>" + shown + '</a>' : shown;
  });
  return "<div class='game-recap'><h3>Recap</h3>" + html.split(/\n\s*\n/).map(function (p) { return '<p>' + p + '</p>'; }).join('') + '</div>';
}
// The referees and scorekeepers of a game, as far as they are known, in one line above its card
function officialsHtml(mid) {
  var F = ['referee1', 'referee2', 'scorekeeper1', 'scorekeeper2', 'scorekeeper3'];
  var r = q('SELECT ' + F.map(function (f) { return '(SELECT name FROM player WHERE id = m.' + f + ') AS ' + f; }).join(', ') + ' FROM match AS m WHERE m.id = ?', [mid])[0];
  var part = function (one, L) {
    L = L.map(function (f) { return r[f]; }).filter(function (n) { return !isNA(n); });
    return L.length ? '<span><strong>' + one + (L.length > 1 ? 's' : '') + ':</strong> ' + L.map(playerLink).join(', ') + '</span>' : '';
  };
  var html = part('Referee', F.slice(0, 2)) + part('Scorekeeper', F.slice(2));
  return html ? "<p class='game-officials'>" + html + '</p>' : '';
}
function matchCard(m, gameNo, allPoi, allSho, allPen) {
  if (!m[0].played) {   // only scheduled: who plays where and when, and no empty score sheet
    var side = function (r) { return teamLink(r.season_id, r.name, chip(r.color, esc(r.name))); };
    return "<div class='stat-panel match-todo'><p class='match-todo-when'>" + esc(matchTitle(m[0].rink, m[0].date, m[0].time)) + "</p><p class='match-todo-teams'>" + side(m[0]) + "<span class='muted'>against</span>" + side(m[1]) + '</p><p>' +
      unplayedBadge(m[0].date) + "</p><p class='muted'>" + esc(m[0].name) + ' is the home team.</p></div>';
  }
  var mid = m[0].match_id, colors = m.map(function (r) { return r.color; });
  var poi = allPoi.filter(function (r) { return r.match_id === mid; });
  var sho = allSho.filter(function (r) { return r.match_id === mid; });
  var pen = allPen.filter(function (r) { return r.match_id === mid; });
  var str = function (x) { return isNA(x) ? 'NA' : String(x); };
  // the scoring: running counts of each player's goals and assists in the match, and the running score
  var cG = {}, cA1 = {}, cA2 = {}, s1 = 0, s2 = 0;
  var run = poi.map(function (r) {
    cG[r.shooter] = (cG[r.shooter] || 0) + 1;
    var a1 = isNA(r.assist1) ? null : (cA1[r.assist1] = (cA1[r.assist1] || 0) + 1);
    var a2 = isNA(r.assist2) ? null : (cA2[r.assist2] = (cA2[r.assist2] || 0) + 1);
    if (r.is_home === 1) s1++; else if (r.is_home === 2) s2++;
    var type = [r.PP === 1 ? 'PP' : null, r.SH === 1 ? 'SH' : null, r.EN === 1 ? 'EN' : null].filter(Boolean).join(', ');
    var msg = str(r.shooter) + ' (' + cG[r.shooter] + ')' + (type ? ' [' + type + ']' : '') +
              (isNA(r.assist1) ? '' : ' ASST: ' + r.assist1 + ' (' + a1 + ')') + (isNA(r.assist2) ? '' : ', ' + r.assist2 + ' (' + a2 + ')');
    return { period: r.period, time: fmtTime(r.time), color: r.color, message: msg, score: s1 + '-' + s2 };
  });
  // points per player: shooters, then first and second assists, in the order the R site lists them
  var pts = new Map(), order = [];
  function add(color, player, k) {
    if (isNA(player)) return;
    var key = color + '\u0001' + player;
    if (!pts.has(key)) { pts.set(key, { color: color, player: player, G: 0, A1: 0, A2: 0 }); order.push(key); }
    pts.get(key)[k]++;
  }
  [['shooter', 'G'], ['assist1', 'A1'], ['assist2', 'A2']].forEach(function (p) {
    arrange(poi, [['color', 'asc'], [p[0], 'asc']]).forEach(function (r) { add(r.color, r[p[0]], p[1]); });
  });
  var pRows = order.map(function (k) { var o = pts.get(k); o.A = o.A1 + o.A2; o.P = o.G + o.A; o.ci = colors.indexOf(o.color); return o; })
                   .filter(function (o) { return o.P > 0; });
  pRows = arrange(pRows, [['ci', 'asc'], ['P', 'desc'], ['G', 'desc'], ['A', 'desc']]);
  // shots per goalie, and the goals charged to that goalie (not empty net goals, nor another goalie's), as in v_goalie_game;
  // shots that were not recorded stay N/A
  var sh = new Map();
  arrange(sho, [['color', 'asc'], ['goalie', 'asc']]).forEach(function (r) {
    var k = r.color + '\u0001' + r.goalie;
    if (!sh.has(k)) sh.set(k, { color: r.color, goalie: r.goalie, SH: null });
    if (!isNA(r.SH)) sh.get(k).SH = (sh.get(k).SH || 0) + r.SH;
  });
  var na = function (x) { return isNA(x) ? 'N/A' : String(x); };
  var sRows = Array.from(sh.values()).map(function (o) {
    var G = poi.filter(function (r) { return r.color === o.color && r.goalie === o.goalie && r.EN !== 1; }).length, SH = isNA(o.SH) ? null : Math.max(o.SH, G), SV = isNA(SH) ? null : SH - G;
    return [o.color, o.goalie, na(SH), na(SV), na((!isNA(SH) && SH > 0) ? rround(SV / SH * 100, 2) : null)];
  });

  // the two halves, row by row (null = empty)
  var left = [[matchTitle(m[0].rink, m[0].date, m[0].time)], ['GAME ' + gameNo, m[0].color, m[0].name, 'SCORE'], ['', m[1].color, m[1].name, ''], ['SCORING']];
  groupBy(run, 'period').forEach(function (g) {
    left.push(['PERIOD ' + str(g[0])], ['time', 'color', 'play']);
    g[1].forEach(function (r) { left.push([r.time, r.color, r.message, r.score]); });
  });
  if (pen.length) {
    left.push(['PENALTY']);
    groupBy(pen, 'period').forEach(function (g) {
      left.push(['PERIOD ' + str(g[0])], ['time', 'color', 'foul']);
      g[1].forEach(function (r) { left.push([fmtTime(r.time), r.color, str(r.offender) + ' (' + str(r.call) + ' - ' + str(r.duration) + ' min)']); });
    });
  }
  var right = [['STATS'], ['POINT'], ['color', 'player', 'G', 'A', 'P']]
    .concat(pRows.map(function (o) { return [o.color, o.player, String(o.G), String(o.A), String(o.P)]; }))
    .concat([['SHOT'], ['color', 'player', 'SH', 'SV', 'SV%']], sRows);
  while (left.length < right.length + 1) left.push([]);
  var N = left.length, C = [];
  for (var i = 0; i < N; i++) {
    var row = [];
    for (var j = 0; j < 4; j++) row.push(isNA(left[i][j]) ? null : left[i][j]);
    for (j = 0; j < 5; j++) row.push(i >= 1 && i <= right.length && !isNA(right[i - 1][j]) ? right[i - 1][j] : null);
    C.push(row);
  }

  // merged cells: span[r][c] = [rowspan, colspan] for the top-left cell, 'x' for covered cells (0-based)
  var span = C.map(function () { return new Array(9).fill(null); });
  function merge(r0, r1, c0, c1) {
    if (r0 === r1 && c0 === c1) return;
    for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) span[r][c] = 'x';
    span[r0][c0] = [r1 - r0 + 1, c1 - c0 + 1];
  }
  merge(0, 0, 0, 8);
  C.forEach(function (row, r) {
    if (/^(SCORING|PENALTY)$/.test(row[0]) || /^PERIOD [0-9]+$/.test(row[0])) merge(r, r, 0, 2);
    if (/^(STATS|POINT|SHOT)$/.test(row[4])) merge(r, r, 4, 8);
    if (/^GAME [0-9]+$/.test(row[0])) merge(r, r + 1, 0, 0);
    if (row[3] === 'SCORE') merge(r, r + 1, 3, 3);
  });
  // runs of empty cells in the score column; the R code merges them only when the runs differ in length
  var runs = [];
  C.forEach(function (row, r) {
    if (r < 2 || row[3] !== null) return;
    if (runs.length && runs[runs.length - 1][1] === r - 1) runs[runs.length - 1][1] = r; else runs.push([r, r]);
  });
  var lens = runs.map(function (x) { return x[1] - x[0]; });
  if (lens.some(function (l) { return l !== lens[0]; })) runs.forEach(function (x) { merge(x[0], x[1], 3, 3); });
  var pad = C.map(function (row, r) { return row[0] === null ? r : -1; }).filter(function (r) { return r >= 0; });
  if (pad.length) merge(pad[0], pad[pad.length - 1], 0, 2);
  var rest = C.map(function (row, r) { return r > 0 && row[4] === null ? r : -1; }).filter(function (r) { return r >= 0; });
  if (rest.length) merge(rest[0], rest[rest.length - 1], 4, 8);

  // border lines: H[r][c] is the line above row r, V[r][c] the line left of column c (1 = thin, 2 = thick)
  var H = [], V = [];
  for (i = 0; i <= N; i++) H.push(new Array(9).fill(1));
  for (i = 0; i < N; i++) V.push(new Array(10).fill(1));
  for (j = 0; j < 9; j++) { H[0][j] = H[1][j] = 2; H[N][j] = 2; }
  for (j = 0; j <= 9; j++) V[0][j] = 2;
  for (i = 0; i < N; i++) { V[i][0] = 2; V[i][3] = 2; V[i][4] = 2; V[i][9] = 2; }
  V[1][1] = 2; H[2][3] = 2; H[2][4] = 2; H[3][3] = 2; H[3][0] = 2; H[4][0] = 2;
  C.forEach(function (row, r) { if (row[0] === 'PENALTY') { H[r][0] = 2; H[r + 1][0] = 2; } });

  var h = recapHtml(mid) + officialsHtml(mid) + "<table class='huxtable match-recap' style='width: 100%; margin-left: auto; margin-right: auto;'><tbody>";
  for (var r = 0; r < N; r++) {
    h += '<tr>';
    for (var c = 0; c < 9; c++) {
      var sp = span[r][c];
      if (sp === 'x') continue;
      var rs = sp ? sp[0] : 1, cs = sp ? sp[1] : 1, v = C[r][c];
      var st = 'vertical-align: middle;' + ([3, 6, 7, 8].indexOf(c) >= 0 ? ' text-align: center;' : '') +
        ' border-style: solid; border-width: ' + H[r][c] + 'pt ' + V[r][c + cs] + 'pt ' + H[r + rs][c] + 'pt ' + V[r][c] + 'pt;';
      if ((c === 0 && (r <= 1 || /^(SCORING|PENALTY)$/.test(v))) || (r === 1 && (c === 3 || c === 4))) st += ' font-weight: bold;';
      if (c === 2 && (r === 1 || r === 2)) st += ' font-style: italic;';
      var bg = (c === 1 || c === 4) ? rColor(v) : null;
      if (bg) st += ' background-color: ' + bg + ';';
      h += '<td class="huxtable-cell' + headerClass(C, r, c) + '"' + (cs > 1 ? ' colspan="' + cs + '"' : '') + (rs > 1 ? ' rowspan="' + rs + '"' : '') + ' style="' + st + '">' + (v === null ? '' : c === 2 && (r === 1 || r === 2) ? teamLink(m[r - 1].season_id, v, esc(v)) : c === 5 && !/ hx-/.test(headerClass(C, r, c)) ? playerLink(v) : esc(v)) + '</td>';
    }
    h += '</tr>';
  }
  return h + '</tbody></table>';
}

// The assist network: an arrow from the passer to the scorer for every goal (dashed for second assists);
// an unassisted goal is a loop on the scorer. Edges carry the goal's number in the season.
function networkData(poi, rosBy) {
  var edges = [];
  poi.forEach(function (r, i) {
    var label = String(i + 1);
    edges.push({ label: label, color: r.color, to: r.shooter, from: isNA(r.assist1) ? r.shooter : r.assist1, dashes: false, width: 4 });
  });
  poi.forEach(function (r, i) {
    if (!isNA(r.assist2)) edges.push({ label: String(i + 1), color: r.color, to: r.assist1, from: r.assist2, dashes: true, width: 4 });
  });
  edges = edges.map(function (e, i) { e.k = i; return e; }).sort(function (a, b) { return a.label < b.label ? -1 : a.label > b.label ? 1 : a.k - b.k; });
  var names = [];
  edges.forEach(function (e) { if (names.indexOf(e.from) < 0) names.push(e.from); });
  edges.forEach(function (e) { if (names.indexOf(e.to) < 0) names.push(e.to); });
  var nodes = names.map(function (n) { var r = rosBy[n] || {}; return { id: n, label: n, color: { background: r.color || undefined, border: 'black' }, borderWidth: 8 }; });
  return { nodes: nodes, edges: edges };
}
// Drawn like the season card's network (cards.js): the same colours, dot sizes, and starting places on navy. Here every goal
// keeps its own numbered arrow, names are written out, and the picture can be dragged and zoomed.
function assistNetwork(el, poi, rosBy) {
  var d = networkData(poi, rosBy);
  if (!d.edges.length) { el.innerHTML = note('No goals recorded for this season.'); return; }
  var D = seasonData(), s = D.by[BB.current], ids = {}, font = "Inter, 'Helvetica Neue', Arial, sans-serif";
  Array.from(s.people).forEach(function (p) { ids[D.player[p]] = p; });
  var subs = d.nodes.some(function (n) { return !s.roster.has(ids[n.id]); });
  el.innerHTML = "<div class='pf-net an-net'><div id='assist-net' class='visNetwork'></div>" + networkLegend(s, subs) + '</div>';
  var box = el.querySelector('#assist-net'), tall = box.clientWidth < 600, W = tall ? 560 : 1120, H = tall ? 1200 : 740;
  var at = networkPlaces(d.nodes, d.edges, s, ids, W, H);
  var nodes = d.nodes.map(function (n, i) {
    var p = ids[n.id], v = s.P.get(p) || [0, 0], t = s.teams[s.roster.get(p)], fill = t ? t.color : S_NAVY, rim = t && teamLum(t.color) > 0.12 ? S_NAVY : '#A9B6D3';
    return { id: n.id, label: n.label, x: at[i].x, y: at[i].y, size: at[i].r, borderWidth: 1.6, borderWidthSelected: 2.5, shapeProperties: { borderDashes: t ? false : [3, 3] },
      color: { background: fill, border: rim, highlight: { background: fill, border: '#FFFFFF' }, hover: { background: fill, border: '#FFFFFF' } },
      title: n.id + ', ' + (t ? t.name : 'Substitute') + ': ' + v[0] + ' G, ' + v[1] + ' A' };
  });
  // Arrows from one player to the same other player fan out, each bowed further than the last; those going back bow the other way.
  // Loops sit in the widest gap between the player's other arrows, each larger than the last.
  var place = {}, sofar = {}, loops = {};
  nodes.forEach(function (n) { place[n.id] = n; });
  d.edges.forEach(function (e) { if (e.from === e.to) loops[e.from] = (loops[e.from] || 0) + 1; });
  var free = {};
  Object.keys(loops).forEach(function (n) {
    var a = place[n], turn = [Math.PI / 2];   // the name is under the dot
    d.edges.forEach(function (e) { var o = e.from === n ? e.to : e.to === n ? e.from : n; if (o !== n) turn.push(Math.atan2(place[o].y - a.y, place[o].x - a.x)); });
    turn.sort(function (x, y) { return x - y; });
    var best = [0, 0]; turn.forEach(function (t, i) { var gap = (i + 1 < turn.length ? turn[i + 1] : turn[0] + 2 * Math.PI) - t; if (gap > best[0]) best = [gap, t]; });
    free[n] = best;
  });
  var edges = d.edges.map(function (e) {
    var k = e.from + '\u0000' + e.to, i = sofar[k] = (k in sofar ? sofar[k] + 1 : 0), a = place[e.from], b = place[e.to], col = sOnNavy(teamColor(e.color)), self = e.from === e.to;
    var o = { from: e.from, to: e.to, label: e.label, width: e.dashes ? 2.4 : 1.8, dashes: e.dashes ? [0.01, 5.5] : false, color: { color: col, highlight: col, hover: col, opacity: 0.85 },
      title: 'Goal ' + e.label + ': ' + (self ? e.from + ', unassisted' : e.from + ' to ' + e.to + (e.dashes ? ', second assist' : '')) };
    if (self) o.selfReference = { size: 12 + 10 * i, angle: -(free[e.from][1] + free[e.from][0] / 2), renderBehindTheNode: false };
    else {
      var dist = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)) || 1;
      o.smooth = { enabled: true, type: 'curvedCW', roundness: Math.min(0.95, (9 + 15 * i) / (0.39 * dist)) };
    }
    return o;
  });
  BB.network = new vis.Network(box, { nodes: new vis.DataSet(nodes), edges: new vis.DataSet(edges) }, {
    width: '100%', height: '100%', physics: false, manipulation: { enabled: false }, interaction: { hover: true, tooltipDelay: 120 },
    nodes: { shape: 'dot', font: { face: font, size: 14, color: '#E6ECFA', strokeWidth: 4, strokeColor: S_NAVY, vadjust: -3 } },
    edges: { arrows: { to: { enabled: true, scaleFactor: 0.55 } }, hoverWidth: 1, selectionWidth: 1.5, font: { face: font, size: 11, color: '#FFFFFF', strokeWidth: 4, strokeColor: S_NAVY } }
  });
  BB.network.on('beforeDrawing', function (c) { c.lineCap = 'round'; });   // round dots for second assists
  BB.network.once('afterDrawing', function () {   // fill the panel; vis's own fit() leaves wide margins
    var edge = function (k, sg, f) { return sg * Math.max.apply(null, at.map(function (p) { return sg * p[k] + f(p); })); }, wide = function (p) { return p.w + 6; };
    var x0 = edge('x', -1, wide), x1 = edge('x', 1, wide), y0 = edge('y', -1, function (p) { return p.r + 26; }), y1 = edge('y', 1, function (p) { return p.r + 28; });
    this.moveTo({ position: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, scale: Math.min(1.25, box.clientWidth / (x1 - x0), box.clientHeight / (y1 - y0)) });
  });
}
// The legend under the picture: what the arrows, numbers, and dots mean, then the teams
function networkLegend(s, subs) {
  var line = '#DCE3F2', item = function (w, svg, text) { return "<li><svg width='" + w + "' height='20' viewBox='0 0 " + w + " 20' aria-hidden='true'>" + svg + '</svg>' + text + '</li>'; };
  var head = "<path d='M46 10l-9-4v8z' fill='" + line + "'></path>", dot = function (x, r) { return "<circle cx='" + x + "' cy='10' r='" + r + "' fill='" + line + "'></circle>"; };
  return "<div class='an-legend' role='group' aria-label='Legend'><h3>Legend</h3><ul>" +
    item(48, "<path d='M2 10H38' stroke='" + line + "' stroke-width='1.8'></path>" + head, 'First assist to scorer') +
    item(48, "<path d='M3 10H37' stroke='" + line + "' stroke-width='2.4' stroke-linecap='round' stroke-dasharray='0 5.5'></path>" + head, 'Second assist to first assist') +
    item(22, "<path d='M6 16A7 7 0 1 1 16 15.5' fill='none' stroke='" + line + "' stroke-width='1.8'></path><path d='M11.5 18.5l1.6-8 6 4.6z' fill='" + line + "'></path>", 'Unassisted goal') +
    item(48, "<path d='M2 10H14M34 10H38' stroke='" + line + "' stroke-width='1.8'></path>" + head + "<text x='24' y='14' text-anchor='middle' font-size='12' font-weight='600' fill='#fff'>12</text>", "Goal number, here the season's 12th") +
    item(44, dot(5, 4) + dot(18, 6) + dot(35, 8.5), 'Bigger dot, more points') +
    (subs ? item(18, "<circle cx='9' cy='10' r='7' fill='none' stroke='#A9B6D3' stroke-width='1.6' stroke-dasharray='3 3'></circle>", 'Substitute') : '') +
    "</ul><p>Dots are in the color of the player's team, arrows in the color of the team that scored.</p><div class='pf-net-teams'>" +
    s.table.map(function (t) { return "<a href='#profile/teams/" + t.id + "'>" + chip(t.color, esc(t.name)) + '</a>'; }).join('') + '</div></div>';
}
// Where the dots start: their places on the season card, spread over W by H, then moved apart until no name covers another
// player's dot or name and players with many arrows between them have room for the numbers. No random numbers, so a season always starts the same.
function networkPlaces(list, edges, s, ids, W, H) {
  var h = Math.round(S_W * H / W), G = seasonLayout(s, h), c = document.createElement('canvas').getContext('2d'); c.font = '14px Inter, Arial, sans-serif';
  var P = list.map(function (n, i) {
    var k = G.at.get(ids[n.id]), v = s.P.get(ids[n.id]) || [0, 0], r = 8 + 2 * Math.sqrt(v[0] + v[1]), xy = k === undefined ? [S_W / 2 + i % 7, h / 2 + i % 5] : G.pos[k];
    return { x: xy[0] * W / S_W, y: xy[1] * H / h, r: r, w: Math.max(2 * r, c.measureText(n.label).width) / 2 + 7 };
  });
  ['x', 'y'].forEach(function (k) {   // players without an arrow are not drawn, so spread the others over the whole picture
    var v = P.map(function (p) { return p[k]; }), lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), m = k === 'x' ? 60 : 30, size = k === 'x' ? W : H;
    if (hi - lo > size / 4) P.forEach(function (p) { p[k] = m + (p[k] - lo) / (hi - lo) * (size - 2 * m); });
  });
  var index = {}, count = {}; list.forEach(function (n, i) { index[n.id] = i; });
  edges.forEach(function (e) { var a = index[e.from], b = index[e.to], k = Math.min(a, b) + ',' + Math.max(a, b); if (a !== b) count[k] = (count[k] || 0) + 1; });
  var pairs = Object.keys(count).map(function (k) { return k.split(',').map(Number).concat(Math.min(210, 95 + 14 * count[k])); });
  for (var step = 0; step < 500; step++) {
    var moved = false;
    if (step < 400) pairs.forEach(function (l) {
      var a = P[l[0]], b = P[l[1]], dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1, gap = (l[2] - d) / d * 0.12;
      if (gap > 0) { moved = true; a.x -= dx * gap; a.y -= dy * gap; b.x += dx * gap; b.y += dy * gap; }
    });
    for (var i = 0; i < P.length; i++) for (var j = i + 1; j < P.length; j++) {
      var a = P[i], b = P[j], dx = b.x - a.x, dy = b.y - a.y, ox = a.w + b.w - Math.abs(dx), oy = (dy >= 0 ? a.r + 22 + b.r : b.r + 22 + a.r) + 8 - Math.abs(dy);   // the name takes 22 under the dot
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      if (ox < oy) { ox = (dx >= 0 ? ox : -ox) * 0.3; a.x -= ox; b.x += ox; } else { oy = (dy >= 0 ? oy : -oy) * 0.3; a.y -= oy; b.y += oy; }
    }
    P.forEach(function (p) { p.x = Math.min(Math.max(p.x, p.w), W - p.w); p.y = Math.min(Math.max(p.y, p.r + 4), H - p.r - 24); });
    if (!moved) break;
  }
  return P;
}

// readable text on every team-coloured cell (footer.html of the R site)
function colourCells(root) {
  function lum(c) {
    var m = c.match(/[\d.]+/g); if (!m) return 1;
    var a = m.slice(0, 3).map(function (v) { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  root.querySelectorAll('td[style*="background"],th[style*="background"]').forEach(function (el) {
    var bg = getComputedStyle(el).backgroundColor;
    if (bg && bg !== 'rgba(0, 0, 0, 0)') el.style.color = lum(bg) > 0.4 ? '#14213D' : '#FFFFFF';
  });
}

// For checking against the R-built site: every table of the current season as data.
BB.exportTables = function () {
  var app = document.getElementById('app');
  var strip = function (s) { return s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '\u00a0').replace(/[ \t\n\r]+/g, ' ').trim(); };
  var kables = Array.prototype.map.call(app.querySelectorAll('table.kable'), function (t) {
    return Array.prototype.map.call(t.querySelectorAll('tr'), function (tr) {
      return Array.prototype.map.call(tr.children, function (c) { return strip(c.innerHTML); });
    });
  });
  var cards = Array.prototype.map.call(app.querySelectorAll('table.match-recap'), function (t) {
    return Array.prototype.map.call(t.querySelectorAll('tr'), function (tr) {
      return Array.prototype.map.call(tr.children, function (td) {
        var st = td.getAttribute('style'), b = /border-width: ([^;]+);/.exec(st)[1].replace(/pt|px/g, '').split(' ');
        if (b.length === 1) b = [b[0], b[0], b[0], b[0]]; else if (b.length === 2) b = [b[0], b[1], b[0], b[1]]; else if (b.length === 3) b = [b[0], b[1], b[2], b[1]];
        var bw = b.join(' ');
        var fl = [['B', /font-weight: bold/], ['I', /font-style: italic/], ['C', /text-align: center/], ['bg', /background-color/]]
          .filter(function (f) { return f[1].test(st); }).map(function (f) { return f[0]; }).join('');
        var bgc = /background-color: ([^;]+);/.exec(st);
        return '[' + td.colSpan + 'x' + td.rowSpan + ' ' + bw + ' ' + fl + ']' + td.textContent.trim() + (bgc ? '{' + getComputedStyle(td).backgroundColor + '}' : '');
      }).join(' | ');
    });
  });
  return { datatables: TABLES.map(function (t) { return t.data; }), kables: kables, cards: cards };
};
BB.exportNetwork = function () {
  return networkData(q('SELECT * FROM v_point WHERE season_id == ? ORDER BY rowid', [BB.current]), BB.rosBy);
};

document.addEventListener('DOMContentLoaded', start);
