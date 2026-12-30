// ---------------------------------------------------------------- the profile page (#profile/<name>)
// One player's page: who they are (roles, teams, seasons, the card styles and badges), their career numbers and
// personal bests, their numbers season by season as charts (the stats to plot are picked on the page; goals,
// assists and points, or save %, goals against average and games in net for goalies, are picked to begin with), who
// they set up and who sets them up, and every season in a table. The picked stats can be drawn as separate charts or
// as series on one chart. Like the cards it shows the player's own numbers
// only: no league ranks or percentiles. The chart's dashed line is the player's own career average.

// The stats that can be plotted. kind 'count' adds up over a career; 'rate' is num / den x mul, and over a career it is
// worked out from the summed counts (never an average of season rates). rec: only seasons with game-by-game records
// (from Autumn 2014) have it. cum: the career-to-date value comes from its own field (distinct teammates).
var PF_METRICS = [
  { key: 'GP', group: 'runner', label: 'Games played', kind: 'count', f: function (s) { return s.r && s.r.GP; } },
  { key: 'G', group: 'runner', label: 'Goals', kind: 'count', f: function (s) { return s.r && s.r.G; } },
  { key: 'A', group: 'runner', label: 'Assists', kind: 'count', f: function (s) { return s.r && s.r.A; } },
  { key: 'P', group: 'runner', label: 'Points', kind: 'count', f: function (s) { return s.r && s.r.P; } },
  { key: 'PIM', group: 'runner', label: 'Penalty minutes', kind: 'count', f: function (s) { return s.r && s.r.PIM; } },
  { key: 'PGP', group: 'runner', label: 'Points per game', kind: 'rate', dec: 2, num: function (s) { return s.r && s.r.P; }, den: function (s) { return s.r && s.r.GP; } },
  { key: 'GGP', group: 'runner', label: 'Goals per game', kind: 'rate', dec: 2, num: function (s) { return s.r && s.r.G; }, den: function (s) { return s.r && s.r.GP; } },
  { key: 'AGP', group: 'runner', label: 'Assists per game', kind: 'rate', dec: 2, num: function (s) { return s.r && s.r.A; }, den: function (s) { return s.r && s.r.GP; } },
  { key: 'PT', group: 'runner', label: 'Games with a point', kind: 'rate', mul: 100, dec: 0, unit: '%', rec: true, max: 100,
    num: function (s) { return s.rr && s.rr.PTG; }, den: function (s) { return s.rr && s.rr.GP; } },
  { key: 'PPP', group: 'runner', label: 'Power-play points', kind: 'count', rec: true, f: function (s) { return s.st && s.st.PPP; } },
  { key: 'SHP', group: 'runner', label: 'Shorthanded points', kind: 'count', rec: true, f: function (s) { return s.st && s.st.SHP; } },
  { key: 'GWG', group: 'runner', label: 'Game-winning goals', kind: 'count', rec: true, f: function (s) { return s.r ? (s.gw ? s.gw.GWG : 0) : null; } },
  { key: 'SETUP', group: 'runner', label: 'Teammates set up', kind: 'count', rec: true, cum: 'cumSetup', f: function (s) { return s.r ? s.setup : null; } },
  { key: 'SETBY', group: 'runner', label: 'Set up by', kind: 'count', rec: true, cum: 'cumSetBy', f: function (s) { return s.r ? s.setBy : null; } },
  { key: 'GGP2', group: 'goalie', label: 'Games in net', kind: 'count', f: function (s) { return s.g && s.g.GP; } },
  { key: 'SV', group: 'goalie', label: 'Saves', kind: 'count', f: function (s) { return s.g && s.g.SH ? s.g.SV : null; } },
  { key: 'GA', group: 'goalie', label: 'Goals against', kind: 'count', f: function (s) { return s.g && s.g.GA; } },
  { key: 'SVP', group: 'goalie', label: 'Save %', kind: 'rate', mul: 100, dec: 1, unit: '%', floor: true, max: 100,
    num: function (s) { return s.g && s.g.SV; }, den: function (s) { return s.g && s.g.SH; } },
  { key: 'GAA', group: 'goalie', label: 'Goals against average', kind: 'rate', dec: 2, num: function (s) { return s.g && s.g.GA; }, den: function (s) { return s.g && s.g.GP; } },
  { key: 'SHO', group: 'goalie', label: 'Shutouts', kind: 'count', f: function (s) { return s.g && s.g.SHO; } },
  { key: 'SHGP', group: 'goalie', label: 'Shots faced per game', kind: 'rate', dec: 1, num: function (s) { return s.g && s.g.SH; }, den: function (s) { return s.g && s.g.SGP; } }
];
var PF_BASIC = { runner: ['G', 'A', 'P'], goalie: ['SVP', 'GAA', 'GGP2'] };
// What the charts are about. A player's points are their seasons; a team's are its games and a season's its weeks
// (src/profile-teams.js). name: a point in words; sub: what else the tooltip says; tick: the label under the axis, shown
// where it changes; cols: the first columns of the table; own: whose high a mixed chart is a share of.
var PF_PLAYER = { key: 'player', metrics: PF_METRICS, name: function (s) { return pfSeasonName(s); }, sub: function (s) { return s.team || ''; }, tick: function (s) { return s.year; },
  avg: 'Career average', per: ' a season', each: 'Each season', toDate: 'Career to date', read: 'each season', own: "the player's",
  cols: [['Season', function (s) { return pfSeasonName(s); }], ['Team', function (s) { return s.team || 'Substitute'; }]] };
var PF = { ctx: PF_PLAYER, sels: {}, mode: 'season', layout: 'separate', charts: [], linkSeason: 'all' };   // the picked stats, mode and layout stay when another player is opened
var PF_MAX_SERIES = 8;   // one chart holds at most eight stats, one colour each (the eight categorical colours in profile.css)
// stats share an axis on one chart only when they are the same kind of number
function pfUnit(m) { return m.kind === 'count' ? 'count' : m.unit === '%' ? 'pct' : 'pergame'; }

function pfMetric(k) { return PF.ctx.metrics.filter(function (m) { return m.key === k; })[0]; }
function pfFmt(m, v) {
  if (isNA(v)) return 'N/A';
  var d = m.kind === 'rate' ? (m.dec || 0) : 0;
  return (d ? v.toFixed(d) : String(Math.round(v))) + (m.unit || '');
}
function pfSeasonName(s) { return seasonName(s.season) + ' ' + s.year + (s.session > 1 ? ', S' + s.session : ''); }
function pfSeasonShort(s) { return seasonName(s.season).slice(0, 3) + ' ' + String(s.year).slice(2) + (s.session > 1 ? '·' + s.session : ''); }

// every player with a season row, runner or goalie (the placeholders BENCH and UNKNOWN are left out)
function pfPlayers() {
  if (BB.pfPlayers) return BB.pfPlayers;
  materialize(BB.db, ['v_runner_season', 'v_goalie_season']);
  BB.pfPlayers = q("SELECT name, MAX(r) AS runner, MAX(g) AS goalie FROM (SELECT name, 1 AS r, 0 AS g FROM v_runner_season UNION ALL " +
                   'SELECT goalie, 0, 1 FROM v_goalie_season) GROUP BY name ORDER BY name')
    .filter(function (p) { return isPlayer(p.name); })
    .sort(function (a, b) { return a.name.localeCompare(b.name, 'en'); });
  return BB.pfPlayers;
}

