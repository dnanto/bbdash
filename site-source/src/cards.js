// ---------------------------------------------------------------- the cards page (#cards)
// Trading cards for the players picked on the page: a port of prototype-2-runner_gen_cards.py and
// prototype-2-goalie_gen_cards.py (player-cards in the project files). The cards show a player's own style and
// progress, never league ranks or percentiles. The card markup is the scripts' markup, character for character;
// tools/compare_player_cards.py checks that.

// The style chart, styles, and badges are defined in cards.json (built into the page as CARDS_CFG); the same file
// drives the card scripts. Each card kind has a 'stats' query with one row per player, and every axis value, style,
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

// Everything the cards read, computed once: per kind, each eligible player's stats row, axis values, styles, chart
// scale, season highs, typical player and badges. A port of compute() in cards_config.py (player-cards).
var CSHORT = { 21: 'Spr', 22: 'Sum', 23: 'Aut', 24: 'Win' };
var C_HIGH = '#FDE68A', C_TYPICAL = '#F9A8D4', C_ORANGE = '#FB923C';   // season highs, typical player, the first style
var CCX = 228, CCY = 170, CRR = 102;                                    // chart centre and radius (viewBox units)
function cfgText(x) { return Array.isArray(x) ? x.join('\n') : x; }
function cardQuery(k) {
  var ch = k.chart, st = k.styles;
  var sel = k.axes.map(function (a) { return '(' + a.value + ') AS "a_' + a.key + '"'; })
    .concat(k.badges.map(function (b, i) { return '(' + b.earned + ') AS "b' + i + '"'; }), ['(' + k.pool + ') AS "in_pool"', '(' + ch.games + ') AS "chart_games"']);
  sel.push('(CASE ' + ch.stages.map(function (s, i) { return 'WHEN (' + s.when + ') THEN ' + i; }).join(' ') + ' ELSE ' + (ch.stages.length - 1) + ' END) AS "stage"');
  st.list.forEach(function (s, i) {
    sel.push('(' + (s.value === undefined ? '1' : s.value) + ') AS "sv' + i + '"', '(' + s.eligible + ') AS "se' + i + '"', '(' + s.reason + ') AS "sr' + i + '"');
  });
  st.fallbacks.forEach(function (f, i) { sel.push('(' + f.when + ') AS "fw' + i + '"', '(' + f.reason + ') AS "fr' + i + '"'); });
  return 'SELECT s.*, ' + sel.join(', ') + ' FROM (\n' + cfgText(k.stats) + '\n) AS s WHERE ' + k.eligible;
}
function seasonQuery(k) {   // one row per player and season that counts for season highs, oldest season first
  var ch = k.chart, sel = k.axes.map(function (a) { return '(' + a.value + ') AS "a_' + a.key + '"'; });
  return 'SELECT s.name, s.season_id, ' + sel.join(', ') + ' FROM (\n' + cfgText(ch.season_stats) + '\n) AS s WHERE (' + ch.season_games + ') >= ' +
    ch.season_min_games + ' ORDER BY s.name, s.season_id';
}
function quantile(xs, p) {   // interpolating between the two nearest values; null for no values
  xs = xs.slice().sort(function (a, b) { return a - b; });
  if (!xs.length) return null;
  var i = (xs.length - 1) * p, lo = Math.floor(i), hi = Math.min(lo + 1, xs.length - 1);
  return xs[lo] + (xs[hi] - xs[lo]) * (i - lo);
}
function cardKind(kind) {
  var k = CARDS_CFG[kind], ch = k.chart, st = k.styles, L = st.list, keys = k.axes.map(function (a) { return a.key; });
  var used = Object.keys(VIEW_SQL).filter(function (v) { return new RegExp('\\b' + v + '\\b').test(cardQuery(k) + seasonQuery(k)); });
  materialize(BB.db, used);
  var rows = q(cardQuery(k)), out = {};
  rows.forEach(function (r) { r.traits = {}; keys.forEach(function (a) { r.traits[a] = r['a_' + a]; }); });
  var pool = rows.filter(function (r) { return r.in_pool; });
  var vals = function (grp, a) { return grp.map(function (r) { return r.traits[a]; }).filter(function (v) { return v !== null; }); };
  // the chart's scale: per stage, the ring percentiles of the pool players' careers at that stage (replaced below
  // by their single seasons wherever there are some)
  var ring = {};
  ch.stages.forEach(function (s, si) {
    var grp = pool.filter(function (r) { return r.stage === si; });
    if (!grp.length) grp = pool;
    ring[si] = {};
    keys.forEach(function (a) { ring[si][a] = [quantile(vals(grp, a), ch.ring[0]), quantile(vals(grp, a), ch.ring[1])]; });
  });
  // styles: each one's percentile among the eligible pool players
  var pct = {};
  L.forEach(function (s, i) {
    if (s.always) return;
    var low = !!s.lower_is_better;
    var vs = pool.filter(function (r) { return r['se' + i] && r['sv' + i] !== null; }).map(function (r) { return r['sv' + i]; });
    rows.forEach(function (r) {
      var v = r['sv' + i];
      if (!vs.length || !r['se' + i] || v === null || (!low && v <= 0)) return;
      var n = vs.filter(function (x) { return low ? x > v : x < v; }).length;
      (pct[r.name] = pct[r.name] || {})[i] = n / vs.length;
    });
  });
  rows.forEach(function (r) {
    var p = pct[r.name] || {}, chips = [], fams = {}, ok = [];
    Object.keys(p).forEach(function (j) {
      var i = +j, v = p[j], s = L[i];
      if (v < s.min_pct) return;
      if (s.only_if_others_below !== undefined && Object.keys(p).some(function (o) { return +o !== i && p[o] >= s.only_if_others_below; })) return;
      ok.push([v, i]);
    });
    ok.sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; }).forEach(function (x) {
      if (chips.length >= st.max_chips || fams[L[x[1]].family]) return;
      chips.push(x[1]); fams[L[x[1]].family] = true;
    });
    L.forEach(function (s, i) {
      if (s.always && r['se' + i]) { if (chips.length >= st.max_chips) chips[chips.length - 1] = i; else chips.push(i); }
    });
    var styles = chips.map(function (i) { return [L[i].name, r['sr' + i]]; });
    if (!styles.length) {
      for (var j = 0; j < st.fallbacks.length; j++) if (r['fw' + j]) { styles = [[st.fallbacks[j].name, r['fr' + j]]]; break; }
    }
    var ax = chips.length ? L[chips[0]].axis : undefined;
    var earned = k.badges.filter(function (b, i) { return r['b' + i]; }).map(function (b) { return b.name; }), hidden = {};
    k.badges.forEach(function (b) { if (earned.indexOf(b.name) >= 0) (b.replaces || []).forEach(function (x) { hidden[x] = true; }); });
    earned = earned.filter(function (b) { return !hidden[b]; }).slice(0, k.max_badges || 8);
    out[r.name] = { row: r, traits: r.traits, styles: styles, best: keys.indexOf(ax), stage: r.stage, ring: ring[r.stage], highs: null,
                    typical: null, typical_n: 0, typical_stage: true, badges: earned, signature: styles.length ? styles[0][0] : '' };
  });
  // the typical player of each first style: median of the pool players with it, at the same stage if there are enough
  Object.keys(out).forEach(function (name) {
    var o = out[name], sname = o.styles.length ? o.styles[0][0] : null;
    var same = pool.map(function (r) { return out[r.name]; }).filter(function (x) { return x.styles.length && x.styles[0][0] === sname; });
    var grp = same.filter(function (x) { return x.stage === o.stage; });
    if (grp.length < ch.typical_min) { grp = same; o.typical_stage = false; }
    if (sname === null || !grp.length) return;
    o.typical = {};
    keys.forEach(function (a) { o.typical[a] = quantile(vals(grp, a), 0.5); });
    o.typical_n = grp.length;
  });
  // season highs: the best season on each axis, among seasons with enough games, when there are two or more
  var labels = {};
  q('SELECT id, year, season, session FROM season').forEach(function (s) {
    labels[s.id] = (CSHORT[s.season] || s.season) + ' ' + s.year + (s.session && s.session > 1 ? ' (' + s.session + ')' : '');
  });
  var seasons = {};
  q(seasonQuery(k)).forEach(function (s) { if (out[s.name]) (seasons[s.name] = seasons[s.name] || []).push(s); });
  // the ring from single seasons: percentiles of the counted seasons of the pool players at each stage, so the career
  // shape and the best season both fit under it (career values are the fallback for a stage with no such seasons)
  ch.stages.forEach(function (st, si) {
    var ss = [];
    pool.forEach(function (r) { if (r.stage === si) ss = ss.concat(seasons[r.name] || []); });
    keys.forEach(function (a) {
      var xs = ss.map(function (s) { return s['a_' + a]; }).filter(function (v) { return v !== null; });
      if (xs.length) ring[si][a] = [quantile(xs, ch.ring[0]), quantile(xs, ch.ring[1])];
    });
  });
  Object.keys(seasons).forEach(function (name) {
    var ss = seasons[name];
    if (ss.length < 2) return;
    var value = {}, when = {};
    k.axes.forEach(function (a) {
      var low = !!a.lower_is_better, best = null;
      ss.forEach(function (s) {
        var v = s['a_' + a.key];
        if (v === null) return;
        if (best === null || (low ? v < best[0] : v > best[0])) best = [v, s.season_id];
      });
      value[a.key] = best ? best[0] : null; when[a.key] = best ? (labels[best[1]] || '') : '';
    });
    out[name].highs = { value: value, season: when };
  });
  return out;
}
function cardData() {
  if (BB.cards) return BB.cards;
  BB.cards = { runner: cardKind('runner'), goalie: cardKind('goalie') };
  materialize(BB.db, ['v_runner_season', 'v_runner_game', 'v_goalie_season', 'v_goalie_game', 'v_goalie_total', 'v_runner_rate', 'v_runner_career']);
  return BB.cards;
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
function noZero(a) { var o = {}; Object.keys(a).forEach(function (x) { o[x] = a[x]; }); o.zero = null; return o; }
function axisPlain(a, v) { return axisFmt(noZero(a), v).split(' ')[0]; }   // the value alone: '0.62', '45%'
function chartScale(K, res, values) {   // 0 (inner circle) to 1 (outer ring) for each axis
  return K.axes.map(function (a) {
    var lo = res.ring[a.key][0], hi = res.ring[a.key][1], v = values[a.key], s;
    if (v === null || v === undefined || lo === null) s = 0;
    else if (a.lower_is_better) s = hi !== lo ? (hi - v) / (hi - lo) : 0;
    else s = hi ? v / hi : 0;
    return Math.min(Math.max(s, 0), 1);
  });
}
// The style chart: a radar (chart-radar) and a flower (chart-flower) of the same series, career (s-you), season highs
// (s-high) and the typical player of the first style (s-sig), then the labels. The page hides what it doesn't show.
function chartSvg(K, res, accent) {
  var axes = K.axes, N = axes.length, R0 = K.chart.centre, best = res.best, F = function (x) { return pyF(x, 1); };
  var ang = function (i) { return (-90 + 360 / N * i) * (Math.PI / 180); };
  var rad = function (v) { return CRR * (R0 + (1 - R0) * v); };
  var pt = function (i, v) { var a = ang(i); return [CCX + rad(v) * Math.cos(a), CCY + rad(v) * Math.sin(a)]; };
  var xy = function (p) { return F(p[0]) + ',' + F(p[1]); };
  var style = res.styles.length ? res.styles[0][0] : '', hi = res.highs, i;
  var series = [['s-sig', res.typical ? chartScale(K, res, res.typical) : null, C_TYPICAL],
                ['s-high', hi ? chartScale(K, res, hi.value) : null, C_HIGH],
                ['s-you', chartScale(K, res, res.traits), accent]];
  var tip = function (cls, i) {
    var a = axes[i];
    if (cls === 's-you') return 'Career: ' + axisFmt(a, res.traits[a.key]);
    if (cls === 's-high') return hi.value[a.key] !== null ? 'Best season: ' + axisFmt(noZero(a), hi.value[a.key]) + ' (' + hi.season[a.key] + ')' : 'Best season: none';
    return 'Typical ' + style + ': ' + axisFmt(noZero(a), res.typical[a.key]);
  };
  var spokes = [];
  for (i = 0; i < N; i++) {
    var p0 = pt(i, 0), p1 = pt(i, 1);
    spokes.push('<line x1="' + F(p0[0]) + '" y1="' + F(p0[1]) + '" x2="' + F(p1[0]) + '" y2="' + F(p1[1]) + '" stroke="rgba(255,255,255,.14)" stroke-width="1"></line>');
  }
  var all = function (f) { var o = []; for (var j = 0; j < N; j++) o.push(f(j)); return o; };
  var o = ['<g class="chart-radar">'];
  [1 / 3, 2 / 3, 1].forEach(function (f) {
    o.push('<polygon points="' + all(function (j) { return xy(pt(j, f)); }).join(' ') + '" fill="' + (f === 1 ? 'rgba(255,255,255,.03)' : 'none') + '" stroke="rgba(255,255,255,.14)" stroke-width="1"></polygon>');
  });
  o.push('<circle cx="' + CCX + '" cy="' + CCY + '" r="' + F(rad(0)) + '" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.22)" stroke-width="1"></circle>');
  o = o.concat(spokes);
  series.forEach(function (se) {
    var cls = se[0], sc = se[1], col = se[2];
    if (!sc) return;
    var you = cls === 's-you';
    var g = '<g class="' + cls + '"><polygon points="' + sc.map(function (v, j) { return xy(pt(j, v)); }).join(' ') + '" fill="' + (you ? col : 'none') + '" fill-opacity="' + (you ? '.24' : '0') +
      '" stroke="' + col + '" stroke-width="' + (you ? '2.5' : '2') + '"' + (cls === 's-sig' ? ' stroke-dasharray="2 3"' : '') + ' stroke-linejoin="round"></polygon>';
    sc.forEach(function (v, j) {
      var big = you && j === best, p = pt(j, v);
      g += '<circle cx="' + F(p[0]) + '" cy="' + F(p[1]) + '" r="' + (big ? 6 : 4) + '" fill="' + (big ? C_ORANGE : col) + '" fill-opacity=".45" stroke="' + col + '" stroke-opacity=".5" stroke-width="1"><title>' + tip(cls, j) + '</title></circle>';
    });
    o.push(g + '</g>');
  });
  o.push('</g>');
  o.push('<g class="chart-flower">');
  [0, 1 / 3, 2 / 3, 1].forEach(function (f) {
    o.push('<circle cx="' + CCX + '" cy="' + CCY + '" r="' + F(rad(f)) + '" fill="' + (f === 0 ? 'rgba(255,255,255,.04)' : (f === 1 ? 'rgba(255,255,255,.03)' : 'none')) +
      '" stroke="rgba(255,255,255,' + (f === 0 ? '.22' : '.14') + ')" stroke-width="1"></circle>');
  });
  o = o.concat(spokes);
  var w = (360 / N * 0.62) * (Math.PI / 180);
  series.forEach(function (se) {
    var cls = se[0], sc = se[1], col = se[2];
    if (!sc) return;
    var g = '<g class="' + cls + '">';
    sc.forEach(function (v, j) {
      var a = ang(j), a0 = a - w / 2, a1 = a + w / 2, r1, d;
      if (cls === 's-you') {
        var r0 = rad(0), c2 = j === best ? C_ORANGE : col;
        r1 = rad(Math.max(v, 0.03));
        d = 'M' + F(CCX + r0 * Math.cos(a0)) + ',' + F(CCY + r0 * Math.sin(a0)) + ' L' + F(CCX + r1 * Math.cos(a0)) + ',' + F(CCY + r1 * Math.sin(a0)) +
          ' A' + F(r1) + ',' + F(r1) + ' 0 0 1 ' + F(CCX + r1 * Math.cos(a1)) + ',' + F(CCY + r1 * Math.sin(a1)) +
          ' L' + F(CCX + r0 * Math.cos(a1)) + ',' + F(CCY + r0 * Math.sin(a1)) + ' A' + F(r0) + ',' + F(r0) + ' 0 0 0 ' + F(CCX + r0 * Math.cos(a0)) + ',' + F(CCY + r0 * Math.sin(a0)) + ' Z';
        g += '<path d="' + d + '" fill="' + c2 + '" fill-opacity="' + (j === best ? '.55' : '.35') + '" stroke="' + c2 + '" stroke-opacity=".8" stroke-width="1.5"><title>' + tip(cls, j) + '</title></path>';
      } else {
        var b0 = a0 - 0.06, b1 = a1 + 0.06;
        r1 = rad(v);
        d = 'M' + F(CCX + r1 * Math.cos(b0)) + ',' + F(CCY + r1 * Math.sin(b0)) + ' A' + F(r1) + ',' + F(r1) + ' 0 0 1 ' + F(CCX + r1 * Math.cos(b1)) + ',' + F(CCY + r1 * Math.sin(b1));
        g += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="3" stroke-linecap="round"' + (cls === 's-sig' ? ' stroke-dasharray="1 5"' : '') + '><title>' + tip(cls, j) + '</title></path>';
      }
    });
    o.push(g + '</g>');
  });
  o.push('</g>');
  axes.forEach(function (a, j) {
    var an = ang(j), cs = Math.cos(an), sn = Math.sin(an);
    var x = CCX + (CRR + 18) * cs, y = CCY + (CRR + 18) * sn;
    var anchor = Math.abs(cs) < 0.2 ? 'middle' : (cs > 0 ? 'start' : 'end');
    y += sn < -0.9 ? -42 : (sn > 0.5 ? 8 : -6);
    o.push('<text' + cGo(C_GLOSSARY + 'card-chart') + ' x="' + F(x) + '" y="' + F(y) + '" text-anchor="' + anchor + '" font-size="11" font-weight="700" letter-spacing="1" fill="' + (j === best ? C_ORANGE : '#DCE3F2') + '">' + a.label + '</text>');
    if (a.formula) o.push('<text x="' + F(x) + '" y="' + F(y + 12) + '" text-anchor="' + anchor + '" font-size="9.5" fill="#8C99B8"><title>' + pyE(a.description.replace(/<[^>]*>/g, '')) + '</title>' + formulaSvg(a.formula) + '</text>');
    o.push('<text x="' + F(x) + '" y="' + F(y + 24) + '" text-anchor="' + anchor + '" font-size="10.5" fill="#A9B6D3">' + axisFmt(a, res.traits[a.key]) + '</text>');
    var v = hi ? hi.value[a.key] : null;
    if (v !== null && (v !== 0 || a.lower_is_better)) {
      o.push('<text class="s-high" x="' + F(x) + '" y="' + F(y + 36) + '" text-anchor="' + anchor + '" font-size="9.5" fill="' + C_HIGH + '">best ' + axisPlain(a, v) + ' &#183; ' + hi.season[a.key] + '</text>');
    }
  });
  return o.join('\n');
}
var FORMULA_SUB = /_(\{[^}]*\}|[A-Za-z0-9])/g;   // a subscript in an axis formula: _r or _{abc}
function formulaSvg(f) {   // an axis formula as SVG text: each subscript a smaller tspan set 2.5 units down, the text after it set back up
  var o = '', pos = 0, down = false, m;
  FORMULA_SUB.lastIndex = 0;
  while ((m = FORMULA_SUB.exec(f))) {
    var pre = f.slice(pos, m.index);
    if (pre) { o += down ? '<tspan dy="-2.5">' + pre + '</tspan>' : pre; down = false; }
    o += '<tspan' + (down ? '' : ' dy="2.5"') + ' font-size="7">' + m[1].replace(/^\{|\}$/g, '') + '</tspan>'; down = true; pos = m.index + m[0].length;
  }
  var rest = f.slice(pos);
  return o + (down && rest ? '<tspan dy="-2.5">' + rest + '</tspan>' : rest);
}
function ringNote(K, res) { return 'outer ring: top ' + K.label.toLowerCase() + 's with ' + K.chart.stages[res.stage].label; }
function chartLegend(K, res, accent, fill) {   // the key under the chart, and the early-read note for few games
  var ch = K.chart, sw = 'display:inline-block;width:14px;vertical-align:3px;margin-right:5px;';
  var items = ['<span><i style="' + sw + 'height:7px;border-radius:2px;background:' + fill + ';border:1px solid ' + accent + ';vertical-align:0"></i>career</span>'];
  if (res.highs) items.push('<span class="s-high"><i style="' + sw + 'border-top:2px solid ' + C_HIGH + '"></i>best season</span>');
  else items.push('<span class="s-high">best seasons: after two seasons of ' + ch.season_min_games + '+ games</span>');
  if (res.typical) {
    var n = res.typical_n;
    items.push('<span class="s-sig" title="The median of ' + n + ' ' + K.label.toLowerCase() + (n === 1 ? '' : 's') + ' whose first style is ' + pyE(res.styles[0][0]) + ' (' +
      (res.typical_stage ? ch.stages[res.stage].label : 'all stages') + ')"><i style="' + sw + 'border-top:2px dotted ' + C_TYPICAL + '"></i>typical ' + pyE(res.styles[0][0]) + '</span>');
  }
  var o = '<div style="display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11px;color:#A9B6D3;padding-left:4px">' + items.join('') + '</div>', g = res.row.chart_games;
  if (g < ch.early_games) {
    o += '\n<div style="font-size:11px;font-style:italic;color:#DCE3F2;padding-left:4px">Early read: ' + g + ' ' +
      (K.label === 'Runner' ? (g === 1 ? 'recorded game' : 'recorded games') : (g === 1 ? 'game in net' : 'games in net')) + ' so far. The shape settles as they play more.</div>';
  }
  return o;
}
var C_GLOSSARY = '#reference/glossary/';   // where the card's links point (data-go; the Cards page follows them)
function cGo(target) { return ' data-go="' + pyE(target) + '"'; }
function cProfile(name) { return '#profile/' + encodeURIComponent(name); }
var C_SUB = {}; '0123456789+ijkmoprstuvx'.split('').forEach(function (c, i) { C_SUB[c] = '₀₁₂₃₄₅₆₇₈₉₊ᵢⱼₖₘₒₚᵣₛₜᵤᵥₓ'[i]; });
function cPlain(f) {   // a formula as plain text, subscripts in small letters where Unicode has them
  return f.replace(/_(\{[^}]*\}|[A-Za-z0-9*])/g, function (m, x) { return x.replace(/[{}]/g, '').split('').map(function (c) { return C_SUB[c] || c; }).join(''); });
}
function formulaTip(K, name, part) {   // the formula of a style or badge as a last line for its tooltip
  var st = K.styles, items = part === 'badges' ? K.badges : st.list.concat(st.fallbacks || [], st.fallback ? [st.fallback] : []);
  var x = items.filter(function (i) { return i.name === name; })[0];
  return x && x.formula ? '\nFormula: ' + cPlain(x.formula + (x.needs ? ', needs ' + x.needs : '')) : '';
}
function cBadges(K, earned, check) {   // the earned badges, each with its description as a tooltip and a link to the glossary
  var tips = {};
  K.badges.forEach(function (b) { tips[b.name] = b.description.replace(/<[^>]*>/g, '') + formulaTip(K, b.name, 'badges'); });
  return earned.map(function (b) { return '<span class="badge" title="' + pyE(b in tips ? tips[b] : b) + '"' + cGo(C_GLOSSARY + 'badges') + '>' + check + b + '</span>'; }).join('');
}
function styleChips(res, K) {   // beside the photo: the first style filled, the others outlined
  return '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">' + res.styles.map(function (s, i) {
    return i === 0
      ? '<span title="' + pyE(s[1] + formulaTip(K, s[0])) + '"' + cGo(C_GLOSSARY + 'styles') + ' style="font-size:11px;font-weight:800;letter-spacing:.1em;color:#14213D;background:#FB923C;border-radius:999px;padding:4px 10px">' + pyE(s[0].toUpperCase()) + '</span>'
      : '<span title="' + pyE(s[1] + formulaTip(K, s[0])) + '"' + cGo(C_GLOSSARY + 'styles') + ' style="font-size:10px;font-weight:700;letter-spacing:.08em;color:#FB923C;border:1px solid rgba(251,146,60,.6);border-radius:999px;padding:3px 8px">' + pyE(s[0].toUpperCase()) + '</span>';
  }).join('') + '</div>';
}
function styleLines(res) {   // the styles and their reasons, for the back of the card
  return res.styles.map(function (s, i) { return '<b style="color:' + (i === 0 ? C_ORANGE : '#DCE3F2') + ';font-weight:700">' + pyE(s[0]) + '</b> ' + pyE(s[1]); }).join(' &middot; ');
}
function chartAria(K, res) {
  return (res.styles.length ? 'Styles: ' + res.styles.map(function (s) { return s[0]; }).join(', ') : 'No style yet') + '. ' +
    K.axes.map(function (a) { return pyTitle(a.label) + ' ' + axisFmt(a, res.traits[a.key]); }).join(', ');
}

