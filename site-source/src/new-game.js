// ---------------------------------------------------------------- the Record a game page (#manage/game, #manage/game/<key>)
// Records one game: its goalies and their shots, its penalties, and its goals. Like the New season page (new-season.js, whose
// helpers it uses) it changes nothing by itself: it writes the SQL that the repository's maintainer runs. Drafts, one a game, are
// kept in the browser (localStorage).
//   GM.d     the draft: {key, sid, id, week, game, date, time, rink, referee1-2, scorekeeper1-3, home, away, periods, champ, subs, net, pens, goals}
//   key      the match id for a game on the schedule, n1, n2, ... for one that isn't; id is the match id or null
//   subs     {1: [{name, isNew}], 2: [...]}, home (1) and away (2), the numbers point.team, shot.team and penalty.team use
//   net      goalies {k, side, who, sh: {1: 5, 2: ''}}: the shots each one faced in each period
//   pens     {k, side, period, time, who, server, foul, min, goalie}
//   goals    {k, side, period, time, who, a1, a2, goalie, en, st}
// Players are kept by name, times as typed. goalie and st are empty until someone picks one; gmGoalie() and gmStrengths() work out
// what they are until then.
var GM = null;
var GM_NONE = '-';   // "not recorded", picked on purpose
var GM_ST = { EV: 'Even strength', PP: 'Power play', SH: 'Short-handed' };

function gmStore() { try { return JSON.parse(localStorage.getItem('bb-game-drafts')) || { d: {} }; } catch (e) { return { d: {} }; } }
function gmKeep(s) { try { localStorage.setItem('bb-game-drafts', JSON.stringify(s)); return true; } catch (e) { return false; } }
// Saves this game's draft beside the others. They are read again each time, because another tab may have saved some since this page was
// opened; a new game whose key was taken there in the meantime gets another one.
function gmSave() {
  var d = GM.d, s = GM.kept === false ? GM.s : gmStore();
  if (!d.id && s.d[d.key] && !GM.s.d[d.key]) { d.key = gmFreeKey(s); history.replaceState(null, '', '#manage/game/' + d.key); }
  s.d[d.key] = d; s.at = d.key; GM.s = s; GM.kept = gmKeep(s);
}
function gmNext() { return GM.d.next = (GM.d.next || 0) + 1; }
function gmTeam(side) { var d = GM.d, id = side === 1 ? d.home : d.away; return GM.teams.filter(function (t) { return t.id === id; })[0] || null; }
function gmTeamName(side) { var t = gmTeam(side); return t ? t.name : side === 1 ? 'Home team' : 'Away team'; }
function gmSpot(d) { return 'Week ' + (d.week || '?') + ', game ' + (d.game || '?'); }
function gmPeriod(p) { return 'period ' + p; }
function gmAll() { var L = []; for (var p = 1; p <= GM.d.periods; p++) L.push(p); return L; }   // 1, 2, and any added
function gmSh(n, p) { return n.sh[p] === undefined ? '' : n.sh[p]; }
function gmTeamsOf(sid) { return q('SELECT id, name, color FROM team WHERE season = ? ORDER BY id', [sid]).filter(function (t) { return !isFreeAgentTeam(t.name); }); }
// A clock time as typed ("12:34", "1234", "0:09.5", "9.5") in thousandths of a second; null for none, NaN for something else
function gmMs(x) {
  x = String(x || '').trim(); if (!x) return null;
  var m = /^(\d{0,2}):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(x) || /^(\d{1,2})([0-5]\d)()$/.exec(x) || /^()([0-5]?\d)\.(\d{1,3})$/.exec(x);
  return m ? (+m[1] * 60 + +m[2]) * 1000 + +((m[3] || '') + '000').slice(0, 3) : NaN;
}
function gmTime(ms, full) {   // 12:34.000 for the database; 12:34 or 0:09.5 to read
  var s = Math.floor(ms / 1000), t = ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + s % 60).slice(-2) + '.' + ('00' + ms % 1000).slice(-3);
  return full ? t : t.replace(/^0(\d:)/, '$1').replace(/\.000$/, '').replace(/(\.\d*?)0+$/, '$1');
}

// ---------------------------------------------------------------- opening the page
function renderNewGame(arg) {
  var open = nsOpenSeasons(), ids = open.map(function (s) { return s.id; });
  GM = { open: open, book: nsBook(), usual: nsUsual(), ask: { 1: [], 2: [] },
    rinks: q('SELECT name FROM rink ORDER BY id').map(function (r) { return r.name; }), fouls: q('SELECT call FROM foul ORDER BY call').map(function (r) { return r.call; }),
    games: q('SELECT m.id, m.season, m.week, m.game, m.date, m.time, m.home, m.away, m.played, m.championship, r.name AS rink FROM match m LEFT JOIN rink r ON r.id = m.rink WHERE m.season IN (' + ids.join(', ') + ') ORDER BY m.date, m.season, m.week, m.game') };
  GM.games.forEach(function (g) { g.date = (g.date || '').slice(0, 10); g.time = (g.time || '').slice(0, 5); g.rink = g.rink || ''; });
  var s = GM.s = gmTidy(gmStore()), todo = GM.games.filter(function (g) { return !g.played; }), key = arg || '';
  gmKeep(s);
  if (key === 'new' || !(s.d[key] || todo.some(function (g) { return String(g.id) === key; }))) {
    key = key !== 'new' && s.d[s.at] ? s.at : key !== 'new' && todo.length ? String(todo[0].id) : gmFreeKey(s);
  }
  if (arg === 'new') history.replaceState(null, '', '#manage/game/' + key);   // so that a reload comes back to this draft
  GM.d = s.d[key] || gmBlank(key, todo.filter(function (g) { return String(g.id) === key; })[0]);
  GM.teams = gmTeamsOf(GM.d.sid);
  document.title = 'Record a game - BB Dash';
  gmPage();
}
function gmFreeKey(s) { var n = 1; while (s.d['n' + n]) n++; return 'n' + n; }
// Drafts of games that are in the database by now are dropped, and a draft of a game that was put on the schedule since becomes that game's
function gmTidy(s) {
  Object.keys(s.d).forEach(function (key) {
    var d = s.d[key], sea = GM.open.some(function (o) { return o.id === d.sid; }), teams = sea ? gmTeamsOf(d.sid) : [], has = function (id) { return teams.some(function (t) { return t.id === id; }); };
    var m = GM.games.filter(function (g) { return d.id ? g.id === d.id : g.season === d.sid && g.week === d.week && g.game === d.game && g.home === d.home && g.away === d.away; })[0];
    if (!d.periods) d.periods = d.ot ? 3 : 2;   // drafts of 0.28.0
    if (!sea || (d.id && !m) || (m && m.played)) { delete s.d[key]; return; }
    if (m) {
      d.id = m.id; d.week = m.week; d.game = m.game; d.home = m.home; d.away = m.away;
      if (key !== String(m.id)) { delete s.d[key]; if (s.at === key) s.at = String(m.id); d.key = String(m.id); if (!s.d[d.key]) s.d[d.key] = d; }
    } else { if (!has(d.home)) d.home = null; if (!has(d.away)) d.away = null; }
    [1, 2].forEach(function (side) { d.subs[side].forEach(function (p) { var known = GM.book.folds[fold(p.name)]; if (known) { gmRename(d, p.name, known); p.name = known; p.isNew = false; } }); });
  });
  return s;
}
function gmRename(d, from, to) {
  if (from === to) return;
  d.net.concat(d.pens, d.goals).forEach(function (r) { ['who', 'server', 'a1', 'a2', 'goalie'].forEach(function (f) { if (r[f] === from) r[f] = to; }); });
}
function gmBlank(key, m) {
  var d = { key: key, id: null, sid: GM.open[GM.open.length - 1].id, week: 1, game: 1, date: '', time: '', rink: GM.usual.rink, home: null, away: null, periods: 2, champ: false, subs: { 1: [], 2: [] }, net: [], pens: [], goals: [], next: 2 };
  d.net = [1, 2].map(function (side) { return { k: side, side: side, who: '', sh: {} }; });
  if (m) { ['id', 'week', 'game', 'date', 'time', 'rink', 'home', 'away'].forEach(function (f) { d[f] = m[f]; }); d.sid = m.season; }
  else gmNextSpot(d);
  return d;
}
function gmNextSpot(d) {   // the spot after the season's last game, counting the other drafts
  var L = GM.games.filter(function (g) { return g.season === d.sid; }).concat(Object.keys(GM.s.d).map(function (k) { return GM.s.d[k]; }).filter(function (x) { return x.sid === d.sid && !x.id && x.key !== d.key; }))
    .sort(function (a, b) { return a.week - b.week || a.game - b.game; }), l = L[L.length - 1], per = Math.max(GM.usual.times.length, 1);
  d.week = d.game = 1; d.date = '';
  if (l && l.game < per) { d.week = l.week; d.game = l.game + 1; d.date = l.date; }
  else if (l) { d.week = l.week + 1; d.date = l.date ? nsAddDays(l.date, 7) : ''; }
  d.time = GM.usual.times[d.game - 1] || '';
}