// Everything the page shows for one player
function pfData(name) {
  materialize(BB.db, ['v_runner_season', 'v_runner_rate_season', 'v_runner_season_stat', 'v_runner_gw_season', 'v_goalie_season', 'v_goalie_total',
    'v_runner_career', 'v_runner_rate', 'v_runner_game', 'v_goalie_game', 'v_point', 'v_player_role']);
  var by = function (rows) { var o = {}; rows.forEach(function (r) { o[r.season_id] = r; }); return o; };
  var r = by(q('SELECT * FROM v_runner_season WHERE name = ?', [name])), rr = by(q('SELECT * FROM v_runner_rate_season WHERE name = ?', [name]));
  var st = by(q('SELECT * FROM v_runner_season_stat WHERE name = ?', [name])), gw = by(q('SELECT * FROM v_runner_gw_season WHERE name = ?', [name]));
  var g = by(q('SELECT * FROM v_goalie_season WHERE goalie = ?', [name]));
  var recorded = {}; q('SELECT DISTINCT season_id FROM v_runner_game').forEach(function (x) { recorded[x.season_id] = true; });
  // goals they had a hand in, both ways: one row per (season, scorer, assister, primary)
  var links = q('SELECT season_id, shooter, assist1 AS who, 1 AS prim FROM v_point WHERE assist1 IS NOT NULL AND (shooter = ? OR assist1 = ?) ' +
                'UNION ALL SELECT season_id, shooter, assist2, 0 FROM v_point WHERE assist2 IS NOT NULL AND (shooter = ? OR assist2 = ?)', [name, name, name, name]);
  var ids = Object.keys(r).concat(Object.keys(g)).map(Number).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(function (a, b) { return a - b; });
  var sea = keyBy(q('SELECT * FROM season'), 'id');
  var cumA = {}, cumB = {};
  var seasons = ids.map(function (id) {
    var s = { id: id, year: sea[id].year, season: sea[id].season, session: sea[id].session, rec: !!recorded[id], r: r[id], rr: rr[id], st: st[id], gw: gw[id], g: g[id] };
    var a = {}, b = {};
    links.forEach(function (l) {
      if (l.season_id !== id || l.shooter === l.who) return;
      if (l.who === name) { a[l.shooter] = 1; cumA[l.shooter] = 1; } else if (l.shooter === name) { b[l.who] = 1; cumB[l.who] = 1; }
    });
    s.setup = Object.keys(a).length; s.setBy = Object.keys(b).length;
    s.cumSetup = Object.keys(cumA).length; s.cumSetBy = Object.keys(cumB).length;
    s.team = (s.r && s.r.team) || null; s.color = (s.r && s.r.color) || null; s.role = (s.r && s.r.role) || null;
    if (isFreeAgentTeam(s.team)) s.team = s.color = null;   // a FREE AGENT pool: shown as Substitute
    return s;
  });
  var D = cardData();
  return {
    name: name, seasons: seasons, links: links,
    career: q('SELECT * FROM v_runner_career WHERE name = ?', [name])[0], rate: q('SELECT * FROM v_runner_rate WHERE name = ?', [name])[0],
    gtot: q('SELECT * FROM v_goalie_total WHERE goalie = ?', [name])[0], role: q('SELECT * FROM v_player_role WHERE name = ?', [name])[0],
    rcard: D.runner[name], gcard: D.goalie[name],
    bestGame: q('SELECT g.P, g.G, g.A1 + g.A2 AS A, g.season_id FROM v_runner_game g WHERE g.name = ? AND g.P > 0 ORDER BY g.P DESC, g.G DESC, g.season_id DESC LIMIT 1', [name])[0],
    bestSaves: q('SELECT SV, GA, season_id FROM v_goalie_game WHERE goalie = ? AND SV IS NOT NULL ORDER BY SV DESC, GA, season_id DESC LIMIT 1', [name])[0]
  };
}
// a goalie first when they have at least half as many games in net as games as a runner
function pfPrimary(d) {
  var rg = d.rate ? d.rate.GP : 0, gg = d.gtot ? d.gtot.GP : 0;
  return gg && gg >= rg / 2 ? 'goalie' : 'runner';
}
function pfHas(d, m) {
  return d.seasons.some(function (s) { return !isNA(pfValue(m, s)); });
}
function pfValue(m, s) {
  if (m.rec && !s.rec) return null;
  if (m.kind === 'count') { var v = m.f(s); return isNA(v) ? null : v; }
  var n = m.num(s), dd = m.den(s);
  return isNA(n) || !dd ? null : n / dd * (m.mul || 1);
}
// the series as plotted: each season's value, or the career to date after each season
function pfSeries(m, seasons, mode) {
  if (mode === 'season') return seasons.map(function (s) { return pfValue(m, s); });
  var sum = 0, n = 0, dsum = 0, any = false;
  return seasons.map(function (s) {
    if (m.rec && !s.rec) return any ? (m.cum ? s[m.cum] : m.kind === 'count' ? sum : (dsum ? n / dsum * (m.mul || 1) : null)) : null;
    if (m.cum) { if (pfValue(m, s) !== null) any = true; return any ? s[m.cum] : null; }
    if (m.kind === 'count') { var v = pfValue(m, s); if (v !== null) { sum += v; any = true; } return any ? sum : null; }
    var a = m.num(s), b = m.den(s);
    if (!isNA(a) && b) { n += a; dsum += b; any = true; }
    return dsum ? n / dsum * (m.mul || 1) : null;
  });
}
// the player's own career average: per season for counts, from the summed counts for rates
function pfAverage(m, seasons) {
  var used = seasons.filter(function (s) { return pfValue(m, s) !== null; });
  if (!used.length) return null;
  if (m.kind === 'count') return used.reduce(function (a, s) { return a + pfValue(m, s); }, 0) / used.length;
  var n = 0, dd = 0; used.forEach(function (s) { n += m.num(s); dd += m.den(s); });
  return dd ? n / dd * (m.mul || 1) : null;
}
function pfNice(x) {
  if (x <= 0) return 1;
  var p = Math.pow(10, Math.floor(Math.log10(x))), f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

// One small line chart per picked stat, all on the same seasons axis
function pfChart(m, seasons, mode, i, W) {
  var H = 200, L = 46, R = 14, T = 14, B = 30, pw = W - L - R, ph = H - T - B;
  var ys = pfSeries(m, seasons, mode), vals = ys.filter(function (v) { return v !== null; });
  var avg = mode === 'season' ? pfAverage(m, seasons) : null;
  var hi = Math.max.apply(null, vals.concat(avg === null ? [] : [avg])), lo = 0;
  if (m.floor) { var mn = Math.min.apply(null, vals); lo = Math.max(0, Math.floor((mn - 5) / 10) * 10); }
  var step = pfNice((hi - lo) / 4 || 1); hi = Math.max(lo + step, Math.ceil(hi / step - 1e-9) * step);
  if (m.max && hi > m.max) hi = m.max;
  if (m.kind === 'count' && step < 1) { step = 1; hi = Math.max(hi, 1); }
  var n = seasons.length, x = function (j) { return L + (n === 1 ? pw / 2 : pw * j / (n - 1)); }, y = function (v) { return T + ph * (1 - (v - lo) / (hi - lo)); };
  var o = [];
  for (var t = lo; t <= hi + 1e-9; t += step) {
    o.push("<line class='grid' x1='" + L + "' x2='" + (W - R) + "' y1='" + y(t).toFixed(1) + "' y2='" + y(t).toFixed(1) + "'></line>");
    o.push("<text class='ax' x='" + (L - 8) + "' y='" + (y(t) + 4).toFixed(1) + "' text-anchor='end'>" + (+t.toFixed(2)) + (m.unit || '') + '</text>');
  }
  // year labels: the first season of a year, thinned so they don't collide
  var marks = [], last = -1, gap = Math.max(1, Math.ceil(n / 6));
  seasons.forEach(function (s, j) { if ((j === 0 || PF.ctx.tick(s) !== PF.ctx.tick(seasons[j - 1])) && (last < 0 || j - last >= gap)) { marks.push(j); last = j; } });
  marks.forEach(function (j) { o.push("<text class='ax' x='" + x(j).toFixed(1) + "' y='" + (H - 8) + "' text-anchor='middle'>" + PF.ctx.tick(seasons[j]) + '</text>'); });
  o.push("<line class='axis' x1='" + L + "' x2='" + (W - R) + "' y1='" + (T + ph) + "' y2='" + (T + ph) + "'></line>");
  if (avg !== null) {
    o.push("<line class='avg' x1='" + L + "' x2='" + (W - R) + "' y1='" + y(avg).toFixed(1) + "' y2='" + y(avg).toFixed(1) + "'></line>");
  }
  // the line, broken where a season has no value
  var seg = [];
  var flush = function () { if (seg.length > 1) o.push("<polyline class='line' points='" + seg.join(' ') + "'></polyline>"); seg = []; };
  ys.forEach(function (v, j) { if (v === null) flush(); else seg.push(x(j).toFixed(1) + ',' + y(v).toFixed(1)); });
  flush();
  if (n <= 24 || mode === 'season') ys.forEach(function (v, j) { if (v !== null) o.push("<circle class='pt' cx='" + x(j).toFixed(1) + "' cy='" + y(v).toFixed(1) + "' r='" + (n > 40 ? 2.5 : 3.5) + "'></circle>"); });
  o.push("<line class='hair' y1='" + T + "' y2='" + (T + ph) + "' x1='0' x2='0' visibility='hidden'></line><circle class='hot' data-s='0' r='5.5' visibility='hidden'></circle>");
  o.push("<rect class='hit' x='" + (L - 10) + "' y='0' width='" + (pw + 20) + "' height='" + H + "'></rect>");
  PF.charts[i] = { series: [{ m: m, ys: ys }], x: x, y: function (v) { return y(v); }, seasons: seasons, n: n, W: W };
  var latest = null; for (var j = ys.length - 1; j >= 0; j--) if (ys[j] !== null) { latest = j; break; }
  var sub = mode === 'season'
    ? (avg === null ? '' : PF.ctx.avg + ' ' + (m.kind === 'count' ? avg.toFixed(1) + PF.ctx.per : pfFmt(m, avg)) + ' (dashed line)')
    : (latest === null ? '' : pfFmt(m, ys[latest]) + ' after ' + PF.ctx.name(seasons[latest]));
  return "<figure class='pf-chart'><figcaption><b>" + esc(m.label) + '</b>' + (m.rec ? " <span class='pf-rec' title='Only seasons with game-by-game records (from Autumn 2014) have this stat'>recorded games</span>" : '') +
    "<span class='pf-sub'>" + sub + '</span></figcaption>' +
    "<svg class='pf-svg' data-chart='" + i + "' tabindex='0' viewBox='0 0 " + W + ' ' + H + "' role='img' aria-label='" + esc(m.label) + ' ' + (mode === 'season' ? PF.ctx.each : PF.ctx.toDate).toLowerCase() +
    '. Use the left and right arrow keys to read ' + PF.ctx.read + '.' + "'>" + o.join('') + '</svg></figure>';
}

// Every picked stat as a series on one chart. Stats of one kind (all counts, all per-game rates or all percentages) share
// the real axis. Mixed kinds can't share an axis honestly, so each line is then drawn as a share of the player's own
// highest value for that stat (100% = their high); the tooltip and the table always give the real numbers.
function pfCombined(ms, seasons, mode, W) {
  var H = 320, n = seasons.length, label = ms.length <= 4, L = 50, R = label ? 150 : 16, T = 16, B = 30, pw = W - L - R, ph = H - T - B;
  if (pw < 160) { R = 16; label = false; pw = W - L - R; }
  var raw = ms.map(function (m) { return pfSeries(m, seasons, mode); });
  var same = ms.every(function (m) { return pfUnit(m) === pfUnit(ms[0]); });
  var peak = raw.map(function (ys) { return Math.max.apply(null, ys.filter(function (v) { return v !== null; }).concat([0])); });
  var sv = function (v, k) { return v === null ? null : same ? v : (peak[k] ? 100 * v / peak[k] : 0); };
  var all = []; raw.forEach(function (ys, k) { ys.forEach(function (v) { if (v !== null) all.push(sv(v, k)); }); });
  var hi = Math.max.apply(null, all.concat([0])), lo = 0;
  if (same && ms.every(function (m) { return m.floor; })) { lo = Math.max(0, Math.floor((Math.min.apply(null, all) - 5) / 10) * 10); }
  if (!same) hi = 100;
  var step = pfNice((hi - lo) / 5 || 1); hi = Math.max(lo + step, Math.ceil(hi / step - 1e-9) * step);
  if (same && ms[0].max && hi > ms[0].max) hi = ms[0].max;
  if (same && pfUnit(ms[0]) === 'count' && step < 1) { step = 1; hi = Math.max(hi, 1); }
  var unit = same ? (ms[0].unit || '') : '%';
  var x = function (j) { return L + (n === 1 ? pw / 2 : pw * j / (n - 1)); }, y = function (v) { return T + ph * (1 - (v - lo) / (hi - lo)); };
  var o = [];
  for (var t = lo; t <= hi + 1e-9; t += step) {
    o.push("<line class='grid' x1='" + L + "' x2='" + (L + pw) + "' y1='" + y(t).toFixed(1) + "' y2='" + y(t).toFixed(1) + "'></line>");
    o.push("<text class='ax' x='" + (L - 8) + "' y='" + (y(t) + 4).toFixed(1) + "' text-anchor='end'>" + (+t.toFixed(2)) + unit + '</text>');
  }
  var marks = [], last = -1, gap = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(pw / 80))));
  seasons.forEach(function (s, j) { if ((j === 0 || PF.ctx.tick(s) !== PF.ctx.tick(seasons[j - 1])) && (last < 0 || j - last >= gap)) { marks.push(j); last = j; } });
  marks.forEach(function (j) { o.push("<text class='ax' x='" + x(j).toFixed(1) + "' y='" + (H - 8) + "' text-anchor='middle'>" + PF.ctx.tick(seasons[j]) + '</text>'); });
  o.push("<line class='axis' x1='" + L + "' x2='" + (L + pw) + "' y1='" + (T + ph) + "' y2='" + (T + ph) + "'></line>");
  var ends = [];
  raw.forEach(function (ys, k) {
    var cls = 's' + (k + 1), seg = [];
    var flush = function () { if (seg.length > 1) o.push("<polyline class='line " + cls + "' points='" + seg.join(' ') + "'></polyline>"); seg = []; };
    ys.forEach(function (v, j) { if (v === null) flush(); else seg.push(x(j).toFixed(1) + ',' + y(sv(v, k)).toFixed(1)); });
    flush();
    // a lone season between gaps still shows; every season gets a dot when there are few
    ys.forEach(function (v, j) {
      var lone = v !== null && (j === 0 || ys[j - 1] === null) && (j === n - 1 || ys[j + 1] === null);
      if (v !== null && (n <= 24 || lone)) o.push("<circle class='pt " + cls + "' cx='" + x(j).toFixed(1) + "' cy='" + y(sv(v, k)).toFixed(1) + "' r='3'></circle>");
    });
    for (var j = n - 1; j >= 0; j--) if (ys[j] !== null) { ends.push({ k: k, j: j, y: y(sv(ys[j], k)) }); break; }
  });
  if (label) {   // names at the line ends, pushed apart so they don't overlap
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var e = 1; e < ends.length; e++) if (ends[e].y - ends[e - 1].y < 15) ends[e].y = ends[e - 1].y + 15;
    var over = ends.length ? ends[ends.length - 1].y - (T + ph) : 0;
    if (over > 0) ends.forEach(function (a) { a.y -= over; });
    ends.forEach(function (a) {
      o.push("<text class='end' x='" + (L + pw + 8) + "' y='" + (a.y + 4).toFixed(1) + "'>" + esc(ms[a.k].label) + '</text>');
    });
  }
  o.push("<line class='hair' y1='" + T + "' y2='" + (T + ph) + "' x1='0' x2='0' visibility='hidden'></line>");
  ms.forEach(function (m, k) { o.push("<circle class='hot s" + (k + 1) + "' data-s='" + k + "' r='5.5' visibility='hidden'></circle>"); });
  o.push("<rect class='hit' x='" + (L - 10) + "' y='0' width='" + (pw + 20) + "' height='" + H + "'></rect>");
  PF.charts[0] = { series: ms.map(function (m, k) { return { m: m, ys: raw[k] }; }), x: x, y: function (v, k) { return y(sv(v, k)); }, seasons: seasons, n: n, W: W };
  var legend = "<ul class='pf-legend'>" + ms.map(function (m, k) { return "<li><i class='s" + (k + 1) + "'></i>" + esc(m.label) + '</li>'; }).join('') + '</ul>';
  var sub = same ? (mode === 'season' ? PF.ctx.each : PF.ctx.toDate) + ', on one scale'
    : 'Different kinds of stats, so each line is shown as a share of ' + PF.ctx.own + ' own highest value for that stat (100% = their high). Hover or open the table for the real numbers.';
  return "<figure class='pf-chart pf-wide'><figcaption><b>" + ms.map(function (m) { return esc(m.label); }).join(', ') + "</b><span class='pf-sub'>" + sub + '</span></figcaption>' + legend +
    "<svg class='pf-svg' data-chart='0' tabindex='0' viewBox='0 0 " + W + ' ' + H + "' role='img' aria-label='" + esc(ms.map(function (m) { return m.label; }).join(', ')) +
    ' on one chart. Use the left and right arrow keys to read ' + PF.ctx.read + '.' + "'>" + o.join('') + '</svg></figure>';
}