var R_CHECK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#5EEAD4" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
var G_CHECK = R_CHECK.replace('#5EEAD4', '#A5B4FC');
var LAD_P = [1, 5, 10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500], LAD_RGP = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500];
var LAD_SV = [10, 50, 100, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000], LAD_GGP = [5, 10, 25, 50, 75, 100, 150, 200, 250, 300];
function nextUp(v, lad) { for (var i = 0; i < lad.length; i++) if (lad[i] > v) return lad[i]; return null; }
function prevUp(v, lad) { return Math.max.apply(null, [0].concat(lad.filter(function (x) { return x <= v; }))); }

// assist partners: for each player, the scorers of the goals they assisted (up) and the assisters on their goals (by);
// a goal counts once for each assist on it (games with full records)
var CARD_PARTNERS = null;
function cardPartners() {
  if (CARD_PARTNERS) return CARD_PARTNERS;
  var up = {}, by = {};
  q('SELECT shooter, assist1, assist2 FROM v_point').forEach(function (g) {
    [g.assist1, g.assist2].forEach(function (a, j) {   // [first assists, second assists]
      if (a && g.shooter && a !== g.shooter) {
        ((up[a] = up[a] || {})[g.shooter] = up[a][g.shooter] || [0, 0])[j]++;
        ((by[g.shooter] = by[g.shooter] || {})[a] = by[g.shooter][a] || [0, 0])[j]++;
      }
    });
  });
  return (CARD_PARTNERS = { up: up, by: by });
}
function top2(d) {
  return Object.keys(d || {}).map(function (k) { return [k, d[k]]; })
    .sort(function (x, y) { return (y[1][0] + y[1][1]) - (x[1][0] + x[1][1]) || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0); }).slice(0, 2);
}

// a FREE AGENT team means the player never registered that season and subbed: the cards show Substitute
function cardFreeAgent(s) { if ((s.team || '').indexOf('FREE AGENT') === 0) s.team = s.color = null; }

// In place of the chart for players without a recorded game: per-game rates, then goals and assists by season, oldest first
function seasonBars(seas, rt) {
  var tile = function (v, k) { return '<div class="tile"><span class="num" style="font-size:22px;font-weight:700">' + pyF(v || 0, 2) + '</span><span class="k">' + k + ' A GAME</span></div>'; };
  var ss = seas.slice().sort(function (a, b) { return a.season_id - b.season_id; }), wide = ss.length <= 6, mx = Math.max.apply(null, [1].concat(ss.map(function (s) { return s.P; })));
  return '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:6px 0 8px">' + tile(rt['P/GP'], 'POINTS') + tile(rt['G/GP'], 'GOALS') + tile(rt['A/GP'], 'ASSISTS') + '</div>\n' + ss.map(function (s) {
    var team = pyE(s.team || 'Substitute');
    var label = '<i class="dot" style="background:' + pyE(s.color || '#666') + ';flex:none;margin-right:8px"></i><span style="min-width:0"><span style="display:block">' + CSEAS[s.season] + ' ' + s.year + '</span>' +
      (wide ? '<span style="display:block;font-size:11px;color:#A9B6D3;overflow:hidden;text-overflow:ellipsis">' + team + '</span>' : '') + '</span>';
    var bars = [[s.G, '#5EEAD4'], [s.A, 'rgba(94,234,212,.38)']].filter(function (x) { return x[0]; }).map(function (x) { return '<i style="width:' + pyF(x[0] / mx * 100, 1) + '%;background:' + x[1] + ';border-radius:3px"></i>'; }).join('');
    return '<div' + cGo('#profile/seasons/' + s.season_id) + ' title="' + team + '" style="display:grid;grid-template-columns:170px 1fr 62px;gap:12px;align-items:center;height:' + (wide ? 34 : 19) + 'px;font-size:12.5px;line-height:1.3;white-space:nowrap"><span style="display:flex;align-items:center;min-width:0">' +
      label + '</span><span style="display:flex;gap:2px;height:12px">' + bars + '</span><span style="text-align:right;color:#C3CDE4">' + s.G + ' G, ' + s.A + ' A</span></div>';
  }).join('\n') + '\n<div style="font-size:11px;line-height:1.45;color:#A9B6D3;margin-top:8px">These seasons have totals only, not game-by-game records, so there is no style chart. ' +
    'Without a record of the team\'s games, a season counts as 8.</div>';
}

