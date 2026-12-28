// ---------------------------------------------------------------- team and season profiles (#profile/teams/<id>, #profile/seasons/<id>)
// The Profile page's other two kinds. A team plays one season, so its page follows that season game by game: record and
// team numbers, charts, every game, the record against each opponent, the roster, and who set up whom. A season's page
// follows it week by week: standings, leaders, the assist network, and the pairs who scored most together. The data is
// that of the cards (teamData() and seasonData() in cards.js), so the two always agree. Older seasons have totals only.
function pfTabs(on) {
  return "<div class='pf-tabs'><nav class='card-tabs' aria-label='Kind of profile'>" + [['#profile', 'Players'], ['#profile/teams', 'Teams'], ['#profile/seasons', 'Seasons']].map(function (x) {
    return "<a href='" + x[0] + "'" + (x[1] === on ? " aria-current='page'" : '') + '>' + x[1] + '</a>';
  }).join('') + '</nav></div>';
}
function pfTile(v, k, s, formula) { return "<div class='pf-tile'" + (formula ? " title='Formula: " + esc(formula) + "'" : '') + "><div class='k'>" + k + "</div><div class='v'>" + v + '</div>' + (s ? "<div class='s'>" + s + '</div>' : '') + '</div>'; }
function pfPct(a, b, d) { return b ? (100 * a / b).toFixed(d || 0) + '%' : 'N/A'; }
function pfChips(styles, K) {   // the card's styles, linked to the glossary
  return styles.map(function (x, i) { return "<a class='pf-sig" + (i ? ' more' : '') + "' href='#reference/glossary/styles' title='" + esc(x[1] + formulaTip(K, x[0])) + "'>" + esc(x[0]) + '</a>'; }).join('');
}
function pfMatchLink(seasonId, g, html) { return "<a href='#season/" + seasonId + '/matches/week-' + g.week + '/game-' + g.game + "'>" + html + '</a>'; }
// A picker like the players': items are {id, value, note}, kind is teams or seasons
function pfPick(kind, one, open, place) {
  return "<div><div class='card-picker'><label for='pf-pick'>" + (open ? 'Open another ' + one : 'Pick a ' + one) + "</label><div class='card-pick-row'>" +
    "<input id='pf-pick' type='text' placeholder='" + place + "' autocomplete='off' spellcheck='false'>" +
    "<button type='button' class='card-btn' id='pf-go'>Open</button><button type='button' class='card-btn ghost' id='pf-random'>Random " + one + '</button></div>' +
    "<p class='card-msg' id='pf-msg' aria-live='polite'></p></div></div>";
}
function pfWirePick(kind, one, items) {
  var input = document.getElementById('pf-pick'), msg = document.getElementById('pf-msg'), by = keyBy(items, 'value');
  var open = function (it) { location.hash = '#profile/' + kind + '/' + it.id; };
  var typed = function () {
    var v = fold(input.value).trim(); if (!v) return;
    var exact = items.filter(function (x) { return fold(x.value) === v || fold(x.name) === v; }), part = items.filter(function (x) { return fold(x.value).indexOf(v) >= 0; });
    if (exact.length === 1) open(exact[0]);
    else if (part.length === 1) open(part[0]);
    else msg.textContent = part.length ? part.length + ' ' + kind + ' match "' + input.value.trim() + '". Pick one from the list.' : 'No ' + one + ' matches "' + input.value.trim() + '".';
  };
  attachSuggest(input, items, function (v) { open(by[v]); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); typed(); } });
  document.getElementById('pf-go').addEventListener('click', typed);
  document.getElementById('pf-random').addEventListener('click', function () { open(items[Math.floor(Math.random() * items.length)]); });
}
function pfTeamItems() {
  return teamData().list.map(function (t) { return { id: t.id, name: t.name, value: t.label, note: [t.record, t.role === 'Champion' ? 'Champions' : t.role ? 'Finalists' : ''].filter(Boolean).join(', ') }; });
}
function pfSeasonItems() {
  return seasonData().list.map(function (s) { return { id: s.id, name: s.name, value: s.label, note: s.champ ? 'Champions ' + s.champ.name : s.live ? 'In progress' : s.soon ? 'Upcoming' : '' }; });
}
// Pairs of players and the goals they made together, as bars. link: a Map from "id,id" to {n, by}
function pfDuos(link, player, show) {
  var name = function (p) { return "<a href='" + esc(cProfile(player[p])) + "'>" + esc(player[p]) + '</a>'; };
  var L = Array.from(link).map(function (x) { var k = x[0].split(',').map(Number), l = x[1]; return (l.by[k[1]] || 0) > (l.by[k[0]] || 0) ? [k[1], k[0], l] : [k[0], k[1], l]; })
    .sort(function (a, b) { return b[2].n - a[2].n || player[a[0]].localeCompare(player[b[0]], 'en') || player[a[1]].localeCompare(player[b[1]], 'en'); });
  if (!L.length) return "<p class='pf-muted'>No assisted goals yet.</p>";
  return "<ol class='pf-bars pf-duos'>" + L.map(function (x, i) {
    var l = x[2], tip = player[x[0]] + ' set up ' + (l.by[x[0]] || 0) + ', ' + player[x[1]] + ' set up ' + (l.by[x[1]] || 0);
    return '<li' + (i >= show ? " class='pf-more' hidden" : '') + "><span class='pf-bar-k'>" + name(x[0]) + ' and ' + name(x[1]) + "</span><span class='pf-bar-t' data-tip='" + esc(tip) + "'><i style='width:" +
      Math.max(3, Math.round(100 * l.n / L[0][2].n)) + "%'></i></span><span class='pf-bar-v'>" + l.n + '</span></li>';
  }).join('') + '</ol>' + (L.length > show ? "<button type='button' class='card-clear pf-showall'>Show all " + L.length + '</button>' : '');
}