// who they set up and who sets them up, from goals in recorded games
function pfLinks(d) {
  var sid = PF.linkSeason, name = d.name;
  var rows = d.links.filter(function (l) { return (sid === 'all' || l.season_id === +sid) && l.shooter !== l.who; });
  var to = {}, from = {};
  rows.forEach(function (l) {
    if (l.who === name) { to[l.shooter] = to[l.shooter] || { n: 0, p: 0 }; to[l.shooter].n++; to[l.shooter].p += l.prim; }
    else if (l.shooter === name) { from[l.who] = from[l.who] || { n: 0, p: 0 }; from[l.who].n++; from[l.who].p += l.prim; }
  });
  var list = function (o) { return Object.keys(o).map(function (k) { return { name: k, n: o[k].n, p: o[k].p }; }).sort(function (a, b) { return b.n - a.n || b.p - a.p || a.name.localeCompare(b.name, 'en'); }); };
  var A = list(to), Bl = list(from);
  // goals they scored in those seasons, and how many had an assist
  var recIds = d.seasons.filter(function (s) { return s.rec && (sid === 'all' || s.id === +sid); }).map(function (s) { return s.id; });
  var goals = d.seasons.filter(function (s) { return recIds.indexOf(s.id) >= 0 && s.r; }).reduce(function (a, s) { return a + s.r.G; }, 0);
  var assisted = q('SELECT COUNT(*) AS n FROM v_point WHERE shooter = ? AND assist1 IS NOT NULL AND assist1 <> shooter' + (sid === 'all' ? '' : ' AND season_id = ' + (+sid)), [name])[0].n;
  var pair = {};
  A.forEach(function (x) { pair[x.name] = (pair[x.name] || 0) + x.n; }); Bl.forEach(function (x) { pair[x.name] = (pair[x.name] || 0) + x.n; });
  var best = Object.keys(pair).sort(function (a, b) { return pair[b] - pair[a] || a.localeCompare(b, 'en'); })[0];
  var totA = A.reduce(function (a, x) { return a + x.n; }, 0), totB = Bl.reduce(function (a, x) { return a + x.n; }, 0);
  var bars = function (L, verb, empty) {
    if (!L.length) return "<p class='pf-muted'>" + empty + '</p>';
    var top = L[0].n, show = 8;
    return "<ol class='pf-bars'>" + L.map(function (x, i) {
      return "<li" + (i >= show ? " class='pf-more' hidden" : '') + "><a href='#profile/" + encodeURIComponent(x.name) + "' class='pf-bar-k'>" + esc(x.name) + '</a>' +
        "<span class='pf-bar-t' data-tip='" + esc(x.n + ' ' + verb + (x.n === 1 ? '' : 's') + ', ' + x.p + ' as the primary assist') + "'><i style='width:" + Math.max(3, Math.round(100 * x.n / top)) + "%'></i></span>" +
        "<span class='pf-bar-v'>" + x.n + '</span></li>';
    }).join('') + '</ol>' + (L.length > show ? "<button type='button' class='card-clear pf-showall'>Show all " + L.length + '</button>' : '');
  };
  var recSeasons = d.seasons.filter(function (s) { return s.rec && s.r; });
  if (!recSeasons.length) return '';
  var tile = function (v, k, s) { return "<div class='pf-tile'><div class='k'>" + k + "</div><div class='v'>" + v + "</div><div class='s'>" + s + '</div></div>'; };
  return "<section class='card pf-card' id='pf-links'><div class='pf-head-row'><h2>Assist connections</h2>" +
    "<label class='pf-season-pick'>Seasons <select id='pf-link-season'><option value='all'>All recorded seasons</option>" +
    recSeasons.slice().reverse().map(function (s) { return "<option value='" + s.id + "'" + (String(s.id) === String(sid) ? ' selected' : '') + '>' + esc(pfSeasonName(s)) + '</option>'; }).join('') +
    '</select></label></div>' +
    "<p class='pf-muted'>Goals in games with full records (from Autumn 2014). A goal counts once for each assist on it, so a primary and a secondary assist both count. " +
    'Teammates and substitutes are both listed.</p>' +
    "<div class='pf-tiles'>" +
    tile(totA, 'Goals they set up', A.length + ' different scorer' + (A.length === 1 ? '' : 's')) +
    tile(totB, 'Assists on their goals', Bl.length + ' different assister' + (Bl.length === 1 ? '' : 's')) +
    tile(goals ? Math.round(100 * assisted / goals) + '%' : 'N/A', 'Their goals assisted', goals ? assisted + ' of ' + goals + (goals === 1 ? ' goal' : ' goals') : 'no goals in these seasons') +
    tile(best ? esc(best) : 'First link ahead', 'Closest link', best ? pair[best] + (pair[best] === 1 ? ' goal' : ' goals') + ' together, either way' : 'every goal counts') +
    '</div>' +
    "<div class='pf-two'><div><h3>Who they set up</h3><p class='pf-muted'>Scorers of the goals they assisted</p>" + bars(A, 'goal assisted', 'No assists in these seasons yet.') + '</div>' +
    "<div><h3>Who sets them up</h3><p class='pf-muted'>Assisters on the goals they scored</p>" + bars(Bl, 'assist', 'No assisted goals in these seasons yet.') + '</div></div>' + pfTwoWay(A, Bl) + '</section>';
}