// ---------------------------------------------------------------- what follows from the rest: goalies, clock order, strength
function gmGoalies(side, period) {   // who was in net for a side: those with shots in the period, or else everyone listed
  var L = GM.d.net.filter(function (n) { return n.side === side && n.who; }), P = L.filter(function (n) { return period && gmSh(n, period) !== ''; });
  return (P.length ? P : L).map(function (n) { return n.who; });
}
function gmGoalie(r, side) {   // the goalie of a goal or penalty: the one picked, or the only one it can be; '' when it has to be picked
  if (r.en) return GM_NONE;
  if (r.goalie) return r.goalie;
  var L = gmGoalies(side, r.period); return L.length === 1 ? L[0] : '';
}
// Goals in the order they go into the database: by period, then by the clock, which counts down. One without a time stays where it is listed.
function gmOrder() {
  var out = []; gmAll().concat(null).forEach(function (p) {
    var L = GM.d.goals.filter(function (g) { return (g.period || null) === p; }), timed = L.filter(function (g) { return gmMs(g.time) >= 0 && gmMs(g.time) !== null; });
    var S = timed.slice().sort(function (a, b) { return gmMs(b.time) - gmMs(a.time) || timed.indexOf(a) - timed.indexOf(b); }), i = 0;
    L.forEach(function (g) { out.push(timed.indexOf(g) >= 0 ? S[i++] : g); });
  });
  return out;
}
// The strength of every goal from the penalties, by the rules of v_point_strength (stats.sql), which the database checks it with.
// {k: {st, opts, sure}}: opts are the strengths the database accepts; sure is false when somebody has to look at it.
function gmStrengths() {
  var pens = GM.d.pens.map(function (p) { var ms = gmMs(p.time); return { side: p.side, period: p.period, min: p.min, from: ms, to: ms - p.min * 60000, ok: !!p.period && ms !== null && !isNaN(ms), gone: null }; });   // gone: when a power-play goal ended it
  var blind = pens.some(function (p) { return !p.ok; }), out = {};
  gmOrder().forEach(function (g) {
    var t = gmMs(g.time), timed = g.period && t !== null && !isNaN(t), n = [0, 0, 0, 0];   // penalties of the scoring side and the other, with and without those at the exact second
    if (timed) pens.forEach(function (p) {
      if (!p.ok || p.period !== g.period || p.from < t || p.to > t) return;
      if (p.gone !== null && p.gone > t) return;
      var i = p.side === g.side ? 0 : 1; n[i]++; if (p.from !== t && p.to !== t) n[i + 2]++;
    });
    var is = function (own, opp) { return opp > own ? 'PP' : own > opp ? 'SH' : 'EV'; }, a = is(n[0], n[1]), b = is(n[2], n[3]);
    var checked = timed && !blind && !pens.some(function (p) { return p.period === g.period - 1 && p.to < 0; }), opts = !checked ? ['EV', 'PP', 'SH'] : a === b ? [a] : [a, b];
    var picked = opts.indexOf(g.st) >= 0, st = picked ? g.st : a;
    out[g.k] = { st: st, opts: opts, sure: picked || opts.length === 1 || (!checked && !GM.d.pens.length) };
    if (timed && st === 'PP') {   // it ends one running minor of the other side: the one that would run out first
      var edge = function (p) { return p.from === t || p.to === t ? 1 : 0; };
      var run = pens.filter(function (p) { return p.ok && p.side !== g.side && p.period === g.period && p.min === 2 && p.gone === null && p.from >= t && p.to <= t; });
      run.sort(function (a, b) { return edge(a) - edge(b) || b.to - a.to || pens.indexOf(a) - pens.indexOf(b); });
      if (run.length) run[0].gone = t;
    }
  });
  return out;
}
function gmScored(p, S) {   // penalty.scored: 1 when either team scored while it ran, null when the times can't tell
  var from = gmMs(p.time), to = from - p.min * 60000, near = GM.d.goals.filter(function (g) { return g.period === p.period; });
  if (from === null || !p.period) return GM.d.goals.some(function (g) { return !p.period || !g.period || g.period === p.period; }) ? null : 0;
  if (near.some(function (g) { var t = gmMs(g.time); return t !== null && (t < from && t > to || (t === from || t === to) && S[g.k].st === (g.side === p.side ? 'SH' : 'PP')); })) return 1;
  return near.some(function (g) { return gmMs(g.time) === null; }) ? null : 0;
}
function gmScore(side) { return GM.d.goals.filter(function (g) { return g.side === side; }).length; }