// ---------------------------------------------------------------- shots, penalties and power-play goals per game and side
// shot.team is the goalie's own side up to Winter 2018 (season 25) and the shooting side after that; see DATA_ISSUES.md.
// SF and SA are null unless the game has shots for both sides. Keys are "match,side" (1 = home).
function pfGameStats() {
  if (BB.pfGames) return BB.pfGames;
  var by = {}, at = function (m, s) { var k = m + ',' + s; return by[k] = by[k] || { SF: null, PEN: 0, PIM: 0, PPG: 0, A: 0 }; };
  q('SELECT s.match, CASE WHEN m.season <= 25 THEN 3 - s.team ELSE s.team END AS side, SUM(s.SH) AS n FROM shot AS s JOIN match AS m ON m.id = s.match WHERE s.SH IS NOT NULL GROUP BY 1, 2').forEach(function (r) { at(r.match, r.side).SF = r.n; });
  q('SELECT match, team, COUNT(*) AS n, SUM(duration) AS pim FROM penalty GROUP BY match, team').forEach(function (r) { var o = at(r.match, r.team); o.PEN = r.n; o.PIM = r.pim; });
  q('SELECT match, team, SUM(PP) AS pp, SUM(assist1 IS NOT NULL) + SUM(assist2 IS NOT NULL) AS a FROM point GROUP BY match, team').forEach(function (r) { var o = at(r.match, r.team); o.PPG = r.pp; o.A = r.a; });
  BB.pfGames = by;
  return by;
}
// Every game of a season, one row per game and side
function pfSeasonGames(id) {
  materialize(BB.db, ['v_result', 'v_stage']);
  var st = pfGameStats(), none = { SF: null, PEN: 0, PIM: 0, PPG: 0, A: 0 }, pen = q('SELECT 1 AS x FROM penalty AS p JOIN match AS m ON m.id = p.match WHERE m.season = ? LIMIT 1', [id]).length > 0;
  var stage = {}; q('SELECT match_id, stage FROM v_stage WHERE season_id = ?', [id]).forEach(function (r) { stage[r.match_id] = r.stage; });
  return q('SELECT r.*, CASE r.idx WHEN 1 THEN m.home ELSE m.away END AS team, CASE r.idx WHEN 1 THEN m.away ELSE m.home END AS opp FROM v_result AS r JOIN match AS m ON m.id = r.match_id ' +
           'WHERE r.season_id = ? ORDER BY r.week, r.game, r.match_id, r.idx', [id]).map(function (r) {
    var a = st[r.match_id + ',' + r.idx] || none, b = st[r.match_id + ',' + (3 - r.idx)] || none, shots = a.SF !== null && b.SF !== null;
    return { id: r.match_id, idx: r.idx, week: r.week, game: r.game, date: r.date, team: r.team, opp: r.opp, GF: r.GF, GA: r.GA, result: r.result, stage: stage[r.match_id] || '',
      SF: shots ? a.SF : null, SA: shots ? b.SF : null, PEN: a.PEN, PIM: pen ? a.PIM : null, PPG: pen ? a.PPG : null, PPGA: pen ? b.PPG : null, PPO: b.PEN, penOk: a.PEN + b.PEN > 0, A: a.A, rec: true };
  });
}
// The games of a season that are scheduled but not played, in order; of one team when tid is given
function pfSchedule(id, tid) {
  var T = seasonData().by[id].teams, link = function (t) { return teamLink(id, T[t].raw.split('\u0000')[0], chip(T[t].color, esc(T[t].name))); };
  var L = q('SELECT m.week, m.game, m.date, m.time, m.home, m.away, r.name AS rink FROM match AS m LEFT JOIN rink AS r ON r.id = m.rink WHERE m.season = ? AND m.played = 0' + (tid ? ' AND ? IN (m.home, m.away)' : '') + ' ORDER BY m.week, m.game', tid ? [id, tid] : [id]);
  if (!L.length) return '';
  var c = function (k, label) { return { key: k, label: label, align: 'left' }; };
  return "<div class='pf-scroll'>" + htmlTable(L.map(function (g) {
    var o = { When: pfMatchLink(id, g, 'Week ' + g.week + ', game ' + g.game), Date: isNA(g.date) ? 'To be set' : esc(matchTitle(null, g.date, g.time)), Rink: isNA(g.rink) ? '' : esc(g.rink), S: unplayedBadge(g.date) };
    if (tid) { o.Opp = link(g.home === tid ? g.away : g.home); o.At = g.home === tid ? 'Home' : 'Away'; } else { o.Home = link(g.home); o.Away = link(g.away); }
    return o;
  }), [c('When', 'Game'), c('Date', 'Date'), c('Rink', 'Rink')].concat(tid ? [c('Opp', 'Opponent'), c('At', 'Side')] : [c('Home', 'Home'), c('Away', 'Away')], [c('S', 'Status')])) + '</div>';
}
function pfDay(d) { if (!d) return ''; var x = d.slice(0, 10).split('-').map(Number); return S_MONTH[x[1]] + ' ' + x[2]; }