// Two-way duos: partners with goals both ways, the most even first by the smaller of the two numbers
function pfTwoWay(A, B) {
  var back = keyBy(B, 'name');
  var L = A.filter(function (x) { return back[x.name]; }).map(function (x) { return { name: x.name, to: x.n, from: back[x.name].n }; })
    .sort(function (a, b) { return Math.min(b.to, b.from) - Math.min(a.to, a.from) || (b.to + b.from) - (a.to + a.from) || a.name.localeCompare(b.name, 'en'); });
  if (!L.length) return '';
  var top = Math.max.apply(null, L.map(function (x) { return Math.max(x.to, x.from); })), show = 8;
  var bar = function (n) { return "<i style='width:" + Math.max(3, Math.round(100 * n / top)) + "%'></i>"; };
  return "<h3>Two-way duos</h3><p class='pf-muted'>Partners where each has set up the other. Left: goals they set up for the partner. Right: goals the partner set up for them.</p>" +
    "<ol class='pf-bars pf-ways'>" + L.map(function (x, i) {
      return '<li' + (i >= show ? " class='pf-more' hidden" : '') + "><a class='pf-bar-k' href='" + esc(cProfile(x.name)) + "'>" + esc(x.name) + "</a><span class='pf-bar-v'>" + x.to + "</span><span class='pf-bar-t pf-way-l'>" + bar(x.to) +
        "</span><span class='pf-bar-t'>" + bar(x.from) + "</span><span class='pf-bar-v'>" + x.from + '</span></li>';
    }).join('') + '</ol>' + (L.length > show ? "<button type='button' class='card-clear pf-showall'>Show all " + L.length + '</button>' : '');
}