// ---------------------------------------------------------------- the page
function gmPage() {
  document.getElementById('app').innerHTML = "<div id='ns' class='gm'><div class='page-head'><h1>Record a game</h1><p>Enter the goalies, shots, penalties, and goals of one game. " +
    'Then download the SQL and send it to the maintainer, who adds it to the database. Nothing on this page changes the site.</p></div>' + mgTabs('game') +
    "<section class='card ns-card' id='gm-game'></section><div class='gm-sides' id='gm-sides'></div><section class='card ns-card' id='gm-pens'></section><section class='card ns-card' id='gm-goals'></section>" +
    "<section class='card ns-card' id='gm-out' aria-live='polite'></section></div>";
  var root = document.getElementById('ns');
  root.addEventListener('click', gmClick); root.addEventListener('input', gmInput); root.addEventListener('change', gmChange); root.addEventListener('keydown', gmKeydown);
  gmDrawAll(true);
}
function gmDrawAll(first) { gmDrawGame(); gmDrawSides(); gmDrawRows(); gmCheck(first); }
function gmOpt(v, label, sel) { return "<option value='" + esc(v) + "'" + (v === sel ? ' selected' : '') + '>' + esc(label) + '</option>'; }
// The referees and scorekeepers: d[field] is the name as typed; a player new to this game may be one too
var GM_OFF = [['referee1', 'Referee'], ['referee2', 'Second referee'], ['scorekeeper1', 'Scorekeeper'], ['scorekeeper2', 'Second scorekeeper'], ['scorekeeper3', 'Third scorekeeper']];
function gmOfficial(f) {   // the name in the database's spelling; '' for an empty field, null when nobody has that name
  var n = nsClean(GM.d[f] || ''); if (!n) return '';
  var isNew = [1, 2].some(function (s) { return GM.d.subs[s].some(function (p) { return p.isNew && p.name === n && gmUses(s, n); }); });
  return GM.book.folds[fold(n)] || (isNew ? n : null);
}
function gmOfficials(role) { return GM_OFF.filter(function (o) { return o[0].indexOf(role) === 0; }).map(function (o) { return gmOfficial(o[0]); }).filter(Boolean); }
function gmDrawGame() {
  var d = GM.d, t = function (sel) { return "<option value=''>Pick</option>" + GM.teams.map(function (x) { return "<option value='" + x.id + "'" + (x.id === sel ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join(''); };
  var spare = GM.games.some(function (g) { return g.season === d.sid && g.championship === 1; });
  document.getElementById('gm-game').innerHTML = "<h2>Game</h2><div class='ns-fields'><label class='ns-wide'>Which game<select id='gm-pick' data-pick></select></label></div>" +
    "<div class='ns-fields gm-when'>" + (d.id ? '' : (GM.open.length > 1 ? "<label class='ns-wide'>Season<select id='gm-sid' data-f='sid'>" + GM.open.map(function (s) { return "<option value='" + s.id + "'" + (s.id === d.sid ? ' selected' : '') + '>' + esc(seasonLabel(s)) + '</option>'; }).join('') + '</select></label>' : '') +
      "<label class='gm-n'>Week<input type='number' min='1' id='gm-week' data-f='week' value='" + esc(d.week || '') + "'></label><label class='gm-n'>Game<input type='number' min='1' id='gm-gameno' data-f='game' value='" + esc(d.game || '') + "'></label>" +
      "<label class='ns-wide'>Home<select id='gm-home' data-f='home'>" + t(d.home) + "</select></label><label class='ns-wide'>Away<select id='gm-away' data-f='away'>" + t(d.away) + '</select></label>') +
    "<label class='gm-date'>Date<input type='date' id='gm-date' data-f='date' value='" + esc(d.date) + "'></label><label class='gm-date'>Time<input type='time' id='gm-time' data-f='time' value='" + esc(d.time) + "'></label>" +
    "<label class='ns-wide'>Rink<select id='gm-rink' data-f='rink'>" + gmOpt('', 'Not set', d.rink) + GM.rinks.map(function (r) { return gmOpt(r, r, d.rink); }).join('') + '</select></label></div>' +
    "<div class='gm-checks'>" + (spare ? '' : "<label><input type='checkbox' id='gm-champ' data-f='champ'" + (d.champ ? ' checked' : '') + '> Championship game</label>') + '</div>' + (d.champ ? "<p class='ns-hint'>The winner is marked as the season's champion. Add them to champions.xlsx too.</p>" : '') +
    "<h3 class='gm-h3'>Referees and scorekeepers</h3><div class='ns-fields gm-off'>" + GM_OFF.map(function (o) { return "<label class='ns-wide'>" + o[1] + "<input type='text' id='gm-" + o[0] + "' data-f='" + o[0] + "' value='" + esc(d[o[0]] || '') + "' autocomplete='off' spellcheck='false'></label>"; }).join('') + "</div><p class='ns-hint'>Leave empty what you don\u2019t know.</p>";
  GM_OFF.forEach(function (o) {
    var el = document.getElementById('gm-' + o[0]);
    attachSuggest(el, function () { return GM.book.players.map(function (p) { return { value: p.name, note: p.last }; }); }, function (v) { el.value = GM.d[o[0]] = v; gmCheck(); });
  });
}
function gmPickHtml() {   // the games on the schedule without a result, the drafts of others, and a new one
  var d = GM.d, nm = {}; GM.open.forEach(function (s) { gmTeamsOf(s.id).forEach(function (x) { nm[x.id] = x.name; }); });
  var line = function (g, x) { return gmSpot(g) + (g.date ? ' (' + matchTitle(null, g.date, null) + ')' : '') + ': ' + (nm[g.home] || '?') + ' against ' + (nm[g.away] || '?') + (x || ''); };
  var todo = GM.games.filter(function (g) { return !g.played; }), own = Object.keys(GM.s.d).map(function (k) { return GM.s.d[k]; }).filter(function (x) { return !x.id && x.key !== d.key; });
  if (!d.id) own.push(d);
  return (todo.length ? "<optgroup label='On the schedule'>" + todo.map(function (g) { return gmOpt(String(g.id), line(g, GM.s.d[g.id] ? ', draft' : ''), d.key); }).join('') + '</optgroup>' : '') +
    "<optgroup label='Not on the schedule'>" + own.map(function (x) { return gmOpt(x.key, x === d && !GM.s.d[d.key] ? 'A new game' : line(x, ', draft'), d.key); }).join('') + (GM.s.d[d.key] || d.id ? gmOpt('new', own.length ? 'Another new game' : 'A new game', d.key) : '') + '</optgroup>';
}
// The players to pick from: the team's roster, its substitutes, and the placeholders that fit
function gmPeople(side, sel, o) {
  var t = gmTeam(side), subs = GM.d.subs[side].map(function (p) { return p.name; }), ros = (t ? gmRoster(t.id) : []).filter(function (n) { return subs.indexOf(n) < 0; });
  var L = function (a) { return a.map(function (n) { return gmOpt(n, n, sel); }).join(''); }, extra = (o.bench ? gmOpt('BENCH', 'Bench penalty', sel) : '') + (o.unknown ? gmOpt('UNKNOWN', 'Unknown player', sel) : '') + (t ? gmOpt('+', 'Add a substitute\u2026', sel) : '');
  var known = !sel || ros.indexOf(sel) >= 0 || subs.indexOf(sel) >= 0 || sel === 'BENCH' && o.bench || sel === 'UNKNOWN' && o.unknown;
  return gmOpt('', o.none || 'Pick', sel) + (known ? '' : gmOpt(sel, sel, sel)) + (ros.length ? "<optgroup label='" + esc(t.name) + "'>" + L(ros) + '</optgroup>' : '') +
    (subs.length ? "<optgroup label='Substitutes'>" + L(subs) + '</optgroup>' : '') + (extra ? "<optgroup label='Other'>" + extra + '</optgroup>' : '');
}
function gmRoster(id) {
  GM.ros = GM.ros || {};
  return GM.ros[id] = GM.ros[id] || q('SELECT p.name FROM roster r JOIN player p ON p.id = r.player WHERE r.team = ? ORDER BY p.name', [id]).map(function (r) { return r.name; });
}
function gmDot(side) { var t = gmTeam(side); return "<i class='ns-dot' style='background:" + (t ? teamColor(t.color) : 'transparent') + "'></i>"; }
function gmAt(l, r, f) { return "id='gm-" + l + r.k + '-' + f + "' data-l='" + l + "' data-k='" + r.k + "' data-f='" + f + "'"; }
function gmDrawSides() {
  var d = GM.d, P = gmAll();
  document.getElementById('gm-sides').innerHTML = [1, 2].map(function (side) {
    var net = d.net.filter(function (n) { return n.side === side; }), name = gmTeamName(side);
    return "<section class='card ns-team' data-side='" + side + "'><div class='gm-side-top'>" + gmDot(side) + '<h2>' + esc(name) + "</h2><b class='gm-score' data-score='" + side + "' aria-label='Goals'></b></div>" +
      "<div class='gm-scroll'><table class='gm-net' style='min-width:" + (172 + 66 * P.length) + "px'><thead><tr><th>Goalie</th>" + P.map(function (p) { return '<th>Period ' + p + (p > 2 && p === d.periods ? "<button type='button' class='ns-x' data-do='period-del' title='Remove period " + p + "' aria-label='Remove period " + p + "'>&times;</button>" : '') + '</th>'; }).join('') + '<th></th></tr></thead><tbody>' + net.map(function (n) {
        return "<tr><td><select aria-label='Goalie, " + esc(name) + "' " + gmAt('net', n, 'who') + '>' + gmPeople(side, n.who, { unknown: true }) + '</select></td>' + P.map(function (p) {
          return "<td><input type='number' min='0' inputmode='numeric' aria-label='Shots faced in " + gmPeriod(p) + "' " + gmAt('net', n, 'sh' + p) + " value='" + esc(gmSh(n, p)) + "'></td>";
        }).join('') + '<td>' + (d.periods < 6 ? "<button type='button' class='ns-x' id='gm-more" + n.k + "' data-do='period-add' title='Add a period' aria-label='Add a period'>+</button>" : '') + (net.length > 1 ? "<button type='button' class='ns-x' data-do='row-del' data-l='net' data-k='" + n.k + "' aria-label='Remove this goalie'>&times;</button>" : '') + '</td></tr>';
      }).join('') + "</tbody></table></div><p class='ns-hint'>Shots this goalie faced, goals included. Leave a period empty if the shots weren't counted. Press + if the game had another period. <button type='button' class='ns-tag' data-do='net-add'>Add another goalie</button></p>" +
      "<h3 class='gm-h3'>Substitutes</h3>" + (d.subs[side].length ? "<ul class='ns-roster'>" + d.subs[side].map(function (p) {
        return "<li><span class='ns-name'>" + esc(p.name) + (p.isNew ? " <small class='ns-new'>new</small>" : '') + "</span><button type='button' class='ns-x' data-do='sub-del' data-p='" + esc(p.name) + "' aria-label='Remove " + esc(p.name) + "'>&times;</button></li>";
      }).join('') + '</ul>' : '') + GM.ask[side].map(function (n) {
        var x = " data-p='" + esc(n) + "'", sim = nsSimilar(n, GM.book.players);
        return "<div class='ns-ask'><p><b>" + esc(n) + '</b> is not in the database.' + (sim.length ? ' Did you mean:' : '') + '</p><div>' + sim.map(function (s) { return "<button type='button' class='ns-tag' data-do='ask-use'" + x + " data-use='" + esc(s) + "'>" + esc(s) + '</button>'; }).join('') +
          "<button type='button' class='ns-tag strong' data-do='ask-new'" + x + ">Add as a new player</button><button type='button' class='ns-x' data-do='ask-del'" + x + '>Skip</button></div></div>';
      }).join('') + "<div class='ns-add'><input type='text' id='gm-sub" + side + "' data-add aria-label='Add a substitute to " + esc(name) + "' placeholder='Add a player who isn\u2019t on the roster' autocomplete='off' spellcheck='false'><button type='button' class='card-btn ghost' data-do='sub-add'>Add</button></div></section>";
  }).join('');
  [1, 2].forEach(function (side) { attachSuggest(document.getElementById('gm-sub' + side), function () { return GM.book.players.map(function (p) { return { value: p.name, note: p.last }; }); }, function (v) { gmAddSub(side, v); }); });
}
function gmPeriods(sel) { return "<option value=''>?</option>" + gmAll().map(function (p) { return "<option value='" + p + "'" + (p === sel ? ' selected' : '') + '>' + p + '</option>'; }).join(''); }
function gmCell(label, cls, html) { return "<label class='" + cls + "'><span>" + label + '</span>' + html + '</label>'; }
function gmGoalieOpts(r, side) {
  if (r.en) return gmOpt('', 'Empty net', '');
  var now = gmGoalie(r, side), L = GM.d.net.filter(function (n) { return n.side === side && n.who; }).map(function (n) { return n.who; }); if (now && now !== GM_NONE && L.indexOf(now) < 0) L.push(now);
  return (now ? '' : gmOpt('', 'Pick', '')) + L.map(function (n) { return gmOpt(n, n, now); }).join('') + gmOpt(GM_NONE, 'Not recorded', now);
}
function gmStHtml(g, s) {
  return s.opts.length === 1 ? "<b class='gm-st' title='" + GM_ST[s.st] + ", from the penalties'>" + s.st + '</b>' : "<select aria-label='Strength' " + gmAt('goals', g, 'st') + '>' + s.opts.map(function (o) { return gmOpt(o, o, s.st); }).join('') + '</select>';
}
function gmDrawRows() {
  var d = GM.d, S = gmStrengths(), side = function (l, r) { return gmCell('Team', 'gm-team', '<select ' + gmAt(l, r, 'side') + '>' + [1, 2].map(function (s) { return "<option value='" + s + "'" + (s === r.side ? ' selected' : '') + '>' + esc(gmTeamName(s)) + '</option>'; }).join('') + '</select>'); };
  var clock = function (l, r) { return gmCell('Period', 'gm-p', '<select ' + gmAt(l, r, 'period') + '>' + gmPeriods(r.period) + '</select>') + gmCell('Clock', 'gm-c', "<input type='text' placeholder='12:34' autocomplete='off' " + gmAt(l, r, 'time') + " value='" + esc(r.time) + "'>"); };
  var del = function (l, r, what) { return "<button type='button' class='ns-x gm-del' data-do='row-del' data-l='" + l + "' data-k='" + r.k + "' aria-label='Remove this " + what + "'>&times;</button>"; };
  var add = function (l, what) { return "<div class='ns-btns'>" + [1, 2].map(function (s) { return "<button type='button' class='card-btn ghost gm-add' id='gm-add-" + l + s + "' data-do='" + l + "-add' data-s='" + s + "'>" + gmDot(s) + 'Add a ' + what + ', ' + esc(gmTeamName(s)) + '</button>'; }).join('') + '</div>'; };
  document.getElementById('gm-pens').innerHTML = "<h2>Penalties</h2><p class='ns-hint'>The clock is the time left in the period, as on the scoreboard. The goals below get their strength from these penalties.</p>" + d.pens.map(function (p) {
    return "<div class='gm-row gm-pen' role='group' aria-label='Penalty'>" + clock('pens', p) + side('pens', p) + gmCell('Player', '', '<select ' + gmAt('pens', p, 'who') + '>' + gmPeople(p.side, p.who, { unknown: true, bench: true }) + '</select>') +
      gmCell('Penalty', '', '<select ' + gmAt('pens', p, 'foul') + '>' + gmOpt('', 'Pick', p.foul) + GM.fouls.map(function (f) { return gmOpt(f, f.charAt(0) + f.slice(1).toLowerCase(), p.foul); }).join('') + '</select>') +
      gmCell('Minutes', 'gm-p', '<select ' + gmAt('pens', p, 'min') + '>' + [2, 4, 5, 10].map(function (m) { return '<option' + (m === p.min ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select>') +
      gmCell('Served by', '', '<select ' + gmAt('pens', p, 'server') + '>' + gmPeople(p.side, p.server, { none: 'The same player' }) + '</select>') +
      gmCell('Own goalie', '', '<select ' + gmAt('pens', p, 'goalie') + '>' + gmGoalieOpts(p, p.side) + '</select>') + del('pens', p, 'penalty') + '</div>';
  }).join('') + add('pens', 'penalty');
  document.getElementById('gm-goals').innerHTML = "<h2>Goals</h2><p class='ns-hint'>Any order is fine: they are sorted by the clock. EV is even strength, PP a power play, and SH short-handed.</p>" + d.goals.map(function (g) {
    return "<div class='gm-row gm-goal' role='group' aria-label='Goal'>" + clock('goals', g) + side('goals', g) + gmCell('Goal by', '', '<select ' + gmAt('goals', g, 'who') + '>' + gmPeople(g.side, g.who, { unknown: true }) + '</select>') +
      gmCell('First assist', '', '<select ' + gmAt('goals', g, 'a1') + '>' + gmPeople(g.side, g.a1, { none: 'None', unknown: true }) + '</select>') + gmCell('Second assist', '', '<select ' + gmAt('goals', g, 'a2') + '>' + gmPeople(g.side, g.a2, { none: 'None', unknown: true }) + '</select>') +
      gmCell('Against', '', '<select ' + gmAt('goals', g, 'goalie') + (g.en ? ' disabled' : '') + '>' + gmGoalieOpts(g, 3 - g.side) + '</select>') + gmCell('Empty net', 'gm-en', "<input type='checkbox' " + gmAt('goals', g, 'en') + (g.en ? ' checked' : '') + '>') +
      "<div class='gm-str'><span>Strength</span><div data-st='" + g.k + "'>" + gmStHtml(g, S[g.k]) + '</div></div>' + del('goals', g, 'goal') + '</div>';
  }).join('') + add('goals', 'goal');
}
// Brings the scores, the goalies, and the strengths up to date in place, so that nothing moves under the pointer
function gmRefresh() {
  var S = gmStrengths(), put = function (el, html) { if (el && el.getAttribute('data-html') !== html) { el.innerHTML = html; el.setAttribute('data-html', html); } };
  put(document.getElementById('gm-pick'), gmPickHtml());
  [1, 2].forEach(function (s) { document.querySelector('[data-score="' + s + '"]').textContent = gmScore(s); });
  GM.d.goals.forEach(function (g) { put(document.querySelector('[data-st="' + g.k + '"]'), gmStHtml(g, S[g.k])); var el = document.getElementById('gm-goals' + g.k + '-goalie'); el.disabled = g.en; put(el, gmGoalieOpts(g, 3 - g.side)); });
  GM.d.pens.forEach(function (p) { put(document.getElementById('gm-pens' + p.k + '-goalie'), gmGoalieOpts(p, p.side)); });
}

// ---------------------------------------------------------------- what the reader does
function gmRow(el) { var l = el.getAttribute('data-l'), k = +el.getAttribute('data-k'); return l ? GM.d[l].filter(function (r) { return r.k === k; })[0] : null; }
function gmClick(e) {
  var b = e.target.closest('[data-do]'); if (!b) return;
  var d = GM.d, act = b.getAttribute('data-do'), box = b.closest('[data-side]'), side = box ? +box.getAttribute('data-side') : +b.getAttribute('data-s'), n = b.getAttribute('data-p'), l = b.getAttribute('data-l');
  var unask = function () { GM.ask[side] = GM.ask[side].filter(function (a) { return a !== n; }); };
  if (act === 'pens-add' || act === 'goals-add') {
    var L = act === 'pens-add' ? d.pens : d.goals, last = L[L.length - 1], r = { k: gmNext(), side: side, period: last ? last.period : 1, time: '', who: '', goalie: '' };
    if (act === 'pens-add') { r.server = r.foul = ''; r.min = 2; } else { r.a1 = r.a2 = r.st = ''; r.en = false; }
    L.push(r); gmDrawRows(); document.getElementById('gm-' + act.slice(0, -4) + r.k + '-time').focus();
  }
  else if (act === 'net-add') { d.net.push({ k: gmNext(), side: side, who: '', sh: {} }); gmDrawSides(); }
  else if (act === 'period-add') { d.periods++; nsKeepFocus(function () { gmDrawSides(); gmDrawRows(); }); }
  else if (act === 'period-del') {
    var P = d.periods, on = d.goals.concat(d.pens).filter(function (x) { return x.period === P; }), sh = d.net.some(function (x) { return gmSh(x, P) !== ''; });
    if ((on.length || sh) && !confirm('Remove period ' + P + '? Its shots are cleared, and its goals and penalties are left without a period.')) return;
    on.forEach(function (x) { x.period = null; }); d.net.forEach(function (x) { delete x.sh[P]; }); d.periods--; gmDrawSides(); gmDrawRows();
  }
  else if (act === 'row-del') { d[l] = d[l].filter(function (r) { return r.k !== +b.getAttribute('data-k'); }); if (l === 'net') gmDrawSides(); gmDrawRows(); }
  else if (act === 'sub-add') { gmAddSub(side, document.getElementById('gm-sub' + side).value); return; }
  else if (act === 'sub-del') {
    if (gmUses(side, n) && !confirm(n + ' is named in this game. Remove them and clear those places?')) return;
    d.subs[side] = d.subs[side].filter(function (p) { return p.name !== n; }); gmClearNames(side, function (x) { return x === n; }); gmDrawSides(); gmDrawRows();
  }
  else if (act === 'ask-del') { unask(); gmDrawSides(); }
  else if (act === 'ask-use') { unask(); gmAddSub(side, b.getAttribute('data-use')); return; }
  else if (act === 'ask-new') { unask(); d.subs[side].push({ name: n, isNew: true }); gmDrawSides(); gmDrawRows(); }
  else if (act === 'reset') { if (!confirm('Clear everything entered for this game?')) return; var left = gmStore(); delete left.d[d.key]; delete left.at; gmKeep(left); renderNewGame(d.id ? d.key : ''); return; }
  else if (act === 'sql') { var x = gmRun(); if (x) { x.db.close(); nsSave(gmFile() + '.sql', x.sql, 'application/sql'); } return; }
  else if (act === 'db') { var y = gmRun(); if (y) { var bytes = y.db.export(); y.db.close(); nsSave('stats.sdb', bytes, 'application/vnd.sqlite3'); } return; }
  else if (act === 'preview') {
    var z = gmRun(); if (z) nsShowPreview(z.db, esc(gmSpot(d).toLowerCase()) + ' recorded', '#manage/game/' + d.key, '#season/' + d.sid + '/matches/week-' + d.week + '/game-' + d.game); return;
  }
  else return;
  gmCheck();
}
// The places a side's players are named in: [row, field]
function gmPlaces(side) {
  var d = GM.d, out = [], put = function (r, F) { F.forEach(function (f) { out.push([r, f]); }); };
  d.net.forEach(function (r) { if (r.side === side) put(r, ['who']); });
  d.pens.forEach(function (r) { if (r.side === side) put(r, ['who', 'server', 'goalie']); });
  d.goals.forEach(function (r) { put(r, r.side === side ? ['who', 'a1', 'a2'] : ['goalie']); });
  return out;
}
function gmUses(side, name) { return gmPlaces(side).some(function (x) { return x[0][x[1]] === name; }); }
function gmClearNames(side, test) { gmPlaces(side).forEach(function (x) { if (x[0][x[1]] && test(x[0][x[1]])) x[0][x[1]] = ''; }); }
function gmAddSub(side, raw) {
  var n = nsClean(raw); if (!n) return;
  var known = GM.book.folds[fold(n)], t = gmTeam(side), here = GM.d.subs[side].some(function (p) { return fold(p.name) === fold(n); }) || (known && t && gmRoster(t.id).indexOf(known) >= 0);
  if (!here) { if (known) GM.d.subs[side].push({ name: known, isNew: false }); else if (!GM.ask[side].some(function (a) { return fold(a) === fold(n); })) GM.ask[side].push(n); }
  gmDrawSides(); gmDrawRows(); gmCheck(); document.getElementById('gm-sub' + side).focus();
}
function gmInput(e) {   // text and numbers, as they are typed
  var el = e.target, f = el.getAttribute('data-f'), r = gmRow(el); if (!f || el.tagName === 'SELECT' || el.type === 'checkbox') return;
  if (r && f.slice(0, 2) === 'sh') r.sh[+f.charAt(2)] = el.value === '' ? '' : Number(el.value);
  else (r || GM.d)[f] = f === 'week' || f === 'game' ? (el.value === '' ? null : Number(el.value)) : el.value;
  gmCheck();
}
function gmChange(e) {
  var el = e.target, d = GM.d, f = el.getAttribute('data-f'), r = gmRow(el), v = el.value;
  if (el.hasAttribute('data-pick')) { location.hash = '#manage/game/' + v; return; }
  if (!f) return;
  if (f === 'time' && r) { var ms = gmMs(v); if (ms !== null && !isNaN(ms)) r.time = el.value = gmTime(ms); return; }   // only tidied: a redraw here would swallow the click that left the field
  if (el.tagName !== 'SELECT' && el.type !== 'checkbox') return;
  if (v === '+') { el.value = r[f]; var add = document.getElementById('gm-sub' + r.side); add.focus(); add.scrollIntoView({ block: 'center' }); return; }
  if (el.type === 'checkbox') v = el.checked; else if (['side', 'period', 'min', 'home', 'away', 'sid'].indexOf(f) >= 0) v = v === '' ? null : Number(v);
  if (r) {
    r[f] = v;
    if (f === 'side') { r.goalie = r.who = ''; if (r.a1) r.a1 = ''; if (r.a2) r.a2 = ''; if (r.server) r.server = ''; nsKeepFocus(gmDrawRows); }
    if (el.getAttribute('data-l') === 'net') gmDrawRows();
  } else {
    d[f] = v;
    if (f === 'sid') { GM.teams = gmTeamsOf(v); d.home = d.away = null; [1, 2].forEach(gmLeave); gmNextSpot(d); }
    if (f === 'home' || f === 'away') gmLeave(f === 'home' ? 1 : 2);
    if (f !== 'rink') nsKeepFocus(function () { gmDrawGame(); gmDrawSides(); gmDrawRows(); });
  }
  gmCheck();
}
function gmLeave(side) {   // another team took this side: the names of the old one go, its substitutes and the placeholders stay
  var subs = GM.d.subs[side].map(function (p) { return p.name; });
  gmClearNames(side, function (n) { return subs.indexOf(n) < 0 && isPlayer(n); });
}
function gmKeydown(e) {
  if (e.key !== 'Enter' || !e.target.hasAttribute('data-add') || !e.target.value.trim()) return;
  e.preventDefault(); gmAddSub(+e.target.closest('[data-side]').getAttribute('data-side'), e.target.value);
}

// ---------------------------------------------------------------- what is wrong, what is missing, and what looks odd
// bad: entries the database would refuse, or that contradict each other; todo: what it can't do without; odd: it takes these as they are
function gmProblems() {
  var d = GM.d, bad = [], todo = [], odd = [], S = gmStrengths(), whole = function (n) { return n >= 1 && Math.floor(n) === n; }, T = gmTeamName;
  if (!d.home || !d.away) todo.push('Pick both teams.'); else if (d.home === d.away) bad.push('A team can\'t play itself.');
  if (!whole(d.week) || !whole(d.game)) todo.push('Give the game a week and a game number.');
  else if (!d.id) {
    var at = GM.games.filter(function (g) { return g.season === d.sid && g.week === d.week && g.game === d.game; })[0];
    if (at) bad.push(gmSpot(d) + (at.played ? ' is already recorded.' : ' is on the schedule with other teams. Pick it in the list, or use another number.'));
  }
  if (!d.date) odd.push('The game has no date.');
  else {
    if (d.date > todayIso()) odd.push('The date is in the future.');
    [d.home, d.away].forEach(function (t, i) { if (t && GM.games.some(function (g) { return g.id !== d.id && g.date === d.date && (g.home === t || g.away === t); })) odd.push(T(i + 1) + ' already has a game on ' + matchTitle(null, d.date, null) + '.'); });
  }
  if (GM.ask[1].length + GM.ask[2].length) odd.push(nsList(GM.ask[1].concat(GM.ask[2])) + ' will be left out: answer the question under Substitutes to add them.');
  [1, 2].forEach(function (s) { d.subs[s].forEach(function (p) {
    if (p.isNew && !isPlayer(p.name)) bad.push('Write ' + p.name + ' with small letters too: names in capitals are placeholders on this site.');
    if (!gmUses(s, p.name)) odd.push(p.name + ' is a substitute without a goal, assist, penalty, or time in net, so the database can\'t show that they played.');
  }); });
  GM_OFF.forEach(function (o) {
    var n = gmOfficial(o[0]); if (n !== null) return;
    var sim = nsSimilar(nsClean(d[o[0]]), GM.book.players);
    bad.push(o[1] + ': ' + nsClean(d[o[0]]) + ' is not in the database.' + (sim.length ? ' Did you mean ' + sim.slice(0, 3).join(' or ') + '?' : ' Pick a name from the list, or leave the field empty.'));
  });
  ['referee', 'scorekeeper'].forEach(function (role) {
    var L = gmOfficials(role); if (L.some(function (n, i) { return L.indexOf(n) < i; })) bad.push('The same person is entered twice as ' + role + '.');
    L.forEach(function (n, i) { if (L.indexOf(n) === i && (gmUses(1, n) || gmUses(2, n))) odd.push(n + ' is a ' + role + ' and also played in this game.'); });
  });
  // goals and penalties, named by where they are on the clock
  var spot = function (what, r, i) { var ms = gmMs(r.time); return what + (ms !== null && !isNaN(ms) && r.period ? ' at ' + gmTime(ms) + ' of ' + gmPeriod(r.period) : ' ' + (i + 1) + ' in the list'); };
  var timing = function (what, r, i) {
    var ms = gmMs(r.time), at = spot(what, r, i);
    if (!r.period) odd.push(at + ' has no period.');
    if (isNaN(ms)) bad.push(at + ': the clock can\'t be read. Write it like 12:34.');
    else if (ms === null) odd.push(at + ' has no time.' + (what === 'Penalty' ? ' The strength of the goals can\'t be checked without it.' : ' It stays where it is in the list.'));
    else if (ms > 25 * 60000) odd.push(at + ': that is more than 25 minutes left in a period.');
  };
  d.pens.forEach(function (p, i) {
    timing('Penalty', p, i); var at = spot('Penalty', p, i);
    if (!p.who) todo.push(at + ': pick the player.'); if (!p.foul) todo.push(at + ': pick the penalty.');
    if (gmGoalies(p.side).length && !gmGoalie(p, p.side)) odd.push(at + ' is saved without the goalie of ' + T(p.side) + '. Pick one if you know it.');
  });
  var both = {};
  d.goals.forEach(function (g, i) {
    timing('Goal', g, i); var at = spot('Goal', g, i), go = gmGoalie(g, 3 - g.side), dup = function (a, b) { return a && a === b && a !== 'UNKNOWN'; };
    if (!g.who) todo.push(at + ': pick who scored.');
    if (g.a2 && !g.a1) bad.push(at + ' has a second assist but no first.');
    if (dup(g.a1, g.who) || dup(g.a2, g.who)) bad.push(at + ': a player can\'t assist their own goal.'); if (dup(g.a1, g.a2)) bad.push(at + ': both assists are the same player.');
    if (dup(g.a1, go) || dup(g.a2, go)) bad.push(at + ': the goalie scored on can\'t have an assist.');
    if (!go) odd.push(at + ' is saved without a goalie. Pick one, or mark it as an empty net.');
    else if (go !== GM_NONE && go !== 'UNKNOWN' && g.period) { var x = go + '|' + g.period; if (both[x] && both[x] !== g.side) bad.push(go + ' can\'t be scored on by both teams in ' + gmPeriod(g.period) + '.'); both[x] = g.side; }
    if (!S[g.k].sure) odd.push(at + ' is entered as ' + S[g.k].st + '. Check it: ' + (S[g.k].opts.length === 2 ? 'a penalty starts or ends at that exact second.' : 'the penalty times can\'t settle it.'));
  });
  // shots against goals
  var seen = {}, blank = [];
  d.net.forEach(function (n) {
    var P = gmAll(), any = P.some(function (p) { return gmSh(n, p) !== ''; }), key = n.side + '|' + n.who;
    if (!n.who) { if (any) todo.push('Pick the goalie of ' + T(n.side) + ' who faced those shots.'); else if (d.net.filter(function (x) { return x.side === n.side; }).length === 1) odd.push('No goalie for ' + T(n.side) + '.'); return; }
    if (seen[key]) odd.push(n.who + ' is listed twice for ' + T(n.side) + '.'); seen[key] = true;
    P.forEach(function (p) {
      var sh = gmSh(n, p), ga = d.goals.filter(function (g) { return g.side !== n.side && g.period === p && gmGoalie(g, n.side) === n.who; }).length;
      if (sh !== '' && !(sh >= 0 && Math.floor(sh) === sh)) bad.push(n.who + ': shots must be whole numbers.');
      else if (sh !== '' && sh < ga) odd.push(n.who + ' let in ' + nsPlural(ga, 'goal') + ' in ' + gmPeriod(p) + ' but faced ' + nsPlural(sh, 'shot') + '.');
      else if (sh !== '' && d.net.some(function (x) { return x !== n && x.who === n.who && x.who !== 'UNKNOWN' && x.side !== n.side && gmSh(x, p) !== '' && n.side === 1; })) odd.push(n.who + ' is in net for both teams in ' + gmPeriod(p) + '.');
      else if (sh === '' && (ga || !any)) blank.push(n.who + ' in ' + gmPeriod(p));
    });
  });
  if (blank.length) odd.push('No shots for ' + nsList(blank) + '.');
  if (d.champ && gmScore(1) === gmScore(2)) bad.push('The championship game needs a winner.');
  if (!d.goals.length) odd.push('No goals: the game goes in as a 0-0 tie.');
  return { bad: bad, todo: todo, odd: odd };
}
function gmCheck(first) {
  var d = GM.d, el = document.getElementById('gm-out'), P = gmProblems(), ok = !P.bad.length && !P.todo.length, wasOpen = el.querySelector('details[open]');
  if (!first) gmSave();
  gmRefresh();
  var li = function (L) { return '<ul>' + L.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }, off = ok ? '' : ' disabled';
  el.innerHTML = '<h2>Check and download</h2><p><b>' + esc(gmTeamName(1)) + ' ' + gmScore(1) + ', ' + esc(gmTeamName(2)) + ' ' + gmScore(2) + '</b>: ' + nsPlural(d.goals.length, 'goal') + ', ' + nsPlural(d.pens.length, 'penalty', 'penalties') + '.</p>' +
    (P.bad.length ? "<div class='ns-bad'><h3>Errors</h3>" + li(P.bad) + '</div>' : '') + (P.todo.length ? "<div class='ns-odd'><h3>Still to fill in</h3>" + li(P.todo) + '</div>' : '') +
    (P.odd.length ? "<div class='ns-odd'><h3>Worth a look (you can download without changing these)</h3>" + li(P.odd) + '</div>' : '') +
    "<div class='ns-btns'><button type='button' class='card-btn' data-do='sql'" + off + ">Download SQL</button><button type='button' class='card-btn ghost' data-do='preview'" + off + ">Preview on the site</button>" +
    "<button type='button' class='card-btn ghost' data-do='db'" + off + ">Download updated database</button><button type='button' class='ns-x' data-do='reset'>Clear this game</button></div><p class='ns-bad' id='ns-run-msg'></p>" +
    "<p class='ns-hint'>The SQL is what the maintainer needs, one file for each game. The preview shows the site with this game added, in this browser only. The updated database is a full copy of stats.sdb with the SQL already run.</p>" +
    "<p class='ns-hint'>" + (GM.kept === false ? 'This browser does not keep drafts: finish before you close the page.' : 'Your draft is saved in this browser as you go, until the game is in the database.') + '</p>' +
    (ok ? '<details' + (wasOpen ? ' open' : '') + "><summary>Show the SQL</summary><pre class='ns-sql'>" + esc(gmSql()) + '</pre></details>' : '');
}

// ---------------------------------------------------------------- the SQL
// Built like nsSql(): the whole change is the body of a temporary trigger, so it is all or nothing, and rows are looked up by name.
function gmSql() {
  var d = GM.d, S = gmStrengths(), sea = GM.open.filter(function (s) { return s.id === d.sid; })[0], label = seasonLabel(sea) + ', ' + gmSpot(d).toLowerCase(), home = gmTeamName(1), away = gmTeamName(2);
  var out = [], rows = function (L) { return L.map(function (r) { return '    (' + r.map(nsQ).join(', ') + ')'; }).join(',\n'); }, add = function (note, sql) { out.push('  -- ' + note + '\n  ' + sql + ';'); };
  var stop = function (note, msg, where) { add(note, 'SELECT RAISE(ABORT, ' + nsQ(msg) + ')\n  WHERE ' + where); };
  var team = function (n) { return '(SELECT id FROM this_team WHERE name = ' + nsQ(n) + ')'; }, who = function (n) { return '(SELECT id FROM player WHERE name = r.column' + n + ')'; }, time = function (r) { var ms = gmMs(r.time); return ms === null ? null : gmTime(ms, true); };
  var goalie = function (r, side) { var g = gmGoalie(r, side); return g === GM_NONE ? null : g; };
  var fresh = {}, known = {}, name = function (n) { if (n && !fresh[n]) known[n] = true; };
  [1, 2].forEach(function (s) { d.subs[s].forEach(function (p) { if (p.isNew && gmUses(s, p.name)) fresh[p.name] = true; }); });
  var shots = []; gmAll().forEach(function (p) { d.net.forEach(function (n) { if (n.who && gmSh(n, p) !== '') shots.push([3 - n.side, n.who, p, gmSh(n, p)]); }); });
  var pens = d.pens.slice().sort(function (a, b) { return a.period - b.period || (gmMs(b.time) || 0) - (gmMs(a.time) || 0) || a.k - b.k; }).map(function (p) { return [p.side, p.who, p.server, goalie(p, p.side), p.foul, p.min, p.period, time(p), gmScored(p, S)]; });
  var goals = gmOrder().map(function (g) { var s = S[g.k].st; return [g.side, g.who, g.a1, g.a2, goalie(g, 3 - g.side), g.period, time(g), +(s === 'EV'), +(s === 'PP'), +(s === 'SH'), +g.en]; });
  shots.forEach(function (r) { name(r[1]); }); pens.forEach(function (r) { r.slice(1, 4).forEach(name); }); goals.forEach(function (r) { r.slice(1, 5).forEach(name); });
  var off = [['referee', 2], ['scorekeeper', 3]].reduce(function (a, x) { var L = gmOfficials(x[0]); L.forEach(name); for (var i = 0; i < x[1]; i++) if (L[i]) a.push([x[0] + (i + 1), L[i]]); return a; }, []);
  known = Object.keys(known).sort(); fresh = Object.keys(fresh);
  // checks
  stop('Both teams must be in the season', 'a team is not in ' + seasonLabel(sea) + ' under that name', '(SELECT COUNT(*) FROM this_team WHERE name IN (' + nsQ(home) + ', ' + nsQ(away) + ')) <> 2');
  stop('The game must not be recorded yet', label + ' is already recorded', 'EXISTS (SELECT 1 FROM match WHERE id = (SELECT id FROM this_match) AND played = 1)');
  if (d.id) stop('It must be on the schedule with these teams', label + ' is not on the schedule with these teams; make a new file', 'NOT EXISTS (SELECT 1 FROM match WHERE id = (SELECT id FROM this_match) AND home = ' + team(home) + ' AND away = ' + team(away) + ')');
  else stop('It must not be on the schedule either', label + ' is on the schedule now; make a new file', 'EXISTS (SELECT 1 FROM this_match)');
  if (known.length) stop('The players must be in the database under these names', 'a player is not in the database under that name', 'EXISTS (SELECT 1 FROM (VALUES\n' + rows(known.map(function (n) { return [n]; })) + '\n  ) AS r WHERE r.column1 NOT IN (SELECT name FROM player))');
  if (d.champ) stop('The season must not have a championship game yet', seasonLabel(sea) + ' already has a champion', 'EXISTS (SELECT 1 FROM match WHERE season = (SELECT id FROM this_season) AND championship = 1) OR EXISTS (SELECT 1 FROM team WHERE season = (SELECT id FROM this_season) AND champion = 1)');
  // changes
  if (fresh.length) add('Players new to the league (unless another game\'s file added them already)', 'INSERT INTO player (name)\n  SELECT r.column1 FROM (VALUES\n' + rows(fresh.map(function (n) { return [n]; })) + '\n  ) AS r WHERE r.column1 NOT IN (SELECT name FROM player)');
  var rink = '(SELECT id FROM rink WHERE name = ' + nsQ(d.rink) + ')';
  if (d.id) add('The game was played', 'UPDATE match SET played = 1, date = ' + nsQ(d.date) + ', time = ' + nsQ(d.time) + ', rink = ' + rink + ' WHERE id = (SELECT id FROM this_match)');
  else add('The game', 'INSERT INTO match (season, week, game, date, time, rink, home, away, played)\n  VALUES ((SELECT id FROM this_season), ' + [d.week, d.game, nsQ(d.date), nsQ(d.time), rink].join(', ') + ',\n    ' + team(home) + ', ' + team(away) + ', 1)');
  if (off.length) add('Referees and scorekeepers', 'UPDATE match SET ' + off.map(function (o) { return o[0] + ' = (SELECT id FROM player WHERE name = ' + nsQ(o[1]) + ')'; }).join(',\n    ') + '\n  WHERE id = (SELECT id FROM this_match)');
  if (d.champ) {
    add('It was the championship game', 'UPDATE match SET championship = (id = (SELECT id FROM this_match)) WHERE season = (SELECT id FROM this_season)');
    add('The champion', 'UPDATE team SET champion = 1 WHERE id = ' + team(gmScore(1) > gmScore(2) ? home : away));
  } else add('Not the championship game, if the season has had it', 'UPDATE match SET championship = 0 WHERE id = (SELECT id FROM this_match)\n    AND EXISTS (SELECT 1 FROM match WHERE season = (SELECT id FROM this_season) AND championship = 1)');
  var sides = 'team (1 ' + home + ', 2 ' + away + ')';
  if (shots.length) add('Shots: ' + sides + ' that took them, goalie who faced them, period, shots', 'INSERT INTO shot (match, team, goalie, period, SH)\n  SELECT (SELECT id FROM this_match), r.column1, ' + who(2) + ', r.column3, r.column4 FROM (VALUES\n' + rows(shots) + '\n  ) AS r');
  if (pens.length) add('Penalties, before the goals they are checked with: ' + sides + ', player, served by, own goalie, penalty, minutes, period, time left, goal scored during it',
    'INSERT INTO penalty (match, team, offender, server, goalie, foul, duration, period, time, scored)\n  SELECT (SELECT id FROM this_match), r.column1, ' + [2, 3, 4].map(who).join(', ') + ',\n    (SELECT id FROM foul WHERE call = r.column5), r.column6, r.column7, r.column8, r.column9 FROM (VALUES\n' + rows(pens) + '\n  ) AS r');
  if (goals.length) add('Goals in the order they were scored: ' + sides + ', scorer, first assist, second assist, goalie, period, time left, EV, PP, SH, EN',
    'INSERT INTO point (match, team, shooter, assist1, assist2, goalie, period, time, EV, PP, SH, EN)\n  SELECT (SELECT id FROM this_match), r.column1, ' + [2, 3, 4, 5].map(who).join(', ') + ',\n    r.column6, r.column7, r.column8, r.column9, r.column10, r.column11 FROM (VALUES\n' + rows(goals) + '\n  ) AS r');
  var n = function (t, x) { return '(SELECT COUNT(*) FROM ' + t + ' WHERE match = (SELECT id FROM this_match)' + (x || '') + ')'; };
  stop('Everything must have arrived', 'the game does not add up after the change', n('point', ' AND team = 1') + ' <> ' + gmScore(1) + '\n    OR ' + n('point', ' AND team = 2') + ' <> ' + gmScore(2) + '\n    OR ' + n('penalty') + ' <> ' + pens.length + '\n    OR ' + n('shot') + ' <> ' + shots.length);
  return '-- ' + label + ': ' + home + ' ' + gmScore(1) + ', ' + away + ' ' + gmScore(2) + '\n-- Made on ' + todayIso() + ' with the Record a game page of BB Dash ' + BB_VERSION + '.\n--\n' +
    '-- Run it once on the database:  sqlite3 db/stats.sdb < ' + gmFile() + '.sql\n-- It changes everything or nothing. The last line it prints says which.\n\n' +
    'CREATE TEMP TABLE game_change (go INTEGER);\nCREATE TEMP VIEW this_season AS SELECT id FROM season WHERE year = ' + sea.year + ' AND season = ' + sea.season + ' AND session = ' + sea.session + ';\n' +
    'CREATE TEMP VIEW this_team AS SELECT id, name FROM team WHERE season = (SELECT id FROM this_season);\nCREATE TEMP VIEW this_match AS SELECT id FROM match WHERE season = (SELECT id FROM this_season) AND week = ' + d.week + ' AND game = ' + d.game + ';\n\n' +
    'CREATE TEMP TRIGGER make_change AFTER INSERT ON game_change\nBEGIN\n' + out.join('\n\n') + '\nEND;\n\nINSERT INTO game_change VALUES (1);\n\n' +
    'SELECT CASE WHEN EXISTS (SELECT 1 FROM game_change) THEN ' + nsQ('Done: ' + label + ' is recorded.') + " ELSE 'Nothing was changed. The error above says why.' END AS result;\n" +
    'DROP TRIGGER make_change;\nDROP VIEW this_match;\nDROP VIEW this_team;\nDROP VIEW this_season;\nDROP TABLE game_change;\n';
}
function gmFile() { var s = GM.open.filter(function (x) { return x.id === GM.d.sid; })[0]; return slug(seasonName(s.season) + ' ' + s.year + ' session ' + s.session + ' week ' + GM.d.week + ' game ' + GM.d.game); }
function gmRun() { return nsRunSql(gmSql(), 'game'); }