// ---------------------------------------------------------------- one team
var PF_TEAM = { key: 'team', name: function (g) { return 'Week ' + g.week + ', game ' + g.game; }, sub: function (g) { return { W: 'won', L: 'lost', T: 'tied' }[g.result] + ' ' + g.GF + '-' + g.GA + ' against ' + g.oppName; },
  tick: function (g) { return 'W' + g.week; }, avg: 'Season average', per: ' a game', each: 'Each game', toDate: 'Season to date', read: 'each game', own: "the team's",
  cols: [['Game', function (g) { return 'Week ' + g.week + ', game ' + g.game; }], ['Opponent', function (g) { return g.oppName; }]],
  metrics: [
    { key: 'GF', group: 'goals', label: 'Goals for', kind: 'count', f: function (g) { return g.GF; } },
    { key: 'GA', group: 'goals', label: 'Goals against', kind: 'count', f: function (g) { return g.GA; } },
    { key: 'A', group: 'goals', label: 'Assists', kind: 'count', f: function (g) { return g.A; } },
    { key: 'SF', group: 'shots', label: 'Shots for', kind: 'count', f: function (g) { return g.SF; } },
    { key: 'SA', group: 'shots', label: 'Shots against', kind: 'count', f: function (g) { return g.SA; } },
    { key: 'SFP', group: 'shots', label: 'Share of shots', kind: 'rate', mul: 100, dec: 0, unit: '%', max: 100, num: function (g) { return g.SF; }, den: function (g) { return g.SF === null ? null : g.SF + g.SA; } },
    { key: 'SVP', group: 'shots', label: 'Save %', kind: 'rate', mul: 100, dec: 1, unit: '%', max: 100, num: function (g) { return g.SA === null ? null : Math.max(g.SA - g.GA, 0); }, den: function (g) { return g.SA; } },
    { key: 'PPG', group: 'other', label: 'Power-play goals', kind: 'count', f: function (g) { return g.PPG; } },
    { key: 'PIM', group: 'other', label: 'Penalty minutes', kind: 'count', f: function (g) { return g.PIM; } }
  ] };
var PF_ROWS = [['goals', 'Goals'], ['shots', 'Shots'], ['other', 'Other']];