// ---------------------------------------------------------------- degrees of separation
// Everyone with a goal or assist in a recorded game; two players are linked when they were on the same goal (scorer or either assist).
function pfNet() {
  if (BB.pfNet) return BB.pfNet;
  materialize(BB.db, ['v_point']);
  var near = {}, n = {}, add = function (a, b) { (near[a] = near[a] || {})[b] = (near[a][b] || 0) + 1; };
  q('SELECT shooter, assist1, assist2 FROM v_point').forEach(function (r) {
    var on = [r.shooter, r.assist1, r.assist2].filter(function (x, i, all) { return x && isPlayer(x) && all.indexOf(x) === i; });
    on.forEach(function (a) { near[a] = near[a] || {}; on.forEach(function (b) { if (a !== b) add(a, b); }); });
  });
  Object.keys(near).forEach(function (a) { n[a] = Object.keys(near[a]).sort(function (x, y) { return near[a][y] - near[a][x] || x.localeCompare(y, 'en'); }); });
  BB.pfNet = { goals: near, near: n, hub: null };
  var most = 0, least = Infinity;   // the player who reaches the most others, in the fewest steps on average
  Object.keys(n).sort(function (a, b) { return a.localeCompare(b, 'en'); }).forEach(function (a) {
    var S = pfSteps(a), all = S.order.length, sum = S.order.reduce(function (t, p) { return t + S.far[p]; }, 0);
    if (all > most || (all === most && sum < least)) { most = all; least = sum; BB.pfNet.hub = a; }
  });
  return BB.pfNet;
}
function pfSteps(from) {   // steps to everyone who can be reached, and who comes before them
  var N = pfNet().near, far = {}, via = {}, line = [from]; far[from] = 0;
  for (var i = 0; i < line.length; i++) N[line[i]].forEach(function (b) { if (!(b in far)) { far[b] = far[line[i]] + 1; via[b] = line[i]; line.push(b); } });
  return { far: far, via: via, order: line };
}
function pfRoute(from, to, S) {
  if (!(to in S.far)) return "<p class='pf-muted'>" + esc(to) + ' has no link to ' + esc(from) + ' through goals in recorded games.</p>';
  var G = pfNet().goals, path = [to]; while (path[0] !== from) path.unshift(S.via[path[0]]);
  return "<ol class='pf-route' aria-label='" + esc('From ' + from + ' to ' + to) + "'>" + path.map(function (p, i) {
    return '<li>' + (i ? '<small>' + G[path[i - 1]][p] + (G[path[i - 1]][p] === 1 ? ' goal' : ' goals') + '</small>' : '') + "<a href='" + esc(cProfile(p)) + "'>" + esc(p) + '</a></li>';
  }).join('') + "</ol><p class='pf-muted'>" + (path.length - 1) + (path.length === 2 ? ' step' : ' steps') + '. The number on each step is the goals those two were both on.</p>';
}
function pfDegrees(name) {
  var net = pfNet(); if (!net.near[name] || !net.near[name].length) return '';
  var S = pfSteps(name), all = S.order.length - 1, at = {}, sum = 0;
  S.order.slice(1).forEach(function (p) { at[S.far[p]] = (at[S.far[p]] || 0) + 1; sum += S.far[p]; });
  var last = S.order[all], to = name === net.hub ? last : net.hub, max = S.far[last], big = Math.max.apply(null, Object.keys(at).map(function (k) { return at[k]; })), o = '';
  for (var k = 1; k <= max; k++) o += "<li><span class='pf-bar-k'>" + (k === 1 ? '1 step (partners)' : k + ' steps') + "</span><span class='pf-bar-t'><i style='width:" + Math.max(1, Math.round(100 * at[k] / big)) + "%'></i></span><span class='pf-bar-v'>" + at[k] + '</span></li>';
  return "<section class='card pf-card' id='pf-degrees'><h2>Degrees of separation</h2><p class='pf-muted'>Two players are one step apart when they were on the same goal, as scorer or with an assist, in any recorded game since Autumn 2014. " +
    "The <a href='#reference/glossary/network-stats'>glossary</a> says more.</p><div class='pf-two'><div><h3>How far away the league is</h3><ol class='pf-bars'>" + o + "</ol><p class='pf-muted'>" + (sum / all).toFixed(1) + ' steps on average to ' + all + (all === 1 ? ' player' : ' players') + '</p></div>' +
    "<div><h3><label for='pf-route-pick'>Find the route to</label></h3><input id='pf-route-pick' type='text' placeholder='Type a player' value='" + esc(to) + "'><div id='pf-route' aria-live='polite'>" + pfRoute(name, to, S) + '</div></div></div></section>';
}
function pfWireDegrees(name) {
  var input = document.getElementById('pf-route-pick'); if (!input) return;
  var S = pfSteps(name), names = Object.keys(pfNet().near).filter(function (p) { return p !== name; }).sort(function (a, b) { return a.localeCompare(b, 'en'); });
  var go = function (p) { input.value = p; input.blur(); document.getElementById('pf-route').innerHTML = pfRoute(name, p, S); };
  attachSuggest(input, names.map(function (p) { return { value: p, note: p in S.far ? S.far[p] + (S.far[p] === 1 ? ' step' : ' steps') : 'no link' }; }), go);
  input.addEventListener('focus', function () { input.select(); });
  input.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return; e.preventDefault();
    var v = fold(input.value).trim(), m = names.filter(function (p) { return fold(p) === v; }); if (!m.length && v) m = names.filter(function (p) { return fold(p).indexOf(v) >= 0; });
    if (m.length === 1) go(m[0]); else document.getElementById('pf-route').innerHTML = "<p class='pf-muted'>" + (m.length ? m.length + ' players match. Pick one from the list.' : 'No player with a goal or assist matches.') + '</p>';
  });
}

