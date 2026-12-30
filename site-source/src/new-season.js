// ---------------------------------------------------------------- the Manage pages: New season (#manage/season, #manage/season/<season id>)
// Sets up a season: its teams (name, color, roster, captains) and its schedule. The page changes nothing by itself: it writes
// the SQL that adds the season to stats.sdb, which the repository's maintainer runs. A season that is already in the database and
// not over yet can be opened too; its SQL holds only what changed. The draft is kept in the browser (localStorage).
//   NS.d     the draft: {year, season, session, commissioner, teams, games, base}; the commissioner is a name, and need not be on a roster
//   teams    {k, id, name, color, locked, players: [{name, isNew, captain, locked}], ask: [names to decide on]}
//   games    {k, id, week, game, date, time, rink, home, away, played}; home and away are a team's k
// id is the row in the database (null for something new); locked is something with games recorded, which can't be taken out.
var NS = null;
var NS_COLORS = ['black', 'white', 'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'gray', 'gold', 'navy', 'brown'];   // the names in T_COLORS (cards.js)
var NS_ORDER = [24, 21, 22, 23];   // the seasons of a year in playing order
var NS_SMALL = ['a', 'an', 'the', 'and', 'or', 'but', 'nor', 'for', 'of', 'in', 'on', 'at', 'to', 'by', 'as', "n'"];

function nsClean(x) { return String(x).replace(/[\s\u00a0\u0000-\u001f]+/g, ' ').trim(); }
function nsKey() { return 'bb-season-draft:' + (NS.sid || 'new'); }
function nsStore(v) {   // saves the draft, or with null forgets it; false when the browser keeps nothing
  try { if (v === null) localStorage.removeItem(nsKey()); else localStorage.setItem(nsKey(), JSON.stringify(v)); return true; } catch (e) { return false; }
}
function nsStored() { try { return JSON.parse(localStorage.getItem(nsKey())); } catch (e) { return null; } }
function nsPlural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
function nsList(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1]; }
function nsNext() { return NS.d.next = (NS.d.next || 1) + 1; }
function nsTeam(k) { return NS.d.teams.filter(function (t) { return t.k === k; })[0]; }
function nsTeamName(t) { return t.name || 'Team ' + (NS.d.teams.indexOf(t) + 1); }
function nsNewTeam() { return { k: nsNext(), id: null, name: '', color: '', locked: false, players: [], ask: [] }; }
function nsAddDays(iso, n) { var p = iso.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); }
function nsTitle(name) {   // the site's title case (history/2026-12-26-title-case/apply.py), but capitals inside a word are left alone
  var w = name.split(' ');
  return w.map(function (x, i) {
    if (i && i < w.length - 1 && NS_SMALL.indexOf(x.toLowerCase()) >= 0) return x.toLowerCase();
    return x.split('-').map(function (p) { return p.replace(/[A-Za-z\u00c0-\u024f]/, function (c) { return c.toUpperCase(); }); }).join('-');
  }).join(' ');
}
function nsDistance(a, b) {   // the number of letters to change, add or drop to get from a to b
  var row = [], i, j; for (j = 0; j <= b.length; j++) row[j] = j;
  for (i = 1; i <= a.length; i++) {
    var last = row[0]; row[0] = i;
    for (j = 1; j <= b.length; j++) { var t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1)); last = t; }
  }
  return row[b.length];
}
function nsSimilar(name, players) {   // players in the database who may be the same person, the closest first
  var f = fold(name), w = f.split(' '), first = w[0], sur = w[w.length - 1];
  return players.map(function (p) {
    var v = p.f.split(' '), pf = v[0], ps = v[v.length - 1], d = nsDistance(f, p.f), near = d <= 2;
    if (w.length > 1 && v.length > 1) {
      if (ps === sur && (pf.slice(0, 3) === first.slice(0, 3) || pf.indexOf(first) === 0 || first.indexOf(pf) === 0)) near = true;   // Jon and Jonathan
      if (pf === first && nsDistance(sur, ps) <= 2 && Math.min(sur.length, ps.length) > 3) near = true;
    } else if (w.length === 1 && (pf === f || ps === f)) near = true;
    return near ? { name: p.name, d: d } : null;
  }).filter(Boolean).sort(function (a, b) { return a.d - b.d; }).slice(0, 3).map(function (x) { return x.name; });
}