function renderTeamProfile(arg) {
  var D = teamData(), t = D.by[+arg], items = pfTeamItems(), app = document.getElementById('app');
  if (!t) {
    var seasons = teamsByPlace();
    app.innerHTML = "<div class='page-head'><h1>Profile</h1><p class='lede'>One team's page: its record and team numbers, charts of how they changed game by game, every result, the record against " +
      "each opponent, the roster, and who set up whom. Teams play one season, so a team's page is that season.</p></div>" + pfTabs('Teams') + pfPick('teams', 'team', false, 'Type a team, season, or year') +
      "<div class='team-wall'><h2>Every team</h2>" + seasons.map(function (g) {
        return '<h3>' + seasonLink(g[0].season_id, esc(g[0].season)) + "</h3><div class='team-wall-row'>" + g.map(function (x) {
          return "<a class='team-tile' href='#profile/teams/" + x.id + "' style='--t:" + x.color + ';--i:' + teamInk(x.color) + "'><b>" + esc(x.name) + '</b><small>' +
            [x.record, x.role === 'Champion' ? 'Champions' : x.role ? 'Finalists' : ''].filter(Boolean).join(' &middot; ') + '</small></a>';
        }).join('') + '</div>';
      }).join('') + '</div>' + updatedHtml();
    pfWirePick('teams', 'team', items);
    return;
  }
  document.title = t.name + ' - Profile - BB Dash';
  PF.ctx = PF_TEAM;
  var sid = t.season_id, sd = seasonData(), s = sd.by[sid], all = t.GP ? pfSeasonGames(sid) : [], games = all.filter(function (g) { return g.team === t.id; });
  games.forEach(function (g) { g.oppName = D.by[g.opp].name; });
  var sum = function (rows, k) { return rows.reduce(function (a, g) { return a + (g[k] || 0); }, 0); };
  var cap = t.people.filter(function (p) { return p.captain && p.rostered; }).map(function (p) { return playerLink(p.name); });
  var head = pfTabs('Teams') + "<div class='page-head pf-top'><div class='pf-id'><div class='pf-tags'>" +
    (t.role ? "<span class='pf-tag'>" + (t.role === 'Champion' ? 'Champions' : 'Finalists') + '</span>' : '') + pfChips(t.styles, CARDS_CFG.team) + '</div>' +
    "<h1><i class='pf-swatch' style='background:" + t.color + "'></i>" + esc(t.name) + '</h1>' +
    "<p class='pf-line'>" + seasonLink(sid, esc(s.label)) + (t.in_progress ? ' &middot; in progress' : t.soon ? ' &middot; upcoming' : '') + (cap.length ? ' &middot; Captain' + (cap.length > 1 ? 's ' : ' ') + cap.join(' and ') : '') + '</p>' +
    "<p class='pf-links'><a href='#cards/teams/" + t.id + "'>Card</a>" + (t.GP ? "<a href='#season/" + sid + "/teams/team-stats'>Team stats</a><a href='#season/" + sid + "/results'>Results</a>" : '') + '</p></div></div>';
  // numbers
  var tiles = [], sh = games.filter(function (g) { return g.SF !== null; }), pg = games.filter(function (g) { return g.penOk; }), diff = t.GF - t.GA;
  if (t.record) tiles.push(pfTile(t.record, 'Record', 'wins-losses-ties'));
  if (t.GP) {
    tiles.push(pfTile(t.GF, 'Goals for', (t.GF / t.GP).toFixed(2) + ' a game'), pfTile(t.GA, 'Goals against', (t.GA / t.GP).toFixed(2) + ' a game'), pfTile((diff > 0 ? '+' : diff < 0 ? '&minus;' : '') + Math.abs(diff), 'Goal difference', ''),
      pfTile(t.A, 'Assists', t.GF ? (t.A / t.GF).toFixed(2) + ' a goal' : ''), pfTile(t.scorers + ' of ' + t.players, 'On the scoresheet', 'players on the roster with a point'));
    if (sh.length) {
      var sf = sum(sh, 'SF'), sa = sum(sh, 'SA'), n = sh.length < t.GP ? 'in ' + sh.length + ' of ' + t.GP + ' games' : '';
      tiles.push(pfTile(pfPct(sf, sf + sa), 'Share of shots', sf + ' for, ' + sa + ' against' + (n ? ', ' + n : ''), 'SF / (SF + SA)'), pfTile(pfPct(sum(sh, 'GF'), sf, 1), 'Shooting %', n, 'GF / SF'), pfTile(sa ? pfPct(sa - sum(sh, 'GA'), sa, 1) : 'N/A', 'Save %', n, '1 − GA / SA'));
    }
    if (pg.length) tiles.push(pfTile(sum(pg, 'PPG') + ' of ' + sum(pg, 'PPO'), 'Power play', 'goals on opponents\' penalties', 'PP% = PPG / PPO'),
      pfTile(sum(pg, 'PEN') - sum(pg, 'PPGA') + ' of ' + sum(pg, 'PEN'), 'Penalties killed', sum(games, 'PIM') + ' penalty minutes', 'PK% = 1 − PPGA / PEN'));
    if (t.comebacks) tiles.push(pfTile(t.comebacks, 'Comeback wins', 'after trailing'));
    if (t.win_streak > 1) tiles.push(pfTile(t.win_streak, 'Longest win streak', 'games'));
  } else if (t.soon) tiles.push(pfTile(t.players, 'Players', ''));
  else tiles.push(pfTile(t.GF, 'Goals', ''), pfTile(t.A, 'Assists', ''), pfTile(t.players, 'Players', ''));
  var html = head + pfPick('teams', 'team', true, 'Type a team, season, or year') + "<section class='card pf-card'><h2>The season</h2><div class='pf-tiles'>" + tiles.join('') + '</div>' +
    (t.badges.length ? "<h3>Badges</h3><div class='pf-badges'>" + t.badges.map(function (b) { return "<a class='pf-badge' href='#reference/glossary/badges' title='" + esc(b.description + formulaTip(CARDS_CFG.team, b.name, 'badges')) + "'>" + esc(b.name) + '</a>'; }).join('') + '</div>' : '') +
    (t.GP ? '' : t.soon ? "<p class='pf-muted'>No game of this season has been played yet.</p>" : "<p class='pf-muted'>This season only has season totals, so there are no games, shots, or assist pairs to show.</p>") + '</section>';
  var td = function (k, label, align) { return { key: k, label: label, align: align || 'center' }; };
  if (games.length) {
    html += pfPerf({ seasons: games }, ['GF', 'GA', 'SF'], 'Game by game', PF_ROWS,
      'Each point is a game, in order. Shots, and the numbers built on them, appear only for games with shots recorded for both teams. In <i>Season to date</i> rates are worked out from all games so far, not averaged across games.');
    html += "<section class='card pf-card'><h2>Every game</h2><div class='pf-scroll'>" + htmlTable(games.map(function (g) {
      return { When: pfMatchLink(sid, g, 'Week ' + g.week + ', game ' + g.game) + (g.date ? " <span class='pf-muted'>" + pfDay(g.date) + '</span>' : ''), Opp: teamLink(sid, sd.by[sid].teams[g.opp].raw.split('\u0000')[0], chip(D.by[g.opp].color, esc(g.oppName))),
        Res: "<b class='pf-res " + g.result + "'>" + { W: 'Won', L: 'Lost', T: 'Tied' }[g.result] + '</b> ' + g.GF + '-' + g.GA, Stage: esc(g.stage), S: g.SF === null ? 'N/A' : g.SF + '-' + g.SA, PIM: g.PIM === null ? 'N/A' : g.PIM };
    }), [td('When', 'Game', 'left'), td('Stage', 'Stage', 'left'), td('Opp', 'Opponent', 'left'), td('Res', 'Result', 'left'), td('S', 'Shots'), td('PIM', hdr('PIM'))]) + '</div>';
    var vs = groupBy(games, 'opp').map(function (g) {
      var c = function (r) { return g[1].filter(function (x) { return x.result === r; }).length; };
      return { Opp: teamLink(sid, sd.by[sid].teams[g[0]].raw.split('\u0000')[0], chip(D.by[g[0]].color, esc(D.by[g[0]].name))), GP: g[1].length, R: c('W') + '-' + c('L') + '-' + c('T'), GF: sum(g[1], 'GF'), GA: sum(g[1], 'GA') };
    });
    html += "<h3>Against each team</h3><div class='pf-scroll'>" + htmlTable(vs, [td('Opp', 'Opponent', 'left'), td('GP', hdr('GP')), td('R', 'W-L-T'), td('GF', hdr('GF')), td('GA', hdr('GA'))]) + '</div></section>';
  }
  var todo = pfSchedule(sid, t.id);
  if (todo) html += "<section class='card pf-card'><h2>" + (t.GP ? 'Still to play' : 'Schedule') + '</h2>' + todo + '</section>';
  // roster: goals and assists for this team only, and penalty minutes taken for it
  var pim = {}; q('SELECT pl.name, SUM(p.duration) AS n FROM penalty AS p JOIN match AS m ON m.id = p.match JOIN player AS pl ON pl.id = p.offender WHERE CASE p.team WHEN 1 THEN m.home ELSE m.away END = ? GROUP BY pl.id', [t.id])
    .concat(q('SELECT pl.name, l.PIM AS n FROM legacy AS l JOIN roster AS r ON r.id = l.roster JOIN player AS pl ON pl.id = r.player WHERE r.team = ?', [t.id])).forEach(function (r) { pim[r.name] = (pim[r.name] || 0) + (r.n || 0); });
  var people = t.people.slice(); Object.keys(pim).forEach(function (n) { if (isPlayer(n) && !people.some(function (p) { return p.name === n; })) people.push({ name: n, G: 0, A: 0, net: 0, rostered: 0 }); });
  var rows = function (list) {
    return htmlTable(list.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'en'); }).map(function (p) {
      return { Player: playerLink(p.name) + (p.captain ? " <span class='pf-cap' title='Captain'>C</span>" : ''), G: p.G, A: p.A, P: p.G + p.A, PIM: pim[p.name] || 0, Net: p.net || '&ndash;' };
    }), [td('Player', 'Player', 'left'), td('G', hdr('G')), td('A', hdr('A')), td('P', hdr('P')), td('PIM', hdr('PIM')), td('Net', 'GP in net')]);
  };
  var subs = people.filter(function (p) { return !p.rostered; });
  html += "<section class='card pf-card'><h2>Roster</h2><div class='pf-scroll'>" + rows(people.filter(function (p) { return p.rostered; })) + '</div>' +
    (subs.length ? "<h3>Substitutes</h3><div class='pf-scroll'>" + rows(subs) + '</div>' : '') +
    "<p class='pf-muted'>" + (t.GP ? 'Goals, assists, and penalty minutes for this team only, so a player who also subbed elsewhere can have more on the ' + "<a href='#season/" + sid + "/runners'>season's runners table</a>." : t.soon ? '' : 'Season totals.') + '</p></section>';
  if (t.GP) {   // who set up whom, on this team's goals
    var link = new Map();
    q('SELECT p.shooter, p.assist1, p.assist2 FROM point AS p JOIN match AS m ON m.id = p.match WHERE CASE p.team WHEN 1 THEN m.home ELSE m.away END = ?', [t.id]).forEach(function (r) {
      [r.assist1, r.assist2].forEach(function (a) { if (a && !S_PLACE[a] && !S_PLACE[r.shooter]) { var l = sBump(link, Math.min(a, r.shooter) + ',' + Math.max(a, r.shooter), t.id); l.by[a] = (l.by[a] || 0) + 1; } });
    });
    html += "<section class='card pf-card'><h2>Dynamic duos</h2><p class='pf-muted'>Goals each pair made together for this team: one scored, the other had an assist.</p>" + pfDuos(link, sd.player, 8) + '</section>';
  }
  html += "<section class='chips' aria-label='Other teams that season'><strong>Also that season</strong>" + s.table.filter(function (x) { return x.id !== t.id; }).map(function (x) {
    return "<a class='pill' href='#profile/teams/" + x.id + "'>" + chip(x.color, esc(x.name)) + '</a>';
  }).join('') + "</section><div class='pf-tip' id='pf-tip' role='tooltip' hidden></div>" + updatedHtml();
  app.innerHTML = html;
  pfWirePick('teams', 'team', items);
  if (games.length) { pfDrawCharts(); pfWirePerf(['GF', 'GA', 'SF']); }
  pfWireLinks();
}

