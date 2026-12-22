// ---------------------------------------------------------------- the cards page (#cards)
// Trading cards for the players picked on the page: a port of prototype-2-runner_gen_cards.py and
// prototype-2-goalie_gen_cards.py (player-cards in the project files). The cards show a player's own style and
// progress, never league ranks or percentiles. The card markup is the scripts' markup, character for character;
// tools/compare_player_cards.py checks that.

// The style chart, styles and badges are defined in cards.json (built into the page as CARDS_CFG); the same file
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
function cBadges(K, earned, check) {   // the earned badges, each with its description as a tooltip and a link to the glossary
  var tips = {};
  K.badges.forEach(function (b) { tips[b.name] = b.description.replace(/<[^>]*>/g, ''); });
  return earned.map(function (b) { return '<span class="badge" title="' + pyE(b in tips ? tips[b] : b) + '"' + cGo(C_GLOSSARY + 'badges') + '>' + check + b + '</span>'; }).join('');
}
function styleChips(res) {   // beside the photo: the first style filled, the others outlined
  return '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">' + res.styles.map(function (s, i) {
    return i === 0
      ? '<span title="' + pyE(s[1]) + '"' + cGo(C_GLOSSARY + 'styles') + ' style="font-size:11px;font-weight:800;letter-spacing:.1em;color:#14213D;background:#FB923C;border-radius:999px;padding:4px 10px">' + pyE(s[0].toUpperCase()) + '</span>'
      : '<span title="' + pyE(s[1]) + '"' + cGo(C_GLOSSARY + 'styles') + ' style="font-size:10px;font-weight:700;letter-spacing:.08em;color:#FB923C;border:1px solid rgba(251,146,60,.6);border-radius:999px;padding:3px 8px">' + pyE(s[0].toUpperCase()) + '</span>';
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

// The runner card: front (style chart) and back (personal bests, badges, next milestones, recent seasons)
function runnerCard(name) {
  var K = CARDS_CFG.runner, res = cardData().runner[name];
  if (!res) return null;
  var t = res.traits, rt = q('SELECT * FROM v_runner_rate WHERE name = ?', [name])[0], k = q('SELECT * FROM v_runner_career WHERE name = ?', [name])[0];
  var seas = q('SELECT * FROM v_runner_season WHERE name = ? ORDER BY season_id DESC', [name]);
  seas.forEach(cardFreeAgent);
  var y0 = Math.min.apply(null, seas.map(function (s) { return s.year; })), cur = seas.filter(function (s) { return s.team; })[0] || seas[0];
  var svg = chartSvg(K, res, '#5EEAD4'), fl = firstLast(name);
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
    styleChips(res) + '\n' +
    '<h1' + cGo(cProfile(name)) + ' style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:36px;line-height:1;font-weight:700;letter-spacing:-.01em">' + pyE(fl[0]) + '<br>' + pyE(fl[1]) + '</h1>\n' +
    '<div' + cGo('#season/' + cur.season_id) + ' style="display:flex;align-items:center;gap:8px;font-size:13px;color:#DCE3F2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><i class="dot" style="background:' + pyE(cur.color || '#666') + ';margin-right:0;flex:none"></i>' + pyE(cur.team || 'Substitute') + ' &middot; ' + CSEAS[cur.season] + ' ' + cur.year + '</div>\n' +
    '<div style="font-size:13px;color:#A9B6D3">Playing since ' + y0 + '</div>\n' +
    '</div>\n' +
    '</div>\n' +
    '<div' + cGo(cProfile(name)) + ' style="display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid rgba(255,255,255,.14);border-bottom:1px solid rgba(255,255,255,.14);padding:10px 0;height:62px;box-sizing:border-box">\n' +
    stat(rt.GP, 'GAMES') + '\n' + stat(k.SZN, 'SEASONS') + '\n' + stat(k.G, 'GOALS') + '\n' + stat(k.A, 'ASSISTS') + '\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:4px">\n' +
    '<div' + cGo(C_GLOSSARY + 'card-chart') + ' style="display:flex;justify-content:space-between;align-items:center;height:16px">\n' +
    '<span class="k" style="color:#DCE3F2">PLAYING STYLE</span>\n' +
    '<span style="font-size:11px;color:#A9B6D3">' + ringNote(K, res) + '</span>\n' +
    '</div>\n' +
    '<svg viewBox="-28 -4 484 320" width="452" height="299" role="img" aria-label="Playing style chart. ' + chartAria(K, res) + '" style="display:block;font-family:Inter,system-ui,sans-serif">\n' +
    svg + '\n' +
    '</svg>\n' +
    chartLegend(K, res, '#5EEAD4', 'rgba(94,234,212,.24)') + '\n' +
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
    return '<tr' + cGo('#season/' + s.season_id) + '><td>' + CSEAS[s.season] + ' ' + s.year + '</td><td>' + team + '</td><td class="n">' + pyS(s.GP) + '</td><td class="n">' + pyS(s.G) + '</td><td class="n">' + pyS(s.A) + '</td><td class="n">' + pyS(s.P) + '</td></tr>';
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
  var back = '<div style="width:500px;height:700px;box-sizing:border-box;border-radius:24px;background:#14213D;color:#fff;border:1px solid rgba(255,255,255,.12);overflow:hidden">\n' +
    '<div style="height:5px;background:#5EEAD4"></div>\n' +
    '<div style="height:695px;box-sizing:border-box;padding:20px 24px 22px;display:flex;flex-direction:column;gap:16px">\n' +
    '<div style="display:flex;justify-content:space-between;align-items:baseline">\n' +
    '<h1' + cGo(cProfile(name)) + ' style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:24px;font-weight:700">' + pyE(name) + '</h1>\n' +
    '<span class="k" style="color:#5EEAD4">RUNNER</span>\n' +
    '</div>\n' +
    '<div style="display:flex;flex-direction:column;gap:8px">\n' +
    '<span class="k" style="color:#DCE3F2">PERSONAL BESTS</span>\n' +
    '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">\n' +
    '<div class="tile"' + (hasBg ? cGo('#season/' + bg.season_id) : '') + '><span class="num" style="font-size:' + (hasBg ? 22 : 15) + 'px;line-height:1.2;font-weight:700;color:#FB923C">' + bgtxt + '</span><span class="k">BEST GAME</span><span style="font-size:11px;color:#A9B6D3">' + bgsub + '</span></div>\n' +
    '<div class="tile"' + cGo('#season/' + bs.season_id) + '><span class="num" style="font-size:22px;font-weight:700">' + bstxt + '</span><span class="k">BEST SEASON</span><span style="font-size:11px;color:#A9B6D3">' + CSEAS[bs.season] + ' ' + bs.year + '</span></div>\n' +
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
    styleChips(res) + '\n' +
    '<h1' + cGo(cProfile(name)) + ' style="margin:0;font-family:\'Space Grotesk\',Inter,sans-serif;font-size:36px;line-height:1;font-weight:700;letter-spacing:-.01em">' + pyE(fl[0]) + '<br>' + pyE(fl[1]) + '</h1>\n' +
    '<div' + cGo('#season/' + cur.season_id) + ' style="display:flex;align-items:center;gap:8px;font-size:13px;color:#DCE3F2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><i class="dot" style="background:' + pyE(cur.color || '#666') + ';margin-right:0;flex:none"></i>' + pyE(team) + ' &middot; ' + CSEAS[cur.season] + ' ' + cur.year + '</div>\n' +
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
    return '<tr' + cGo('#season/' + s.season_id) + '><td>' + CSEAS[s.season] + ' ' + s.year + (s.session && s.session > 1 ? ' &middot; ' + s.session : '') + '</td><td>' + tm + '</td><td class="n">' + s.GP +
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
    '<div class="tile"' + (bg ? cGo('#season/' + bg.season_id) : '') + '><span class="num" style="font-size:22px;font-weight:700">' + (bg ? bg.SV + ' saves' : 'N/A') + '</span><span class="k">MOST SAVES</span><span style="font-size:11px;color:#A9B6D3">' + (bg ? CSEAS[bg.season] + ' ' + bg.year : 'no shots recorded') + '</span></div>\n' +
    '<div class="tile"' + (bs ? cGo('#season/' + bs.season_id) : '') + '><span class="num" style="font-size:22px;font-weight:700">' + (bs ? pct(bs.SV, bs.SH) : 'N/A') + '</span><span class="k">BEST SEASON</span><span style="font-size:11px;color:#A9B6D3">' + (bs ? CSEAS[bs.season] + ' ' + bs.year + ' save %' : '') + '</span></div>\n' +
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
  // suggestions: three players picked at random, new ones each time the empty list is shown
  function randomTries() {
    var pool = players.map(function (p) { return p.name; }), out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return out;
  }
  var app = document.getElementById('app');
  app.innerHTML = "<div class='page-head'><h1>Cards</h1><p class='lede'>Trading cards made from each player's own numbers: a style chart, " +
    'their playing styles, personal bests, badges and the next milestones. They show no ranks: the chart measures a player against players ' +
    "at the same stage of their career, and marks their own best seasons. Pick players to make their cards; the glossary explains the " +
    "<a href='#reference/glossary/card-chart'>chart</a>, the <a href='#reference/glossary/styles'>styles</a> and the <a href='#reference/glossary/badges'>badges</a>.</p></div>" +
    "<div><div class='card-picker'><label for='card-pick'>Add a player</label><div class='card-pick-row'>" +
    "<input id='card-pick' type='text' placeholder='Type a name' autocomplete='off' spellcheck='false'>" +
    "<button type='button' class='card-btn' id='card-add'>Add</button><button type='button' class='card-btn ghost' id='card-random'>Random player</button></div>" +
    "<p class='card-msg' id='card-msg' aria-live='polite'></p><div class='card-picked' id='card-picked'></div></div></div>" +
    "<div class='card-view' id='card-view'>" +
    "<div class='pf-mode' role='radiogroup' aria-label='Chart'>" + [['radar', 'Radar'], ['flower', 'Flower']].map(function (x) {
      return "<button type='button' role='radio' aria-checked='" + ((CARD_VIEW.chart === x[0]) + '') + "' data-chart='" + x[0] + "'>" + x[1] + '</button>';
    }).join('') + '</div>' +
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
      }).join(', ').replace(/, ([^,]*)$/, ' or $1') + '.' : '') + '</p>';
      return;
    }
    list.innerHTML = picked.slice().reverse().map(function (n) {
      var p = byName[n], h = "<section class='card-player'><h2>" + esc(n) + " <a class='card-profile' href='#profile/" + encodeURIComponent(n) + "'>Profile</a></h2>";
      [['runner', runnerCard], ['goalie', goalieCard]].forEach(function (kind) {
        if (!p[kind[0]]) return;
        var c = kind[1](n);
        h += "<h3 class='card-kind'>" + (kind[0] === 'runner' ? 'Runner card' : 'Goalie card') + " <span>&middot; " + esc(c.styles.map(function (x) { return x[0]; }).join(', ')) + '</span></h3>' +
          "<div class='card-pair'>" + ['front', 'back'].map(function (side) {
            return "<div class='pcard' aria-label='" + esc(n) + ' ' + kind[0] + ' card, ' + side + "'><div class='pcard-in bbcard " + kind[0] + "'>" + c[side] + '</div></div>';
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
  // card elements with a data-go address (name, team, seasons, styles, badges, chart, partners) link to that page
  var cardList = document.getElementById('card-list'), follow = function (e) {
    var el = e.target.closest && e.target.closest('[data-go]');
    if (el && cardList.contains(el)) { e.preventDefault(); location.hash = el.getAttribute('data-go'); }
  };
  cardList.addEventListener('click', follow);
  cardList.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') follow(e); });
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
  var v = { chart: 'radar', highs: true, typical: false };
  try { var s = JSON.parse(localStorage.getItem('bbdash-card-view') || '{}'); if (s.chart === 'flower') v.chart = 'flower'; if (s.highs === false) v.highs = false; if (s.typical === true) v.typical = true; } catch (e) { /* use the defaults */ }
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