// ---------------------------------------------------------------- opening the page: what the database has, then the draft
// The Manage pages: one row of tabs for recording a game (new-game.js), setting up a season, and editing one
function renderManage(arg) {
  var p = arg.split('/');
  if (p[0] === 'season') renderNewSeason(p[1]); else renderNewGame(p[1]);
}
function mgTabs(on) {   // on: 'game', 'season', or the id of the season being edited
  var tab = function (k, href, label) { return "<a href='#manage/" + href + "'" + (k === on ? " aria-current='page'" : '') + '>' + label + '</a>'; };
  return "<nav class='card-tabs mg-tabs' aria-label='Manage'>" + tab('game', 'game', 'Record a game') + tab('season', 'season', 'New season') +
    nsOpenSeasons().map(function (s) { return tab(s.id, 'season/' + s.id, 'Edit ' + esc(seasonLabel(s))); }).join('') + '</nav>';
}
function nsOpenSeasons() {   // the latest season with games, and any that hasn't started
  var seasons = seasonsPlayed(), started = seasons.filter(function (s) { return s.games; });
  return seasons.slice(Math.max(seasons.indexOf(started[started.length - 1]), 0));
}
function nsBook() {   // every player: {players: [{name, f, last}], folds: {folded name: name}}
  var last = {}, folds = {};
  q('SELECT p.name, t.name AS team, s.year, s.season, s.session FROM roster r JOIN team t ON t.id = r.team JOIN season s ON s.id = t.season JOIN player p ON p.id = r.player ' +
    'ORDER BY s.year, CASE s.season WHEN 24 THEN 20 ELSE s.season END, s.session').forEach(function (r) {
    last[r.name] = seasonName(r.season) + ' ' + r.year + (isFreeAgentTeam(r.team) ? '' : ', ' + nsClean(r.team));
  });
  var players = q('SELECT name FROM player ORDER BY name').filter(function (p) { return isPlayer(p.name); }).map(function (p) { return { name: p.name, f: fold(p.name), last: last[p.name] || '' }; });
  players.forEach(function (p) { folds[p.f] = p.name; });
  return { players: players, folds: folds };
}
function renderNewSeason(arg) {
  var open = nsOpenSeasons(), sea = open.filter(function (s) { return s.id === +arg; })[0] || null, book = nsBook();
  NS = { sid: sea ? sea.id : null, sea: sea, open: open, seasons: q('SELECT id, year, season, session FROM season'), rinks: q('SELECT name FROM rink ORDER BY id').map(function (r) { return r.name; }), msg: {}, players: book.players, folds: book.folds };
  NS.usual = nsUsual();
  NS.orig = sea ? nsLoad(sea) : null;
  var base = NS.orig ? JSON.stringify(NS.orig) : '', saved = nsStored();
  NS.d = saved && saved.teams && saved.games ? saved : NS.orig ? nsFresh(base) : nsBlank();
  NS.stale = !!(NS.orig && NS.d.base !== base);   // the season changed in the database after this draft was begun
  NS.d.teams.forEach(function (t) {   // a player added to the database, or renamed there, since the draft was saved
    t.players = t.players.filter(function (p) {
      var has = NS.folds[fold(p.name)];
      if (has) { p.name = has; p.isNew = false; } else if (!p.isNew) { t.ask.push(p.name); return false; }
      return true;
    });
  });
  NS.d.commissioner = NS.d.commissioner || '';   // a draft from before 0.32.0 has none
  document.title = (sea ? 'Edit ' + seasonLabel(sea) : 'New season') + ' - BB Dash';
  nsPage();
}
function nsFresh(base) { var d = JSON.parse(base); d.base = base; return d; }
function nsBlank() {
  var L = NS.seasons.slice().sort(function (a, b) { return a.year - b.year || NS_ORDER.indexOf(a.season) - NS_ORDER.indexOf(b.season) || a.session - b.session; }), l = L[L.length - 1];
  var i = NS_ORDER.indexOf(l.season), d = NS.d = { year: l.year + (i === 3 ? 1 : 0), season: NS_ORDER[(i + 1) % 4], session: 1, commissioner: '', teams: [], games: [], next: 0 };
  for (var n = 0; n < 4; n++) d.teams.push(nsNewTeam());
  return d;
}
function nsUsual() {   // the times and the rink of the latest season with a schedule
  var s = q('SELECT season FROM match WHERE time IS NOT NULL ORDER BY date DESC LIMIT 1')[0]; if (!s) return { times: [], rink: '' };
  var top = q('SELECT m.game, m.time, r.name AS rink, COUNT(*) AS n FROM match m LEFT JOIN rink r ON r.id = m.rink WHERE m.season = ? AND m.time IS NOT NULL GROUP BY 1, 2, 3 ORDER BY n DESC', [s.season]), by = {};
  top.forEach(function (t) { if (!by[t.game]) by[t.game] = t.time.slice(0, 5); });
  return { times: Object.keys(by).sort().map(function (g) { return by[g]; }), rink: top[0].rink || '' };
}
function nsLoad(sea) {   // a season as it is in the database
  var com = q('SELECT p.name FROM season s JOIN player p ON p.id = s.commissioner WHERE s.id = ?', [sea.id])[0];
  var d = NS.d = { year: sea.year, season: sea.season, session: sea.session, commissioner: com ? com.name : '', teams: [], games: [], next: 0 }, by = {}, P = [sea.id], rec = {};
  q('SELECT p.shooter AS a, p.assist1 AS b, p.assist2 AS c, p.goalie AS d FROM point p JOIN match m ON m.id = p.match WHERE m.season = ? UNION SELECT s.goalie, NULL, NULL, NULL FROM shot s JOIN match m ON m.id = s.match WHERE m.season = ? ' +
    'UNION SELECT x.offender, x.server, x.goalie, NULL FROM penalty x JOIN match m ON m.id = x.match WHERE m.season = ?', [sea.id, sea.id, sea.id]).forEach(function (r) { [r.a, r.b, r.c, r.d].forEach(function (p) { if (p) rec[p] = true; }); });
  NS.pool = {};   // players on the season's FREE AGENT list
  q('SELECT t.id, t.name, t.color, EXISTS (SELECT 1 FROM match m WHERE m.played = 1 AND t.id IN (m.home, m.away)) AS on_ice FROM team t WHERE t.season = ? ORDER BY t.id', P).forEach(function (t) {
    var ros = q('SELECT p.id, p.name, r.captain FROM roster r JOIN player p ON p.id = r.player WHERE r.team = ? ORDER BY p.name', [t.id]);
    if (isFreeAgentTeam(t.name)) { ros.forEach(function (p) { NS.pool[fold(p.name)] = true; }); return; }
    d.teams.push(by[t.id] = { k: nsNext(), id: t.id, name: t.name, color: t.color, locked: !!t.on_ice, ask: [], players: ros.map(function (p) { return { name: p.name, isNew: false, captain: !!p.captain, locked: !!rec[p.id] }; }) });
  });
  q('SELECT m.id, m.week, m.game, m.date, m.time, m.home, m.away, m.played, r.name AS rink FROM match m LEFT JOIN rink r ON r.id = m.rink WHERE m.season = ? ORDER BY m.week, m.game', P).forEach(function (m) {
    d.games.push({ k: nsNext(), id: m.id, week: m.week, game: m.game, date: (m.date || '').slice(0, 10), time: (m.time || '').slice(0, 5), rink: m.rink || '', home: by[m.home].k, away: by[m.away].k, played: !!m.played });
  });
  return d;
}