// ---------------------------------------------------------------- one season
var PF_SEASON = { key: 'season', name: function (w) { return 'Week ' + w.week; }, sub: function (w) { return w.when; }, tick: function (w) { return 'W' + w.week; },
  avg: 'Season average', per: ' a week', each: 'Each week', toDate: 'Season to date', read: 'each week', own: "the season's",
  cols: [['Week', function (w) { return 'Week ' + w.week; }], ['Date', function (w) { return w.when || 'N/A'; }]],
  metrics: [
    { key: 'GPG', group: 'goals', label: 'Goals per game', kind: 'rate', dec: 1, num: function (w) { return w.G; }, den: function (w) { return w.GP; } },
    { key: 'G', group: 'goals', label: 'Goals', kind: 'count', f: function (w) { return w.G; } },
    { key: 'A', group: 'goals', label: 'Assists', kind: 'count', f: function (w) { return w.A; } },
    { key: 'AG', group: 'goals', label: 'Assists per goal', kind: 'rate', dec: 2, num: function (w) { return w.A; }, den: function (w) { return w.G; } },
    { key: 'SPG', group: 'shots', label: 'Shots per game', kind: 'rate', dec: 1, num: function (w) { return w.SH; }, den: function (w) { return w.SGP; } },
    { key: 'SVP', group: 'shots', label: 'Save %', kind: 'rate', mul: 100, dec: 1, unit: '%', max: 100, floor: true, num: function (w) { return w.SV; }, den: function (w) { return w.SH; } },
    { key: 'GP', group: 'other', label: 'Games', kind: 'count', f: function (w) { return w.GP; } },
    { key: 'CLOSE', group: 'other', label: 'Close games', kind: 'count', f: function (w) { return w.close; } },
    { key: 'PPG', group: 'other', label: 'Power-play goals', kind: 'count', f: function (w) { return w.PPG; } },
    { key: 'PIM', group: 'other', label: 'Penalty minutes', kind: 'count', f: function (w) { return w.PIM; } }
  ] };