// The runner card: front (style chart) and back (personal bests, badges, next milestones, recent seasons)
function runnerCard(name) {
  var K = CARDS_CFG.runner, res = cardData().runner[name];
  if (!res) return null;
  var t = res.traits, rt = q('SELECT * FROM v_runner_rate WHERE name = ?', [name])[0], k = q('SELECT * FROM v_runner_career WHERE name = ?', [name])[0];
  var seas = q('SELECT * FROM v_runner_season WHERE name = ? ORDER BY season_id DESC', [name]);
  seas.forEach(cardFreeAgent);
  var y0 = Math.min.apply(null, seas.map(function (s) { return s.year; })), cur = seas.filter(function (s) { return s.team; })[0] || seas[0];
  var old = !rt.GPR, svg = old ? '' : chartSvg(K, res, '#5EEAD4'), fl = firstLast(name);
  var stat = function (v, lab) { return '<div><div class="num" style="font-size:28px;font-weight:700;line-height:1.05">' + v + '</div><div class="k">' + lab + '</div></div>'; };
  var picture = old ? '<div' + cGo(cProfile(name)) + ' style="display:flex;justify-content:space-between;align-items:center;height:16px">\n' +
    '<span class="k" style="color:#DCE3F2">SEASON BY SEASON</span>\n<span style="font-size:11px;color:#A9B6D3">goals, then assists</span>\n</div>\n' + seasonBars(seas, rt) :
    '<div' + cGo(C_GLOSSARY + 'card-chart') + ' style="display:flex;justify-content:space-between;align-items:center;height:16px">\n' +
    '<span class="k" style="color:#DCE3F2">PLAYING STYLE</span>\n' +
    '<span style="font-size:11px;color:#A9B6D3">' + ringNote(K, res) + '</span>\n' +
    '</div>\n' +
    '<svg viewBox="-28 -4 484 320" width="452" height="299" role="img" aria-label="Playing style chart. ' + chartAria(K, res) + '" style="display:block;font-family:Inter,system-ui,sans-serif">\n' +
    svg + '\n' +
    '</svg>\n' +
    chartLegend(K, res, '#5EEAD4', 'rgba(94,234,212,.24)');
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
    styleChips(res, CARDS_CFG.runner) + '\n' +
    '<h1' + cGo(cProfile(name)) + ' style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:' + (Array.from(fl[1]).length <= 16 ? 36 : 30) + 'px;line-height:1;font-weight:700;letter-spacing:-.01em">' + pyE(fl[0]) + '<br>' + pyE(fl[1]) + '</h1>\n' +
    '<div' + cGo('#profile/seasons/' + cur.season_id) + ' style="display:flex;align-items:center;gap:8px;font-size:13px;color:#DCE3F2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><i class="dot" style="background:' + pyE(cur.color || '#666') + ';margin-right:0;flex:none"></i>' + pyE(cur.team || 'Substitute') + ' &middot; ' + CSEAS[cur.season] + ' ' + cur.year + '</div>\n' +
    '<div style="font-size:13px;color:#A9B6D3">Playing since ' + y0 + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '<div' + cGo(cProfile(name)) + ' style="display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid rgba(255,255,255,.14);border-bottom:1px solid rgba(255,255,255,.14);padding:10px 0;height:62px;box-sizing:border-box">\n' +
    stat(rt.GP, 'GAMES') + '\n' + stat(k.SZN, 'SEASONS') + '\n' + stat(k.G, 'GOALS') + '\n' + stat(k.A, 'ASSISTS') + '\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:4px">\n' +
    picture + '\n' +
    '</div>\n' +
    '</div>\n' +
    '</div>\n';

  var bg = q('SELECT g.P, g.G, g.A1 + g.A2 AS A, s.year, s.season, g.season_id FROM v_runner_game g JOIN season s ON s.id = g.season_id ' +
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
  var P2 = cardPartners(), pu = top2(P2.up[name]), pb = top2(P2.by[name]);
  var rows = seas.slice(0, 3).map(function (s) {
    var team = s.team ? '<i class="dot" style="background:' + pyE(s.color) + '"></i>' + pyE(s.team) : '<span style="color:#A9B6D3">Substitute</span>';
    return '<tr' + cGo('#profile/seasons/' + s.season_id) + '><td>' + CSEAS[s.season] + ' ' + s.year + '</td><td>' + team + '</td><td class="n">' + pyS(s.GP) + '</td><td class="n">' + pyS(s.G) + '</td><td class="n">' + pyS(s.A) + '</td><td class="n">' + pyS(s.P) + '</td></tr>';
  });
  var prow = [];
  for (var pi = 0; pi < Math.max(pu.length, pb.length); pi++) {
    var cells = [[pu, 'scored'], [pb, 'assisted']].map(function (x) {
      var lst = x[0];
      if (pi >= lst.length) return '<td style="padding:4px;color:#A9B6D3">&ndash;</td><td style="padding:4px"></td><td style="padding:4px"></td><td style="padding:4px"></td>';
      var who = lst[pi][0], x1 = lst[pi][1][0], x2 = lst[pi][1][1], n = x1 + x2;
      var tip = x[1] === 'scored' ? who + ' scored ' + n + ' ' + (n === 1 ? 'goal' : 'goals') + ' they assisted (' + x1 + ' as first assist, ' + x2 + ' as second)'
                                  : who + ' assisted ' + n + ' of their goals (' + x1 + ' first assists, ' + x2 + ' second)';
      return '<td title="' + pyE(tip) + '"' + cGo(cProfile(who)) + ' style="padding:4px">' + pyE(who) + '</td><td class="n" style="padding:4px;color:#A9B6D3">' + x1 +
        '</td><td class="n" style="padding:4px;color:#A9B6D3">' + x2 + '</td><td class="n" style="padding:4px">' + n + '</td>';
    });
    prow.push('<tr>' + cells[0] + '<td style="padding:4px;border:0"></td>' + cells[1] + '</tr>');
  }
  var partners = prow.length ? '<div style="display:flex;flex-direction:column;gap:6px">\n' +
    '<table>\n' +
    '<colgroup><col><col style="width:26px"><col style="width:26px"><col style="width:26px"><col style="width:16px"><col><col style="width:26px"><col style="width:26px"><col style="width:26px"></colgroup>\n' +
    '<thead><tr><th style="color:#DCE3F2;letter-spacing:.1em">MOST ASSISTS TO</th><th class="n">A1</th><th class="n">A2</th><th class="n">A</th><th style="border:0"></th><th style="color:#DCE3F2;letter-spacing:.1em">MOST ASSISTED BY</th><th class="n">A1</th><th class="n">A2</th><th class="n">A</th></tr></thead>\n' +
    '<tbody>\n' + prow.join('\n') + '\n' +
    '</tbody></table>\n' +
    '</div>\n' : '';
  var hasBg = bg && bg.P;
  var bgtxt = hasBg ? bg.P + ' pts' : 'First point ahead', bgsub = hasBg ? CSEAS[bg.season] + ' ' + bg.year : 'every game counts';
  var bstxt = bs.P ? bs.P + ' pts' : bs.GP + ' GP';
  var tile4 = k.CH ? '<span class="num" style="font-size:22px;font-weight:700">' + k.CH + '</span><span class="k">TITLES</span><span style="font-size:11px;color:#A9B6D3">with their team</span>'
                   : '<span class="num" style="font-size:22px;font-weight:700">' + pyRound(t.pts * 100) + '%</span><span class="k">CONSISTENCY</span><span style="font-size:11px;color:#A9B6D3">games with a point</span>';
  var tile1 = '<div class="tile"' + (hasBg ? cGo('#profile/seasons/' + bg.season_id) : '') + '><span class="num" style="font-size:' + (hasBg ? 22 : 15) + 'px;line-height:1.2;font-weight:700;color:#FB923C">' + bgtxt + '</span><span class="k">BEST GAME</span><span style="font-size:11px;color:#A9B6D3">' + bgsub + '</span></div>';
  if (old) {   // no recorded games: the season with the most goals, and the most assists for a player without a title
    var gs = argmax(seas, function (s) { return [s.G, s.season_id]; }), as = argmax(seas, function (s) { return [s.A, s.season_id]; });
    var sub = function (x) { return '<span style="font-size:11px;color:#A9B6D3">' + x + '</span>'; }, when = function (s, n) { return sub(n ? CSEAS[s.season] + ' ' + s.year : 'in one season'); };
    tile1 = '<div class="tile"' + (gs.G ? cGo('#profile/seasons/' + gs.season_id) : '') + '><span class="num" style="font-size:' + (gs.G ? 22 : 15) + 'px;line-height:1.2;font-weight:700;color:#FB923C">' + (gs.G || 'No goals yet') + '</span><span class="k">MOST GOALS</span>' + when(gs, gs.G) + '</div>';
    if (!k.CH) tile4 = '<span class="num" style="font-size:22px;font-weight:700">' + as.A + '</span><span class="k">MOST ASSISTS</span>' + when(as, as.A);
  }
  var back = '<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">\n' +
    '<div style="height:5px;background:#5EEAD4"></div>\n' +
    '<div style="height:695px;box-sizing:border-box;padding:20px 24px 22px;display:flex;flex-direction:column;gap:' + (earned.length > 8 ? 14 : 16) + 'px">\n' +
    '<div style="display:flex;justify-content:space-between;align-items:baseline">\n' +
    '<h1' + cGo(cProfile(name)) + ' style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:24px;font-weight:700">' + pyE(name) + '</h1>\n' +
    '<span class="k" style="color:#5EEAD4">RUNNER</span>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">PERSONAL BESTS</span>\n' +
    '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">\n' +
    tile1 + '\n' +
    '<div class="tile"' + cGo('#profile/seasons/' + bs.season_id) + '><span class="num" style="font-size:22px;font-weight:700">' + bstxt + '</span><span class="k">BEST SEASON</span><span style="font-size:11px;color:#A9B6D3">' + CSEAS[bs.season] + ' ' + bs.year + '</span></div>\n' +
    '<div class="tile">' + tile4 + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">BADGES EARNED</span>\n' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px">' + cBadges(K, earned, R_CHECK) + '</div>\n' +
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
    partners +
    '<div style="margin-top:auto;display:flex;flex-direction:column;gap:6px">\n' +
    '<div style="font-size:11.5px;line-height:1.45;color:#A9B6D3">' + styleLines(res) + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '</div>\n';
  return { front: front, back: back, signature: res.signature, styles: res.styles, badges: earned };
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
  gs.forEach(cardFreeAgent);
  var y0 = Math.min.apply(null, gs.map(function (s) { return s.year; })), cur = gs[0];
  var svg = chartSvg(K, res, '#A5B4FC'), fl = firstLast(name), team = cur.team || 'Substitute';
  var pct = function (sv, sh) { return sh ? pyRound(100 * sv / sh) + '%' : 'N/A'; };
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
    styleChips(res, CARDS_CFG.goalie) + '\n' +
    '<h1' + cGo(cProfile(name)) + ' style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:36px;line-height:1;font-weight:700;letter-spacing:-.01em">' + pyE(fl[0]) + '<br>' + pyE(fl[1]) + '</h1>\n' +
    '<div' + cGo('#profile/seasons/' + cur.season_id) + ' style="display:flex;align-items:center;gap:8px;font-size:13px;color:#DCE3F2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><i class="dot" style="background:' + pyE(cur.color || '#666') + ';margin-right:0;flex:none"></i>' + pyE(team) + ' &middot; ' + CSEAS[cur.season] + ' ' + cur.year + '</div>\n' +
    '<div style="font-size:13px;color:#A9B6D3">In net since ' + y0 + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '<div' + cGo(cProfile(name)) + ' style="display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid rgba(255,255,255,.14);border-bottom:1px solid rgba(255,255,255,.14);padding:10px 0;height:62px;box-sizing:border-box">\n' +
    stat(tot.GP, 'GAMES') + '\n' + stat(tot.SV || 0, 'SAVES') + '\n' + stat(pct(tot.SV || 0, tot.SH || 0), 'SAVE %') + '\n' + stat(tot.SHO, 'SHUTOUTS') + '\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:4px">\n' +
    '<div' + cGo(C_GLOSSARY + 'card-chart') + ' style="display:flex;justify-content:space-between;align-items:center;height:16px">\n' +
    '<span class="k" style="color:#DCE3F2">GOALTENDING STYLE</span>\n' +
    '<span style="font-size:11px;color:#A9B6D3">' + ringNote(K, res) + '</span>\n' +
    '</div>\n' +
    '<svg viewBox="-28 -4 484 320" width="452" height="299" role="img" aria-label="Goaltending style chart. ' + chartAria(K, res) + '" style="display:block;font-family:Inter,system-ui,sans-serif">\n' +
    svg + '\n' +
    '</svg>\n' +
    chartLegend(K, res, '#A5B4FC', 'rgba(165,180,252,.24)') + '\n' +
    '</div>\n' +
    '</div>\n' +
    '</div>\n';

  var bg = q('SELECT g.SV, g.GA, s.year, s.season, g.season_id FROM v_goalie_game g JOIN season s ON s.id = g.season_id ' +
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
    return '<tr' + cGo('#profile/seasons/' + s.season_id) + '><td>' + CSEAS[s.season] + ' ' + s.year + (s.session && s.session > 1 ? ' &middot; ' + s.session : '') + '</td><td>' + tm + '</td><td class="n">' + s.GP +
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
    '<div style="height:695px;box-sizing:border-box;padding:20px 24px 22px;display:flex;flex-direction:column;gap:12px">\n' +
    '<div style="display:flex;justify-content:space-between;align-items:baseline">\n' +
    '<h1' + cGo(cProfile(name)) + ' style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:24px;font-weight:700">' + pyE(name) + '</h1>\n' +
    '<span class="k" style="color:#A5B4FC">GOALIE</span>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">PERSONAL BESTS</span>\n' +
    '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px">\n' +
    '<div class="tile">' + tilew + '</div>\n' +
    '<div class="tile"' + (bg ? cGo('#profile/seasons/' + bg.season_id) : '') + '><span class="num" style="font-size:22px;font-weight:700">' + (bg ? bg.SV + ' saves' : 'N/A') + '</span><span class="k">MOST SAVES</span><span style="font-size:11px;color:#A9B6D3">' + (bg ? CSEAS[bg.season] + ' ' + bg.year : 'no shots recorded') + '</span></div>\n' +
    '<div class="tile"' + (bs ? cGo('#profile/seasons/' + bs.season_id) : '') + '><span class="num" style="font-size:22px;font-weight:700">' + (bs ? pct(bs.SV, bs.SH) : 'N/A') + '</span><span class="k">BEST SEASON</span><span style="font-size:11px;color:#A9B6D3">' + (bs ? CSEAS[bs.season] + ' ' + bs.year + ' save %' : '') + '</span></div>\n' +
    '<div class="tile">' + tile3 + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">BADGES EARNED</span>\n' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px">' + cBadges(K, earned, G_CHECK) + '</div>\n' +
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
    '<div style="margin-top:auto;display:flex;flex-direction:column;gap:6px">\n' +
    '<div style="font-size:11.5px;line-height:1.45;color:#A9B6D3">' + styleLines(res) + '</div>\n' +
    '<div style="font-size:10.5px;line-height:1.5;color:#A9B6D3">Save % counts games with shots recorded; wins and ties, games with a known side.</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '</div>\n';
  return { front: front, back: back, signature: res.signature, styles: res.styles, badges: earned };
}

// ---------------------------------------------------------------- team cards: one team in one season
// A port of prototype-1-team_gen_cards.py (team-cards in the package), same markup, character for character;
// tools/compare_team_cards.py checks that. The stats, games and players queries, axes, styles, and badges are the
// "team" part of cards.json. The styles of the card itself (.tc) are in app.css.
var T_AVG = '#F9A8D4', T_CHALK = '#E6ECFA', T_SLATE = '#5D6F9B', T_EDGE = ' stroke="rgba(255,255,255,.65)"', TCX = 226, TCY = 166, TRR = 114;
var T_COLORS = { black: '#17181c', white: '#ffffff', blue: '#1546d8', red: '#d71920', yellow: '#ffe100', green: '#0b7a3b', pink: '#ff9ec4', orange: '#ff8a1f',
                 purple: '#6b2fa8', gray: '#808080', grey: '#808080', gold: '#f2c230', navy: '#14286b', brown: '#7a4a26' };
var T_PURE = { '#ff0000': 'red', '#ffff00': 'yellow', '#008000': 'green' };   // spreadsheet primaries: the same print colours
function teamColor(raw) {
  var x = String(raw).trim().toLowerCase();
  if (x.charAt(0) === '#') { x = x.slice(0, 7); return T_PURE[x] ? T_COLORS[T_PURE[x]] : x; }
  return T_COLORS[x] || '#808080';
}
function teamLum(h) {
  var ch = [1, 3, 5].map(function (i) { var v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function teamInk(h) {   // navy or white, whichever reads better on the team colour
  var l = teamLum(h), n = teamLum('#0F1A33');
  return (l + 0.05) / (n + 0.05) >= 1.05 / (l + 0.05) ? '#0F1A33' : '#FFFFFF';
}
// Every team, newest season first: axis values (v), season average, styles, badges, games and people
function teamData() {
  if (BB.teamCards) return BB.teamCards;
  var K = CARDS_CFG.team, st = K.styles, L = st.list, all = cfgText(K.stats) + cfgText(K.games) + cfgText(K.players);
  materialize(BB.db, Object.keys(VIEW_SQL).filter(function (v) { return new RegExp('\\b' + v + '\\b').test(all); }));
  var sel = K.axes.map(function (a, i) { return '(' + a.value + ') AS "a' + i + '"'; }).concat(K.badges.map(function (b, i) { return '(' + b.earned + ') AS "b' + i + '"'; }));
  L.forEach(function (s, i) { sel.push('(' + s.value + ') AS "sv' + i + '"', '(' + s.eligible + ') AS "se' + i + '"', '(' + s.reason + ') AS "sr' + i + '"'); });
  sel.push('(' + K.pool + ') AS "in_pool"', '(' + st.fallback.reason + ') AS "fr"');
  var teams = q('SELECT s.*, ' + sel.join(', ') + ' FROM (\n' + cfgText(K.stats) + '\n) AS s'), by = {}, season = {}, mates = {};
  q('SELECT id, year, season, session FROM season').forEach(function (s) { season[s.id] = CSEAS[s.season] + ' ' + s.year + (s.session > 1 ? ' (session ' + s.session + ')' : ''); });
  materialize(BB.db, ['v_season_games']);
  var soon = {}; q('SELECT season_id FROM v_season_games WHERE NOT started').forEach(function (r) { soon[r.season_id] = true; });
  teams.forEach(function (t) {
    by[t.id] = t; t.soon = !!soon[t.season_id]; t.name = t.name.replace(/\u00a0/g, ' ').trim(); t.color = teamColor(t.color); t.season = season[t.season_id];
    t.v = {}; K.axes.forEach(function (a, i) { t.v[a.key] = t['a' + i]; });
    t.games = []; t.people = []; (mates[t.season_id] = mates[t.season_id] || []).push(t);
  });
  q(cfgText(K.games)).forEach(function (g) { by[g.team].games.push(g); });
  q(cfgText(K.players)).forEach(function (p) { if (by[p.team]) by[p.team].people.push(p); });
  var pool = teams.filter(function (t) { return t.in_pool; }), ring = {}, has = function (v) { return v !== null; };
  var axisOf = function (ts, a) { return ts.map(function (t) { return t.v[a.key]; }).filter(has); };
  K.axes.forEach(function (a) { ring[a.key] = K.chart.ring.map(function (p) { return quantile(axisOf(pool, a), p); }); });
  Object.keys(mates).forEach(function (s) {
    var avg = {};
    K.axes.forEach(function (a) { var xs = axisOf(mates[s], a); avg[a.key] = xs.length ? xs.reduce(function (x, y) { return x + y; }, 0) / xs.length : null; });
    mates[s].forEach(function (t) { t.avg = avg; t.league = mates[s].length; });
  });
  teams.forEach(function (t) {
    t.ring = ring; var ok = [];
    L.forEach(function (s, i) {
      var v = t['sv' + i]; if (!t.in_pool || !t['se' + i] || v === null) return;
      var xs = pool.filter(function (o) { return o['se' + i] && o['sv' + i] !== null; });
      var p = xs.filter(function (o) { return s.lower_is_better ? o['sv' + i] > v : o['sv' + i] < v; }).length / xs.length;
      if (p >= (s.min_pct === undefined ? st.min_pct : s.min_pct)) ok.push([-p, i]);
    });
    ok.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    t.styles = ok.slice(0, st.max_chips - (t.role ? 1 : 0)).map(function (x) { return [L[x[1]].name, t['sr' + x[1]], L[x[1]].axis || null]; });
    if (!t.styles.length && t.GP) t.styles = [[st.fallback.name, t.fr, null]];
    t.badges = K.badges.filter(function (b, i) { return t['b' + i]; }).slice(0, K.max_badges);
    t.record = t.W !== null ? t.W + '-' + t.L + '-' + t.T : '';
    t.label = t.name + ', ' + t.season;
  });
  BB.teamCards = { list: teams, by: by };
  return BB.teamCards;
}
var T_CHECK = R_CHECK.replace('#5EEAD4', '#E6ECFA');
// a broomball stick and ball, tone on tone, cropped by the header
var T_ART = '<svg viewBox="0 0 260 200" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><g fill="currentColor" opacity=".13">' +
  '<g transform="rotate(38 150 90)"><rect x="143" y="-90" width="14" height="190" rx="5"></rect>' +
  '<path d="M139 92h22l4 18 17 62q2 9-7 9h-50q-9 0-7-9l17-62z"></path></g><circle cx="205" cy="160" r="25"></circle></g></svg>';
function teamChart(K, t) {   // the team's shape and the season's average, as a radar and as a flower (the page shows one)
  var axes = K.axes, N = axes.length, R0 = K.chart.centre, best = t.styles.length ? t.styles[0][2] : null, f1 = function (x) { return pyF(x, 1); };
  var rads = function (d) { return d * (Math.PI / 180); }, ang = function (i) { return rads(-90 + 360 / N * i); }, rad = function (v) { return TRR * (R0 + (1 - R0) * v); };
  var at = function (r, b) { return [TCX + r * Math.cos(b), TCY + r * Math.sin(b)]; }, pt = function (i, v) { return at(rad(v), ang(i)); };
  var xy = function (p) { return f1(p[0]) + ',' + f1(p[1]); };
  var sc = function (a, v) { var r = t.ring[a.key]; return Math.min(Math.max(a.lower_is_better ? (r[1] - v) / (r[1] - r[0]) : v / r[1], 0), 1); };
  var ps = function (vals) { return axes.map(function (a, i) { return [i, a, vals[a.key]]; }).filter(function (x) { return x[2] !== null; }); };
  var tip = function (who, a, v) { return '<title>' + who + ': ' + axisFmt(a, v) + '</title>'; };
  var centre = '<circle cx="' + TCX + '" cy="' + TCY + '" r="' + f1(rad(0)) + '" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.22)"></circle>';
  var spokes = axes.map(function (a, i) { var p = pt(i, 0), r = pt(i, 1); return '<line x1="' + f1(p[0]) + '" y1="' + f1(p[1]) + '" x2="' + f1(r[0]) + '" y2="' + f1(r[1]) + '" stroke="rgba(255,255,255,.14)"></line>'; }).join('');
  var steps = [1 / 3, 2 / 3, 1], o = '<g class="chart-radar">' + steps.map(function (f) {
    return '<polygon points="' + axes.map(function (a, i) { return xy(pt(i, f)); }).join(' ') + '" fill="' + (f === 1 ? 'rgba(255,255,255,.03)' : 'none') + '" stroke="rgba(255,255,255,.14)"></polygon>';
  }).join('') + centre + spokes;
  [[t.v, 'This team', T_CHALK, '.26', ' stroke-width="2.5"'], [t.avg, 'Season average', T_AVG, '0', ' stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"']].forEach(function (s, own) {
    own = own === 0;
    o += '<polygon points="' + ps(s[0]).map(function (x) { return xy(pt(x[0], sc(x[1], x[2]))); }).join(' ') + '" fill="' + s[2] + '" fill-opacity="' + s[3] + '" stroke="' + s[2] + '"' + s[4] + ' stroke-linejoin="round"></polygon>';
    ps(s[0]).forEach(function (x) {
      var hot = own && x[1].key === best, p = pt(x[0], sc(x[1], x[2]));
      o += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + (hot ? 6 : own ? 4 : 3) + '" fill="' + (hot ? C_ORANGE : s[2]) + '" fill-opacity=".8">' + tip(s[1], x[1], x[2]) + '</circle>';
    });
  });
  o += '</g><g class="chart-flower">' + steps.map(function (f) {
    return '<circle cx="' + TCX + '" cy="' + TCY + '" r="' + f1(rad(f)) + '" fill="' + (f === 1 ? 'rgba(255,255,255,.03)' : 'none') + '" stroke="rgba(255,255,255,.14)"></circle>';
  }).join('') + centre + spokes;
  var w = rads(360 / N * 0.62);
  ps(t.v).forEach(function (x) {
    var hot = x[1].key === best, col = hot ? C_ORANGE : T_CHALK, r0 = rad(0), r1 = rad(Math.max(sc(x[1], x[2]), 0.03)), a0 = ang(x[0]) - w / 2, a1 = ang(x[0]) + w / 2;
    o += '<path d="M' + xy(at(r0, a0)) + ' L' + xy(at(r1, a0)) + ' A' + f1(r1) + ',' + f1(r1) + ' 0 0 1 ' + xy(at(r1, a1)) + ' L' + xy(at(r0, a1)) + ' A' + f1(r0) + ',' + f1(r0) + ' 0 0 0 ' + xy(at(r0, a0)) +
      ' Z" fill="' + col + '" fill-opacity="' + (hot ? '.55' : '.35') + '" stroke="' + col + '" stroke-opacity=".8" stroke-width="1.5">' + tip('This team', x[1], x[2]) + '</path>';
  });
  ps(t.avg).forEach(function (x) {
    var r1 = rad(sc(x[1], x[2]));
    o += '<path d="M' + xy(at(r1, ang(x[0]) - w / 2 - 0.06)) + ' A' + f1(r1) + ',' + f1(r1) + ' 0 0 1 ' + xy(at(r1, ang(x[0]) + w / 2 + 0.06)) + '" fill="none" stroke="' + T_AVG +
      '" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 5">' + tip('Season average', x[1], x[2]) + '</path>';
  });
  o += '</g>';
  var say = axes.map(function (a, i) {
    var cs = Math.cos(ang(i)), sn = Math.sin(ang(i)), x = TCX + (TRR + 16) * cs, y = TCY + (TRR + 16) * sn, v = t.v[a.key];
    var anchor = Math.abs(cs) < 0.2 ? 'middle' : cs > 0 ? 'start' : 'end', val = v !== null ? axisFmt(a, v) : 'not recorded';
    y += sn < -0.9 ? -30 : sn > 0.5 ? 10 : -8;
    var head = function (dy) { return ' x="' + f1(x) + '" y="' + f1(y + dy) + '" text-anchor="' + anchor + '" '; };
    o += '<text' + cGo(C_GLOSSARY + 'card-chart') + head(0) + 'font-size="11" font-weight="700" letter-spacing="1" fill="' + (a.key === best ? C_ORANGE : '#DCE3F2') + '">' + a.label + '</text>' +
      '<text' + head(12) + 'font-size="9.5" fill="#8C99B8"><title>' + pyE(a.description.replace(/<\/?em>/g, '')) + '</title>' + formulaSvg(a.formula) + '</text>' +
      '<text' + head(25) + 'font-size="11" fill="#C3CDE4">' + val + '</text>';
    return a.label.charAt(0) + a.label.slice(1).toLowerCase() + ' ' + val;
  });
  return '<svg viewBox="-14 -2 480 334" width="452" height="315" role="img" aria-label="Team style chart. ' + say.join('; ') + '" style="display:block">' + o + '</svg>';
}
function teamStrip(t, by) {   // the season game by game: goals for up in the team's colour, against down in the opponent's (a thin line for none)
  var gs = t.games, step = Math.min(452 / gs.length, 62), bw = Math.min(26, step - 14), mid = 57, f1 = function (x) { return pyF(x, 1); }, o = '';
  var u = 43 / Math.max.apply(null, [4].concat(gs.map(function (g) { return g.GF; }), gs.map(function (g) { return g.GA; })));
  gs.forEach(function (g, i) {
    var x = i * step + step / 2, h1 = g.GF * u, h2 = g.GA * u, opp = by[g.opp];
    var tip = 'Week ' + g.week + ': ' + { W: 'won', L: 'lost', T: 'tied' }[g.result] + ' ' + g.GF + '-' + g.GA + ' against ' + opp.name + (g.final ? ', championship game' : '');
    o += '<g' + cGo('#season/' + t.season_id + '/matches/week-' + g.week + '/game-' + g.game) + '><title>' + pyE(tip) + '</title><rect x="' + f1(x - step / 2) + '" y="0" width="' + f1(step) + '" height="116" fill="transparent"></rect>';
    [[h1, mid - 3, t.color], [h2, mid + 1, opp.color]].forEach(function (b) {
      if (!b[0]) o += '<rect x="' + f1(x - bw / 2) + '" y="' + b[1] + '" width="' + f1(bw) + '" height="2" fill="' + b[2] + '"' + T_EDGE + ' stroke-width=".6"></rect>';
    });
    if (h1) o += '<path d="M' + f1(x - bw / 2) + ' ' + (mid - 1) + 'v' + f1(3 - h1) + 'q0-3 3-3h' + f1(bw - 6) + 'q3 0 3 3v' + f1(h1 - 3) + 'z" fill="' + t.color + '"' + T_EDGE + '></path>';
    if (h2) o += '<path d="M' + f1(x - bw / 2) + ' ' + (mid + 1) + 'v' + f1(h2 - 3) + 'q0 3 3 3h' + f1(bw - 6) + 'q3 0 3-3v' + f1(3 - h2) + 'z" fill="' + opp.color + '"' + T_EDGE + '></path>';
    o += '<text x="' + f1(x) + '" y="' + f1(mid - h1 - 6) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">' + g.GF + '</text>' +
      '<text x="' + f1(x) + '" y="' + f1(mid + h2 + 13) + '" text-anchor="middle" font-size="11" fill="#A9B6D3">' + g.GA + '</text>' +
      (g.final ? '<text x="' + f1(x + 7) + '" y="' + f1(mid - h1 - 6) + '" font-size="11" fill="' + C_ORANGE + '">&#9733;</text>' : '') + '</g>';
  });
  o += '<line x1="0" y1="' + mid + '" x2="' + f1(gs.length * step) + '" y2="' + mid + '" stroke="rgba(255,255,255,.35)"></line>';
  return '<svg viewBox="0 0 452 116" width="452" height="116" role="img" aria-label="Game by game: ' + gs.map(function (g) { return g.result + ' ' + g.GF + '-' + g.GA; }).join(', ') +
    '" style="display:block;overflow:visible">' + o + '</svg>';
}
function teamOthers(t, D) {   // the season's other teams in the order of the standings: their record, and this team's record against each
  var ts = D.list.filter(function (o) { return o.season_id === t.season_id && o.id !== t.id; }).sort(function (a, b) {
    return (a.role !== 'Champion') - (b.role !== 'Champion') || (a.place || 9) - (b.place || 9) || (2 * b.W + b.T) - (2 * a.W + a.T) || (b.GF - b.GA) - (a.GF - a.GA) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  }), half = Math.floor((ts.length + 1) / 2);
  return '<div style="--r:20px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 18px;align-items:start">' +
    [ts.slice(0, half), ts.slice(half)].filter(function (part) { return part.length; }).map(function (part) {
      return '<table><colgroup><col><col style="width:46px"><col style="width:46px"></colgroup><thead><tr><th>OTHER TEAMS</th><th class="n" style="letter-spacing:0">W-L-T</th><th class="n" title="' +
        (t.GP ? "This team's record against them" + '">VS' : 'Goals">G') + '</th></tr></thead><tbody>' + part.map(function (o) {
          var champ = o.role === 'Champion', rs = t.games.filter(function (g) { return g.opp === o.id; });
          var vs = ['W', 'L', 'T'].map(function (r) { return rs.filter(function (g) { return g.result === r; }).length; }).join('-');
          return '<tr><td title="' + pyE(o.name) + (champ ? ', champions' : '') + '"><i style="display:inline-block;width:10px;height:10px;border-radius:50%;border:1px solid rgba(255,255,255,.65);background:' + o.color +
            ';margin-right:7px;vertical-align:-1px"></i><span' + cGo('#profile/teams/' + o.id) + (champ ? ' style="font-weight:700"' : '') + '>' + pyE(o.name) + '</span></td><td class="n" style="color:#A9B6D3">' + (o.record || '&ndash;') +
            '</td><td class="n">' + (t.GP ? (rs.length ? vs : '&ndash;') : o.GF) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }).join('') + '</div>';
}
function teamRoster(t, order) {
  var half = Math.max(Math.floor((order.length + 1) / 2), 1);
  var free = 232 + (t.badges.length ? 0 : 50) - (t.badges.length > 4 ? 30 : 0) + (t.GP ? 0 : 210);   // rows breathe when there is room
  return '<div style="--r:' + Math.min(t.GP ? 27 : 36, Math.max(19, Math.floor((free - 60) / half))) + 'px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 18px;align-items:start">' +
    [order.slice(0, half), order.slice(half)].map(function (part) {
      return '<table><colgroup><col><col style="width:22px"><col style="width:22px"><col style="width:24px"></colgroup><thead><tr><th>PLAYER</th><th class="n">G</th><th class="n">A</th><th class="n">P</th></tr></thead><tbody>' +
        part.map(function (p) {
          return '<tr><td><span' + cGo(cProfile(p.name)) + '>' + pyE(p.name) + '</span>' + (p.captain ? ' <b style="color:' + C_ORANGE + '" title="Captain">C</b>' : '') +
            (p.net ? ' <span class="z" title="Games in net">net ' + p.net + '</span>' : '') + '</td>' +
            [p.G, p.A, p.G + p.A].map(function (v) { return '<td class="n' + (v ? '' : ' z') + '">' + v + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody></table>';
    }).join('') + '</div>';
}
function teamTotals(order) {   // older seasons, instead of the chart: goals and assists of the players with the most points
  var P = function (p) { return p.G + p.A; }, top = order.filter(P).sort(function (a, b) { return P(b) - P(a); }).slice(0, 9), mx = Math.max.apply(null, [1].concat(top.map(P)));
  return top.map(function (p) {
    return '<div style="display:grid;grid-template-columns:140px 1fr 64px;gap:12px;align-items:center;height:27px;font-size:12.5px"><span' + cGo(cProfile(p.name)) +
      ' style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + pyE(p.name) + '</span><span style="display:flex;gap:2px;height:12px">' +
      [[p.G, T_CHALK], [p.A, T_SLATE]].filter(function (x) { return x[0]; }).map(function (x) { return '<i style="width:' + pyF(x[0] / mx * 100, 1) + '%;background:' + x[1] + ';border-radius:3px"></i>'; }).join('') +
      '</span><span style="text-align:right;color:#C3CDE4">' + p.G + ' G, ' + p.A + ' A</span></div>';
  }).join('');
}
function teamCard(id) {
  var D = teamData(), K = CARDS_CFG.team, t = D.by[id], order = t.people.filter(function (p) { return p.rostered; }), cap = order.filter(function (p) { return p.captain; });
  var subs = t.GP ? t.people.filter(function (p) { return !p.rostered; }) : [], n = Array.from(t.name).length, season = cGo('#profile/seasons/' + t.season_id), own = cGo('#profile/teams/' + t.id);
  var size = n <= 16 ? 46 : n <= 26 ? 40 : 34;
  if (size === 46 && n > 11 && t.name.indexOf(' ') >= 0) size = 42;
  size = Math.min(size, Math.floor(440 / (0.6 * Math.max.apply(null, t.name.split(/\s+/).map(function (w) { return Array.from(w).length; })))));
  var style = 'style="--t:' + t.color + ';--i:' + teamInk(t.color) + '"', champ = t.role === 'Champion';
  var chips = (t.role ? [[champ ? 'Champions' : 'Finalists', champ ? 'Won the season' : 'Played in the championship game', 'badges']] : [])
    .concat(t.styles.map(function (s) { return [s[0], s[1], 'styles']; }))
    .map(function (x, i) { return '<span class="chip' + (i === 0 ? ' on' : '') + '" title="' + pyE(x[1] + formulaTip(K, x[0], x[2])) + '"' + cGo(C_GLOSSARY + x[2]) + '>' + pyE(x[0].toUpperCase()) + '</span>'; }).join('');
  var stat = function (v, k) { return '<div><div class="num">' + v + '</div><div class="k">' + k + '</div></div>'; };
  var line = pyE(t.season) + (t.in_progress ? ' &middot; in progress' : t.soon ? ' &middot; upcoming' : '') + (cap.length ? ' &middot; Captain' + (cap.length > 1 ? 's' : '') + ' ' + pyE(cap.map(function (p) { return p.name; }).join(' and ')) : '');
  var front = '<div class="tc" ' + style + '><div class="head" style="height:206px;padding:20px 24px 18px;display:flex;flex-direction:column">' + T_ART + '\n' +
    '<div style="position:relative;display:flex;justify-content:space-between"><span class="k">TEAM</span><span class="k">BB DASH</span></div>\n' +
    '<div style="position:relative;margin-top:auto;display:flex;flex-direction:column;gap:9px"><h2' + own + ' style="font-size:' + size + 'px;line-height:1.02;text-wrap:balance">' + pyE(t.name) + '</h2>\n' +
    '<div' + season + ' style="font-size:13.5px;font-weight:500">' + line + '</div><div style="display:flex;gap:6px;min-height:24px">' + chips + '</div></div></div>\n' +
    '<div class="stats">' + stat(t.record || '&ndash;', 'W-L-T') + stat(t.GF, t.GP ? 'GOALS FOR' : 'GOALS') + (t.GP ? stat(t.GA, 'AGAINST') : stat(t.A, 'ASSISTS')) + stat(t.players, 'PLAYERS') + '</div>';
  if (t.GP) {
    var key = 'display:inline-block;width:14px;margin-right:6px;';
    front += '<div style="padding:12px 24px 0"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><span class="k"' + cGo(C_GLOSSARY + 'card-chart') +
      ' style="color:#DCE3F2">TEAM STYLE</span><span class="tnote" style="font-size:11px">outer ring: top teams of any season</span></div>' + teamChart(K, t) + '\n' +
      '<div class="tnote" style="display:flex;gap:16px;font-size:11px;margin-top:6px"><span><i style="' + key + 'height:8px;border-radius:2px;background:rgba(230,236,250,.26);border:1px solid ' + T_CHALK +
      '"></i>this team</span><span><i style="' + key + 'border-top:2px dotted ' + T_AVG + ';vertical-align:3px"></i>average of the season\'s ' + t.league + ' teams</span></div>' +
      (t.GP < K.chart.early_games && t.in_progress ? '<div class="tnote" style="font-size:11px;font-style:italic;color:#DCE3F2;margin-top:2px">Early read: ' + t.GP + ' game' + (t.GP === 1 ? '' : 's') + ' so far.</div>' : '') + '</div>';
  } else if (t.soon) {
    front += '<div class="tnote" style="padding:16px 24px 0">No game of this season has been played yet. The roster is on the back.</div>';
  } else {
    front += '<div style="padding:16px 24px 0"><div style="display:flex;justify-content:space-between;margin-bottom:12px"><span class="k" style="color:#DCE3F2">ON THE SCORESHEET</span>' +
      '<span class="tnote" style="font-size:11px">goals, then assists</span></div>' + teamTotals(order) + '</div>';
  }
  front += '</div>';
  var sec = function (title, body, right) {
    return '<div style="display:flex;flex-direction:column;gap:8px"><div style="display:flex;justify-content:space-between;align-items:center"><span class="k" style="color:#DCE3F2">' + title +
      '</span><span class="tnote" style="font-size:11px">' + (right || '') + '</span></div>' + body + '</div>';
  };
  var back = '<div class="tc" ' + style + '><div class="head" style="padding:15px 24px 13px;display:flex;justify-content:space-between;align-items:baseline;gap:16px"><h2' + own + ' style="font-size:' + (n <= 24 ? 22 : 17) +
    'px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + pyE(t.name) + '</h2><span class="k"' + season + ' style="flex:none">' + pyE(t.season.toUpperCase()) +
    '</span></div><div style="flex:1;min-height:0;padding:16px 24px 18px;display:flex;flex-direction:column;gap:14px">';
  if (t.GP) back += sec('GAME BY GAME', teamStrip(t, D.by) + teamOthers(t, D), 'goals for above, against below' + (t.games.some(function (g) { return g.final; }) ? '; <span style="color:' + C_ORANGE + '">&#9733;</span> championship game' : ''));
  else back += teamOthers(t, D);
  if (t.badges.length) back += sec('BADGES EARNED', '<div style="display:flex;flex-wrap:wrap;gap:6px">' + t.badges.map(function (b) {
    return '<span class="badge" title="' + pyE(b.description + formulaTip(K, b.name, 'badges')) + '"' + cGo(C_GLOSSARY + 'badges') + '>' + T_CHECK + pyE(b.name) + '</span>';
  }).join('') + '</div>');
  back += sec('ROSTER', teamRoster(t, order), t.GP ? 'goals and assists for this team' : t.soon ? '' : 'season totals');
  var foot = t.GP ? [] : t.soon ? ['No game of this season has been played yet.'] : ['Games were not recorded one by one this season, so there is no game-by-game chart. Net is the number of wins and losses in goal.'];
  if (subs.length) foot.push('<b style="color:#DCE3F2">Subs</b> ' + subs.slice(0, 6).map(function (p) { return '<span' + cGo(cProfile(p.name)) + '>' + pyE(p.name) + '</span>'; }).join(', ') +
    (subs.length > 6 ? ', and ' + (subs.length - 6) + ' more' : ''));
  if (t.styles.length) foot.push(t.styles.map(function (s, i) { return '<b style="color:' + (i === 0 ? C_ORANGE : '#DCE3F2') + '">' + pyE(s[0]) + '</b> ' + pyE(s[1]); }).join(' &middot; '));
  back += '<div class="tnote" style="margin-top:auto;display:flex;flex-direction:column;gap:4px">' + foot.map(function (f) { return '<div>' + f + '</div>'; }).join('') + '</div></div></div>';
  return { front: front, back: back };
}

// ---------------------------------------------------------------- the Cards page's Teams side (#cards/teams, #cards/teams/220,219)
function cardTabs(on) {   // Players, Teams or Seasons, under the page's heading
  return "<nav class='card-tabs' aria-label='Kind of card'>" + [['#cards', 'Players'], ['#cards/teams', 'Teams'], ['#cards/seasons', 'Seasons']].map(function (x) {
    return "<a href='" + x[0] + "'" + (x[1] === on ? " aria-current='page'" : '') + '>' + x[1] + '</a>';
  }).join('') + '</nav>';
}
function chartSwitch() {   // radar or flower, shared by the two sides
  return "<div class='pf-mode' role='radiogroup' aria-label='Chart'>" + [['radar', 'Radar'], ['flower', 'Flower']].map(function (x) {
    return "<button type='button' role='radio' aria-checked='" + ((CARD_VIEW.chart === x[0]) + '') + "' data-chart='" + x[0] + "'>" + x[1] + '</button>';
  }).join('') + '</div>';
}
function followLinks(list) {   // card elements with a data-go address link to that page
  var follow = function (e) {
    var el = e.target.closest && e.target.closest('[data-go]');
    if (el && list.contains(el)) { e.preventDefault(); location.hash = el.getAttribute('data-go'); }
  };
  list.addEventListener('click', follow);
  list.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') follow(e); });
}
function teamsByPlace() {   // for the "Every team" lists: the teams of each season, newest season first, in the order of the season card's standings
  var by = teamData().by;
  return seasonData().list.map(function (s) { return s.table.map(function (t) { return by[t.id]; }); }).filter(function (g) { return g.length; });
}
function renderTeamCards(arg) {
  var D = teamData(), teams = D.list, byLabel = keyBy(teams, 'label'), seasons = teamsByPlace();
  var picked = (arg || '').split(',').map(Number).filter(function (n, i, a) { return D.by[n] && a.indexOf(n) === i; });
  document.getElementById('app').innerHTML = "<div class='page-head'><h1>Cards</h1><p class='lede'>A card for every team. Teams play one season, so each card is that season: " +
    "the record, a style chart against the season's average team, every game, the badges, and the whole roster. The glossary explains the " +
    "<a href='#reference/glossary/card-chart'>chart</a>, the <a href='#reference/glossary/styles'>styles</a>, and the <a href='#reference/glossary/badges'>badges</a>.</p></div>" +
    '<div>' + cardTabs('Teams') + "<div class='card-picker'><label for='card-pick'>Add a team</label><div class='card-pick-row'>" +
    "<input id='card-pick' type='text' placeholder='Type a team, season, or year' autocomplete='off' spellcheck='false'>" +
    "<button type='button' class='card-btn' id='card-add'>Add</button><button type='button' class='card-btn ghost' id='card-random'>Random team</button></div>" +
    "<p class='card-msg' id='card-msg' aria-live='polite'></p><div class='card-picked' id='card-picked'></div></div></div>" +
    "<div class='card-view' id='card-view'>" + chartSwitch() + "</div><div id='card-list'></div>" +
    "<div class='team-wall'><h2>Every team</h2>" + seasons.map(function (g) {
      return '<h3>' + esc(g[0].season) + "</h3><div class='team-wall-row'>" + g.map(function (t) {
        return "<a class='team-tile' href='#cards/teams/" + t.id + "' data-team='" + t.id + "' style='--t:" + t.color + ';--i:' + teamInk(t.color) + "'><b>" + esc(t.name) + '</b><small>' +
          [t.record, t.role === 'Champion' ? 'Champions' : t.role ? 'Finalists' : ''].filter(Boolean).join(' &middot; ') + '</small></a>';
      }).join('') + '</div>';
    }).join('') + '</div>' + updatedHtml();
  var input = document.getElementById('card-pick'), msg = document.getElementById('card-msg'), list = document.getElementById('card-list');
  function save() {
    var h = '#cards/teams' + (picked.length ? '/' + picked.join(',') : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }
  function view() {
    list.classList.toggle('cv-flower', CARD_VIEW.chart === 'flower');
    document.querySelectorAll('#card-view [data-chart]').forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-chart') === CARD_VIEW.chart)); });
    document.getElementById('card-view').hidden = !picked.some(function (n) { return D.by[n].GP; });
    try { localStorage.setItem('bbdash-card-view', JSON.stringify(CARD_VIEW)); } catch (e) { /* storage off: the choice lasts for this visit */ }
  }
  function draw() {
    document.getElementById('card-picked').innerHTML = picked.map(function (n) {
      var l = esc(D.by[n].label);
      return "<button type='button' class='card-chip' data-remove='" + n + "' aria-label='Remove " + l + "'>" + l + " <span aria-hidden='true'>&times;</span></button>";
    }).join('') + (picked.length > 1 ? "<button type='button' class='card-clear' id='card-clear'>Clear all</button>" : '');
    view();
    list.innerHTML = picked.length ? picked.slice().reverse().map(function (n) {
      var t = D.by[n], c = teamCard(n);
      return "<section class='card-player'><h2>" + esc(t.name) + " <a class='card-profile' href='#profile/teams/" + t.id + "'>Profile</a><a class='card-profile' href='#profile/seasons/" + t.season_id + "'>" + esc(t.season) + '</a>' + "</h2><div class='card-pair'>" + ['front', 'back'].map(function (side) {
        return cardSide(t.name + ' ' + t.season + ' team card', side, 'teamcard', c[side]);
      }).join('') + '</div></section>';
    }).join('') : "<p class='card-empty'>No teams picked yet. Type a name above, or pick one from the list below.</p>";
    list.querySelectorAll('[data-go]').forEach(function (el) { el.setAttribute('tabindex', '0'); el.setAttribute('role', 'link'); });
    fitCards();
  }
  function pick(n) {
    if (picked.indexOf(n) >= 0) picked.splice(picked.indexOf(n), 1);   // picked again: back to the top
    picked.push(n); input.value = ''; msg.textContent = ''; save(); draw();
  }
  function pickTyped() {
    var v = fold(input.value).trim(); if (!v) return;
    var exact = teams.filter(function (t) { return fold(t.label) === v || fold(t.name) === v; }), part = teams.filter(function (t) { return fold(t.label).indexOf(v) >= 0; });
    if (exact.length === 1) pick(exact[0].id);
    else if (part.length === 1) pick(part[0].id);
    else msg.textContent = part.length ? part.length + ' teams match "' + input.value.trim() + '". Pick one from the list.' : 'No team matches "' + input.value.trim() + '".';
  }
  attachSuggest(input, teams.map(function (t) { return { value: t.label, note: [t.record, t.role === 'Champion' ? 'Champions' : t.role ? 'Finalists' : ''].filter(Boolean).join(', ') }; }), function (l) { pick(byLabel[l].id); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pickTyped(); } });
  document.getElementById('card-add').addEventListener('click', pickTyped);
  document.getElementById('card-random').addEventListener('click', function () {
    var left = teams.filter(function (t) { return picked.indexOf(t.id) < 0; });
    if (left.length) pick(left[Math.floor(Math.random() * left.length)].id);
  });
  followLinks(list);
  CARD_CLICK = function (e) {
    var r = e.target.closest('[data-remove]'), c = e.target.closest('#card-clear'), t = e.target.closest('[data-team]'), v = e.target.closest('[data-chart]');
    if (v) { CARD_VIEW.chart = v.getAttribute('data-chart'); view(); }
    else if (r) { picked.splice(picked.indexOf(+r.getAttribute('data-remove')), 1); save(); draw(); }
    else if (c) { picked = []; save(); draw(); }
    else if (t && !(e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); pick(+t.getAttribute('data-team')); window.scrollTo(0, 0); }
  };
  draw();
}

// ---------------------------------------------------------------- season cards: one season (year, season, session)
// A port of prototype-1-season_gen_cards.py (season-cards in the package), same markup, character for character;
// tools/compare_season_cards.py checks that. The front is the season's assist network, laid out here with the script's
// arithmetic (no random numbers), so a season always gets the same picture. The styles are the "season" part of
// cards.json; the styles of the card itself (.sc) are in app.css.
var S_W = 452, S_NAVY = '#14213D', S_MONTH = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var S_PLACE = { 34: 1, 388: 1 };   // BENCH, UNKNOWN
function sPlural(n) { return n === 1 ? '' : 's'; }
function sSnap(x) { return Math.floor(x * 1048576 + 0.5) / 1048576; }   // steps of 2^-20, as in the script
function sOnNavy(h) {   // the team colour for a line on the navy card: dark colours are mixed with white until they stand out
  var m;
  for (var k = 0; k < 13; k++) {
    m = '#' + [1, 3, 5].map(function (i) { var v = parseInt(h.slice(i, i + 2), 16); return pyRound(v + (255 - v) * k * 0.05).toString(16).padStart(2, '0'); }).join('');
    if ((teamLum(m) + 0.05) / (teamLum(S_NAVY) + 0.05) >= 2.2) break;
  }
  return m;
}
function sInitials(name) {   // Paul Fajman is PF; nicknames in brackets and Jr, II, III are left out
  var w = name.split(/\s+/).filter(function (x) { return /^[\p{L}\p{N}]/u.test(x) && ['JR', 'SR', 'II', 'III', 'IV'].indexOf(x.replace(/\.+$/, '').toUpperCase()) < 0; });
  if (!w.length) w = [name];
  return (Array.from(w[0])[0] + (w.length > 1 ? Array.from(w[w.length - 1])[0] : '')).toUpperCase();
}
function sBump(map, key, team) {   // one more goal under this key, for this team
  var l = map.get(key); if (!l) map.set(key, l = { n: 0, by: {}, team: {} });
  l.n++; l.team[team] = (l.team[team] || 0) + 1;
  return l;
}
function sTeamOf(l) { return argmax(Object.keys(l.team).map(Number), function (t) { return [l.team[t], t]; }); }   // the team most of the goals were for

// Every season, newest first, with its teams, players, assist pairs, arrows and styles
function seasonData() {
  if (BB.seasonCards) return BB.seasonCards;
  materialize(BB.db, ['v_stage', 'v_standing', 'v_result', 'v_goalie_season', 'v_season_games']);
  var clean = function (n) { return n.replace(/\u00a0/g, ' ').trim(); }, player = {}, live = {}, soon = {}, S = {}, list = [];
  q('SELECT season_id FROM v_season_games WHERE NOT started').forEach(function (r) { soon[r.season_id] = true; });   // set up, no game played yet
  q('SELECT id, name FROM player').forEach(function (p) { player[p.id] = p.name; });
  q('SELECT season_id FROM v_stage WHERE in_progress = 1').forEach(function (r) { live[r.season_id] = true; });
  q('SELECT id, year, season, session FROM season ORDER BY year DESC, CASE season WHEN 24 THEN 20 ELSE season END DESC, session DESC, id DESC').forEach(function (r) {
    var s = { id: r.id, name: CSEAS[r.season] + ' ' + r.year, year: r.year, session: r.session, teams: {}, roster: new Map(), P: new Map(), link: new Map(), pull: new Map(), same: new Set(),
      arc: new Map(), loop: new Map(), G: 0, A: 0, cross: 0, GP: 0, close: 0, cb: 0, sho: 0, hat: 0, shg: 0, ppg: 0, final: null, dates: null, live: !!live[r.id], soon: !!soon[r.id], goalies: [] };
    s.label = s.name + ', session ' + s.session; S[r.id] = s; list.push(s);
  });
  var each = function (o, f) { Object.keys(o).forEach(function (k) { f(o[k]); }); };
  q('SELECT id, season, name, color, champion FROM team ORDER BY id').forEach(function (t) {
    S[t.season].teams[t.id] = { id: t.id, name: clean(t.name), color: teamColor(t.color), champ: t.champion, free: /^FREE AGENT/i.test(t.name), form: [], W: 0, L: 0, T: 0, GF: 0, GA: 0, A: 0,
      rank: 9, raw: t.name + '\u0000' + t.color, rec: false };
  });
  q('SELECT t.id, t.season, r.player FROM roster r JOIN team t ON t.id = r.team').forEach(function (r) {
    if (!S_PLACE[r.player] && !S[r.season].teams[r.id].free) S[r.season].roster.set(r.player, r.id);
  });
  q('SELECT season_id, name, color, rank FROM v_standing').forEach(function (r) {
    each(S[r.season_id].teams, function (t) { if (t.raw === r.name + '\u0000' + r.color) t.rank = r.rank; });
  });
  var res = {}, where = {}, hats = {};
  q('SELECT match_id, idx, GF, GA, result, trailed FROM v_result').forEach(function (r) { res[r.match_id + ',' + r.idx] = r; });
  q('SELECT id, season, week, game, home, away, championship FROM match WHERE played = 1 ORDER BY season, week, game, id').forEach(function (m) {
    var s = S[m.season], a = res[m.id + ',1'], b = res[m.id + ',2']; s.GP++; where[m.id] = m;
    [[m.home, a], [m.away, b]].forEach(function (x) {
      var t = s.teams[x[0]], r = x[1];
      t.form.push([r.GF, r.GA, x[0] === m.home ? m.away : m.home, m.week, m.game]); t[r.result]++; t.GF += r.GF; t.GA += r.GA; t.rec = true;
      if (r.result === 'W' && r.trailed) s.cb++;
      if (r.GA === 0) s.sho++;
    });
    if (Math.abs(a.GF - a.GA) <= 1) s.close++;
    if (m.championship === 1) s.final = [m.home, a.GF, b.GF, m.away];
  });
  q('SELECT season, MIN(SUBSTR(date, 1, 10)) AS a, MAX(SUBSTR(date, 1, 10)) AS b FROM match WHERE played = 1 AND date IS NOT NULL GROUP BY season').forEach(function (r) { S[r.season].dates = [r.a, r.b]; });
  q('SELECT match, team, shooter, assist1, assist2, PP, SH FROM point ORDER BY id').forEach(function (r) {
    var m = where[r.match], s = S[m.season], tid = r.team === 1 ? m.home : m.away, g = r.shooter, a1 = r.assist1, a2 = r.assist2;
    s.G++; s.ppg += r.PP; s.shg += r.SH;
    [g, a1, a2].forEach(function (p, j) {
      if (!p || S_PLACE[p]) return;
      if (!s.P.has(p)) s.P.set(p, [0, 0]);
      s.P.get(p)[j > 0 ? 1 : 0]++;
    });
    [g, a1, a2].forEach(function (p) { [g, a1, a2].forEach(function (o) { if (p && o && p < o && !S_PLACE[p] && !S_PLACE[o]) s.same.add(p + ',' + o); }); });   // pairs on the same goal
    if (!S_PLACE[g]) { var k = r.match + ',' + g; hats[k] = (hats[k] || 0) + 1; if (hats[k] === 3) s.hat++; }
    if (a1 === null && a2 === null && !S_PLACE[g]) sBump(s.loop, g, tid);
    [[1, a1], [2, a2]].forEach(function (x) {
      var j = x[0], p = x[1]; if (!p) return;
      s.A++; s.teams[tid].A++;
      if (S_PLACE[p] || S_PLACE[g]) return;
      var l = sBump(s.link, Math.min(p, g) + ',' + Math.max(p, g), tid); l.by[p] = (l.by[p] || 0) + 1;   // goals this pair made together; by[helper] assists
      var to = j === 1 ? g : a1;                                      // the ball's way: second assist, first assist, scorer
      if (!S_PLACE[to]) {
        sBump(s.arc, p + ',' + to + ',' + j, tid);
        var pk = Math.min(p, to) + ',' + Math.max(p, to); s.pull.set(pk, (s.pull.get(pk) || 0) + 1);
      }
      if (s.roster.get(p) !== s.roster.get(g)) s.cross++;
    });
  });
  list.forEach(function (s) { s.on = s.P.size; });   // players with a goal or assist in a recorded game
  q('SELECT t.season, t.id, r.player, l.G, l.A FROM legacy l JOIN roster r ON r.id = l.roster JOIN team t ON t.id = r.team').forEach(function (r) {
    var s = S[r.season];
    if (s.GP) {   // a few games of a recorded season kept only as totals: they count for the player
      var old = s.P.get(r.player) || [0, 0]; s.P.set(r.player, [old[0] + r.G, old[1] + r.A]); return;
    }
    if (r.G + r.A && !S_PLACE[r.player]) s.P.set(r.player, [r.G, r.A]);
    s.G += r.G; s.A += r.A; s.teams[r.id].GF += r.G; s.teams[r.id].A += r.A;
  });
  q('SELECT r.team, t.season, r.W, r.L, r."T" FROM legacy_record r JOIN team t ON t.id = r.team').forEach(function (r) {
    var t = S[r.season].teams[r.team]; if (!t.rec) { t.W = r.W; t.L = r.L; t.T = r.T; t.rec = true; }
  });
  q("SELECT season_id, goalie, SGP, \"SV%\" AS sv FROM v_goalie_season WHERE goalie NOT IN ('BENCH', 'UNKNOWN')").forEach(function (r) { S[r.season_id].goalies.push([r.goalie, r.SGP || 0, r.sv]); });
  list.forEach(function (s) {
    s.table = Object.keys(s.teams).map(function (k) { return s.teams[k]; }).filter(function (t) { return !t.free; }).sort(function (a, b) {
      return b.champ - a.champ || a.rank - b.rank || (2 * b.W + b.T) - (2 * a.W + a.T) || a.L - b.L || (b.GF - b.GA) - (a.GF - a.GA) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    s.champ = s.table.filter(function (t) { return t.champ; })[0] || null;
    var nb = s.nb = new Map(), add = function (a, b) { if (!nb.has(a)) nb.set(a, new Set()); nb.get(a).add(b); }, seen = new Set(); s.web = 0;
    s.link.forEach(function (l, k) { var x = k.split(',').map(Number); add(x[0], x[1]); add(x[1], x[0]); });
    nb.forEach(function (v, p) {   // the most players connected to each other
      if (seen.has(p)) return;
      var todo = [p], k = 0; seen.add(p);
      while (todo.length) { k++; nb.get(todo.pop()).forEach(function (r) { if (!seen.has(r)) { seen.add(r); todo.push(r); } }); }
      s.web = Math.max(s.web, k);
    });
    s.people = new Set(Array.from(s.roster.keys()).concat(Array.from(s.P.keys())));
  });
  // styles and badges: the expressions of cards.json over one row per season; styles are compared with the pool seasons
  var K = CARDS_CFG.season, L = K.styles.list;
  BB.db.exec('DROP TABLE IF EXISTS temp.season_facts; CREATE TEMP TABLE season_facts AS ' + cfgText(K.facts));
  var sql = 'SELECT (' + K.pool + ') AS in_pool, ' + L.map(function (x, i) { return '(' + x.value + ') AS v' + i + ', (' + x.reason + ') AS r' + i; }).concat(K.badges.map(function (x, i) { return '(' + x.earned + ') AS b' + i; })).join(', ') +
    ' FROM (SELECT ? AS GP, ? AS G, ? AS A, ? AS scorers, ? AS close_games, ? AS comebacks, ? AS connected, ? AS cross_team, ? AS in_progress, ? AS players, ? AS hat_tricks, ? AS shutouts, ? AS pp_goals, ? AS sh_goals, ? AS id) LEFT JOIN season_facts ON season_id = id';
  list.forEach(function (s) { s.row = q(sql, [s.GP, s.G, s.A, s.P.size, s.close, s.cb, s.web, s.cross, s.live ? 1 : 0, s.people.size, s.hat, s.sho, s.ppg, s.shg, s.id])[0]; });
  var pool = list.filter(function (s) { return s.row.in_pool; });
  list.forEach(function (s) {
    var ok = [];
    if (s.row.in_pool) L.forEach(function (x, i) {
      var v = s.row['v' + i]; if (v === null) return;
      var vs = pool.map(function (o) { return o.row['v' + i]; }).filter(function (o) { return o !== null; });
      var p = vs.filter(function (o) { return x.lower_is_better ? o > v : o < v; }).length / vs.length;
      if (p >= K.styles.min_pct) ok.push([-p, i]);
    });
    ok.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    s.styles = ok.slice(0, K.styles.max_chips).map(function (x) { return [L[x[1]].name, s.row['r' + x[1]]]; });
    s.badges = K.badges.filter(function (x, i) { return s.row['b' + i]; }).slice(0, K.max_badges);
  });
  BB.seasonCards = { list: list, by: S, player: player };
  return BB.seasonCards;
}
// Where the dots go: pairs pull together, dots push apart, and each team is drawn to its own part of the picture
function seasonLayout(s, H) {
  var player = seasonData().player, T = s.table.map(function (t) { return t.id; }), n = T.length, ring = {}, PI = Math.PI;
  var ps = Array.from(s.people).sort(function (a, b) { return player[a] < player[b] ? -1 : player[a] > player[b] ? 1 : a - b; }), N = ps.length, at = new Map();
  T.forEach(function (t, i) { ring[t] = [sSnap(Math.cos(2 * PI * i / n - 2.5)), sSnap(Math.sin(2 * PI * i / n - 2.5))]; });
  var home = ps.map(function (p) { return s.roster.has(p) ? [ring[s.roster.get(p)][0] * 150, ring[s.roster.get(p)][1] * 98] : [0, 0]; });
  var rad = ps.map(function (p) { var x = s.P.get(p) || [0, 0]; return 7.6 + 1.15 * Math.sqrt(x[0] + x[1]); });   // every dot has room for initials
  var pos = ps.map(function (p, i) {
    at.set(p, i);
    return [sSnap(home[i][0] + 34 * Math.cos(i * 2.39996) * Math.sqrt(i % 13 + 1) / 3), sSnap(home[i][1] + 34 * Math.sin(i * 2.39996) * Math.sqrt(i % 13 + 1) / 3)];
  });
  var pull = []; s.pull.forEach(function (m, k) { var x = k.split(',').map(Number); pull.push([at.get(x[0]), at.get(x[1]), m]); });
  var steps = 260, i, j, dx, dy, d, gap;
  for (var k = 0; k < steps; k++) {
    var cool = 1 - k / steps, f = ps.map(function () { return [0, 0]; });
    for (i = 0; i < N; i++) {
      var ax = pos[i][0], ay = pos[i][1];
      for (j = i + 1; j < N; j++) {
        dx = ax - pos[j][0]; dy = ay - pos[j][1]; var d2 = dx * dx + dy * dy + 0.01;
        if (d2 > 16000) continue;
        d = Math.sqrt(d2); var push = 330 / d2; gap = rad[i] + rad[j] + 5 - d;
        if (gap > 0) push += gap * 0.5 / d;
        f[i][0] += dx * push; f[i][1] += dy * push; f[j][0] -= dx * push; f[j][1] -= dy * push;
      }
      f[i][0] += (home[i][0] - ax) * 0.055; f[i][1] += (home[i][1] - ay) * 0.055;
    }
    pull.forEach(function (l) {
      var a = l[0], b = l[1], dx = pos[b][0] - pos[a][0], dy = pos[b][1] - pos[a][1], d = Math.sqrt(dx * dx + dy * dy) + 0.01, w = 0.035 * Math.sqrt(Math.min(l[2], 4)) * (d - 30) / d;
      f[a][0] += dx * w; f[a][1] += dy * w; f[b][0] -= dx * w; f[b][1] -= dy * w;
    });
    for (i = 0; i < N; i++) {
      var m = Math.sqrt(f[i][0] * f[i][0] + f[i][1] * f[i][1]), lim = 1.5 + 12 * cool, u = m ? Math.min(1, lim / m) : 0;
      pos[i] = [sSnap(pos[i][0] + f[i][0] * u), sSnap(pos[i][1] + f[i][1] * u)];
    }
  }
  [S_W, H].forEach(function (size, x) {                                 // fill the picture
    var lo = Infinity, hi = -Infinity;
    pos.forEach(function (p, i) { lo = Math.min(lo, p[x] - rad[i]); hi = Math.max(hi, p[x] + rad[i]); });
    var k = (size - 4) / (hi - lo);
    pos.forEach(function (p, i) { p[x] = Math.min(Math.max((p[x] - lo) * k + 2, rad[i] + 2), size - rad[i] - 2); });
  });
  var shift = function (i, sg) {
    pos[i][0] = Math.min(Math.max(pos[i][0] + sg * dx / d * gap / 2, rad[i] + 2), S_W - rad[i] - 2);
    pos[i][1] = Math.min(Math.max(pos[i][1] + sg * dy / d * gap / 2, rad[i] + 2), H - rad[i] - 2);
  };
  for (var r = 0; r < 60; r++) for (i = 0; i < N; i++) for (j = i + 1; j < N; j++) {   // no dot on top of another
    dx = pos[j][0] - pos[i][0]; dy = pos[j][1] - pos[i][1]; d = Math.sqrt(dx * dx + dy * dy) || 0.01; gap = rad[i] + rad[j] + 3 - d;
    if (gap > 0) { shift(i, -1); shift(j, 1); }
  }
  return { ps: ps, pos: pos, rad: rad, at: at };
}
function sWidth(n) { return 1.1 + 0.9 * (Math.min(n, 7) - 1); }   // of a line for n goals
function sArrow(tip, path, x, y, ux, uy, w, col, dots, n) {   // a line whose arrowhead ends at x, y, pointing along u
  var f1 = function (v) { return pyF(v, 1); }, ln = 4.2 + w, hw = 1.9 + w * 0.62, bx = x - ux * ln, by = y - uy * ln, d = path + f1(bx) + ' ' + f1(by);
  if (dots) w = Math.max(w, 1.5);
  return '<g opacity="' + (n === 1 ? '.7' : '.95') + '"><title>' + pyE(tip) + '</title><path d="' + d + '" stroke="transparent" stroke-width="9"></path><path d="' + d + '" stroke="' + col +
    '" stroke-width="' + f1(w) + '"' + (dots ? ' stroke-dasharray="0 ' + f1(w * 1.4 + 1.8) + '"' : '') + '></path><path d="M' + f1(x) + ' ' + f1(y) + 'L' + f1(bx - uy * hw) + ' ' + f1(by + ux * hw) +
    'L' + f1(bx + uy * hw) + ' ' + f1(by - ux * hw) + 'z" fill="' + col + '"></path></g>';
}
var S_KEY = [   // the key of the picture
  [24, '<path d="M1 6H17" stroke="#DCE3F2" stroke-width="1.6"></path><path d="M23 6L16 3v6z" fill="#DCE3F2"></path>', 'assist'],
  [24, '<path d="M2 6H17" stroke="#DCE3F2" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="0 4"></path><path d="M23 6L16 3v6z" fill="#DCE3F2"></path>', 'second assist'],
  [14, '<path d="M4 10A4.5 4.5 0 1 1 10 9" fill="none" stroke="#DCE3F2" stroke-width="1.5"></path><path d="M7.6 11.8L8.2 6.6L12.6 9.6z" fill="#DCE3F2"></path>', 'unassisted']
].map(function (x) {
  return '<span style="display:inline-flex;align-items:center;gap:5px;margin-left:12px"><svg width="' + x[0] + '" height="12" viewBox="0 0 ' + x[0] + ' 12" aria-hidden="true">' + x[1] + '</svg>' + x[2] + '</span>';
}).join('');
function seasonNetwork(s, H) {
  var player = seasonData().player, G = seasonLayout(s, H), ps = G.ps, pos = G.pos, rad = G.rad, at = G.at, f1 = function (v) { return pyF(v, 1); }, o = '';
  var byN = function (map) { return Array.from(map).sort(function (a, b) { return a[1].n - b[1].n; }); }, lineCol = function (l) { return sOnNavy(s.teams[sTeamOf(l)].color); };
  // first assist to scorer, and dotted from second assist to first; bowed so that the lines of a pair stay apart
  byN(s.arc).forEach(function (e) {
    var k = e[0].split(',').map(Number), l = e[1], a = at.get(k[0]), b = at.get(k[1]), x1 = pos[a][0], y1 = pos[a][1], x2 = pos[b][0], y2 = pos[b][1], bend = k[2] === 1 ? 0.1 : 0.24;
    var cx = (x1 + x2) / 2 - (y2 - y1) * bend, cy = (y1 + y2) / 2 + (x2 - x1) * bend;
    var d = Math.sqrt((x2 - cx) * (x2 - cx) + (y2 - cy) * (y2 - cy)) || 0.01, ux = (x2 - cx) / d, uy = (y2 - cy) / d;
    o += sArrow(player[k[0]] + ' to ' + player[k[1]] + ': ' + l.n + ' ' + (k[2] === 1 ? 'goal' : 'second assist') + sPlural(l.n), 'M' + f1(x1) + ' ' + f1(y1) + 'Q' + f1(cx) + ' ' + f1(cy) + ' ',
      x2 - ux * (rad[b] + 1.5), y2 - uy * (rad[b] + 1.5), ux, uy, sWidth(l.n), lineCol(l), k[2] === 2, l.n);
  });
  // a loop for unassisted goals, on the side of the dot with the most room
  byN(s.loop).forEach(function (e) {
    var p = at.get(e[0]), l = e[1], x = pos[p][0], y = pos[p][1], R = 6, best = null;
    for (var i = 0; i < 16; i++) {
      var cx = sSnap(Math.cos(i * Math.PI / 8)), cy = sSnap(Math.sin(i * Math.PI / 8)), ax = x + cx * (rad[p] + 3.6), ay = y + cy * (rad[p] + 3.6), room = Math.min(ax - R, ay - R, S_W - R - ax, H - R - ay, 9);
      for (var j = 0; j < ps.length; j++) if (j !== p) room = Math.min(room, Math.sqrt((ax - pos[j][0]) * (ax - pos[j][0]) + (ay - pos[j][1]) * (ay - pos[j][1])) - rad[j] - R);
      if (best === null || room > best[0] + 0.01) best = [room, cx, cy, ax, ay];
    }
    var ux = best[1], uy = best[2], lx = best[3], ly = best[4], vx = -uy, vy = ux;   // u points away from the dot, v along its rim
    var ex = lx + vx * R * 0.94 - ux * R * 0.34, ey = ly + vy * R * 0.94 - uy * R * 0.34;
    o += sArrow(player[e[0]] + ': ' + l.n + ' unassisted goal' + sPlural(l.n), 'M' + f1(lx - vx * R * 0.8 - ux * R * 0.6) + ' ' + f1(ly - vy * R * 0.8 - uy * R * 0.6) + 'A' + R + ' ' + R + ' 0 1 1 ',
      ex - ux * 2.4 - vx * 1.2, ey - uy * 2.4 - vy * 1.2, -ux * 0.9 - vx * 0.44, -uy * 0.9 - vy * 0.44, sWidth(l.n), lineCol(l), false, l.n);
  });
  o = '<g fill="none" stroke-linecap="round">' + o + '</g>';
  ps.map(function (p, i) { return i; }).sort(function (a, b) { return rad[b] - rad[a]; }).forEach(function (i) {
    var p = ps[i], x = pos[i][0], y = pos[i][1], v = s.P.get(p) || [0, 0], t = s.teams[s.roster.get(p)], nb = s.nb.get(p), ini = sInitials(player[p]);
    o += '<g' + cGo(cProfile(player[p])) + '><circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(rad[i]) + '" fill="' + (t ? t.color : S_NAVY) + '" stroke="' + (t && teamLum(t.color) > 0.12 ? S_NAVY : '#A9B6D3') +
      '" stroke-width="1.2"' + (t ? '' : ' stroke-dasharray="2 2"') + '></circle><text x="' + f1(x) + '" y="' + f1(y + rad[i] * 0.34) + '" text-anchor="middle" font-size="' +
      f1(Math.min(rad[i] * 0.98, 11) * (/^[MW]+$/.test(ini) ? 0.86 : 1)) + '" font-weight="700" fill="' + (t ? teamInk(t.color) : '#E6ECFA') + '">' + pyE(ini) + '</text><title>' +
      pyE(player[p] + ', ' + (t ? t.name : 'Substitute') + ': ' + v[0] + ' G, ' + v[1] + ' A' + (nb ? ', ' + nb.size + ' partner' + sPlural(nb.size) : '')) + '</title></g>';
  });
  var say = s.GP ? ps.length + ' players, ' + s.link.size + ' pairs who scored together, ' + s.loop.size + ' players with unassisted goals. Arrows run from second assist to first assist to scorer.'
    : ps.length + (s.soon ? ' players by team; no game has been played yet.' : ' players by team; assist pairs were not recorded.');
  return '<svg viewBox="0 0 ' + S_W + ' ' + H + '" width="' + S_W + '" height="' + H + '" role="img" aria-label="Assist network. ' + pyE(say) + '" style="display:block">' + o + '</svg>';
}
function seasonDates(s) {
  if (!s.dates) return '';
  var a = s.dates[0].split('-').map(Number), b = s.dates[1].split('-').map(Number);
  return S_MONTH[a[1]] + ' ' + a[2] + (a[0] === b[0] ? '' : ', ' + a[0]) + ' to ' + S_MONTH[b[1]] + ' ' + b[2] + ', ' + b[0];
}
function seasonStripes(s) {   // the league's team colours as slanted bands, champion first (rightmost and widest); each links to its team, and the clear outline closes the gaps between the links
  var x = 260;
  return '<svg viewBox="0 0 260 200" preserveAspectRatio="xMaxYMid slice" role="group" aria-label="Teams">' + s.table.map(function (t) {
    var w = t.champ ? 46 : 22, h = '<path' + cGo('#profile/teams/' + t.id) + ' d="M' + (x - w + 62) + ' -2h' + w + 'l-62 204h-' + w + 'z" fill="' + t.color + '" stroke="transparent" stroke-width="5"><title>' + pyE(t.name) + '</title></path>';
    x -= w + 5; return h;
  }).join('') + '</svg>';
}
var S_CONNECTS = ': on the shortest link between this share of all pairs of other players';
// The players most often on the shortest link between two others (betweenness; Brandes 2001), as a share of all pairs of other
// players with a goal or assist: { share, ids }. Players are linked when they were on the same goal. Null in seasons of fewer
// than 9 games or when nobody reaches 10%, as when the teams had no players in common.
function seasonConnector(s) {
  if (s.connector !== undefined) return s.connector;
  var near = {}, n = s.on, tot = {}, up = function (a, b) { return a - b; };
  s.same.forEach(function (k) { var x = k.split(',').map(Number); (near[x[0]] = near[x[0]] || new Set()).add(x[1]); (near[x[1]] = near[x[1]] || new Set()).add(x[0]); });
  var ids = Object.keys(near).map(Number).sort(up); s.connector = null;
  if (s.GP < 9 || n < 3) return null;
  ids.forEach(function (p) { near[p] = Array.from(near[p]).sort(up); tot[p] = 0; });
  ids.forEach(function (a) {
    var far = {}, ways = {}, before = {}, line = [a], part = {}; far[a] = 0; ways[a] = 1; before[a] = [];
    for (var i = 0; i < line.length; i++) {
      var p = line[i];
      near[p].forEach(function (r) {
        if (!(r in far)) { far[r] = far[p] + 1; ways[r] = 0; before[r] = []; line.push(r); }
        if (far[r] === far[p] + 1) { ways[r] += ways[p]; before[r].push(p); }
      });
    }
    line.forEach(function (p) { part[p] = 0; });
    line.slice().reverse().forEach(function (r) {
      before[r].forEach(function (p) { part[p] += ways[p] / ways[r] * (1 + part[r]); });
      if (r !== a) tot[r] += part[r];
    });
  });
  ids.forEach(function (p) { tot[p] = Math.floor(tot[p] / ((n - 1) * (n - 2)) * 1e9 + .5) / 1e9; });   // each pair was counted from both ends
  var m = Math.max.apply(null, [0].concat(ids.map(function (p) { return tot[p]; })));
  if (m >= .1) s.connector = { share: m, ids: ids.filter(function (p) { return tot[p] === m; }) };
  return s.connector;
}
function seasonLeaders(s) {
  var player = seasonData().player, P = Array.from(s.P).map(function (x) { return [x[1][0], x[1][1], player[x[0]]]; }), out = [];
  var both = function (a, b) {   // surnames, without a nickname in brackets
    var last = [a, b].map(function (n) { return n.split(/\s+/).filter(function (w) { return w && w[0] !== '('; }).pop(); });
    return last[0] !== last[1] ? last[0] + ' and ' + last[1] : a + ' and ' + b;
  };
  var top = function (k, vals, fmt) {
    vals = vals.filter(function (v) { return v[0]; }); if (!vals.length) return;
    var m = Math.max.apply(null, vals.map(function (v) { return v[0]; })), who = vals.filter(function (v) { return v[0] === m; }).map(function (v) { return v[1]; }).sort();
    out.push([k, fmt(m), who.length === 1 ? who[0] : who.length === 2 ? both(who[0], who[1]) : who.length + ' players', who]);
  };
  top('POINTS', P.map(function (x) { return [x[0] + x[1], x[2]]; }), String);
  top('GOALS', P.map(function (x) { return [x[0], x[2]]; }), String);
  top('ASSISTS', P.map(function (x) { return [x[1], x[2]]; }), String);
  var most = Math.max.apply(null, [0].concat(s.goalies.map(function (g) { return g[1]; })));
  top('SAVE %', s.goalies.filter(function (g) { return g[2] && g[1] * 2 >= most; }).map(function (g) { return [+pyF(g[2], 1), g[0]]; }), function (v) { return pyF(v, 1); });
  var k = seasonConnector(s);
  if (k) top('CONNECTOR', k.ids.map(function (p) { return [Math.floor(k.share * 100 + .5), player[p]]; }), function (v) { return v + '%'; });
  return out;
}
function seasonCard(id) {
  var D = seasonData(), s = D.by[id], player = D.player, ts = s.table, n = ts.length, champ = s.champ, season = cGo('#profile/seasons/' + id), linked = s.link.size > 0;
  var subs = Array.from(s.P.keys()).some(function (p) { return !s.roster.has(p); });
  var teamGo = function (t) { return cGo('#profile/teams/' + t.id); }, dot = function (t) { return '<i class="dot" style="background:' + t.color + '"></i>'; };
  var head = 98 + 18 * (champ ? 2 : 1) + (s.styles.length ? 30 : 0);
  var net = seasonNetwork(s, (linked ? 578 : 516) - head - 18 * Math.ceil((n + (subs ? 1 : 0)) / 2));
  var line = ['Session ' + s.session + (s.dates ? ' &middot; ' + seasonDates(s) : '') + (s.live ? ' &middot; in progress' : s.soon ? ' &middot; upcoming' : '')].concat(champ ? ['Champions <b>' + pyE(champ.name) + '</b>'] : [])
    .map(function (x) { return '<div class="cut">' + x + '</div>'; }).join('');
  var chips = s.styles.map(function (x, i) { return '<span class="chip' + (i === 0 ? ' on' : '') + '" title="' + pyE(x[1] + formulaTip(CARDS_CFG.season, x[0])) + '"' + cGo(C_GLOSSARY + 'styles') + '>' + pyE(x[0].toUpperCase()) + '</span>'; }).join('');
  var stat = function (v, k) { return '<div><div class="num" style="font-size:26px;font-weight:700;line-height:1.05">' + v + '</div><div class="k">' + k + '</div></div>'; };
  var stats = stat(n, 'TEAMS') + stat(s.people.size, 'PLAYERS') + (s.GP ? stat(s.GP, s.GP === 1 ? 'GAME' : 'GAMES') : '') + stat(s.G, 'GOALS') + stat(s.A, 'ASSISTS');
  var legend = ts.map(function (t) {
    return '<div style="display:flex;align-items:center;gap:7px;min-width:0">' + dot(t) + '<span class="cut"' + teamGo(t) + ' style="' + (t.champ ? 'font-weight:700' : 'color:#C3CDE4') + '">' + pyE(t.name) + '</span></div>';
  }).join('') + (subs ? '<div style="display:flex;align-items:center;gap:7px"><i class="dot" style="border-style:dashed;border-color:#A9B6D3"></i><span style="color:#C3CDE4">Substitute</span></div>' : '');
  var call = linked ? '' : '<div class="nt" style="border-top:1px solid rgba(255,255,255,.14);padding:10px 24px 0;margin-top:auto">' + (s.soon ? 'No game of this season has been played yet. A line joins two players once they score together.' :
    s.GP ? 'No goals with an assist yet. A line joins two players once they score together.' : 'Only season totals were kept this season, so there are no lines: who assisted whom was not recorded.') + '</div>';
  var front = '<div class="sc"><div class="head" style="height:' + head + 'px;padding:18px 24px 14px;display:flex;flex-direction:column">' + seasonStripes(s) + '\n' +
    '<div class="k h" style="position:relative">SEASON</div>\n' +
    '<div style="position:relative;margin-top:auto;display:flex;flex-direction:column;gap:5px"><h2' + season + ' style="font-size:42px;line-height:1">' + pyE(s.name) + '</h2><div style="font-size:13px;font-weight:500;padding-right:104px">' + line + '</div>' +
    (chips ? '<div style="display:flex;gap:6px;margin-top:4px">' + chips + '</div>' : '') + '</div></div>\n' +
    '<div style="display:flex;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,.14);padding:10px 24px 8px">' + stats + '</div>\n' +
    '<div style="flex:1;min-height:0;display:flex;flex-direction:column;padding:9px 0 14px"><div class="bar" style="padding:0 24px;margin-bottom:5px;align-items:center"><span class="k h">' +
    (linked ? 'ASSIST NETWORK' : s.soon ? 'WHO PLAYS' : 'WHO SCORED') + '</span><span class="nt" style="font-size:11px">' + (linked ? S_KEY : 'dot size: points') + '</span></div>\n' +
    '<div style="padding:0 24px">' + net + '</div>\n' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 16px;font-size:11.5px;padding:6px 24px 8px">' + legend + '</div>' + call + '</div></div>';

  var sec = function (title, body, right) {
    return '<div class="sec"><div class="bar"><span class="k h">' + title + '</span><span class="nt" style="font-size:11px">' + (right || '') + '</span></div>' + body + '</div>';
  };
  var back = '<div class="sc"><div class="head" style="padding:15px 24px 13px"><h2' + season + ' style="font-size:22px;position:relative">' + pyE(s.name) + ', session ' + s.session + '</h2>' + seasonStripes(s) + '</div>\n' +
    '<div style="flex:1;min-height:0;padding:15px 24px 18px;display:flex;flex-direction:column;gap:13px">';
  if (champ) {
    var extra = 'Season champions', f = s.final;
    if (f) {
      var won = f[1] >= f[2] ? f : f.slice().reverse();
      if (won[0] === champ.id) extra = 'Won the final ' + won[1] + '-' + won[2] + ' against ' + pyE(s.teams[won[3]].name);
    }
    back += '<div style="display:flex;align-items:center;gap:12px"><i class="dot" style="width:34px;height:34px;border-width:2px;background:' + champ.color + '"></i><div style="min-width:0"><div class="k" style="color:' + C_ORANGE +
      '">CHAMPIONS</div><div class="num cut" style="font-size:19px;font-weight:700;line-height:1.2">' + pyE(champ.name) + '</div><div class="nt cut">' + extra + '</div></div></div>';
  }
  if (s.badges.length) back += '<div style="display:flex;flex-wrap:wrap;gap:6px">' + s.badges.map(function (b) {
    return '<span class="bdg" title="' + pyE(b.description + formulaTip(CARDS_CFG.season, b.name, 'badges')) + '"' + cGo(C_GLOSSARY + 'badges') + '>' + T_CHECK + pyE(b.name) + '</span>';
  }).join('') + '</div>';
  var cell = function (t) { return '<tr><td><span style="display:flex;align-items:center;gap:7px">' + dot(t) + '<span class="cut"' + teamGo(t) + (t.champ ? ' style="font-weight:700"' : '') + '>' + pyE(t.name) + '</span></span></td>'; };
  if (s.GP) {
    var step = Math.min(15, 128 / Math.max.apply(null, ts.map(function (t) { return t.form.length; })));
    var u = 9 / (Math.max.apply(null, [4].concat.apply([4], ts.map(function (t) { return t.form.map(function (g) { return Math.abs(g[0] - g[1]); }); }))) - 1);   // one goal is 3 high, clear of the thin line; the season's widest margin fills the row
    // goal differential, game by game, coloured as on the team cards: a win goes up in the team's colour, a loss down in the opponent's;
    // the other side, and both sides of a tie, is a thin line in that team's colour. Each game links to its match card; the clear box makes its whole column the link
    var form = function (t) {
      return '<svg width="128" height="26" viewBox="0 0 128 26" role="group" aria-label="Goal differential by game: ' + t.form.map(function (g) { return g[0] - g[1]; }).join(', ') +
        '" style="display:block"><path d="M0 13H' + pyF(t.form.length * step, 1) + '" stroke="rgba(255,255,255,.3)"></path>' + t.form.map(function (g, i) {
          var a = g[0], b = g[1], opp = s.teams[g[2]], at = '<rect x="' + pyF(i * step + 0.5, 1) + '" y="', w = '" width="' + pyF(step - 4, 1) + '" height="';
          return '<g' + cGo('#season/' + id + '/matches/week-' + g[3] + '/game-' + g[4]) + '><title>' + (a > b ? 'Won' : a < b ? 'Lost' : 'Tied') + ' ' + a + '-' + b + ' against ' + pyE(opp.name) + '</title>' +
            '<rect x="' + pyF(i * step, 1) + '" y="0" width="' + pyF(step, 1) + '" height="26" fill="transparent"></rect>' + [[a - b, 1, t.color], [b - a, 0, opp.color]].map(function (x) {
            var h = 3 + (x[0] - 1) * u;
            return x[0] > 0 ? at + pyF(x[1] ? 13 - h : 13, 1) + w + pyF(h, 1) + '" rx="1" fill="' + x[2] + '" stroke="rgba(255,255,255,.65)" stroke-width=".8"></rect>' :
              at + (x[1] ? '11.3' : '13.5') + w + '1.2" fill="' + sOnNavy(x[2]) + '"></rect>';
          }).join('') + '</g>';
        }).join('') + '</svg>';
    };
    back += sec('STANDINGS', '<table><colgroup><col><col style="width:134px"><col style="width:48px"><col style="width:30px"><col style="width:30px"></colgroup><thead><tr><th>TEAM</th><th>GOAL DIFF.</th><th class="n">W-L-T</th><th class="n">GF</th><th class="n">GA</th></tr></thead><tbody>' +
      ts.map(function (t) { return cell(t) + '<td>' + form(t) + '</td><td class="n">' + t.W + '-' + t.L + '-' + t.T + '</td><td class="n">' + t.GF + '</td><td class="n">' + t.GA + '</td></tr>'; }).join('') +
      '</tbody></table>', 'up is the winning margin, down the losing one');
  } else {
    back += sec('TEAMS', '<table><colgroup><col><col style="width:60px"><col style="width:50px"><col style="width:60px"></colgroup><thead><tr><th>TEAM</th><th class="n">W-L-T</th><th class="n">G</th><th class="n">A</th></tr></thead><tbody>' +
      ts.map(function (t) { return cell(t) + '<td class="n">' + (t.rec ? t.W + '-' + t.L + '-' + t.T : '&ndash;') + '</td><td class="n">' + t.GF + '</td><td class="n">' + t.A + '</td></tr>'; }).join('') + '</tbody></table>');
  }
  var lead = seasonLeaders(s);
  if (lead.length) back += sec('SEASON LEADERS', '<div style="display:grid;grid-template-columns:repeat(' + lead.length + ',minmax(0,1fr));gap:12px">' + lead.map(function (w) {
    return '<div' + (w[3].length === 1 ? cGo(cProfile(w[3][0])) : '') + ' title="' + pyE(w[3].join(', ') + (w[0] === 'CONNECTOR' ? S_CONNECTS : '')) + '"><div class="num" style="font-size:22px;font-weight:700;line-height:1.1">' + w[1] +
      '</div><div class="k" style="font-size:10px">' + w[0] + '</div><div style="font-size:12px;line-height:1.25;margin-top:2px;text-wrap:balance">' + pyE(w[2]) + '</div></div>';
  }).join('') + '</div>');
  var pts = function (p) { var x = s.P.get(p); return x[0] + x[1]; };
  if (linked) {
    var show = 8 - (n > 4 ? 1 : 0) - (n > 5 ? 1 : 0) - (s.styles.length > 1 ? 1 : 0) - (s.badges.length ? 2 : 0) - (s.badges.length > 2 ? 1 : 0);
    var pairs = Array.from(s.link).map(function (x) { var k = x[0].split(',').map(Number); return [k[0], k[1], x[1]]; }).sort(function (x, y) {
      return y[2].n - x[2].n || (pts(y[0]) + pts(y[1])) - (pts(x[0]) + pts(x[1])) || (player[x[0]] < player[y[0]] ? -1 : player[x[0]] > player[y[0]] ? 1 : 0);
    }).slice(0, show);
    back += sec('DYNAMIC DUOS', '<div>' + pairs.map(function (x) {
      var a = x[0], b = x[1], l = x[2], c;
      if (pts(b) > pts(a)) { c = a; a = b; b = c; }
      var ball = function (p, cx) { return '<circle cx="' + cx + '" cy="7" r="5" fill="' + (s.roster.has(p) ? s.teams[s.roster.get(p)].color : S_NAVY) + '" stroke="#fff" stroke-width="1.2"></circle>'; };
      return '<div style="display:grid;grid-template-columns:minmax(0,1fr) 96px minmax(0,1fr) 14px;gap:10px;align-items:center;height:22px;font-size:12.5px" title="' +
        pyE(player[a] + ' set up ' + (l.by[a] || 0) + ', ' + player[b] + ' set up ' + (l.by[b] || 0)) + '"><span class="cut"' + cGo(cProfile(player[a])) + ' style="justify-self:end;max-width:100%">' + pyE(player[a]) + '</span>' +
        '<svg width="96" height="14" viewBox="0 0 96 14" aria-hidden="true"><path d="M5 7H91" stroke="' + sOnNavy(s.teams[sTeamOf(l)].color) + '" stroke-width="' + pyF(1.1 + 1.25 * (l.n - 1), 1) + '"></path>' + ball(a, 6) + ball(b, 90) + '</svg>' +
        '<span class="cut"' + cGo(cProfile(player[b])) + ' style="justify-self:start;max-width:100%">' + pyE(player[b]) + '</span><b class="n">' + l.n + '</b></div>';
    }).join('') + '</div>', 'goals made together');
  } else {
    var top = Array.from(s.P.keys()).sort(function (a, b) { var x = player[a].toLowerCase(), y = player[b].toLowerCase(); return pts(b) - pts(a) || (x < y ? -1 : x > y ? 1 : 0); }).slice(0, (n < 6 ? 10 : 8) - (s.badges.length ? 2 : 0)), mx = top.length ? pts(top[0]) : 1;
    if (top.length) back += sec('MOST POINTS', '<div>' + top.map(function (p) {
      var v = s.P.get(p);
      return '<div style="display:grid;grid-template-columns:11px 140px 1fr 68px;gap:8px;align-items:center;height:24px;font-size:12.5px">' + (s.roster.has(p) ? dot(s.teams[s.roster.get(p)]) : '<i></i>') + '<span class="cut"' + cGo(cProfile(player[p])) + ' style="justify-self:start;max-width:100%">' + pyE(player[p]) +
        '</span><span style="display:flex;gap:2px;height:10px"><i style="width:' + pyF(v[0] / mx * 100, 1) + '%;background:' + T_CHALK + ';border-radius:3px"></i><i style="width:' + pyF(v[1] / mx * 100, 1) +
        '%;background:' + T_SLATE + ';border-radius:3px"></i></span><span class="n" style="color:#C3CDE4">' + v[0] + ' G, ' + v[1] + ' A</span></div>';
    }).join('') + '</div>', 'goals, then assists');
  }
  var foot = [s.GP ? [[s.hat, 'hat trick'], [s.sho, 'shutout'], [s.ppg, 'power-play goal'], [s.shg, 'short-handed goal'], [s.cb, 'comeback win']].filter(function (x) { return x[0]; }).map(function (x) {
    return '<span style="white-space:nowrap"><b style="color:#fff">' + x[0] + '</b> ' + x[1] + sPlural(x[0]) + '</span>';
  }).join(' &middot; ') : s.soon ? 'No game of this season has been played yet.' : 'Games and assist pairs were not recorded one by one this season.'];
  if (s.styles.length) foot.push(s.styles.map(function (x, i) { return '<b style="color:' + (i === 0 ? C_ORANGE : '#DCE3F2') + '">' + pyE(x[0]) + '</b> ' + pyE(x[1]); }).join(' &middot; '));
  back += '<div class="nt" style="margin-top:auto;display:flex;flex-direction:column;gap:4px;text-wrap:pretty">' + foot.filter(Boolean).map(function (f) { return '<div>' + f + '</div>'; }).join('') + '</div></div></div>';
  return { front: front, back: back };
}

// ---------------------------------------------------------------- the Cards page's Seasons side (#cards/seasons, #cards/seasons/52,48)
function seasonNote(s) { return s.champ ? 'Champions ' + s.champ.name : s.live ? 'In progress' : s.soon ? 'Upcoming' : ''; }
function seasonWall(attrs) {   // a tile for every season, a row per year, newest year first, each row in the order played; attrs(s) gives a tile's link
  var years = [];
  seasonData().list.forEach(function (s) { var g = years[years.length - 1]; if (g && g[0].year === s.year) g.unshift(s); else years.push([s]); });
  return "<div class='team-wall'><h2>Every season</h2>" + years.map(function (g) {
    return '<h3>' + g[0].year + "</h3><div class='team-wall-row'>" + g.map(function (s) {
      return "<a class='team-tile season-tile' " + attrs(s) + '><b>' + esc(s.name) + '</b><small>Session ' + s.session + (seasonNote(s) ? '<br>' + esc(seasonNote(s)) : '') + "</small><span class='season-bands' aria-hidden='true'>" +
        s.table.map(function (t) { return "<i style='background:" + t.color + "'></i>"; }).join('') + '</span></a>';
    }).join('') + '</div>';
  }).join('') + '</div>';
}
function renderSeasonCards(arg) {
  var D = seasonData(), seasons = D.list, byLabel = keyBy(seasons, 'label'), note = seasonNote;
  var picked = (arg || '').split(',').map(Number).filter(function (n, i, a) { return D.by[n] && a.indexOf(n) === i; });
  document.getElementById('app').innerHTML = "<div class='page-head'><h1>Cards</h1><p class='lede'>A card for every season: the whole league as one assist network, with the standings, the season's leaders, and its " +
    "dynamic duos on the back. The glossary explains the <a href='#reference/glossary/season-network'>network</a> and the <a href='#reference/glossary/styles'>styles</a>.</p></div>" +
    '<div>' + cardTabs('Seasons') + "<div class='card-picker'><label for='card-pick'>Add a season</label><div class='card-pick-row'>" +
    "<input id='card-pick' type='text' placeholder='Type a season, year, or champion' autocomplete='off' spellcheck='false'>" +
    "<button type='button' class='card-btn' id='card-add'>Add</button><button type='button' class='card-btn ghost' id='card-random'>Random season</button></div>" +
    "<p class='card-msg' id='card-msg' aria-live='polite'></p><div class='card-picked' id='card-picked'></div></div></div><div id='card-list'></div>" +
    seasonWall(function (s) { return "href='#cards/seasons/" + s.id + "' data-season='" + s.id + "'"; }) + updatedHtml();
  var input = document.getElementById('card-pick'), msg = document.getElementById('card-msg'), list = document.getElementById('card-list');
  function save() {
    var h = '#cards/seasons' + (picked.length ? '/' + picked.join(',') : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }
  function draw() {
    document.getElementById('card-picked').innerHTML = picked.map(function (n) {
      var l = esc(D.by[n].label);
      return "<button type='button' class='card-chip' data-remove='" + n + "' aria-label='Remove " + l + "'>" + l + " <span aria-hidden='true'>&times;</span></button>";
    }).join('') + (picked.length > 1 ? "<button type='button' class='card-clear' id='card-clear'>Clear all</button>" : '');
    list.innerHTML = picked.length ? picked.slice().reverse().map(function (n) {
      var s = D.by[n], c = seasonCard(n);
      return "<section class='card-player'><h2>" + esc(s.label) + " <a class='card-profile' href='#profile/seasons/" + n + "'>Profile</a>" + (s.GP ? "<a class='card-profile' href='#season/" + n + "'>Full stats</a>" : '') + "</h2><div class='card-pair'>" + ['front', 'back'].map(function (side) {
        return cardSide(s.label + ' season card', side, 'seasoncard', c[side]);
      }).join('') + '</div></section>';
    }).join('') : "<p class='card-empty'>No seasons picked yet. Type one above, or pick one from the list below.</p>";
    list.querySelectorAll('[data-go]').forEach(function (el) { el.setAttribute('tabindex', '0'); el.setAttribute('role', 'link'); });
    fitCards();
  }
  function pick(n) {
    if (picked.indexOf(n) >= 0) picked.splice(picked.indexOf(n), 1);   // picked again: back to the top
    picked.push(n); input.value = ''; msg.textContent = ''; save(); draw();
  }
  function pickTyped() {
    var v = fold(input.value).trim(); if (!v) return;
    var exact = seasons.filter(function (s) { return fold(s.label) === v || fold(s.name) === v; }), part = seasons.filter(function (s) { return fold(s.label + ' ' + note(s)).indexOf(v) >= 0; });
    if (exact.length === 1) pick(exact[0].id);
    else if (part.length === 1) pick(part[0].id);
    else msg.textContent = part.length ? part.length + ' seasons match "' + input.value.trim() + '". Pick one from the list.' : 'No season matches "' + input.value.trim() + '".';
  }
  attachSuggest(input, seasons.map(function (s) { return { value: s.label, note: note(s) }; }), function (l) { pick(byLabel[l].id); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pickTyped(); } });
  document.getElementById('card-add').addEventListener('click', pickTyped);
  document.getElementById('card-random').addEventListener('click', function () {
    var left = seasons.filter(function (s) { return picked.indexOf(s.id) < 0; });
    if (left.length) pick(left[Math.floor(Math.random() * left.length)].id);
  });
  followLinks(list);
  CARD_CLICK = function (e) {
    var r = e.target.closest('[data-remove]'), c = e.target.closest('#card-clear'), t = e.target.closest('[data-season]');
    if (r) { picked.splice(picked.indexOf(+r.getAttribute('data-remove')), 1); save(); draw(); }
    else if (c) { picked = []; save(); draw(); }
    else if (t && !(e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); pick(+t.getAttribute('data-season')); window.scrollTo(0, 0); }
  };
  draw();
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
  var tm = /^teams(?:\/(.*))?$/.exec(arg || '');
  if (tm) { renderTeamCards(tm[1]); return; }
  var sn = /^seasons(?:\/(.*))?$/.exec(arg || '');
  if (sn) { renderSeasonCards(sn[1]); return; }
  var D = cardData(), players = cardPlayers(), byName = {};
  players.forEach(function (p) { byName[p.name] = p; });
  var picked = (arg || '').split(',').map(function (s) { try { return decodeURIComponent(s); } catch (e) { return ''; } })
    .filter(function (n, i, a) { return byName[n] && a.indexOf(n) === i; });
  // suggestions: three players picked at random, new ones each time the empty list is shown
  function randomTries() {
    var pool = players.map(function (p) { return p.name; }), out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return out;
  }
  var app = document.getElementById('app');
  app.innerHTML = "<div class='page-head'><h1>Cards</h1><p class='lede'>Trading cards made from each player's own numbers: a style chart, " +
    'their playing styles, personal bests, badges, and the next milestones. They show no ranks: the chart measures a player against players ' +
    "at the same stage of their career, and marks their own best seasons. Pick players to make their cards; the glossary explains the " +
    "<a href='#reference/glossary/card-chart'>chart</a>, the <a href='#reference/glossary/styles'>styles</a>, and the <a href='#reference/glossary/badges'>badges</a>.</p></div>" +
    "<div>" + cardTabs('Players') + "<div class='card-picker'><label for='card-pick'>Add a player</label><div class='card-pick-row'>" +
    "<input id='card-pick' type='text' placeholder='Type a name' autocomplete='off' spellcheck='false'>" +
    "<button type='button' class='card-btn' id='card-add'>Add</button><button type='button' class='card-btn ghost' id='card-random'>Random player</button></div>" +
    "<p class='card-msg' id='card-msg' aria-live='polite'></p><div class='card-picked' id='card-picked'></div></div></div>" +
    "<div class='card-view' id='card-view'>" + chartSwitch() +
    "<label class='pf-pick" + (CARD_VIEW.highs ? ' on' : '') + "'><input type='checkbox' id='card-highs'" + (CARD_VIEW.highs ? ' checked' : '') + '>' +
    "<i class='cv-key high'></i>Best seasons</label>" +
    "<label class='pf-pick" + (CARD_VIEW.typical ? ' on' : '') + "'><input type='checkbox' id='card-typical'" + (CARD_VIEW.typical ? ' checked' : '') + '>' +
    "<i class='cv-key typical'></i>Typical player of their style</label></div>" +
    "<div id='card-list'></div>" + updatedHtml();

  var input = document.getElementById('card-pick'), msg = document.getElementById('card-msg');
  function save() {
    var h = '#cards' + (picked.length ? '/' + picked.map(encodeURIComponent).join(',') : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }
  function view() {   // which chart and series the cards show (classes on the card list, see app.css)
    var list = document.getElementById('card-list');
    list.classList.toggle('cv-flower', CARD_VIEW.chart === 'flower');
    list.classList.toggle('cv-nohighs', !CARD_VIEW.highs);
    list.classList.toggle('cv-typical', CARD_VIEW.typical);
    document.querySelectorAll('#card-view [data-chart]').forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-chart') === CARD_VIEW.chart)); });
    document.getElementById('card-highs').parentNode.classList.toggle('on', CARD_VIEW.highs);
    document.getElementById('card-typical').parentNode.classList.toggle('on', CARD_VIEW.typical);
    document.getElementById('card-view').hidden = !picked.length;
    try { localStorage.setItem('bbdash-card-view', JSON.stringify(CARD_VIEW)); } catch (e) { /* storage off: the choice lasts for this visit */ }
  }
  function draw() {
    document.getElementById('card-picked').innerHTML = picked.length ? picked.map(function (n) {
      return "<button type='button' class='card-chip' data-remove='" + esc(n) + "' aria-label='Remove " + esc(n) + "'>" + esc(n) + " <span aria-hidden='true'>&times;</span></button>";
    }).join('') + (picked.length > 1 ? "<button type='button' class='card-clear' id='card-clear'>Clear all</button>" : '') : '';
    var list = document.getElementById('card-list');
    view();
    if (!picked.length) {
      var tries = randomTries();
      list.innerHTML = "<p class='card-empty'>No players picked yet." + (tries.length ? ' Try ' + tries.map(function (n) {
        return "<a href='#cards/" + encodeURIComponent(n) + "' data-pick='" + esc(n) + "'>" + esc(n) + '</a>';
      }).join(', ').replace(/, ([^,]*)$/, function (m, last, at, all) { return (all.indexOf(',') < at ? ',' : '') + ' or ' + last; }) + '.' : '') + '</p>';
      return;
    }
    list.innerHTML = picked.slice().reverse().map(function (n) {
      var p = byName[n], h = "<section class='card-player'><h2>" + esc(n) + " <a class='card-profile' href='#profile/" + encodeURIComponent(n) + "'>Profile</a></h2>";
      [['runner', runnerCard], ['goalie', goalieCard]].forEach(function (kind) {
        if (!p[kind[0]]) return;
        var c = kind[1](n);
        h += "<h3 class='card-kind'>" + (kind[0] === 'runner' ? 'Runner card' : 'Goalie card') + " <span>&middot; " + esc(c.styles.map(function (x) { return x[0]; }).join(', ')) + '</span></h3>' +
          "<div class='card-pair'>" + ['front', 'back'].map(function (side) {
            return cardSide(n + ' ' + kind[0] + ' card', side, 'bbcard ' + kind[0], c[side]);
          }).join('') + '</div>';
      });
      return h + '</section>';
    }).join('');
    list.querySelectorAll('[data-go]').forEach(function (el) { el.setAttribute('tabindex', '0'); el.setAttribute('role', 'link'); });
    fitCards();
  }
  function pick(n) {
    if (!n) return false;
    if (picked.indexOf(n) < 0) picked.push(n);
    input.value = ''; msg.textContent = ''; save(); draw();
    return true;
  }
  function pickTyped() {
    var v = fold(input.value).trim(); if (!v) return;
    var exact = players.filter(function (p) { return fold(p.name) === v; });
    var part = players.filter(function (p) { return fold(p.name).indexOf(v) >= 0; });
    if (exact.length) pick(exact[0].name);
    else if (part.length === 1) pick(part[0].name);
    else msg.textContent = part.length ? part.length + ' players match "' + input.value.trim() + '". Pick one from the list.' : 'No player with a card matches "' + input.value.trim() + '".';
  }
  attachSuggest(input, players.map(function (p) { return { value: p.name, note: (p.runner && p.goalie ? 'Runner and goalie' : p.runner ? 'Runner' : 'Goalie') }; }), pick);   // a name picked from the list is added at once
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pickTyped(); } });
  document.getElementById('card-add').addEventListener('click', pickTyped);
  followLinks(document.getElementById('card-list'));   // name, team, seasons, styles, badges, chart, partners
  document.getElementById('card-random').addEventListener('click', function () {
    var left = players.filter(function (p) { return picked.indexOf(p.name) < 0; });
    if (left.length) pick(left[Math.floor(Math.random() * left.length)].name);
  });
  document.getElementById('card-highs').addEventListener('change', function (e) { CARD_VIEW.highs = e.target.checked; view(); });
  document.getElementById('card-typical').addEventListener('change', function (e) { CARD_VIEW.typical = e.target.checked; view(); });
  CARD_CLICK = function (e) {
    var r = e.target.closest('[data-remove]'), c = e.target.closest('#card-clear'), t = e.target.closest('[data-pick]'), v = e.target.closest('[data-chart]');
    if (v) { CARD_VIEW.chart = v.getAttribute('data-chart'); view(); }
    else if (r) { picked.splice(picked.indexOf(r.getAttribute('data-remove')), 1); save(); draw(); }
    else if (c) { picked = []; save(); draw(); }
    else if (t) { e.preventDefault(); pick(t.getAttribute('data-pick')); }
  };
  draw();
}
var CARD_CLICK = null;   // the cards page's click handler, replaced at every visit to the page
// The chart the cards show (radar or flower) and its overlays, kept for the next visit when the browser allows it
var CARD_VIEW = (function () {
  var v = { chart: 'radar', highs: true, typical: true, v: 2 };   // v 2: the typical player is on by default, so an older saved "off" doesn't count
  try { var s = JSON.parse(localStorage.getItem('bbdash-card-view') || '{}'); if (s.chart === 'flower') v.chart = 'flower'; if (s.highs === false) v.highs = false; if (s.v === 2 && s.typical === false) v.typical = false; } catch (e) { /* use the defaults */ }
  return v;
})();
document.addEventListener('click', function (e) { if (BB.page === 'cards' && CARD_CLICK) CARD_CLICK(e); });
// Cards are drawn at 500 x 700 and scaled down to fit narrow screens
function fitCards() {
  document.querySelectorAll('.pcard').forEach(function (c) {
    var s = c.clientWidth / 500;
    c.firstChild.style.transform = s < 0.999 ? 'scale(' + s + ')' : '';
  });
}
window.addEventListener('resize', fitCards);