// ---------------------------------------------------------------- the page
function nsPage() {
  var d = NS.d, app = document.getElementById('app'), label = NS.sea ? esc(seasonLabel(NS.sea)) : '';
  app.innerHTML = "<div id='ns'><div class='page-head'><h1>" + (NS.sea ? 'Edit ' + label : 'New season') + '</h1><p>' +
    (NS.sea ? 'Change the teams, rosters, captains, and games still to play. Teams and players with games recorded stay in the season.'
      : 'Set up a season: the teams, their rosters and captains, and the schedule.') +
    ' Then download the SQL and send it to the maintainer, who adds it to the database. Nothing on this page changes the site.</p></div>' +
    mgTabs(NS.sid || 'season') +
    (NS.sea ? '' : "<section class='card ns-card' id='ns-season'><h2>Season</h2><div class='ns-fields'>" +
      "<label>Season<select data-f='season'>" + NS_ORDER.map(function (s) { return "<option value='" + s + "'" + (s === d.season ? ' selected' : '') + '>' + seasonName(s) + '</option>'; }).join('') + '</select></label>' +
      "<label>Year<input type='number' data-f='year' min='2010' max='2100' value='" + esc(d.year) + "'></label>" +
      "<label>Session<input type='number' data-f='session' min='1' max='9' value='" + esc(d.session) + "'></label></div><p class='ns-hint' id='ns-year-hint'></p></section>") +
    "<section class='card ns-card'><h2>Commissioner</h2><p class='ns-hint'>Optional. The commissioner can be anyone in the database, or a new player on a roster below. They don't need a team.</p>" +
      "<div class='ns-fields'><label class='ns-wide'>Name<input type='text' id='ns-com' data-f='commissioner' maxlength='80' autocomplete='off' spellcheck='false' value='" + esc(d.commissioner) + "'></label></div></section>" +
    "<section id='ns-teams'></section><section class='card ns-card' id='ns-games'></section><section class='card ns-card' id='ns-out' aria-live='polite'></section></div>";
  var root = document.getElementById('ns');
  root.addEventListener('click', nsClick); root.addEventListener('input', nsInput); root.addEventListener('change', nsChange);
  root.addEventListener('keydown', nsKeydown); root.addEventListener('paste', nsPaste);
  var com = document.getElementById('ns-com');
  attachSuggest(com, function () { return NS.players.map(function (p) { return { value: p.name, note: p.last }; }); }, function (v) { com.value = d.commissioner = v; nsCheck(); });
  nsYearHint(); nsDrawTeams(); nsDrawGames(); nsCheck(true);
}
function nsYearHint() {
  var el = document.getElementById('ns-year-hint'); if (!el) return;
  el.textContent = NS.d.season === 24 ? 'A winter is named for the year it ends in: one that starts in December ' + (NS.d.year - 1) + ' is Winter ' + NS.d.year + '.' : 'Use session 2 for a second session within the same season.';
}
// draws a section again and puts the keyboard back where it was
function nsKeepFocus(draw) {
  var id = document.activeElement && document.activeElement.id; draw();
  var el = id && document.getElementById(id); if (el && el !== document.activeElement) { el.focus(); if (el.select) el.select(); }
}
function nsSwatch(c) { return c ? teamColor(c) : 'transparent'; }
function nsDrawTeams() {
  var d = NS.d;
  document.getElementById('ns-teams').innerHTML = "<h2 class='ns-h'>Teams</h2><p class='ns-hint'>Type a name to find a returning player, or paste a whole roster with one player per line; (C) after a name makes them captain. " +
    "A team can have several captains. Leave substitutes out: they are added when they play.</p><div class='ns-teams'>" + d.teams.map(function (t, i) { return "<div class='card ns-team' id='ns-t" + t.k + "' data-t='" + t.k + "'>" + nsTeamHtml(t, i) + '</div>'; }).join('') +
    "</div><button type='button' class='card-btn ghost' data-do='team-add'>Add a team</button>";
  d.teams.forEach(nsWireTeam);
}
function nsDrawTeam(t) { var el = document.getElementById('ns-t' + t.k); if (el) { el.innerHTML = nsTeamHtml(t, NS.d.teams.indexOf(t)); nsWireTeam(t); } }
function nsTeamHtml(t, i) {
  var n = 'Team ' + (i + 1), colors = t.color && NS_COLORS.indexOf(t.color) < 0 ? NS_COLORS.concat(t.color) : NS_COLORS, id = "id='ns-t" + t.k + '-';
  return "<div class='ns-team-top'><i class='ns-dot' style='background:" + nsSwatch(t.color) + "'></i><b>" + n + '</b><span class="muted">' + nsPlural(t.players.length, 'player') + '</span>' +
    (t.locked ? "<span class='muted ns-end' title='This team has games recorded, so it stays in the season'>has played</span>" : "<button type='button' class='ns-x ns-end' data-do='team-del' aria-label='Remove " + n + "'>Remove</button>") + '</div>' +
    "<div class='ns-fields'><label class='ns-wide'>Name<input type='text' " + id + "name' data-f='name' maxlength='80' value='" + esc(t.name) + "'></label>" +
    "<label>Color<select " + id + "color' data-f='color'><option value=''>Pick</option>" + colors.map(function (c) { return "<option value='" + esc(c) + "'" + (c === t.color ? ' selected' : '') + '>' + esc(c.charAt(0).toUpperCase() + c.slice(1)) + '</option>'; }).join('') + '</select></label></div>' +
    "<p class='ns-hint' data-title></p><ul class='ns-roster'>" + t.players.slice().sort(function (a, b) { return b.captain - a.captain || a.name.localeCompare(b.name, 'en'); }).map(function (p) {
      var x = " data-p='" + esc(p.name) + "'";
      return "<li><span class='ns-name'>" + esc(p.name) + (p.isNew ? " <small class='ns-new'>new</small>" : '') + "</span><button type='button' class='ns-tag' data-do='captain'" + x + " aria-pressed='" + p.captain + "' aria-label='Captain: " + esc(p.name) + "'>Captain</button>" +
        (p.locked ? "<span class='ns-lock' title='Named in a game this season, so they stay on the roster'>played</span>" : "<button type='button' class='ns-x' data-do='player-del'" + x + " aria-label='Remove " + esc(p.name) + "'>&times;</button>") + '</li>';
    }).join('') + '</ul>' + t.ask.map(function (n) {
      var on = nsWhere(n), sim = on ? [] : nsSimilar(n, NS.players), x = " data-p='" + esc(n) + "'";
      return "<div class='ns-ask'><p><b>" + esc(n) + '</b> ' + (on ? 'is already on ' + esc(nsTeamName(on)) + '.' : 'is not in the database.' + (sim.length ? ' Did you mean:' : '')) + '</p><div>' +
        (on && !on.players.filter(function (p) { return fold(p.name) === fold(n); })[0].locked ? "<button type='button' class='ns-tag' data-do='ask-move'" + x + '>Move here</button>' : '') +
        sim.map(function (s) { return "<button type='button' class='ns-tag' data-do='ask-use'" + x + " data-use='" + esc(s) + "'>" + esc(s) + '</button>'; }).join('') +
        (on ? '' : "<button type='button' class='ns-tag strong' data-do='ask-new'" + x + '>Add as a new player</button>') + "<button type='button' class='ns-x' data-do='ask-del'" + x + '>Skip</button></div></div>';
    }).join('') + "<div class='ns-add'><input type='text' " + id + "add' data-add aria-label='Add a player to " + n + "' placeholder='Add a player' autocomplete='off' spellcheck='false'><button type='button' class='card-btn ghost' data-do='player-add'>Add</button></div>";
}
function nsWireTeam(t) {
  var input = document.getElementById('ns-t' + t.k + '-add');
  attachSuggest(input, function () { return NS.players.map(function (p) { return { value: p.name, note: p.last }; }); }, function (v) { nsAdd(t, [v]); });
  nsTitleHint(t);
}
function nsTitleHint(t) {
  var el = document.querySelector('#ns-t' + t.k + ' [data-title]'), name = nsClean(t.name), want = nsTitle(name);
  if (el) el.innerHTML = name && want !== name ? 'The site writes team names in title case. ' + "<button type='button' class='ns-tag' data-do='title'>Use &ldquo;" + esc(want) + '&rdquo;</button>' : '';
}
function nsCom() {   // the commissioner as written in the database, or as a new player on a roster; '' for nobody, null for a name that is neither
  var f = fold(nsClean(NS.d.commissioner)), t = f && nsWhere(f); if (!f) return '';
  return NS.folds[f] || (t ? t.players.filter(function (p) { return fold(p.name) === f; })[0].name : null);
}
function nsWhere(name) { var f = fold(name); return NS.d.teams.filter(function (t) { return t.players.some(function (p) { return fold(p.name) === f; }); })[0]; }
// Adds names to a team: known players at once; the others, and those on another team, are asked about
function nsAdd(t, names) {
  names.forEach(function (raw) {
    var cap = /\(c\)\s*$/i.test(raw), n = nsClean(raw.replace(/\(c\)\s*$/i, '').replace(/^\s*(\d+[.)]|[-*\u2022])\s+/, '')); if (!n) return;
    var known = NS.folds[fold(n)], on = nsWhere(n);
    if (on === t) { if (cap) t.players.forEach(function (p) { if (fold(p.name) === fold(n)) p.captain = true; }); }
    else if (on || !known) { if (!t.ask.some(function (a) { return fold(a) === fold(n); })) t.ask.push(n); }
    else t.players.push({ name: known, isNew: false, captain: cap, locked: false });
  });
  nsDrawTeam(t); document.getElementById('ns-t' + t.k + '-add').focus(); nsCheck();
}
function nsUnask(t, n) { t.ask = t.ask.filter(function (a) { return a !== n; }); }