function renderSeasonProfile(arg) {
  var D = seasonData(), s = D.by[+arg], items = pfSeasonItems(), app = document.getElementById('app');
  if (!s) {
    app.innerHTML = "<div class='page-head'><h1>Profile</h1><p class='lede'>One season's page: the standings, the season's leaders, charts of how it went week by week, the assist network, and the pairs who scored most together. " +
      'The older seasons, which only have season totals, are here too.</p></div>' + pfTabs('Seasons') + pfPick('seasons', 'season', false, 'Type a season, or year') +
      seasonWall(function (x) { return "href='#profile/seasons/" + x.id + "'"; }) + updatedHtml();
    pfWirePick('seasons', 'season', items);
    return;
  }
  document.title = s.label + ' - Profile - BB Dash';
  PF.ctx = PF_SEASON;
  var i = D.list.indexOf(s), older = D.list[i + 1], newer = D.list[i - 1], n = s.table.length, player = D.player;
  var tl = function (t, html) { return "<a class='player-link' href='#profile/teams/" + t.id + "'>" + html + '</a>'; };
  var at = '#season/' + s.id, head = pfTabs('Seasons') + "<div class='season-bar'><nav aria-label='Breadcrumb' class='crumbs'><a href='#profile/seasons'>Seasons</a> / " + s.year + "</nav><div class='season-step'>" +
    (older ? "<a rel='prev' href='#profile/seasons/" + older.id + "'>&larr; " + esc(older.label) + '</a>' : '') + (newer ? "<a rel='next' href='#profile/seasons/" + newer.id + "'>" + esc(newer.label) + ' &rarr;</a>' : "<span class='muted'>Latest season</span>") + '</div></div>' +
    "<div class='page-head pf-top'><div class='pf-id'><div class='pf-tags'>" + (s.live ? "<span class='pf-tag'>In progress</span>" : '') + pfChips(s.styles, CARDS_CFG.season) + '</div><h1>' + esc(s.label) + '</h1>' +
    "<p class='pf-line'>" + (s.champ ? 'Champions ' + tl(s.champ, chip(s.champ.color, esc(s.champ.name))) : s.live ? '' : s.soon ? 'Upcoming season' : 'No champion recorded') + '</p>' +
    (s.dates ? "<p class='pf-muted'>" + seasonDates(s) + '</p>' : '') +
    (s.badges.length ? "<div class='pf-badges'>" + s.badges.map(function (b) { return "<a class='pf-badge' href='#reference/glossary/badges' title='" + esc(b.description + formulaTip(CARDS_CFG.season, b.name, 'badges')) + "'>" + esc(b.name) + '</a>'; }).join('') + '</div>' : '') + "<p class='pf-links'><a href='#cards/seasons/" + s.id + "'>Card</a>" + (s.GP ? "<a href='" + at + "'>Full season stats</a>" : s.soon ? "<a href='" + at + "'>Season page</a>" : '') + '</p></div></div>';
  var tiles = [pfTile(n, 'Teams', ''), pfTile(s.people.size, 'Players', s.P.size + ' with a point')];
  if (s.GP) tiles.push(pfTile(s.GP, 'Games', s.close + ' tied or decided by one'));
  if (s.soon) tiles[1] = pfTile(s.people.size, 'Players', '');
  else tiles.push(pfTile(s.G, 'Goals', s.GP ? (s.G / s.GP).toFixed(1) + ' a game' : ''), pfTile(s.A, 'Assists', s.G ? (s.A / s.G).toFixed(2) + ' a goal' : ''));
  if (s.GP) tiles.push(pfTile(s.hat, 'Hat tricks', ''), pfTile(s.sho, 'Shutouts', ''), pfTile(s.cb, 'Comeback wins', 'after trailing'), pfTile(s.ppg, 'Power-play goals', s.shg + ' short-handed'));
  if (s.GP && s.A) tiles.push(pfTile(Math.round(100 * s.cross / s.A) + '%', "<a href='#reference/glossary/network-stats'>League mixing</a>", s.cross + ' of ' + s.A + ' assists between players of different teams', 'Aₓ / A'));
  var con = seasonConnector(s);
  if (con) tiles.push(pfTile(con.ids.map(function (p) { return "<a href='" + esc(cProfile(player[p])) + "'>" + esc(player[p]) + '</a>'; }).join(', '), "<a href='#reference/glossary/network-stats'>Connector</a>", 'on the shortest link between ' + Math.floor(con.share * 100 + .5) + '% of pairs of other players', 'maxₚ ∑ (shortest links through p / all shortest links), per pair of other players'));
  if (s.final) tiles.push(pfTile(Math.max(s.final[1], s.final[2]) + '-' + Math.min(s.final[1], s.final[2]), 'Final', esc(s.teams[s.final[s.final[1] >= s.final[2] ? 0 : 3]].name) + ' over ' + esc(s.teams[s.final[s.final[1] >= s.final[2] ? 3 : 0]].name)));
  var td = function (k, label, align) { return { key: k, label: label, align: align || 'center' }; };
  var T = teamData().by, table = s.table.map(function (t) {
    var d = t.GF - t.GA;
    return { Team: tl(t, chip(t.color, esc(t.name))) + roleBadge(T[t.id].role), R: t.rec ? t.W + '-' + t.L + '-' + t.T : 'N/A', GF: t.GF, GA: t.GA, D: (d > 0 ? '+' : d < 0 ? '&minus;' : '') + Math.abs(d), A: t.A };
  });
  var html = head + pfPick('seasons', 'season', true, 'Type a season, or year') + "<section class='card pf-card'><h2>The season</h2><div class='pf-tiles'>" + tiles.join('') + '</div>' +
    "<h3>Standings</h3><div class='pf-scroll'>" + htmlTable(table, [td('Team', 'Team', 'left'), td('R', 'W-L-T'), td('GF', hdr('GF'))].concat(s.GP ? [td('GA', hdr('GA')), td('D', hdr('DIFF'))] : [], [td('A', 'Assists')])) + '</div>' +
    (s.GP ? "<p class='pf-links pf-more-links'><a href='" + at + "/teams/team-stats'>Team stats</a><a href='" + at + "/results'>Results</a><a href='" + at + "/matches'>Match cards</a><a href='" + at + "/runners'>Runners</a><a href='" + at + "/goalies'>Goalies</a><a href='" + at + "/penalties'>Penalties</a></p>"
      : s.soon ? "<p class='pf-muted'>No game of this season has been played yet.</p>" : "<p class='pf-muted'>This season only has season totals, so there are no games, goals against, or assist pairs to show.</p>") + '</section>';
  var todo = pfSchedule(s.id);
  if (todo) html += "<section class='card pf-card'><h2>" + (s.GP ? 'Still to play' : 'Schedule') + '</h2>' + todo + '</section>';
  if (s.GP) {
    var weeks = groupBy(pfSeasonGames(s.id), 'week').map(function (g) {
      var L = g[1], home = L.filter(function (x) { return x.idx === 1; }), S = L.filter(function (x) { return x.SF !== null; }), add = function (rows, k) { return rows.reduce(function (a, x) { return a + (x[k] || 0); }, 0); };
      var days = L.map(function (x) { return x.date; }).filter(Boolean).sort();
      return { week: g[0], when: days.length ? pfDay(days[0]) : '', GP: home.length, G: add(L, 'GF'), A: add(L, 'A'), SGP: S.length / 2, SH: S.length ? add(S, 'SF') : null,
        SV: S.length ? Math.max(add(S, 'SF') - add(S, 'GF'), 0) : null, close: home.filter(function (x) { return Math.abs(x.GF - x.GA) <= 1; }).length, PPG: L[0].PPG === null ? null : add(L, 'PPG'), PIM: L[0].PIM === null ? null : add(L, 'PIM'), rec: true };
    });
    html += pfPerf({ seasons: weeks }, ['GPG', 'A', 'PIM'], 'Week by week', PF_ROWS,
      'Each point is a week, both teams of every game together. Shots count only games with shots recorded for both teams; close games were tied or decided by one goal.');
  }
  // leaders: the top five, and everyone level with the fifth
  var bars = function (title, L, f) {
    L = L.filter(function (x) { return x[1]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0], 'en'); });
    var cut = L.length > 5 ? L[4][1] : 0; L = L.filter(function (x) { return x[1] >= cut; });
    if (!L.length) return '';
    return '<div><h3>' + title + "</h3><ol class='pf-bars'>" + L.slice(0, 8).map(function (x) {
      return "<li><a class='pf-bar-k' href='" + esc(cProfile(x[0])) + "'>" + esc(x[0]) + "</a><span class='pf-bar-t'><i style='width:" + Math.max(3, Math.round(100 * x[1] / L[0][1])) + "%'></i></span><span class='pf-bar-v'>" + f(x[1]) + '</span></li>';
    }).join('') + '</ol>' + (L.length > 8 ? "<p class='pf-muted'>and " + (L.length - 8) + ' more with ' + f(cut) + '</p>' : '') + '</div>';
  };
  var P = Array.from(s.P).map(function (x) { return [player[x[0]], x[1][0], x[1][1]]; }), most = Math.max.apply(null, [0].concat(s.goalies.map(function (g) { return g[1]; })));
  if (!s.soon) html += "<section class='card pf-card'><h2>Season leaders</h2><div class='pf-two'>" + bars('Points', P.map(function (x) { return [x[0], x[1] + x[2]]; }), String) + bars('Goals', P.map(function (x) { return [x[0], x[1]]; }), String) +
    bars('Assists', P.map(function (x) { return [x[0], x[2]]; }), String) + bars('Save %', s.goalies.filter(function (g) { return g[2] && g[1] * 2 >= most; }).map(function (g) { return [g[0], +g[2]]; }), function (v) { return v.toFixed(1); }) + '</div>' +
    (s.goalies.length ? "<p class='pf-muted'>Save % lists goalies with at least half as many games in net, shots recorded, as the goalie with the most.</p>" : '') + '</section>';
  if (s.link.size) {
    html += "<section class='card pf-card'><h2>Assist network</h2><p class='pf-muted'>Everyone in the league that season, by initials; click a player for their profile. The <a href='#reference/glossary/season-network'>glossary</a> explains the picture" +
      ", and the season page has a <a href='" + at + "/assist-network'>version you can move around</a>.</p><div class='pf-net' id='pf-net'><div class='pf-net-key'>" + S_KEY + '</div>' + seasonNetwork(s, 420) +
      "<div class='pf-net-teams'>" + s.table.map(function (t) { return tl(t, chip(t.color, esc(t.name))); }).join('') + '</div></div>' +
      "<h3>Dynamic duos</h3><p class='pf-muted'>Goals each pair made together: one scored, the other had an assist.</p>" + pfDuos(s.link, player, 10) + '</section>';
  }
  html += "<div class='pf-tip' id='pf-tip' role='tooltip' hidden></div>" + updatedHtml();
  app.innerHTML = html;
  pfWirePick('seasons', 'season', items);
  if (s.GP) { pfDrawCharts(); pfWirePerf(['GPG', 'A', 'PIM']); }
  pfWireLinks();
  var net = document.getElementById('pf-net');
  if (net) { net.querySelectorAll('[data-go]').forEach(function (el) { el.setAttribute('tabindex', '0'); el.setAttribute('role', 'link'); }); followLinks(net); }
}
