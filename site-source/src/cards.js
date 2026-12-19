// ---------------------------------------------------------------- the cards page (#cards)
// Trading cards for the players picked on the page: a port of prototype-2-runner_gen_cards.py and
// prototype-2-goalie_gen_cards.py (player-cards in the project files). The cards show a player's own style and
// progress, never league ranks or percentiles. The card markup is the scripts' markup, character for character;
// tools/compare_player_cards.py checks that.

// The signatures, style chart axes and badges are defined in cards.json (built into the page as CARDS_CFG); the
// same file drives the card scripts. Each card kind has a 'stats' query with one row per player, and every axis value,
// badge condition and the pool are SQL expressions over that row.
var CSEAS = { 21: 'Spring', 22: 'Summer', 23: 'Autumn', 24: 'Winter' };

// Python's formatting, so the numbers on a card match the scripts': html.escape, '%.Nf', round() and str()
function pyE(s) {
  return (s === null || s === undefined ? 'None' : String(s)).replace(/\u00a0/g, ' ').trim()
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}
function pyF(x, d) {   // printf rounding of the exact binary value, ties to even
  var neg = x < 0, s = Math.abs(x).toFixed(100).split('.'), n = BigInt(s[0] + s[1].slice(0, d)), rest = s[1].slice(d);
  if (rest[0] > '5' || (rest[0] === '5' && (/[1-9]/.test(rest.slice(1)) || n % 2n === 1n))) n += 1n;
  var t = n.toString().padStart(d + 1, '0');
  return (neg ? '-' : '') + (d ? t.slice(0, -d) + '.' + t.slice(-d) : t);
}
function pyRound(x) { var f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); }
function pyS(v) { return v === null || v === undefined ? 'None' : String(v); }
function pyTitle(s) { return s.toLowerCase().replace(/(^|[^a-z])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
function commas(n) { return Number(n).toLocaleString('en-US'); }
function firstLast(name) { var i = name.indexOf(' '); return i < 0 ? [name, ''] : [name.slice(0, i), name.slice(i + 1)]; }
function keyBy(rows, k) { var o = {}; rows.forEach(function (r) { if (!(r[k] in o)) o[r[k]] = r; }); return o; }
function argmax(list, key) {   // Python's max(): the first of the largest
  var best = null, bk = null;
  list.forEach(function (x) {
    var k = key(x); if (!Array.isArray(k)) k = [k];
    var gt = bk === null;
    for (var i = 0; !gt && i < k.length; i++) { if (k[i] > bk[i]) { gt = true; break; } if (k[i] < bk[i]) break; }
    if (gt) { best = x; bk = k; }
  });
  return best;
}

// Everything the cards read, computed once: per kind, each eligible player's stats row, traits, pool shares,
// signature and badges
function cfgText(x) { return Array.isArray(x) ? x.join('\n') : x; }
function cardQuery(k) {
  var sel = k.axes.map(function (a) { return '(' + a.value + ') AS "a_' + a.key + '"'; })
    .concat(k.badges.map(function (b, i) { return '(' + b.earned + ') AS "b' + i + '"'; }), ['(' + k.pool + ') AS "in_pool"']);
  return 'SELECT s.*, ' + sel.join(', ') + ' FROM (\n' + cfgText(k.stats) + '\n) AS s WHERE ' + k.eligible;
}
function cardKind(kind) {
  var k = CARDS_CFG[kind], keys = k.axes.map(function (a) { return a.key; });
  var used = Object.keys(VIEW_SQL).filter(function (v) { return new RegExp('\\b' + v + '\\b').test(cardQuery(k)); });
  materialize(BB.db, used);
  var rows = q(cardQuery(k)), out = {};
  rows.forEach(function (r) { r.traits = {}; keys.forEach(function (a) { r.traits[a] = r['a_' + a]; }); });
  var pool = rows.filter(function (r) { return r.in_pool; }).map(function (r) { return r.traits; });
  var lower = {}, weight = {};
  k.axes.forEach(function (a) { lower[a.key] = !!a.lower_is_better; weight[a.key] = a.weight === undefined ? 1 : a.weight; });
  rows.forEach(function (r) {
    var share = keys.map(function (a) { return poolScore(pool, a, r.traits[a], lower[a]); });
    var sg = k.signature, fb = sg.fallback;
    var skill = argmax(sg.candidates, function (a) { return share[keys.indexOf(a)] * weight[a]; }), best = keys.indexOf(skill);
    if (fb && share[keys.indexOf(fb.axis)] >= fb.min_share && share[best] * weight[skill] < fb.max_best) best = keys.indexOf(fb.axis);
    var earned = k.badges.filter(function (b, i) { return r['b' + i]; }).map(function (b) { return b.name; }), hidden = {};
    k.badges.forEach(function (b) { if (earned.indexOf(b.name) >= 0) (b.replaces || []).forEach(function (x) { hidden[x] = true; }); });
    earned = earned.filter(function (b) { return !hidden[b]; }).slice(0, k.max_badges || 8);
    out[r.name] = { row: r, traits: r.traits, share: share, best: best, signature: k.axes[best].signature, badges: earned };
  });
  return out;
}
function cardData() {
  if (BB.cards) return BB.cards;
  BB.cards = { runner: cardKind('runner'), goalie: cardKind('goalie') };
  materialize(BB.db, ['v_runner_season', 'v_runner_game', 'v_goalie_season', 'v_goalie_game', 'v_goalie_total', 'v_runner_rate', 'v_runner_career']);
  return BB.cards;
}
function poolScore(pool, k, v, lowerBetter) {   // mid-rank share of the pool below v; shapes the chart, never shown
  var lo = 0, eq = 0;
  pool.forEach(function (t) { var x = t[k]; if (lowerBetter ? x > v : x < v) lo++; if (x === v) eq++; });
  return (lo + 0.5 * eq) / pool.length;
}
// An axis value as the chart shows it: {v}, {v:.2f}, {v:%} (times 100, rounded) and {s} (plural s)
function axisFmt(axis, v) {
  if (v === 0 && axis.zero) return axis.zero;
  return axis.format.replace(/\{v(?::([^}]*))?\}|\{s\}/g, function (m, spec) {
    if (m === '{s}') return v === 1 ? '' : 's';
    if (spec === undefined) return String(v);
    if (spec === '%') return pyRound(v * 100) + '%';
    var d = /^\.(\d+)f$/.exec(spec);
    if (!d) throw new Error('cards.json: unknown format ' + m);
    return pyF(v, +d[1]);
  });
}
// The style chart: six axes, each the player's mid-rank in the pool, scaled so the strongest trait reaches the rim
function radarSvg(t, axes, idx, best, accent, fill) {
  var top = Math.max.apply(null, idx) || 1, sc = idx.map(function (i) { return Math.max(i / top, 0.06); });
  var cx = 222, cy = 166, R = 108, o = [];
  var pt = function (i, r) { var a = (-90 + 60 * i) * (Math.PI / 180); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  var xy = function (p) { return pyF(p[0], 1) + ',' + pyF(p[1], 1); };
  var i;
  [1 / 3, 2 / 3, 1].forEach(function (f) {
    var qq = [0, 1, 2, 3, 4, 5].map(function (i) { return xy(pt(i, R * f)); }).join(' ');
    o.push('<polygon points="' + qq + '" fill="' + (f === 1 ? 'rgba(255,255,255,.03)' : 'none') + '" stroke="rgba(255,255,255,.14)" stroke-width="1"></polygon>');
  });
  for (i = 0; i < 6; i++) { var p = pt(i, R); o.push('<line x1="' + cx + '" y1="' + cy + '" x2="' + pyF(p[0], 1) + '" y2="' + pyF(p[1], 1) + '" stroke="rgba(255,255,255,.14)" stroke-width="1"></line>'); }
  o.push('<polygon points="' + sc.map(function (v, i) { return xy(pt(i, R * v)); }).join(' ') + '" fill="' + fill + '" stroke="' + accent + '" stroke-width="2.5" stroke-linejoin="round"></polygon>');
  sc.forEach(function (v, i) {
    var p = pt(i, R * v);
    o.push('<circle cx="' + pyF(p[0], 1) + '" cy="' + pyF(p[1], 1) + '" r="' + (i === best ? 6 : 4) + '" fill="' + (i === best ? '#FB923C' : accent) + '" stroke="#14213D" stroke-width="2"></circle>');
  });
  axes.forEach(function (ax, i) {
    var p = pt(i, R + 18), a = (i === 0 || i === 3) ? 'middle' : ((i === 1 || i === 2) ? 'start' : 'end');
    var y = p[1] + { 0: -22, 3: 12, 1: -4, 5: -4, 2: 4, 4: 4 }[i], col = i === best ? '#FB923C' : '#DCE3F2';
    o.push('<text x="' + pyF(p[0], 1) + '" y="' + pyF(y, 1) + '" text-anchor="' + a + '" font-size="11" font-weight="700" letter-spacing="1" fill="' + col + '">' + ax.label + '</text>');
    o.push('<text x="' + pyF(p[0], 1) + '" y="' + pyF(y + 14, 1) + '" text-anchor="' + a + '" font-size="10.5" fill="#A9B6D3">' + axisFmt(ax, t[ax.key]) + '</text>');
  });
  return o.join('\n');
}
function axesAria(axes, t) { return axes.map(function (a) { return pyTitle(a.label) + ' ' + axisFmt(a, t[a.key]); }).join(', '); }

var R_CHECK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#5EEAD4" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
var G_CHECK = R_CHECK.replace('#5EEAD4', '#A5B4FC');
var LAD_P = [1, 5, 10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500], LAD_RGP = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500];
var LAD_SV = [10, 50, 100, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000], LAD_GGP = [5, 10, 25, 50, 75, 100, 150, 200, 250, 300];
function nextUp(v, lad) { for (var i = 0; i < lad.length; i++) if (lad[i] > v) return lad[i]; return null; }
function prevUp(v, lad) { return Math.max.apply(null, [0].concat(lad.filter(function (x) { return x <= v; }))); }

// The runner card: front (style chart) and back (personal bests, badges, next milestones, recent seasons)
function runnerCard(name) {
  var K = CARDS_CFG.runner, res = cardData().runner[name];
  if (!res) return null;
  var t = res.traits, rt = q('SELECT * FROM v_runner_rate WHERE name = ?', [name])[0], k = q('SELECT * FROM v_runner_career WHERE name = ?', [name])[0];
  var seas = q('SELECT * FROM v_runner_season WHERE name = ? ORDER BY season_id DESC', [name]);
  var y0 = Math.min.apply(null, seas.map(function (s) { return s.year; })), cur = seas.filter(function (s) { return s.team; })[0] || seas[0];
  var svg = radarSvg(t, K.axes, res.share, res.best, '#5EEAD4', 'rgba(94,234,212,.24)'), sigName = res.signature, fl = firstLast(name);
  var aria = axesAria(K.axes, t);
  var stat = function (v, lab) { return '<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">' + v + '</div><div class="k">' + lab + '</div></div>'; };
  var front = '<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">\n' +
    '<div style="height:5px;background:#5EEAD4"></div>\n' +
    '<div style="padding:20px 24px 24px;display:flex;flex-direction:column;gap:16px">\n' +
    '<div style="display:flex;justify-content:space-between;align-items:center;height:16px">\n' +
    '<span class="k" style="color:#5EEAD4">RUNNER</span>\n' +
    '<span class="k">BB DASH</span>\n' +
    '</div>\n' +
    '<div style="display:flex;gap:18px;height:160px">\n' +
    '<div data-picture-slot style="width:128px;height:160px;flex:none;border-radius:14px;background:#1E2F55;border:1px solid rgba(255,255,255,.14);display:flex;align-items:flex-end;justify-content:center;padding-bottom:10px;box-sizing:border-box;font-size:11px;color:#A9B6D3">Player photo</div>\n' +
    '<div style="display:flex;flex-direction:column;justify-content:flex-end;gap:8px;min-width:0">\n' +
    '<span style="align-self:flex-start;font-size:11px;font-weight:800;letter-spacing:.1em;color:#14213D;background:#FB923C;border-radius:999px;padding:4px 10px">' + sigName.toUpperCase() + '</span>\n' +
    '<h1 style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:36px;line-height:1;font-weight:700;letter-spacing:-.01em">' + pyE(fl[0]) + '<br>' + pyE(fl[1]) + '</h1>\n' +
    '<div style="display:flex;align-items:center;gap:8px;font-size:13px;color:#DCE3F2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><i class="dot" style="background:' + pyE(cur.color || '#666') + ';margin-right:0;flex:none"></i>' + pyE(cur.team || 'Substitute') + ' &middot; ' + CSEAS[cur.season] + ' ' + cur.year + '</div>\n' +
    '<div style="font-size:13px;color:#A9B6D3">Playing since ' + y0 + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '<div style="display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid rgba(255,255,255,.14);border-bottom:1px solid rgba(255,255,255,.14);padding:10px 0;height:62px;box-sizing:border-box">\n' +
    stat(rt.GP, 'GAMES') + '\n' + stat(k.SZN, 'SEASONS') + '\n' + stat(k.G, 'GOALS') + '\n' + stat(k.A, 'ASSISTS') + '\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:4px">\n' +
    '<div style="display:flex;justify-content:space-between;align-items:center;height:16px">\n' +
    '<span class="k" style="color:#DCE3F2">PLAYING STYLE</span>\n' +
    '<span style="font-size:11px;color:#A9B6D3">scaled to their own strongest trait</span>\n' +
    '</div>\n' +
    '<svg viewBox="-4 0 452 324" width="452" height="324" role="img" aria-label="Playing style chart. Strongest trait: ' + sigName + '. ' + aria + '" style="display:block;font-family:Inter,system-ui,sans-serif">\n' +
    svg + '\n' +
    '</svg>\n' +
    '</div>\n' +
    '</div>\n' +
    '</div>\n';

  var bg = q('SELECT g.P, g.G, g.A1 + g.A2 AS A, s.year, s.season FROM v_runner_game g JOIN season s ON s.id = g.season_id ' +
             'WHERE g.name = ? ORDER BY g.P DESC, g.G DESC, g.season_id DESC LIMIT 1', [name])[0];
  var bs = argmax(seas, function (s) { return [s.P, s.season_id]; });
  var earned = res.badges;
  var goals = [];
  [[k.P, LAD_P, 'points'], [rt.GP, LAD_RGP, 'games']].forEach(function (g) {
    var v = g[0], n = nextUp(v, g[1]);
    if (n) {
      var p0 = prevUp(v, g[1]), frac = (v - p0) / (n - p0);
      var label = n === 1 && g[2] === 'points' ? 'First career point' : n + ' career ' + g[2];
      goals.push('<div style="display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;font-size:12.5px"><span style="color:#DCE3F2">' + label + '</span><span style="color:#A9B6D3">' + (n - v) + ' to go</span></div><div class="bar"><i style="width:' + Math.max(4, pyRound(frac * 100)) + '%"></i></div></div>');
    }
  });
  var rows = seas.slice(0, 4).map(function (s) {
    var team = s.team ? '<i class="dot" style="background:' + pyE(s.color) + '"></i>' + pyE(s.team) : '<span style="color:#A9B6D3">Substitute</span>';
    return '<tr><td>' + CSEAS[s.season] + ' ' + s.year + '</td><td>' + team + '</td><td class="n">' + pyS(s.GP) + '</td><td class="n">' + pyS(s.G) + '</td><td class="n">' + pyS(s.A) + '</td><td class="n">' + pyS(s.P) + '</td></tr>';
  });
  var hasBg = bg && bg.P;
  var bgtxt = hasBg ? bg.P + ' pts' : 'First point ahead', bgsub = hasBg ? CSEAS[bg.season] + ' ' + bg.year : 'every game counts';
  var bstxt = bs.P ? bs.P + ' pts' : bs.GP + ' GP';
  var tile4 = k.CH ? '<span class="num" style="font-size:22px;font-weight:700">' + k.CH + '</span><span class="k">TITLES</span><span style="font-size:11px;color:#A9B6D3">with their team</span>'
                   : '<span class="num" style="font-size:22px;font-weight:700">' + pyRound(t.pts * 100) + '%</span><span class="k">CONSISTENCY</span><span style="font-size:11px;color:#A9B6D3">games with a point</span>';
  var back = '<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">\n' +
    '<div style="height:5px;background:#5EEAD4"></div>\n' +
    '<div style="height:695px;box-sizing:border-box;padding:20px 24px 22px;display:flex;flex-direction:column;gap:16px">\n' +
    '<div style="display:flex;justify-content:space-between;align-items:baseline">\n' +
    '<h1 style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:24px;font-weight:700">' + pyE(name) + '</h1>\n' +
    '<span class="k" style="color:#5EEAD4">RUNNER</span>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">PERSONAL BESTS</span>\n' +
    '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">\n' +
    '<div class="tile"><span class="num" style="font-size:' + (hasBg ? 22 : 15) + 'px;line-height:1.2;font-weight:700;color:#FB923C">' + bgtxt + '</span><span class="k">BEST GAME</span><span style="font-size:11px;color:#A9B6D3">' + bgsub + '</span></div>\n' +
    '<div class="tile"><span class="num" style="font-size:22px;font-weight:700">' + bstxt + '</span><span class="k">BEST SEASON</span><span style="font-size:11px;color:#A9B6D3">' + CSEAS[bs.season] + ' ' + bs.year + '</span></div>\n' +
    '<div class="tile">' + tile4 + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">BADGES EARNED</span>\n' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px">' + earned.map(function (b) { return '<span class="badge">' + R_CHECK + b + '</span>'; }).join('') + '</div>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:10px">\n' +
    '<span class="k" style="color:#DCE3F2">NEXT UP</span>\n' +
    goals.join('') + '\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">RECENT SEASONS</span>\n' +
    '<table>\n' +
    '<colgroup><col style="width:110px"><col><col style="width:30px"><col style="width:30px"><col style="width:30px"><col style="width:30px"></colgroup>\n' +
    '<thead><tr><th>SEASON</th><th>TEAM</th><th class="n">GP</th><th class="n">G</th><th class="n">A</th><th class="n">P</th></tr></thead>\n' +
    '<tbody>\n' +
    rows.join('\n') + '\n' +
    '</tbody></table>\n' +
    '</div>\n' +
    '<div style="margin-top:auto;font-size:10.5px;line-height:1.5;color:#A9B6D3">The style chart compares each trait with a typical runner, then scales the shape to this player\'s strongest trait, so every card shows a full profile. It is not a ranking. Cleanliness is the share of recorded games without a penalty; consistency is the share with at least one point.</div>\n' +
    '</div>\n' +
    '</div>\n';
  return { front: front, back: back, signature: sigName, badges: earned };
}

// The goalie card
function goalieCard(name) {
  var K = CARDS_CFG.goalie, res = cardData().goalie[name];
  if (!res) return null;
  var t = res.traits, tot = q('SELECT * FROM v_goalie_total WHERE goalie = ?', [name])[0];
  var gs = q("SELECT g.*, s.year, s.season, s.session, r.team, r.color, r.role FROM v_goalie_season g JOIN season s ON s.id = g.season_id " +
             "LEFT JOIN v_runner_season r ON r.season_id = g.season_id AND r.name = g.goalie WHERE g.goalie = ? " +
             "ORDER BY g.season_id DESC, (r.team LIKE 'FREE AGENT%' OR r.team IS NULL)", [name]);
  var seen = {}; gs = gs.filter(function (s) { if (seen[s.season_id]) return false; seen[s.season_id] = true; return true; });   // one row per season, a named team first
  var y0 = Math.min.apply(null, gs.map(function (s) { return s.year; })), cur = gs[0];
  var svg = radarSvg(t, K.axes, res.share, res.best, '#A5B4FC', 'rgba(165,180,252,.24)'), sigName = res.signature, fl = firstLast(name), team = cur.team || 'Substitute';
  var pct = function (sv, sh) { return sh ? pyRound(100 * sv / sh) + '%' : 'N/A'; };
  var aria = 'Goaltending style chart. Strongest trait: ' + sigName + '. ' + axesAria(K.axes, t);
  var stat = function (v, lab) { return '<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">' + v + '</div><div class="k">' + lab + '</div></div>'; };
  var front = '<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">\n' +
    '<div style="height:5px;background:#A5B4FC"></div>\n' +
    '<div style="padding:20px 24px 24px;display:flex;flex-direction:column;gap:16px">\n' +
    '<div style="display:flex;justify-content:space-between;align-items:center;height:16px">\n' +
    '<span class="k" style="color:#A5B4FC">GOALIE</span>\n' +
    '<span class="k">BB DASH</span>\n' +
    '</div>\n' +
    '<div style="display:flex;gap:18px;height:160px">\n' +
    '<div data-picture-slot style="width:128px;height:160px;flex:none;border-radius:14px;background:#1E2F55;border:1px solid rgba(255,255,255,.14);display:flex;align-items:flex-end;justify-content:center;padding-bottom:10px;box-sizing:border-box;font-size:11px;color:#A9B6D3">Player photo</div>\n' +
    '<div style="display:flex;flex-direction:column;justify-content:flex-end;gap:8px;min-width:0">\n' +
    '<span style="align-self:flex-start;font-size:11px;font-weight:800;letter-spacing:.1em;color:#14213D;background:#FB923C;border-radius:999px;padding:4px 10px">' + sigName.toUpperCase() + '</span>\n' +
    '<h1 style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:36px;line-height:1;font-weight:700;letter-spacing:-.01em">' + pyE(fl[0]) + '<br>' + pyE(fl[1]) + '</h1>\n' +
    '<div style="display:flex;align-items:center;gap:8px;font-size:13px;color:#DCE3F2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><i class="dot" style="background:' + pyE(cur.color || '#666') + ';margin-right:0;flex:none"></i>' + pyE(team) + ' &middot; ' + CSEAS[cur.season] + ' ' + cur.year + '</div>\n' +
    '<div style="font-size:13px;color:#A9B6D3">In net since ' + y0 + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '<div style="display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid rgba(255,255,255,.14);border-bottom:1px solid rgba(255,255,255,.14);padding:10px 0;height:62px;box-sizing:border-box">\n' +
    stat(tot.GP, 'GAMES') + '\n' + stat(tot.SV || 0, 'SAVES') + '\n' + stat(pct(tot.SV || 0, tot.SH || 0), 'SAVE %') + '\n' + stat(tot.SHO, 'SHUTOUTS') + '\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:4px">\n' +
    '<div style="display:flex;justify-content:space-between;align-items:center;height:16px">\n' +
    '<span class="k" style="color:#DCE3F2">GOALTENDING STYLE</span>\n' +
    '<span style="font-size:11px;color:#A9B6D3">scaled to their own strongest trait</span>\n' +
    '</div>\n' +
    '<svg viewBox="-4 0 452 324" width="452" height="324" role="img" aria-label="' + aria + '" style="display:block;font-family:Inter,system-ui,sans-serif">\n' +
    svg + '\n' +
    '</svg>\n' +
    '</div>\n' +
    '</div>\n' +
    '</div>\n';

  var bg = q('SELECT g.SV, g.GA, s.year, s.season FROM v_goalie_game g JOIN season s ON s.id = g.season_id ' +
             'WHERE g.goalie = ? AND g.SV IS NOT NULL ORDER BY g.SV DESC, g.GA, g.season_id DESC LIMIT 1', [name])[0];
  var qual = gs.filter(function (s) { return s.SH && s.SGP >= 3; });
  if (!qual.length) qual = gs.filter(function (s) { return s.SH; });
  var bs = qual.length ? argmax(qual, function (s) { return [s.SV / s.SH, s.season_id]; }) : null;
  var w = res.row.wins, ties = res.row.ties, earned = res.badges;
  var goals = [];
  [[tot.SV || 0, LAD_SV, 'saves'], [tot.GP, LAD_GGP, 'games in net']].forEach(function (g) {
    var v = g[0], n = nextUp(v, g[1]);
    if (n) {
      var p0 = prevUp(v, g[1]), frac = (v - p0) / (n - p0);
      goals.push('<div style="display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;font-size:12.5px"><span style="color:#DCE3F2">' + commas(n) + ' career ' + g[2] + '</span><span style="color:#A9B6D3">' + commas(n - v) + ' to go</span></div><div class="bar"><i style="width:' + Math.max(4, pyRound(frac * 100)) + '%"></i></div></div>');
    }
  });
  var rows = gs.slice(0, 3).map(function (s) {
    var tm = s.team ? '<i class="dot" style="background:' + pyE(s.color) + '"></i>' + pyE(s.team) : '<span style="color:#A9B6D3">Substitute</span>';
    return '<tr><td>' + CSEAS[s.season] + ' ' + s.year + (s.session && s.session > 1 ? ' &middot; ' + s.session : '') + '</td><td>' + tm + '</td><td class="n">' + s.GP +
      '</td><td class="n">' + (s.SV !== null ? s.SV : '&ndash;') + '</td><td class="n">' + s.GA + '</td><td class="n">' + pct(s.SV || 0, s.SH || 0) + '</td></tr>';
  });
  var plural = function (n, one, many) { return n === 1 ? one : many; };
  var tile3 = tot.SHO ? '<span class="num" style="font-size:22px;font-weight:700">' + tot.SHO + '</span><span class="k">SHUTOUTS</span><span style="font-size:11px;color:#A9B6D3">career</span>'
                      : '<span class="num" style="font-size:15px;line-height:1.2;font-weight:700">First one ahead</span><span class="k">SHUTOUTS</span><span style="font-size:11px;color:#A9B6D3">every save counts</span>';
  var tilew = w ? '<span class="num" style="font-size:22px;font-weight:700;color:#FB923C">' + w + ' ' + plural(w, 'win', 'wins') + '</span><span class="k">WINS</span><span style="font-size:11px;color:#A9B6D3">' + (ties ? 'plus ' + ties + ' ' + plural(ties, 'tie', 'ties') : 'in net') + '</span>'
    : ties ? '<span class="num" style="font-size:22px;font-weight:700;color:#FB923C">' + ties + ' ' + plural(ties, 'tie', 'ties') + '</span><span class="k">TIES</span><span style="font-size:11px;color:#A9B6D3">first win ahead</span>'
    : '<span class="num" style="font-size:15px;line-height:1.2;font-weight:700;color:#FB923C">First win ahead</span><span class="k">WINS</span><span style="font-size:11px;color:#A9B6D3">every save counts</span>';
  var back = '<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">\n' +
    '<div style="height:5px;background:#A5B4FC"></div>\n' +
    '<div style="height:695px;box-sizing:border-box;padding:20px 24px 22px;display:flex;flex-direction:column;gap:16px">\n' +
    '<div style="display:flex;justify-content:space-between;align-items:baseline">\n' +
    '<h1 style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:24px;font-weight:700">' + pyE(name) + '</h1>\n' +
    '<span class="k" style="color:#A5B4FC">GOALIE</span>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">PERSONAL BESTS</span>\n' +
    '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px">\n' +
    '<div class="tile">' + tilew + '</div>\n' +
    '<div class="tile"><span class="num" style="font-size:22px;font-weight:700">' + (bg ? bg.SV + ' saves' : 'N/A') + '</span><span class="k">MOST SAVES</span><span style="font-size:11px;color:#A9B6D3">' + (bg ? CSEAS[bg.season] + ' ' + bg.year : 'no shots recorded') + '</span></div>\n' +
    '<div class="tile"><span class="num" style="font-size:22px;font-weight:700">' + (bs ? pct(bs.SV, bs.SH) : 'N/A') + '</span><span class="k">BEST SEASON</span><span style="font-size:11px;color:#A9B6D3">' + (bs ? CSEAS[bs.season] + ' ' + bs.year + ' save %' : '') + '</span></div>\n' +
    '<div class="tile">' + tile3 + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">BADGES EARNED</span>\n' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px">' + earned.map(function (b) { return '<span class="badge">' + G_CHECK + b + '</span>'; }).join('') + '</div>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:10px">\n' +
    '<span class="k" style="color:#DCE3F2">NEXT UP</span>\n' +
    goals.join('') + '\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">RECENT SEASONS</span>\n' +
    '<table>\n' +
    '<colgroup><col style="width:104px"><col><col style="width:30px"><col style="width:36px"><col style="width:30px"><col style="width:44px"></colgroup>\n' +
    '<thead><tr><th>SEASON</th><th>TEAM</th><th class="n">GP</th><th class="n">SV</th><th class="n">GA</th><th class="n">SV%</th></tr></thead>\n' +
    '<tbody>\n' +
    rows.join('\n') + '\n' +
    '</tbody></table>\n' +
    '</div>\n' +
    '<div style="margin-top:auto;font-size:10.5px;line-height:1.5;color:#A9B6D3">The style chart compares each trait with a typical goalie and is scaled to this goalie\'s strongest trait; it is not a ranking. Save % uses games with shots recorded. Wins and ties count games where the goalie\'s side is known.</div>\n' +
    '</div>\n' +
    '</div>\n';
  return { front: front, back: back, signature: sigName, badges: earned };
}

// ---------------------------------------------------------------- the page: a player picker and the picked players' cards
function cardPlayers() {
  var D = cardData();
  var names = Object.keys(D.runner).concat(Object.keys(D.goalie).filter(function (n) { return !D.runner[n]; }))
    .filter(function (n) { return /[a-z]/.test(n); });   // leaves out the placeholders BENCH and UNKNOWN
  return names.sort(function (a, b) { return a.localeCompare(b, 'en'); }).map(function (n) {
    return { name: n, runner: !!D.runner[n], goalie: !!D.goalie[n] };
  });
}
function renderCards(arg) {
  var D = cardData(), players = cardPlayers(), byName = {};
  players.forEach(function (p) { byName[p.name] = p; });
  var picked = (arg || '').split(',').map(function (s) { try { return decodeURIComponent(s); } catch (e) { return ''; } })
    .filter(function (n, i, a) { return byName[n] && a.indexOf(n) === i; });
  // suggestions: the career points leader, the goalie with most games and the latest season's points leader
  var top = function (rows) { return rows.length ? rows[0].name : null; };
  var tries = [top(q('SELECT name FROM v_runner_career ORDER BY P DESC LIMIT 1')),
               top(q('SELECT goalie AS name FROM v_goalie_total ORDER BY GP DESC LIMIT 1')),
               top(q('SELECT name FROM v_runner_season WHERE season_id = (SELECT MAX(season_id) FROM v_runner_season) ORDER BY P DESC, G DESC LIMIT 1'))]
    .filter(function (n, i, a) { return n && byName[n] && a.indexOf(n) === i; });
  var app = document.getElementById('app');
  app.innerHTML = "<div class='page-head'><h1>Cards</h1><p class='lede'>Trading cards made from each player's own numbers: a style chart, " +
    'personal bests, badges and the next milestones. They show no ranks, so a newcomer gets a full card too. ' +
    "Pick players to make their cards; the <a href='#reference/glossary/badges'>glossary</a> explains the badges.</p></div>" +
    "<div><div class='card-picker'><label for='card-pick'>Add a player</label><div class='card-pick-row'>" +
    "<input id='card-pick' type='text' list='card-names' placeholder='Type a name' autocomplete='off' spellcheck='false'>" +
    "<button type='button' class='card-btn' id='card-add'>Add</button><button type='button' class='card-btn ghost' id='card-random'>Random player</button></div>" +
    "<datalist id='card-names'>" + players.map(function (p) {
      return "<option value='" + esc(p.name) + "'>" + (p.runner && p.goalie ? 'Runner and goalie' : p.runner ? 'Runner' : 'Goalie') + '</option>';
    }).join('') + '</datalist>' +
    "<p class='card-msg' id='card-msg' aria-live='polite'></p><div class='card-picked' id='card-picked'></div></div></div>" +
    "<div id='card-list'></div>" + updatedHtml();

  var input = document.getElementById('card-pick'), msg = document.getElementById('card-msg');
  function save() {
    var h = '#cards' + (picked.length ? '/' + picked.map(encodeURIComponent).join(',') : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }
  function draw() {
    document.getElementById('card-picked').innerHTML = picked.length ? picked.map(function (n) {
      return "<button type='button' class='card-chip' data-remove='" + esc(n) + "' aria-label='Remove " + esc(n) + "'>" + esc(n) + " <span aria-hidden='true'>&times;</span></button>";
    }).join('') + (picked.length > 1 ? "<button type='button' class='card-clear' id='card-clear'>Clear all</button>" : '') : '';
    var list = document.getElementById('card-list');
    if (!picked.length) {
      list.innerHTML = "<p class='card-empty'>No players picked yet." + (tries.length ? ' Try ' + tries.map(function (n) {
        return "<a href='#cards/" + encodeURIComponent(n) + "' data-pick='" + esc(n) + "'>" + esc(n) + '</a>';
      }).join(', ').replace(/, ([^,]*)$/, ' or $1') + '.' : '') + '</p>';
      return;
    }
    list.innerHTML = picked.slice().reverse().map(function (n) {
      var p = byName[n], h = "<section class='card-player'><h2>" + esc(n) + " <a class='card-profile' href='#profile/" + encodeURIComponent(n) + "'>Profile</a></h2>";
      [['runner', runnerCard], ['goalie', goalieCard]].forEach(function (kind) {
        if (!p[kind[0]]) return;
        var c = kind[1](n);
        h += "<h3 class='card-kind'>" + (kind[0] === 'runner' ? 'Runner card' : 'Goalie card') + " <span>&middot; " + esc(c.signature) + '</span></h3>' +
          "<div class='card-pair'>" + ['front', 'back'].map(function (side) {
            return "<div class='pcard' aria-label='" + esc(n) + ' ' + kind[0] + ' card, ' + side + "'><div class='pcard-in bbcard " + kind[0] + "'>" + c[side] + '</div></div>';
          }).join('') + '</div>';
      });
      return h + '</section>';
    }).join('');
    fitCards();
  }
  function pick(n) {
    if (!n) return false;
    if (picked.indexOf(n) < 0) picked.push(n);
    input.value = ''; msg.textContent = ''; save(); draw();
    return true;
  }
  function pickTyped() {
    var v = input.value.trim().toLowerCase(); if (!v) return;
    var exact = players.filter(function (p) { return p.name.toLowerCase() === v; });
    var part = players.filter(function (p) { return p.name.toLowerCase().indexOf(v) >= 0; });
    if (exact.length) pick(exact[0].name);
    else if (part.length === 1) pick(part[0].name);
    else msg.textContent = part.length ? part.length + ' players match "' + input.value.trim() + '". Pick one from the list.' : 'No player with a card matches "' + input.value.trim() + '".';
  }
  input.addEventListener('input', function (e) {   // a name chosen from the list is added at once; typing waits for Enter or Add
    if (e.inputType && e.inputType !== 'insertReplacementText') return;
    if (byName[input.value]) pick(input.value);
  });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pickTyped(); } });
  document.getElementById('card-add').addEventListener('click', pickTyped);
  document.getElementById('card-random').addEventListener('click', function () {
    var left = players.filter(function (p) { return picked.indexOf(p.name) < 0; });
    if (left.length) pick(left[Math.floor(Math.random() * left.length)].name);
  });
  CARD_CLICK = function (e) {
    var r = e.target.closest('[data-remove]'), c = e.target.closest('#card-clear'), t = e.target.closest('[data-pick]');
    if (r) { picked.splice(picked.indexOf(r.getAttribute('data-remove')), 1); save(); draw(); }
    else if (c) { picked = []; save(); draw(); }
    else if (t) { e.preventDefault(); pick(t.getAttribute('data-pick')); }
  };
  draw();
}
var CARD_CLICK = null;   // the cards page's click handler, replaced at every visit to the page
document.addEventListener('click', function (e) { if (BB.page === 'cards' && CARD_CLICK) CARD_CLICK(e); });
// Cards are drawn at 500 x 700 and scaled down to fit narrow screens
function fitCards() {
  document.querySelectorAll('.pcard').forEach(function (c) {
    var s = c.clientWidth / 500;
    c.firstChild.style.transform = s < 0.999 ? 'scale(' + s + ')' : '';
  });
}
window.addEventListener('resize', fitCards);