// ---------------------------------------------------------------- the schedule
function nsSortGames() { NS.d.games.sort(function (a, b) { return (a.week || 999) - (b.week || 999) || (a.game || 999) - (b.game || 999) || a.k - b.k; }); }
function nsDrawGames() {
  nsSortGames();
  var d = NS.d, u = NS.fill = NS.fill || { date: '', weeks: 8, times: NS.usual.times.map(fmtClock).join(', '), rink: NS.usual.rink }, seen = {}, last = d.games[d.games.length - 1];
  if (!u.date && last && last.date) u.date = nsAddDays(last.date, 7);
  var rink = function (v) { return "<option value=''>Not set</option>" + NS.rinks.map(function (r) { return "<option value='" + esc(r) + "'" + (r === v ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join(''); };
  var team = function (k) { return "<option value=''>Pick</option>" + d.teams.map(function (t) { return "<option value='" + t.k + "'" + (t.k === k ? ' selected' : '') + '>' + esc(nsTeamName(t)) + '</option>'; }).join(''); };
  var open = d.games.filter(function (g) { return !g.played; }).length;
  document.getElementById('ns-games').innerHTML = "<h2>Schedule</h2><p class='ns-hint'>Optional, and it can be added later. Fill in regular weeks here, then change any game below.</p>" +
    "<div class='ns-fields ns-fill'><label>First game day<input type='date' data-u='date' value='" + esc(u.date) + "'></label><label>Weeks<input type='number' data-u='weeks' min='1' max='30' value='" + esc(u.weeks) + "'></label>" +
    "<label class='ns-wide'>Times, one for each game<input type='text' data-u='times' value='" + esc(u.times) + "' placeholder='9:30 PM, 10:15 PM'></label><label class='ns-wide'>Rink<select data-u='rink'>" + rink(u.rink) + '</select></label>' +
    "<button type='button' class='card-btn' data-do='fill'>" + (d.games.length ? 'Add these weeks' : 'Fill in schedule') + "</button></div><p class='ns-hint'>Pairings take turns, so teams meet each other about equally often.</p><p class='ns-bad' id='ns-fill-msg' aria-live='polite'></p>" +
    (d.games.length ? "<div class='ns-scroll'><table class='ns-table'><thead><tr>" + ['Week', 'Game', 'Date', 'Time', 'Rink', 'Home', 'Away', ''].map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + d.games.map(function (g) {
      var first = !seen[g.week], id = "id='ns-g" + g.k + '-'; seen[g.week] = true;
      if (g.played) return "<tr class='ns-done" + (first ? ' ns-first' : '') + "'><td>" + [g.week, g.game, g.date ? matchTitle(null, g.date, null) : '', g.time ? fmtClock(g.time) : '', esc(g.rink), esc(nsTeamName(nsTeam(g.home))), esc(nsTeamName(nsTeam(g.away))), 'played'].join('</td><td>') + '</td></tr>';
      var day = g.date ? "<small class='muted'>" + DAYS[new Date(g.date + 'T00:00:00Z').getUTCDay()] + '</small>' : '';
      return "<tr data-g='" + g.k + "'" + (first ? " class='ns-first'" : '') + "><td><input type='number' min='1' " + id + "week' data-f='week' aria-label='Week' value='" + esc(g.week || '') + "'></td><td><input type='number' min='1' " + id + "game' data-f='game' aria-label='Game' value='" + esc(g.game || '') + "'></td>" +
        "<td class='ns-date'><input type='date' " + id + "date' data-f='date' aria-label='Date' value='" + esc(g.date) + "'>" + day + "</td><td><input type='time' " + id + "time' data-f='time' aria-label='Time' value='" + esc(g.time) + "'></td><td><select " + id + "rink' data-f='rink' aria-label='Rink'>" + rink(g.rink) + '</select></td>' +
        '<td><select ' + id + "home' data-f='home' aria-label='Home team'>" + team(g.home) + '</select></td><td><select ' + id + "away' data-f='away' aria-label='Away team'>" + team(g.away) + "</select></td><td class='ns-acts'>" +
        (first && g.date ? "<button type='button' class='ns-tag' data-do='push' title='Move this week and every later one back by 7 days'>+7 days</button>" : '') + "<button type='button' class='ns-x' data-do='game-del' aria-label='Remove week " + esc(g.week) + ', game ' + esc(g.game) + "'>&times;</button></td></tr>";
    }).join('') + '</tbody></table></div>' : '') + "<div class='ns-btns'><button type='button' class='card-btn ghost' data-do='game-add'>Add a game</button>" + (open ? "<button type='button' class='ns-x' data-do='games-clear'>Remove all " + (open < d.games.length ? 'unplayed ' : '') + 'games</button>' : '') + '</div>' +
    (open ? "<p class='ns-hint'>For a week off, press +7 days on the first week after it: that week and all later ones move back a week.</p>" : '');
}
function nsClock(x) {   // "9:30 PM", "21:30" or "9pm" to "21:30"
  var m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?\.?$/i.exec(x.trim()); if (!m) return null;
  var h = +m[1], n = +(m[2] || 0), ap = (m[3] || '').toLowerCase();
  if (ap) { if (h < 1 || h > 12) return null; h = h % 12 + (ap === 'p' ? 12 : 0); } else if (!m[2]) return null;
  return h > 23 || n > 59 ? null : ('0' + h).slice(-2) + ':' + ('0' + n).slice(-2);
}
// Adds weeks after the ones already there. Each week takes the set of pairings that have met least, with teams that have
// played least and at most one game a team where that is possible. Home and late games are shared out too.
function nsFill() {
  var d = NS.d, u = NS.fill, say = function (m) { document.getElementById('ns-fill-msg').textContent = m; }, times = u.times.split(/[,;]/).filter(function (x) { return x.trim(); }).map(nsClock), T = d.teams.map(function (t) { return t.k; });
  if (T.length < 2) return say('Add at least two teams first.');
  if (!/^\d{4}-\d\d-\d\d$/.test(u.date)) return say('Pick the first game day.');
  if (!times.length || times.some(function (t) { return !t; })) return say('Write the times like 9:30 PM, 10:15 PM.');
  if (times.length > 4) return say('Up to 4 games a week can be filled in. Add the others by hand.');
  if (!(u.weeks >= 1 && u.weeks <= 30)) return say('Pick 1 to 30 weeks.');
  var pairs = [], met = {}, GP = {}, home = {}, late = {}, ago = {}, week = 0;
  T.forEach(function (a, i) { GP[a] = home[a] = late[a] = 0; T.slice(i + 1).forEach(function (b) { pairs.push([a, b]); }); });
  var key = function (a, b) { return Math.min(a, b) + ',' + Math.max(a, b); }, played = function (h, a, slot, w) { met[key(h, a)] = (met[key(h, a)] || 0) + 1; ago[key(h, a)] = w; GP[h]++; GP[a]++; home[h]++; home[a]--; late[h] += slot; late[a] += slot; };
  d.games.forEach(function (g) { week = Math.max(week, g.week || 0); if (nsTeam(g.home) && nsTeam(g.away)) played(g.home, g.away, (g.game || 1) - 1, g.week || 0); });
  times.sort();
  for (var w = 1; w <= u.weeks; w++) {
    var best = null, cost = Infinity, now = week + w;
    (function pick(from, set, use) {
      if (set.length === times.length) {
        var c = 0; T.forEach(function (t) { var n = use[t] || 0; c += 1000 * n * (n - 1) + 6 * (GP[t] + n) * (GP[t] + n); });
        set.forEach(function (p) { var k = key(p[0], p[1]); c += 10 * (met[k] || 0) + 2 / (now - (ago[k] || now - 20)); });
        if (c < cost - 1e-9) { cost = c; best = set.slice(); }
        return;
      }
      for (var i = from; i < pairs.length; i++) {
        var p = pairs[i]; use[p[0]] = (use[p[0]] || 0) + 1; use[p[1]] = (use[p[1]] || 0) + 1; set.push(p);
        pick(pairs.length >= times.length ? i + 1 : i, set, use);   // the same pair twice in a week only when there are too few pairs
        set.pop(); use[p[0]]--; use[p[1]]--;
      }
    })(0, [], {});
    if (!best) return say('There are more games a week than pairs of teams.');
    best.sort(function (a, b) { return late[b[0]] + late[b[1]] - late[a[0]] - late[a[1]]; }).forEach(function (p, i) {
      var h = home[p[0]] <= home[p[1]] ? p[0] : p[1], a = h === p[0] ? p[1] : p[0]; played(h, a, i, now);
      d.games.push({ k: nsNext(), id: null, week: now, game: i + 1, date: nsAddDays(u.date, 7 * (w - 1)), time: times[i], rink: u.rink, home: h, away: a, played: false });
    });
  }
  u.date = '';
  nsDrawGames(); nsCheck();
}

// ---------------------------------------------------------------- what the reader does
function nsClick(e) {
  var b = e.target.closest('[data-do]'); if (!b) return;
  var d = NS.d, act = b.getAttribute('data-do'), box = b.closest('[data-t]'), t = box && nsTeam(+box.getAttribute('data-t')), n = b.getAttribute('data-p');
  var row = b.closest('[data-g]'), g = row && d.games.filter(function (x) { return x.k === +row.getAttribute('data-g'); })[0], p = t && n && t.players.filter(function (x) { return x.name === n; })[0];
  if (act === 'team-add') { var nt = nsNewTeam(); d.teams.push(nt); nsDrawTeams(); nsDrawGames(); document.getElementById('ns-t' + nt.k + '-name').focus(); }
  else if (act === 'team-del') {
    if ((t.players.length || t.name) && !confirm('Remove ' + nsTeamName(t) + ' and its roster of ' + t.players.length + '?')) return;
    d.teams = d.teams.filter(function (x) { return x !== t; });
    d.games.forEach(function (x) { if (x.home === t.k) x.home = null; if (x.away === t.k) x.away = null; });
    nsDrawTeams(); nsDrawGames();
  }
  else if (act === 'captain') { p.captain = !p.captain; b.setAttribute('aria-pressed', String(p.captain)); }
  else if (act === 'player-del') { t.players = t.players.filter(function (x) { return x !== p; }); nsDrawTeam(t); document.getElementById('ns-t' + t.k + '-add').focus(); }
  else if (act === 'player-add') { nsAdd(t, [document.getElementById('ns-t' + t.k + '-add').value]); return; }
  else if (act === 'title') { t.name = nsTitle(nsClean(t.name)); nsDrawTeam(t); nsDrawGames(); }
  else if (act === 'ask-del') { nsUnask(t, n); nsDrawTeam(t); }
  else if (act === 'ask-use') { nsUnask(t, n); nsAdd(t, [b.getAttribute('data-use')]); return; }
  else if (act === 'ask-new') { nsUnask(t, n); t.players.push({ name: n, isNew: true, captain: false, locked: false }); nsDrawTeam(t); }
  else if (act === 'ask-move') {
    var old = nsWhere(n), who = old.players.filter(function (x) { return fold(x.name) === fold(n); })[0];
    old.players = old.players.filter(function (x) { return x !== who; }); who.captain = false; nsUnask(t, n); t.players.push(who); nsDrawTeam(old); nsDrawTeam(t);
  }
  else if (act === 'fill') { nsFill(); return; }
  else if (act === 'game-add') {
    var l = d.games[d.games.length - 1];
    d.games.push({ k: nsNext(), id: null, week: l ? l.week : 1, game: l ? l.game + 1 : 1, date: l ? l.date : '', time: '', rink: l ? l.rink : NS.usual.rink, home: null, away: null, played: false }); nsDrawGames();
  }
  else if (act === 'game-del') { d.games = d.games.filter(function (x) { return x !== g; }); nsDrawGames(); }
  else if (act === 'games-clear') { if (!confirm('Remove every game that has not been played?')) return; d.games = d.games.filter(function (x) { return x.played; }); NS.fill.date = ''; nsDrawGames(); }
  else if (act === 'push') { d.games.forEach(function (x) { if (!x.played && x.week >= g.week && x.date) x.date = nsAddDays(x.date, 7); }); nsDrawGames(); }
  else if (act === 'reset') { if (!confirm(NS.sea ? 'Drop your changes and start from the season in the database?' : 'Clear everything on this page and start over?')) return; nsStore(null); NS.fill = null; renderNewSeason(NS.sid || ''); return; }
  else if (act === 'sql') { var r = nsRun(); if (r) { r.db.close(); nsSave(nsFile() + '.sql', r.sql, 'application/sql'); } return; }
  else if (act === 'db') { var x = nsRun(); if (x) { var bytes = x.db.export(); x.db.close(); nsSave('stats.sdb', bytes, 'application/vnd.sqlite3'); } return; }
  else if (act === 'preview') { nsPreview(); return; }
  else return;
  nsCheck();
}
function nsField(e) {   // the thing a field belongs to
  var el = e.target, f = el.getAttribute('data-f'), t = el.closest('[data-t]'), g = el.closest('[data-g]'), u = el.getAttribute('data-u');
  if (u) return { o: NS.fill, f: u, kind: 'fill' };
  if (!f) return null;
  if (t) return { o: nsTeam(+t.getAttribute('data-t')), f: f, kind: 'team' };
  if (g) return { o: NS.d.games.filter(function (x) { return x.k === +g.getAttribute('data-g'); })[0], f: f, kind: 'game' };
  return { o: NS.d, f: f, kind: 'season' };
}
function nsInput(e) {
  var x = nsField(e); if (!x) return;
  x.o[x.f] = ['season', 'year', 'session', 'week', 'game', 'weeks', 'home', 'away'].indexOf(x.f) >= 0 ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value;
  if (x.kind === 'fill') return;
  if (x.kind === 'season') nsYearHint();
  if (x.kind === 'team' && x.f === 'name') nsTitleHint(x.o);
  if (x.kind === 'team' && x.f === 'color') e.target.closest('.ns-team').querySelector('.ns-dot').style.background = nsSwatch(x.o.color);
  nsCheck();
}
function nsChange(e) {   // when a field is left: names tidied, and the schedule in order with the teams' names
  var x = nsField(e); if (!x || x.kind === 'fill' || x.kind === 'season') return;
  if (x.kind === 'team' && x.f === 'name') { x.o.name = nsClean(x.o.name); e.target.value = x.o.name; }
  if (x.kind === 'team' ? x.f === 'name' : ['week', 'game', 'date'].indexOf(x.f) >= 0) setTimeout(function () { if (document.getElementById('ns-games')) nsKeepFocus(nsDrawGames); }, 0);
}
function nsKeydown(e) {
  if (e.key !== 'Enter' || !e.target.hasAttribute('data-add') || !e.target.value.trim()) return;
  e.preventDefault(); nsAdd(nsTeam(+e.target.closest('[data-t]').getAttribute('data-t')), [e.target.value]);
}
function nsPaste(e) {   // a pasted list: one player a line
  if (!e.target.hasAttribute('data-add')) return;
  var L = ((e.clipboardData && e.clipboardData.getData('text')) || '').split(/[\r\n\t;,]+/).filter(function (x) { return x.trim(); });
  if (L.length < 2) return;
  e.preventDefault(); nsAdd(nsTeam(+e.target.closest('[data-t]').getAttribute('data-t')), L);
}

// ---------------------------------------------------------------- what is missing, and what looks odd
function nsProblems() {
  var d = NS.d, bad = [], odd = [], N = nsTeamName, names = function (f) { return d.teams.filter(f).map(N); }, seen = {}, cols = {}, say = function (L, one, many) { if (L.length) bad.push((L.length === 1 ? one : many || one).replace('%', nsList(L))); };
  if (NS.stale) bad.push('This season changed in the database after you began. Press Start over to work from the current data.');
  if (!NS.sea) {
    if (!(Math.floor(d.year) === d.year && d.year >= 2010 && d.year <= 2100)) bad.push('The year must be a year, such as ' + new Date().getFullYear() + '.');
    if (!(Math.floor(d.session) === d.session && d.session >= 1 && d.session <= 9)) bad.push('The session must be a number from 1 to 9.');
    if (NS.seasons.some(function (s) { return s.year === d.year && s.season === d.season && s.session === d.session; })) bad.push(seasonLabel(d) + ' is already in the database.');
  }
  if (nsCom() === null) bad.push('The commissioner, ' + nsClean(d.commissioner) + ', is not in the database. Pick a name from the list, or add them to a roster as a new player first.');
  if (d.teams.length < 2) bad.push('A season needs at least two teams.');
  say(names(function (t) { return !nsClean(t.name); }), 'Name %.');
  say(names(function (t) { return /^free agent/i.test(nsClean(t.name)); }), '% can\'t start with FREE AGENT: that name marks substitutes.');
  d.teams.forEach(function (t) { var f = fold(nsClean(t.name)); if (f) (seen[f] = seen[f] || []).push(t); if (t.color) (cols[teamColor(t.color)] = cols[teamColor(t.color)] || []).push(N(t)); });
  Object.keys(seen).forEach(function (f) { if (seen[f].length > 1) bad.push('Two teams are called ' + N(seen[f][0]) + '.'); });
  say(names(function (t) { return !t.color; }), 'Pick a color for %.');
  Object.keys(cols).forEach(function (c) { if (cols[c].length > 1) bad.push(nsList(cols[c]) + ' have the same color.'); });
  say(names(function (t) { return !t.players.length; }), 'Add players to %.');
  say(names(function (t) { return t.players.length && !t.players.some(function (p) { return p.captain; }); }), '% has no captain.', '% have no captain.');
  say(names(function (t) { return t.ask.length; }), 'Some names on % still need an answer.');
  d.teams.forEach(function (t) { t.players.forEach(function (p) {
    if (p.isNew && !isPlayer(p.name)) bad.push('Write ' + p.name + ' with small letters too: names in capitals are placeholders on this site.');
    else if (p.isNew && p.name.indexOf(' ') < 0) odd.push(p.name + ' (new) has only one name.');
    if (NS.pool && NS.pool[fold(p.name)]) bad.push(p.name + " is on this season's FREE AGENT list. The maintainer has to take them off it first.");
  }); });
  // the schedule
  var spot = {}, days = {}, G = d.games, name = function (g) { return 'Week ' + (g.week || '?') + ', game ' + (g.game || '?'); }, whole = function (n) { return n >= 1 && Math.floor(n) === n; };
  var part = [[], [], [], []];
  G.forEach(function (g) {
    if (!whole(g.week) || !whole(g.game)) part[0].push(name(g)); else { var k = name(g); if (spot[k]) part[1].push(k); spot[k] = true; }
    if (!nsTeam(g.home) || !nsTeam(g.away)) part[2].push(name(g)); else if (g.home === g.away) part[3].push(name(g));
    if (g.date) [g.home, g.away].forEach(function (t) { if (nsTeam(t)) { var x = t + ' ' + g.date; days[x] = (days[x] || 0) + 1; } });
  });
  var some = function (L) { return L.length > 3 ? L.slice(0, 3).concat((L.length - 3) + ' more').join('; ') : L.join('; '); };
  if (part[0].length) bad.push('Give every game a week and a game number: ' + some(part[0]) + '.');
  if (part[1].length) bad.push('Used twice in the schedule: ' + some(part[1]) + '.');
  if (part[2].length) bad.push('Pick both teams: ' + some(part[2]) + '.');
  if (part[3].length) bad.push('A team can\'t play itself: ' + some(part[3]) + '.');
  Object.keys(days).filter(function (x) { return days[x] > 1; }).slice(0, 4).forEach(function (x) { odd.push(N(nsTeam(+x.split(' ')[0])) + ' plays ' + days[x] + ' games on ' + matchTitle(null, x.split(' ')[1], null) + '.'); });
  var ice = {}, clash = [];
  G.forEach(function (g) { if (!g.played && g.date && g.time) { var x = [g.date, g.time, g.rink].join('|'); if (ice[x]) clash.push(matchTitle(g.rink || null, g.date, g.time)); ice[x] = true; } });
  if (clash.length) odd.push('Two games at the same time and rink: ' + some(clash) + '.');
  var dated = G.filter(function (g) { return g.date && whole(g.week); }).sort(function (a, b) { return a.week - b.week; }), back = dated.filter(function (g, i) { return i && g.week > dated[i - 1].week && g.date < dated[i - 1].date; });
  if (back.length) odd.push(name(back[0]) + ' is dated before the week ahead of it.');
  var none = G.filter(function (g) { return !g.played && !g.date; }).length; if (none) odd.push(nsPlural(none, 'game') + (none === 1 ? ' has' : ' have') + ' no date.');
  if (dated.length && !NS.sea) {
    var y = +dated[0].date.slice(0, 4), m = +dated[0].date.slice(5, 7), want = d.season === 24 && m >= 9 ? y + 1 : y;
    if (want !== d.year) odd.push('The first game is in ' + MONTHS_LONG[m - 1] + ' ' + y + ', which would be ' + seasonName(d.season) + ' ' + want + ', not ' + d.year + '.');
  }
  var idle = G.length ? names(function (t) { return !G.some(function (g) { return g.home === t.k || g.away === t.k; }); }) : [];
  if (idle.length) odd.push('No games scheduled for ' + nsList(idle) + '.');
  if (!G.length) odd.push('There is no schedule yet. You can add it now, or later by editing the season.');
  return { bad: bad, odd: odd };
}
function nsCheck(first) {
  var d = NS.d, el = document.getElementById('ns-out'), P = nsProblems(), ch = NS.sea ? nsDiff() : null, same = ch && !ch.any, ok = !P.bad.length && !same;
  if (!first || nsStored()) NS.kept = nsStore(d);
  var li = function (L) { return '<ul>' + L.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }, wasOpen = el.querySelector('details[open]');
  var np = d.teams.reduce(function (a, t) { return a + t.players.length; }, 0), nn = d.teams.reduce(function (a, t) { return a + t.players.filter(function (p) { return p.isNew; }).length; }, 0);
  el.innerHTML = '<h2>Check and download</h2><p>' + (NS.sea ? (same ? 'No changes yet.' : 'Your changes: ' + esc(ch.say.join(', ')) + '.') :
      '<b>' + esc(seasonLabel(d)) + '</b>: ' + nsPlural(d.teams.length, 'team') + ', ' + nsPlural(np, 'player') + ' (' + nn + ' new to the league), ' + nsPlural(d.games.length, 'game') + '.') + '</p>' +
    (P.bad.length ? "<div class='ns-bad'><h3>To fix first</h3>" + li(P.bad) + '</div>' : '') + (P.odd.length ? "<div class='ns-odd'><h3>Worth a look</h3>" + li(P.odd) + '</div>' : '') +
    "<div class='ns-btns'><button type='button' class='card-btn' data-do='sql'" + (ok ? '' : ' disabled') + ">Download SQL</button><button type='button' class='card-btn ghost' data-do='preview'" + (ok ? '' : ' disabled') + ">Preview on the site</button>" +
    "<button type='button' class='card-btn ghost' data-do='db'" + (ok ? '' : ' disabled') + ">Download updated database</button><button type='button' class='ns-x' data-do='reset'>Start over</button></div><p class='ns-bad' id='ns-run-msg'></p>" +
    "<p class='ns-hint'>The SQL is what the maintainer needs. The preview shows the site with this season added, in this browser only. The updated database is a full copy of stats.sdb with the SQL already run.</p>" +
    "<p class='ns-hint'>" + (NS.kept === false ? 'This browser does not keep drafts: finish before you close the page.' : 'Your draft is saved in this browser as you go.') + '</p>' +
    (ok ? '<details' + (wasOpen ? ' open' : '') + "><summary>Show the SQL</summary><pre class='ns-sql'>" + esc(nsSql()) + '</pre></details>' : '');
}

// ---------------------------------------------------------------- the SQL
function nsQ(x) { return x === null || x === undefined || x === '' ? 'NULL' : typeof x === 'number' ? String(x) : "'" + String(x).replace(/'/g, "''") + "'"; }
function nsSame(g, o) { return ['week', 'game', 'date', 'time', 'rink', 'home', 'away'].every(function (f) { return (g[f] || '') === (o[f] || ''); }); }
// What the draft changes in a season that is in the database already (its teams keep their k, so games can be compared)
function nsDiff() {
  var d = NS.d, O = NS.orig, by = {}, x = { teamDel: [], teamUp: [], teamNew: [], rosDel: [], rosUp: [], rosNew: [], gameDel: [], gameNew: [], say: [] };
  d.teams.forEach(function (t) { if (t.id) by[t.id] = t; else x.teamNew.push(t); });
  O.teams.forEach(function (o) {
    var t = by[o.id], now = {};
    if (!t) x.teamDel.push(o); else { if (t.name !== o.name || t.color !== o.color) x.teamUp.push([o, t]); t.players.forEach(function (p) { now[p.name] = p; }); }
    o.players.forEach(function (p) {
      var n = now[p.name]; if (!n) x.rosDel.push([o, p]); else if (n.captain !== p.captain) x.rosUp.push([t, n]);
    });
  });
  d.teams.forEach(function (t) {
    var o = O.teams.filter(function (y) { return t.id && y.id === t.id; })[0];
    t.players.forEach(function (p) { if (!o || !o.players.some(function (y) { return y.name === p.name; })) x.rosNew.push([t, p]); });
  });
  O.games.forEach(function (o) { var g = d.games.filter(function (y) { return y.id === o.id; })[0]; if (!o.played && (!g || !nsSame(g, o))) x.gameDel.push(o); });
  d.games.forEach(function (g) { var o = g.id && O.games.filter(function (y) { return y.id === g.id; })[0]; if (!g.played && (!o || !nsSame(g, o))) x.gameNew.push(g); });
  var changed = x.gameNew.filter(function (g) { return g.id; }).length, moved = x.rosNew.filter(function (r) { return x.rosDel.some(function (o) { return o[1].name === r[1].name; }); }).length;
  [[x.teamNew.length, 'team', 'added'], [x.teamUp.length, 'team', 'renamed or recolored'], [x.teamDel.length, 'team', 'removed'], [x.rosNew.length - moved, 'player', 'added'], [moved, 'player', 'moved'], [x.rosDel.length - moved, 'player', 'removed'],
    [x.rosUp.length, 'captain mark', 'changed'], [+(nsCom() !== O.commissioner), 'commissioner', 'changed'], [x.gameNew.length - changed, 'game', 'added'], [changed, 'game', 'changed'], [x.gameDel.length - changed, 'game', 'removed']]
    .forEach(function (y) { if (y[0]) x.say.push(nsPlural(y[0], y[1]) + ' ' + y[2]); });
  x.any = x.say.length > 0;
  return x;
}
// One script that changes everything or nothing in any SQLite tool: the whole change is the body of a temporary trigger, so it
// runs as a single statement and an error undoes all of it. Rows are looked up by name, never by a number from this page.
function nsSql() {
  var d = NS.d, x = NS.sea ? nsDiff() : { teamDel: [], teamUp: [], teamNew: d.teams, rosDel: [], rosUp: [], gameDel: [], gameNew: d.games, rosNew: [].concat.apply([], d.teams.map(function (t) { return t.players.map(function (p) { return [t, p]; }); })) };
  var out = [], rows = function (L) { return L.map(function (r) { return '    (' + r.map(nsQ).join(', ') + ')'; }).join(',\n'); }, add = function (note, sql) { out.push('  -- ' + note + '\n  ' + sql + ';'); };
  var stop = function (note, msg, where) { add(note, 'SELECT RAISE(ABORT, ' + nsQ(msg) + ')\n  WHERE ' + where); };
  var team = '(SELECT id FROM this_team WHERE name = r.column1)', person = '(SELECT id FROM player WHERE name = r.column2)', label = seasonLabel(d);
  var fresh = x.rosNew.filter(function (r) { return r[1].isNew; }), back = x.rosNew.filter(function (r) { return !r[1].isNew; });
  // checks
  if (!NS.sea) stop('The season must not exist yet', label + ' is already in the database', 'EXISTS (SELECT 1 FROM this_season)');
  else stop('The season and its teams must be as they were when this file was made', 'the teams of ' + label + ' changed since this file was made; make a new one',
    '(SELECT COUNT(*) FROM this_team WHERE name IN (' + NS.orig.teams.map(function (t) { return nsQ(t.name); }).join(', ') + ')) <> ' + NS.orig.teams.length);
  if (back.length) stop('Returning players must be in the database under these names', 'a returning player is not in the database under that name',
    'EXISTS (SELECT 1 FROM (VALUES\n' + rows(back.map(function (r) { return [r[1].name]; })) + '\n  ) AS r WHERE r.column1 NOT IN (SELECT name FROM player))');
  if (fresh.length) stop('New players must not be in it yet', 'a new player is already in the database', 'EXISTS (SELECT 1 FROM player WHERE name IN (' + fresh.map(function (r) { return nsQ(r[1].name); }).join(', ') + '))');
  var had = x.rosDel.concat(x.rosUp.map(function (r) { return [NS.orig.teams.filter(function (o) { return o.id === r[0].id; })[0], r[1]]; }));
  if (had.length) stop('Players who are changed must still be on these teams', 'a roster changed since this file was made; make a new one',
    'EXISTS (SELECT 1 FROM (VALUES\n' + rows(had.map(function (r) { return [r[0].name, r[1].name]; })) + '\n  ) AS r WHERE NOT EXISTS (SELECT 1 FROM roster WHERE team = ' + team + ' AND player = ' + person + '))');
  if (x.rosDel.length) stop('Players who are taken off a team must have no goal, assist, shot or penalty record this season', 'a player to remove has records this season',
    'EXISTS (\n    SELECT 1 FROM player AS p JOIN match AS m ON m.season = (SELECT id FROM this_season)\n    WHERE p.name IN (' + x.rosDel.map(function (r) { return nsQ(r[1].name); }).join(', ') + ')\n' +
    '      AND (EXISTS (SELECT 1 FROM point AS g WHERE g.match = m.id AND p.id IN (g.shooter, g.assist1, g.assist2, g.goalie))\n        OR EXISTS (SELECT 1 FROM shot AS s WHERE s.match = m.id AND s.goalie = p.id)\n' +
    '        OR EXISTS (SELECT 1 FROM penalty AS q WHERE q.match = m.id AND p.id IN (q.offender, q.server, q.goalie))))');
  if (x.gameDel.length) stop('Games that are changed or removed (week, game) must still be unplayed', 'a game to change was played or removed since this file was made; make a new one',
    'EXISTS (SELECT 1 FROM (VALUES\n' + rows(x.gameDel.map(function (g) { return [g.week, g.game]; })) + '\n  ) AS r WHERE NOT EXISTS (SELECT 1 FROM match WHERE season = (SELECT id FROM this_season) AND week = r.column1 AND game = r.column2 AND played = 0))');
  // changes
  if (!NS.sea) add('The season (21 spring, 22 summer, 23 autumn, 24 winter)', 'INSERT INTO season (year, season, session) VALUES (' + [d.year, d.season, d.session].join(', ') + ')');
  if (x.gameDel.length) add('Take out the unplayed games that change; their new versions are added below', 'DELETE FROM match WHERE season = (SELECT id FROM this_season) AND played = 0 AND (week, game) IN (VALUES ' + x.gameDel.map(function (g) { return '(' + g.week + ', ' + g.game + ')'; }).join(', ') + ')');
  x.rosDel.forEach(function (r, i) { out.push((i ? '' : '  -- Players who leave a team\n') + '  DELETE FROM roster WHERE team = (SELECT id FROM this_team WHERE name = ' + nsQ(r[0].name) + ') AND player = (SELECT id FROM player WHERE name = ' + nsQ(r[1].name) + ');'); });
  if (x.teamDel.length) add('Teams that are removed', 'DELETE FROM team WHERE id IN (SELECT id FROM this_team WHERE name IN (' + x.teamDel.map(function (t) { return nsQ(t.name); }).join(', ') + '))');
  if (x.teamUp.length) {   // two steps, so that two teams can trade names or colors
    out.push('  -- Team names and colors, in two steps so that teams can trade them\n' + x.teamUp.map(function (r, i) { return '  UPDATE team SET name = ' + nsQ('~' + (i + 1)) + ', color = ' + nsQ('~' + (i + 1)) + ' WHERE id = (SELECT id FROM this_team WHERE name = ' + nsQ(r[0].name) + ');'; }).join('\n'));
    out.push(x.teamUp.map(function (r, i) { return '  UPDATE team SET name = ' + nsQ(r[1].name) + ', color = ' + nsQ(r[1].color) + ' WHERE id = (SELECT id FROM this_team WHERE name = ' + nsQ('~' + (i + 1)) + ');'; }).join('\n'));
  }
  if (x.teamNew.length) add('Teams: name, color', 'INSERT INTO team (season, name, color)\n  SELECT (SELECT id FROM this_season), r.column1, r.column2 FROM (VALUES\n' + rows(x.teamNew.map(function (t) { return [t.name, t.color]; })) + '\n  ) AS r');
  if (fresh.length) add('Players new to the league', 'INSERT INTO player (name) VALUES\n' + rows(fresh.map(function (r) { return [r[1].name]; })));
  var com = nsCom();
  if (com !== (NS.sea ? NS.orig.commissioner : '')) {
    if (com) stop('The commissioner must be in the database', 'the commissioner is not in the database under that name', 'NOT EXISTS (SELECT 1 FROM player WHERE name = ' + nsQ(com) + ')');
    add('The commissioner', 'UPDATE season SET commissioner = ' + (com ? '(SELECT id FROM player WHERE name = ' + nsQ(com) + ')' : 'NULL') + ' WHERE id = (SELECT id FROM this_season)');
  }
  x.rosUp.forEach(function (r, i) { out.push((i ? '' : '  -- Captains\n') + '  UPDATE roster SET captain = ' + +r[1].captain + ' WHERE team = (SELECT id FROM this_team WHERE name = ' + nsQ(r[0].name) + ') AND player = (SELECT id FROM player WHERE name = ' + nsQ(r[1].name) + ');'); });
  if (x.rosNew.length) add('Rosters: team, player, captain', 'INSERT INTO roster (team, player, captain)\n  SELECT ' + team + ', ' + person + ', r.column3 FROM (VALUES\n' + rows(x.rosNew.map(function (r) { return [r[0].name, r[1].name, +r[1].captain]; })) + '\n  ) AS r');
  if (x.gameNew.length) add('Games to play: week, game, date, time, rink, home, away (played stays 0 until a result is entered)', 'INSERT INTO match (season, week, game, date, time, rink, home, away)\n  SELECT (SELECT id FROM this_season), r.column1, r.column2, r.column3, r.column4, (SELECT id FROM rink WHERE name = r.column5),\n' +
    '    (SELECT id FROM this_team WHERE name = r.column6), (SELECT id FROM this_team WHERE name = r.column7) FROM (VALUES\n' + rows(x.gameNew.map(function (g) { return [g.week, g.game, g.date, g.time, g.rink, nsTeam(g.home).name, nsTeam(g.away).name]; })) + '\n  ) AS r');
  var np = d.teams.reduce(function (a, t) { return a + t.players.length; }, 0);
  stop('Everything must have arrived: ' + nsPlural(d.teams.length, 'team') + ', ' + nsPlural(np, 'roster spot') + ', ' + nsPlural(d.games.length, 'game'), 'the season does not add up after the change', '(SELECT COUNT(*) FROM this_team) <> ' + d.teams.length +
    '\n    OR (SELECT COUNT(*) FROM roster WHERE team IN (SELECT id FROM this_team)) <> ' + np + '\n    OR (SELECT COUNT(*) FROM match WHERE season = (SELECT id FROM this_season)) <> ' + d.games.length);
  return '-- ' + label + ': ' + (NS.sea ? 'changes to the season' : 'a new season') + '\n-- Made on ' + todayIso() + ' with the New season page of BB Dash ' + BB_VERSION + '.\n--\n' +
    '-- Run it once on the database:  sqlite3 db/stats.sdb < ' + nsFile() + '.sql\n-- It changes everything or nothing. The last line it prints says which.\n\n' +
    'CREATE TEMP TABLE season_change (go INTEGER);\nCREATE TEMP VIEW this_season AS SELECT id FROM season WHERE year = ' + d.year + ' AND season = ' + d.season + ' AND session = ' + d.session + ';\n' +
    "CREATE TEMP VIEW this_team AS SELECT id, name FROM team WHERE season = (SELECT id FROM this_season) AND name NOT LIKE 'FREE AGENT%';\n\n" +
    'CREATE TEMP TRIGGER make_change AFTER INSERT ON season_change\nBEGIN\n' + out.join('\n\n').replace(/;\n\n(  (?:DELETE FROM roster|UPDATE roster|UPDATE team))/g, ';\n$1') + '\nEND;\n\nINSERT INTO season_change VALUES (1);\n\n' +
    'SELECT CASE WHEN EXISTS (SELECT 1 FROM season_change) THEN ' + nsQ('Done: ' + label + (NS.sea ? ' is changed.' : ' is added.')) + " ELSE 'Nothing was changed. The error above says why.' END AS result;\n" +
    'DROP TRIGGER make_change;\nDROP VIEW this_team;\nDROP VIEW this_season;\nDROP TABLE season_change;\n';
}
function nsFile() { return slug(seasonName(NS.d.season) + ' ' + NS.d.year + ' session ' + NS.d.session) + (NS.sea ? '-changes' : ''); }
// Runs the SQL on a fresh copy of the site's database; the file is only offered once that worked
function nsRun() { return nsRunSql(nsSql(), 'season'); }
function nsRunSql(sql, what) {
  var db = new BB.SQL.Database(bytesOf('stats-db')), msg = document.getElementById('ns-run-msg');
  try { db.exec('PRAGMA foreign_keys = ON'); db.exec(sql); msg.textContent = ''; return { sql: sql, db: db }; }
  catch (e) { db.close(); msg.textContent = 'The database refused this ' + what + ': ' + e.message + '.'; return null; }
}
function nsSave(name, data, type) {
  var url = URL.createObjectURL(new Blob([data], { type: type })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
}

// ---------------------------------------------------------------- the preview: every page reads the changed copy until it is closed
function nsPreview() {
  var r = nsRun(); if (!r) return;
  var id = r.db.exec('SELECT id FROM season WHERE year = ' + NS.d.year + ' AND season = ' + NS.d.season + ' AND session = ' + NS.d.session)[0].values[0][0], back = '#manage/season' + (NS.sid ? '/' + NS.sid : '');
  nsShowPreview(r.db, esc(seasonLabel(NS.d)) + (NS.sid ? ' changed' : ' added'), back, '#season/' + id);
}
function nsShowPreview(db, what, back, to) {   // to: the page to open; back: the page to return to
  useDatabase(db); BB.preview = true;
  var bar = document.createElement('div'); bar.id = 'preview-bar'; bar.setAttribute('role', 'status');
  bar.innerHTML = '<span><b>Preview.</b> The site with ' + what + ", in this browser only.</span><a href='" + back + "'>Close preview</a>";
  document.body.insertBefore(bar, document.getElementById('app'));
  location.hash = to;
}
function endPreview() {
  if (!BB.preview) return;
  BB.preview = false; useDatabase(null);
  var bar = document.getElementById('preview-bar'); if (bar) bar.remove();
}