function renderProfile(arg) {
  var kind = /^(teams|seasons)(?:\/(.*))?$/.exec(arg || '');
  if (kind) { (kind[1] === 'teams' ? renderTeamProfile : renderSeasonProfile)(kind[2]); return; }
  PF.ctx = PF_PLAYER;
  var players = pfPlayers(), byName = {};
  players.forEach(function (p) { byName[p.name] = p; });
  var name = null; try { name = decodeURIComponent(arg || ''); } catch (e) { name = null; }
  if (name && !byName[name]) name = null;
  var app = document.getElementById('app');
  var picker = "<div><div class='card-picker'><label for='pf-pick'>" + (name ? 'Open another player' : 'Pick a player') + "</label><div class='card-pick-row'>" +
    "<input id='pf-pick' type='text' placeholder='Type a name' autocomplete='off' spellcheck='false'>" +
    "<button type='button' class='card-btn' id='pf-go'>Open</button><button type='button' class='card-btn ghost' id='pf-random'>Random player</button></div>" +
    "<p class='card-msg' id='pf-msg' aria-live='polite'></p></div></div>";
  if (!name) {
    // three players picked at random, new ones each time the page is opened without a player
    var pool = players.map(function (p) { return p.name; }), top = [];
    while (top.length < 3 && pool.length) top.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    app.innerHTML = "<div class='page-head'><h1>Profile</h1><p class='lede'>One player's page: their teams and seasons, career numbers, " +
      'personal bests, who they set up and who sets them up, and charts of how their numbers have changed season by season. ' +
      'It shows their own numbers only, never ranks. Teams and seasons have profiles too.</p></div>' + pfTabs('Players') + picker +
      "<p class='card-empty'>No player picked yet." + (top.length ? ' Try ' + top.map(function (n) { return "<a href='#profile/" + encodeURIComponent(n) + "'>" + esc(n) + '</a>'; }).join(', ').replace(/, ([^,]*)$/, function (m, last, at, all) { return (all.indexOf(',') < at ? ',' : '') + ' or ' + last; }) + '.' : '') + '</p>' + updatedHtml();
    pfWirePicker(players, byName);
    return;
  }
  document.title = name + ' - Profile - BB Dash';
  var d = pfData(name), S = d.seasons, prim = pfPrimary(d);
  PF.linkSeason = 'all';
  var hasR = S.some(function (s) { return s.r; }), hasG = S.some(function (s) { return s.g; });
  var y0 = S[0].year, lastS = S[S.length - 1], lastTeam = S.slice().reverse().filter(function (s) { return s.team; })[0];
  var curId = seasonsPlayed().slice(-1)[0].id;
  var c = d.career || {}, rt = d.rate || {}, gt = d.gtot, role = d.role || {};
  // who they are
  var tags = [];
  if (hasR) tags.push("<span class='pf-tag runner'>Runner</span>");
  if (hasG) tags.push("<span class='pf-tag goalie'>Goalie</span>");
  if (role.CAP) tags.push("<span class='pf-tag'>Captain &middot; " + role.CAP + ' season' + (role.CAP === 1 ? '' : 's') + '</span>');
  if (role.COM) tags.push("<span class='pf-tag'>Commissioner</span>");
  [['REF', 'Referee'], ['SK', 'Scorekeeper']].forEach(function (x) { if (role[x[0]]) tags.push("<span class='pf-tag'>" + x[1] + ' &middot; ' + role[x[0]] + ' game' + (role[x[0]] === 1 ? '' : 's') + '</span>'); });
  var sig = [];
  [['runner', 'Runner', d.rcard], ['goalie', 'Goalie', d.gcard]].forEach(function (x) {   // the card's styles, the first one filled
    if (x[2]) x[2].styles.forEach(function (st, i) {
      sig.push("<span class='pf-sig " + x[0] + (i ? ' more' : '') + "' title='" + esc(x[1] + ' card style: ' + st[1] + formulaTip(CARDS_CFG[x[0]], st[0])) + "'>" + esc(st[0]) + '</span>');
    });
  });
  var nSeasons = S.length, titles = c.CH || 0;
  var teamLine = lastTeam ? teamLink(lastTeam.id, lastTeam.team, chip(lastTeam.color, esc(lastTeam.team))) + " <span class='pf-muted'>&middot; " + (lastTeam.id === curId ? 'this season' : pfSeasonName(lastTeam)) + '</span>' : '';
  var head = pfTabs('Players') + "<div class='page-head pf-top'><div class='pf-id'>" + "<div class='pf-tags'>" + tags.join('') + sig.join('') + '</div>' +
    '<h1>' + esc(name) + '</h1>' +
    "<p class='pf-line'>" + teamLine + "</p><p class='pf-muted'>Playing since " + y0 + ' &middot; ' + nSeasons + ' season' + (nSeasons === 1 ? '' : 's') +
    (lastS.id === curId ? '' : ' &middot; last played ' + pfSeasonName(lastS)) + '</p>' +
    (d.rcard || d.gcard ? "<p class='pf-links'><a href='#cards/" + encodeURIComponent(name) + "'>Cards</a></p>" : '') + '</div></div>';
  // career numbers
  var tile = function (v, k, s) { return "<div class='pf-tile'><div class='k'>" + k + "</div><div class='v'>" + v + '</div>' + (s ? "<div class='s'>" + s + '</div>' : '') + '</div>'; };
  var tiles = [];
  if (hasR) {
    tiles.push(tile(nz(c.SZN), 'Seasons', titles ? titles + ' title' + (titles === 1 ? '' : 's') + ' with their team' : ''));
    tiles.push(tile(nz(S.reduce(function (a, s) { return a + (s.r ? s.r.GP : 0); }, 0)), 'Games', ''));
    tiles.push(tile(nz(c.G), 'Goals', ''), tile(nz(c.A), 'Assists', ''), tile(nz(c.P), 'Points', rt.GP ? (rt.P / rt.GP).toFixed(2) + ' a game' : ''));
    if (rt.GPR) tiles.push(tile(Math.round(100 * rt.PTG / rt.GPR) + '%', 'Games with a point', 'of ' + rt.GPR + ' recorded games'));
  }
  if (gt) {
    tiles.push(tile(gt.GP, 'Games in net', ''), tile(gt.SH ? (100 * gt.SV / gt.SH).toFixed(1) + '%' : 'N/A', 'Save %', gt.SH ? commas(gt.SV) + ' saves' : 'no shots recorded'),
      tile(gt.GP ? (gt.GA / gt.GP).toFixed(2) : 'N/A', 'Goals against avg', ''), tile(gt.SHO || 0, 'Shutouts', gt.SHO ? '' : 'first one ahead'));
  }
  // personal bests and badges
  var bestP = S.filter(function (s) { return s.r; }), bs = bestP.length ? argmax(bestP, function (s) { return [s.r.P, s.id]; }) : null;
  var sn = function (id) { return pfSeasonName(S.filter(function (s) { return s.id === id; })[0] || { season: 21, year: '', session: 1 }); };
  var pb = [];
  if (hasR) {
    pb.push(tile(d.bestGame ? d.bestGame.P + (d.bestGame.P === 1 ? ' pt' : ' pts') : 'First point ahead', 'Best game', d.bestGame ? d.bestGame.G + ' G, ' + d.bestGame.A + ' A &middot; ' + sn(d.bestGame.season_id) : 'every game counts'));
    if (bs) pb.push(tile(bs.r.P ? bs.r.P + (bs.r.P === 1 ? ' pt' : ' pts') : bs.r.GP + ' GP', 'Best season', pfSeasonName(bs)));
  }
  if (hasG) {
    var gq = S.filter(function (s) { return s.g && s.g.SH && s.g.SGP >= 3; }); if (!gq.length) gq = S.filter(function (s) { return s.g && s.g.SH; });
    var gb = gq.length ? argmax(gq, function (s) { return [s.g.SV / s.g.SH, s.id]; }) : null;
    if (d.bestSaves) pb.push(tile(d.bestSaves.SV + ' saves', 'Most saves in a game', sn(d.bestSaves.season_id)));
    if (gb) pb.push(tile((100 * gb.g.SV / gb.g.SH).toFixed(1) + '%', 'Best season save %', pfSeasonName(gb)));
  }
  var badges = [].concat(d.rcard ? d.rcard.badges : [], d.gcard ? d.gcard.badges : []).filter(function (b, i, a) { return a.indexOf(b) === i; });
  var html = head + picker +
    "<section class='card pf-card'><h2>Career</h2><div class='pf-tiles'>" + tiles.join('') + '</div>' +
    (pb.length ? "<h3>Personal bests</h3><div class='pf-tiles'>" + pb.join('') + '</div>' : '') +
    (badges.length ? "<h3>Badges</h3><div class='pf-badges'>" + badges.map(function (b) { return "<span class='pf-badge'>" + esc(b) + '</span>'; }).join('') + '</div>' +
      "<p class='pf-muted'>From their <a href='#cards/" + encodeURIComponent(name) + "'>cards</a>; the <a href='#reference/glossary/badges'>glossary</a> explains each badge.</p>" : '') +
    '</section>';
  // performance over time
  html += pfPerf(d, PF_BASIC[prim], 'Season by season', [['runner', 'Runner'], ['goalie', 'Goalie']],
    'Each point is a season the player was on a roster or in net, in order; seasons they missed are skipped. ' +
    'Stats marked <i>recorded games</i> exist only for seasons with game-by-game records (from Autumn 2014). In <i>Career to date</i> rates are worked out from all their games so far, ' +
    'not averaged across seasons.');
  html += pfLinks(d) + pfDegrees(name);
  // every season
  var trows = S.slice().reverse().map(function (s) {
    var o = { Season: seasonLink(s.id, esc(pfSeasonName(s))), Team: s.team ? teamLink(s.id, s.team, chip(s.color, esc(s.team))) + roleBadge(s.role) : "<span class='pf-muted'>Substitute</span>" };
    if (hasR) ['GP', 'G', 'A', 'P', 'PIM'].forEach(function (k) { o[k] = s.r ? s.r[k] : '&ndash;'; });
    if (hasG) { o.GGP = s.g ? s.g.GP : '&ndash;'; o.SV = s.g && s.g.SH ? s.g.SV : '&ndash;'; o.GA = s.g ? s.g.GA : '&ndash;'; o.SVP = s.g && s.g.SH ? (100 * s.g.SV / s.g.SH).toFixed(1) : '&ndash;'; }
    return o;
  });
  var cols = [{ key: 'Season', label: 'Season', align: 'left' }, { key: 'Team', label: 'Team', align: 'left' }];
  if (hasR) cols = cols.concat(['GP', 'G', 'A', 'P', 'PIM'].map(function (k) { return { key: k, label: hdr(k), align: 'center' }; }));
  if (hasG) cols = cols.concat([['GGP', 'GP in net'], ['SV', 'SV'], ['GA', 'GA'], ['SVP', 'SV%']].map(function (k) { return { key: k[0], label: k[1] === 'GP in net' ? k[1] : hdr(k[1]), align: 'center' }; }));
  html += "<section class='card pf-card'><h2>Every season</h2>" + htmlTable(trows, cols).replace('class="stats"', 'class="stats pf-seasons"') +
    "<p class='pf-muted'>Older seasons have season totals only. A season with no team is one they played as a substitute.</p></section>" +
    "<div class='pf-tip' id='pf-tip' role='tooltip' hidden></div>" + updatedHtml();
  app.innerHTML = html;
  pfWirePicker(players, byName);
  pfDrawCharts();
  pfWireLinks();
  pfWirePerf(PF_BASIC[prim]);
  pfWireDegrees(name);
}
// The section with the charts: which stats to plot, one chart or several, each point or the running total. d.seasons
// holds the points; basic the stats picked at first; groups [key, name] the rows of stats. Picks stay for the next profile.
function pfPerf(d, basic, title, groups, foot) {
  var avail = PF.ctx.metrics.filter(function (m) { return pfHas(d, m); }), has = function (k) { return avail.some(function (m) { return m.key === k; }); };
  var sel = (PF.sels[PF.ctx.key] || basic).filter(has);
  if (!sel.length) sel = basic.filter(has);
  if (!sel.length && avail.length) sel = [avail[0].key];
  PF.data = d; PF.current = sel;
  return "<section class='card pf-card' id='pf-over-time'><div class='pf-head-row'><h2>" + title + '</h2>' +
    "<div class='pf-switches'><div class='pf-mode' role='radiogroup' aria-label='Charts'>" +
    [['separate', 'Separate charts'], ['together', 'One chart']].map(function (x) {
      return "<button type='button' role='radio' aria-checked='" + (PF.layout === x[0]) + "' data-layout='" + x[0] + "'>" + x[1] + '</button>';
    }).join('') + "</div><div class='pf-mode' role='radiogroup' aria-label='What each point shows'>" +
    [['season', PF.ctx.each], ['career', PF.ctx.toDate]].map(function (x) {
      return "<button type='button' role='radio' aria-checked='" + (PF.mode === x[0]) + "' data-mode='" + x[0] + "'>" + x[1] + '</button>';
    }).join('') + '</div></div></div>' +
    "<fieldset class='pf-picks'><legend class='sr-only'>Stats to plot</legend>" + groups.filter(function (g) { return avail.some(function (m) { return m.group === g[0]; }); }).map(function (g) {
      return "<div class='pf-group'><span class='pf-group-k'>" + g[1] + '</span>' + avail.filter(function (m) { return m.group === g[0]; }).map(function (m) {
        return "<label class='pf-pick" + (sel.indexOf(m.key) >= 0 ? ' on' : '') + "'><input type='checkbox' value='" + m.key + "'" + (sel.indexOf(m.key) >= 0 ? ' checked' : '') + '>' + esc(m.label) + '</label>';
      }).join('') + '</div>';
    }).join('') + "<button type='button' class='card-clear' id='pf-basic'>Back to the basic stats</button></fieldset>" +
    "<div class='pf-charts' id='pf-charts'></div>" +
    "<details class='pf-table'><summary>Show these numbers as a table</summary><div id='pf-table'></div></details>" +
    "<p class='pf-muted'>" + foot + '</p></section>';
}
function pfWirePerf(basic) {
  document.querySelectorAll('.pf-picks input').forEach(function (cb) {
    cb.addEventListener('change', function () {
      var on = Array.prototype.filter.call(document.querySelectorAll('.pf-picks input'), function (x) { return x.checked; }).map(function (x) { return x.value; });
      cb.parentNode.classList.toggle('on', cb.checked);
      PF.sels[PF.ctx.key] = on; PF.current = on; pfDrawCharts();
    });
  });
  document.getElementById('pf-basic').addEventListener('click', function () {
    delete PF.sels[PF.ctx.key]; PF.current = basic.filter(function (k) { return pfHas(PF.data, pfMetric(k)); });
    document.querySelectorAll('.pf-picks input').forEach(function (x) { x.checked = PF.current.indexOf(x.value) >= 0; x.parentNode.classList.toggle('on', x.checked); });
    pfDrawCharts();
  });
  ['mode', 'layout'].forEach(function (what) {
    document.querySelectorAll('.pf-mode [data-' + what + ']').forEach(function (b) {
      b.addEventListener('click', function () {
        PF[what] = b.getAttribute('data-' + what);
        document.querySelectorAll('.pf-mode [data-' + what + ']').forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
        pfDrawCharts();
      });
    });
  });
}
function pfWireLinks() {
  var ls = document.getElementById('pf-link-season');
  if (ls && !ls.dataset.wired) { ls.dataset.wired = '1'; ls.addEventListener('change', function () { PF.linkSeason = ls.value; document.getElementById('pf-links').outerHTML = pfLinks(PF.data); pfWireLinks(); }); }
  document.querySelectorAll('.pf-showall').forEach(function (b) {
    b.addEventListener('click', function () { b.previousElementSibling.querySelectorAll('.pf-more').forEach(function (li) { li.hidden = false; }); b.remove(); });
  });
}
function pfDrawCharts() {
  var d = PF.data, S = d.seasons, ms = PF.current.map(pfMetric).filter(Boolean);
  PF.charts = [];
  var box = document.getElementById('pf-charts');
  box.innerHTML = "<figure class='pf-chart'></figure>";   // drawn at the width it is shown at, so text stays at its real size
  var W = Math.max(260, Math.round(box.firstChild.clientWidth) || 480);
  PF.width = box.clientWidth;
  var together = PF.layout === 'together' && ms.length > 1;
  if (together) { box.innerHTML = "<figure class='pf-chart pf-wide'></figure>"; W = Math.max(260, Math.round(box.firstChild.clientWidth) || 960); }
  box.innerHTML = !ms.length ? "<p class='pf-muted'>Pick one or more stats above to plot them.</p>"
    : together ? pfCombined(ms.slice(0, PF_MAX_SERIES), S, PF.mode, W) +
        (ms.length > PF_MAX_SERIES ? "<p class='pf-muted'>One chart shows up to " + PF_MAX_SERIES + ' stats, so the first ' + PF_MAX_SERIES + ' picked are drawn; the table has them all.</p>' : '')
    : ms.map(function (m, i) { return pfChart(m, S, PF.mode, i, W); }).join('');
  // the same numbers as a table
  var t = '<table class="stats"><thead><tr>' + PF.ctx.cols.map(function (c) { return '<th style="text-align:left">' + c[0] + '</th>'; }).join('') + ms.map(function (m) { return '<th>' + esc(m.label) + '</th>'; }).join('') + '</tr></thead><tbody>';
  var series = ms.map(function (m) { return pfSeries(m, S, PF.mode); });
  S.forEach(function (s, j) {
    t += '<tr>' + PF.ctx.cols.map(function (c) { return '<td style="text-align:left">' + esc(c[1](s)) + '</td>'; }).join('') +
      ms.map(function (m, k) { return '<td style="text-align:center">' + pfFmt(m, series[k][j]) + '</td>'; }).join('') + '</tr>';
  });
  document.getElementById('pf-table').innerHTML = ms.length ? t + '</tbody></table>' : '';
  document.querySelectorAll('.pf-svg').forEach(function (svg) {
    var c = PF.charts[+svg.getAttribute('data-chart')], cur = null;
    var at = function (j) {
      if (j === null) { pfHide(svg); return; }
      cur = j;
      var hair = svg.querySelector('.hair'), s = c.seasons[j], one = c.series.length === 1;
      hair.setAttribute('x1', c.x(j)); hair.setAttribute('x2', c.x(j)); hair.setAttribute('visibility', 'visible');
      svg.querySelectorAll('.hot').forEach(function (hot) {
        var k = +hot.getAttribute('data-s'), v = c.series[k].ys[j];
        if (v !== null) { hot.setAttribute('cx', c.x(j)); hot.setAttribute('cy', c.y(v, k)); hot.setAttribute('visibility', 'visible'); } else hot.setAttribute('visibility', 'hidden');
      });
      var tip = document.getElementById('pf-tip'); tip.textContent = '';
      var add = function (tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; el.textContent = text; return el; };
      if (one) {
        var m = c.series[0].m, v = c.series[0].ys[j];
        tip.appendChild(add('b', '', pfFmt(m, v)));
        tip.appendChild(add('span', '', ' ' + m.label + (PF.mode === 'career' ? ' (' + PF.ctx.toDate.toLowerCase() + ')' : '')));
        tip.appendChild(add('div', '', PF.ctx.name(s) + (PF.ctx.sub(s) ? ' · ' + PF.ctx.sub(s) : '') + (v === null && m.rec && !s.rec ? ' · no game records' : '')));
      } else {   // one row per stat: a key in the line's colour, the value, then the stat
        tip.appendChild(add('div', 'pf-tip-h', PF.ctx.name(s) + (PF.ctx.sub(s) ? ' · ' + PF.ctx.sub(s) : '') + (PF.mode === 'career' ? ' · ' + PF.ctx.toDate.toLowerCase() : '')));
        c.series.forEach(function (se, k) {
          var row = add('div', 'pf-tip-row', ''); row.appendChild(add('i', 's' + (k + 1), ''));
          row.appendChild(add('b', '', pfFmt(se.m, se.ys[j]))); row.appendChild(add('span', '', ' ' + se.m.label)); tip.appendChild(row);
        });
      }
      tip.hidden = false;
      var r = svg.getBoundingClientRect(), px = r.left + c.x(j) / c.W * r.width, w = tip.offsetWidth;
      if (one) {   // above the chart, centred on the season
        tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, px - w / 2)) + 'px';
        tip.style.top = Math.max(8, r.top - tip.offsetHeight - 6) + 'px';
      } else {   // beside the crosshair, inside the chart, so the caption and legend stay readable
        tip.style.left = (px + 14 + w > window.innerWidth - 8 ? Math.max(8, px - 14 - w) : px + 14) + 'px';
        tip.style.top = Math.max(8, r.top + 8) + 'px';
      }
    };
    var near = function (e) {
      var r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * c.W, best = 0;
      for (var j = 1; j < c.n; j++) if (Math.abs(c.x(j) - vx) < Math.abs(c.x(best) - vx)) best = j;
      return best;
    };
    svg.addEventListener('pointermove', function (e) { at(near(e)); });
    svg.addEventListener('pointerdown', function (e) { at(near(e)); });
    svg.addEventListener('pointerleave', function () { pfHide(svg); });
    svg.addEventListener('blur', function () { pfHide(svg); });
    svg.addEventListener('focus', function () { at(cur === null ? c.n - 1 : cur); });
    svg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); at(Math.max(0, Math.min(c.n - 1, (cur === null ? c.n - 1 : cur) + (e.key === 'ArrowLeft' ? -1 : 1)))); }
      else if (e.key === 'Escape') pfHide(svg);
    });
  });
}
function pfHide(svg) {
  svg.querySelector('.hair').setAttribute('visibility', 'hidden');
  svg.querySelectorAll('.hot').forEach(function (h) { h.setAttribute('visibility', 'hidden'); });
  var tip = document.getElementById('pf-tip'); if (tip) tip.hidden = true;
}
function pfWirePicker(players, byName) {
  var input = document.getElementById('pf-pick'), msg = document.getElementById('pf-msg');
  var open = function (n) { location.hash = '#profile/' + encodeURIComponent(n); };
  var typed = function () {
    var v = fold(input.value).trim(); if (!v) return;
    var exact = players.filter(function (p) { return fold(p.name) === v; }), part = players.filter(function (p) { return fold(p.name).indexOf(v) >= 0; });
    if (exact.length) open(exact[0].name);
    else if (part.length === 1) open(part[0].name);
    else msg.textContent = part.length ? part.length + ' players match "' + input.value.trim() + '". Pick one from the list.' : 'No player matches "' + input.value.trim() + '".';
  };
  attachSuggest(input, players.map(function (p) { return { value: p.name, note: (p.runner && p.goalie ? 'Runner and goalie' : p.runner ? 'Runner' : 'Goalie') }; }), open);
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); typed(); } });
  document.getElementById('pf-go').addEventListener('click', typed);
  document.getElementById('pf-random').addEventListener('click', function () { open(players[Math.floor(Math.random() * players.length)].name); });
}
// the bar tooltips of the assist lists (tap works the same as hover)
(function () {
  function show(e) {
    if (BB.page !== 'profile') return;
    var tip = document.getElementById('pf-tip'), el = e.target.closest && e.target.closest('.pf-bar-t[data-tip]');
    if (!tip || (e.target.closest && e.target.closest('.pf-svg'))) return;
    if (!el) { if (tip.dataset.bar) { tip.hidden = true; delete tip.dataset.bar; } return; }
    tip.textContent = el.getAttribute('data-tip'); tip.hidden = false; tip.dataset.bar = '1';
    var w = tip.offsetWidth, hh = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, e.clientX + 14)) + 'px';
    tip.style.top = (e.clientY + 18 + hh > window.innerHeight ? e.clientY - hh - 12 : e.clientY + 18) + 'px';
  }
  document.addEventListener('mousemove', show);
  document.addEventListener('click', show);
})();
// charts are redrawn when the page width changes
window.addEventListener('resize', function () {
  if (BB.page !== 'profile' || !PF.data || !document.getElementById('pf-charts')) return;
  clearTimeout(PF.rt);
  PF.rt = setTimeout(function () { var b = document.getElementById('pf-charts'); if (b && b.clientWidth !== PF.width) pfDrawCharts(); }, 150);
});
