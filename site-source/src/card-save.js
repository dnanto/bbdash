// ---------------------------------------------------------------- saving cards as SVG or PNG
// The buttons under each card on the Cards page. A card is HTML with SVG charts inside; cardSvg() redraws it as plain SVG
// (rectangles, text, and the charts), not as HTML wrapped in SVG, so drawing programs can open the file too. It measures the card
// on the page, so it saves what is shown: the chart, series, and fonts of the moment. It knows the CSS the card designs use
// (backgrounds, borders, rounded corners, clipped text with an ellipsis, the ring around a dot). A design that brings in
// something else, such as a gradient or a ::before, needs it added here.
var PNG_SCALE = 3;   // 500 x 700 becomes 1500 x 2100: 5 x 7 inches at 300 dots per inch

// One side of a card with its save buttons. label also makes the file name.
function cardSide(label, side, cls, html) {
  var name = esc(label + ', ' + side);
  return "<div class='pcard-box'><div class='pcard' aria-label='" + name + "'><div class='pcard-in " + cls + "'>" + html + '</div></div>' +
    "<div class='card-save'><span>Save " + side + '</span>' + ['PNG', 'SVG'].map(function (f) {
      return "<button type='button' data-save='" + f.toLowerCase() + "' aria-label='Save " + name + ', as ' + f + "'>" + f + '</button>';
    }).join('') + "<span class='card-save-msg' role='status'></span></div></div>";
}

var cardSvg = (function () {
  var IDS = 0, CTX = null;
  var num = function (v) { return String(+(+v).toFixed(2)); };
  var xml = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var px = function (v) { return parseFloat(v) || 0; };
  // a computed color as [#hex, alpha]: not every program reads rgba() in an attribute
  function color(c) {
    var m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(c);
    if (!m) return [c, 1];
    return ['#' + [1, 2, 3].map(function (i) { return ('0' + Math.round(+m[i]).toString(16)).slice(-2); }).join(''), m[4] === undefined ? 1 : +m[4]];
  }
  function paint(kind, c, alpha) {
    var k = color(c), a = k[1] * (alpha === undefined ? 1 : alpha);
    return ' ' + kind + '="' + xml(k[0]) + '"' + (a < 1 ? ' ' + kind + '-opacity="' + num(a) + '"' : '');
  }
  function font(s) {
    return ' font-family="' + xml(s.fontFamily.replace(/"/g, "'")) + '" font-size="' + num(px(s.fontSize)) + '" font-weight="' + s.fontWeight + '"' +
      (s.fontStyle !== 'normal' ? ' font-style="' + s.fontStyle + '"' : '') + (px(s.letterSpacing) ? ' letter-spacing="' + num(px(s.letterSpacing)) + '"' : '') +
      (s.fontVariantNumeric !== 'normal' ? ' style="font-variant-numeric:' + s.fontVariantNumeric + '"' : '');
  }
  function rect(x, y, w, h, r, rest) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    return '<rect x="' + num(x) + '" y="' + num(y) + '" width="' + num(w) + '" height="' + num(h) + '"' + (r ? ' rx="' + num(r) + '"' : '') + rest + '/>';
  }
  function dashes(style, w) { return style === 'dotted' ? ' stroke-dasharray="' + num(w) + ' ' + num(w) + '"' : style === 'dashed' ? ' stroke-dasharray="' + num(2 * w) + ' ' + num(w) + '"' : ''; }
  function radius(s, b) { return /%$/.test(s.borderTopLeftRadius) ? px(s.borderTopLeftRadius) / 100 * b.w : px(s.borderTopLeftRadius); }
  function segments(text) {
    if (window.Intl && Intl.Segmenter) return Array.from(new Intl.Segmenter('en').segment(text), function (x) { return x.segment; });
    return Array.from(text);
  }

  // a chart: a copy whose styles are written out as attributes, because the page's style sheet stays behind
  var INHERITED = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'fill-opacity', 'stroke-opacity', 'paint-order', 'text-anchor',
    'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'font-variant-numeric'];
  var START = { fill: 'rgb(0, 0, 0)', stroke: 'none', 'stroke-width': '1px', 'stroke-dasharray': 'none', 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter', 'fill-opacity': '1', 'stroke-opacity': '1',
    'paint-order': 'normal', 'text-anchor': 'start', 'font-style': 'normal', 'letter-spacing': 'normal', 'font-variant-numeric': 'normal' };
  function chart(el, box) {
    function walk(e, above) {
      if (e.nodeType === 3) return xml(e.data);
      if (e.nodeType !== 1 || e.tagName === 'title') return '';
      var s = getComputedStyle(e), now = {}, at = '', css = '';
      if (s.display === 'none') return '';
      INHERITED.forEach(function (k) { now[k] = s.getPropertyValue(k); });
      ['fill', 'stroke'].forEach(function (k) {   // the alpha of a color joins its opacity
        var c = color(now[k]); now[k] = c[0]; now[k + '-opacity'] = String(c[1] * (now[k + '-opacity'] === '' ? 1 : +now[k + '-opacity']));
      });
      INHERITED.forEach(function (k) {
        var v = now[k], from = above ? above[k] : (START[k] === undefined ? null : color(START[k])[0]);
        if (v === '' || v === from) return;
        if (k === 'font-variant-numeric' || k === 'paint-order') css += k + ':' + v + ';';
        else at += ' ' + k + '="' + xml(v.replace(/"/g, "'").replace(/px/g, '')) + '"';
      });
      if (s.opacity !== '1') at += ' opacity="' + s.opacity + '"';
      if (s.dominantBaseline && s.dominantBaseline !== 'auto') at += ' dominant-baseline="' + s.dominantBaseline + '"';
      Array.prototype.forEach.call(e.attributes, function (a) {
        if (INHERITED.indexOf(a.name) >= 0 || /^(class|style|role|tabindex|opacity|dominant-baseline|xmlns|data-.*|aria-.*)$/.test(a.name)) return;
        if (e === el && /^(x|y|width|height)$/.test(a.name)) return;
        at += ' ' + a.name + '="' + xml(a.value) + '"';
      });
      if (css) at += ' style="' + css + '"';
      if (e === el) at += ' x="' + num(box.x) + '" y="' + num(box.y) + '" width="' + num(box.w) + '" height="' + num(box.h) + '"';
      return '<' + e.tagName + at + '>' + Array.prototype.map.call(e.childNodes, function (c) { return walk(c, now); }).join('') + '</' + e.tagName + '>';
    }
    return walk(el, null);
  }

  // label: the file's title. card: a .pcard-in element
  return function (card, label) {
    var root = card.firstElementChild, scaled = card.style.transform;
    card.style.transform = 'none';   // measured at full size; put back below, before the page is painted again
    CTX = CTX || document.createElement('canvas').getContext('2d');
    var origin = root.getBoundingClientRect(), defs = '', cut = new Map();
    var boxOf = function (r) { return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }; };
    function measure(s) { CTX.font = s.fontStyle + ' ' + s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily; return CTX; }

    function text(node, s) {
      if (!/\S/.test(node.data)) return '';
      var out = '', runs = [], run = null, range = document.createRange(), i = 0, limit = null, block = node.parentElement;
      while (block !== card && getComputedStyle(block).textOverflow !== 'ellipsis') block = block.parentElement;
      if (block !== card && block.scrollWidth > block.clientWidth) {
        var bs = getComputedStyle(block), bb = boxOf(block.getBoundingClientRect());
        limit = bb.x + bb.w - px(bs.borderRightWidth) - px(bs.paddingRight);
        if (cut.get(block)) return '';   // the ellipsis is already drawn: this comes after it
      }
      segments(node.data).forEach(function (ch) {
        range.setStart(node, i); i += ch.length; range.setEnd(node, i);
        var rs = range.getClientRects(), r = rs[rs.length - 1]; if (!r || !r.width) return;
        var b = boxOf(r);
        if (!run || Math.abs(b.y - run.y) > 2) { run = { y: b.y, chars: [] }; runs.push(run); }
        run.chars.push({ t: /^[ \t\r\n]+$/.test(ch) ? ' ' : ch, x: b.x, end: b.x + b.w });
      });
      var m = measure(s), ascent = Math.round(m.measureText('x').fontBoundingBoxAscent), dots = m.measureText('\u2026').width;
      runs.forEach(function (r) {
        var c = r.chars, over = limit !== null && c[c.length - 1].end > limit + 0.5;
        if (over) {
          cut.set(block, true);
          c = c.filter(function (k) { return k.end <= limit - dots + 0.01; });
          var x = c.length ? c[c.length - 1].end : r.chars[0].x;
          c.push({ t: '\u2026', x: x, end: x + dots });
        }
        while (c.length && c[0].t === ' ') c.shift();
        while (c.length && c[c.length - 1].t === ' ') c.pop();
        if (!c.length) return;
        var t = c.map(function (k) { return k.t; }).join('');
        if (s.textTransform === 'uppercase') t = t.toUpperCase();
        // textLength keeps the line as wide as it is here when the file is opened where the font is missing; not with
        // letter-spacing, which some programs then count twice
        out += '<text x="' + num(c[0].x) + '" y="' + num(r.y + ascent) + '"' + (c.length > 1 && !px(s.letterSpacing) ? ' textLength="' + num(c[c.length - 1].end - c[0].x) + '" lengthAdjust="spacingAndGlyphs"' : '') +
          font(s) + paint('fill', s.color) + '>' + xml(t) + '</text>';
      });
      return out;
    }

    function box(s, b, el) {
      var out = '', r = radius(s, b), sides = ['Top', 'Right', 'Bottom', 'Left'].map(function (k) {
        var st = s['border' + k + 'Style'], w = st === 'none' || st === 'hidden' ? 0 : px(s['border' + k + 'Width']);
        return { w: w, c: s['border' + k + 'Color'], st: st };
      });
      var ring = /^(rgba?\([^)]*\)) 0px 0px 0px ([\d.]+)px$/.exec(s.boxShadow);
      if (ring) out += rect(b.x - ring[2] / 2, b.y - ring[2] / 2, b.w + +ring[2], b.h + +ring[2], r + ring[2] / 2, ' fill="none"' + paint('stroke', ring[1]) + ' stroke-width="' + ring[2] + '"');
      if (color(s.backgroundColor)[1] > 0) out += rect(b.x, b.y, b.w, b.h, r, paint('fill', s.backgroundColor));
      var same = sides[0].w > 0 && sides.every(function (k) { return k.w === sides[0].w && k.c === sides[0].c && k.st === sides[0].st; });
      if (same) {
        var w = sides[0].w;
        return out + rect(b.x + w / 2, b.y + w / 2, b.w - w, b.h - w, r - w / 2, ' fill="none"' + paint('stroke', sides[0].c) + ' stroke-width="' + num(w) + '"' + dashes(sides[0].st, w));
      }
      var half = s.borderCollapse === 'collapse' && /^T[DH]$/.test(el.tagName);   // cells share their borders: drawn on the edge
      sides.forEach(function (k, i) {
        if (!k.w || color(k.c)[1] === 0) return;
        var h = half ? 0 : k.w / 2, line = [[b.x, b.y + h, b.x + b.w, b.y + h], [b.x + b.w - h, b.y, b.x + b.w - h, b.y + b.h], [b.x, b.y + b.h - h, b.x + b.w, b.y + b.h - h], [b.x + h, b.y, b.x + h, b.y + b.h]][i];
        if (half) { line[1] = Math.floor(line[1]) + k.w / 2; line[3] = line[1]; }
        out += '<line x1="' + num(line[0]) + '" y1="' + num(line[1]) + '" x2="' + num(line[2]) + '" y2="' + num(line[3]) + '"' + paint('stroke', k.c) + ' stroke-width="' + num(k.w) + '"' + dashes(k.st, k.w) + '/>';
      });
      return out;
    }

    function draw(el) {
      var s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return '';
      var b = boxOf(el.getBoundingClientRect());
      if (el.tagName.toLowerCase() === 'svg') return chart(el, b);
      var own = box(s, b, el), kids = Array.prototype.filter.call(el.childNodes, function (n) { return n.nodeType === 1 || n.nodeType === 3; });
      var layer = function (n) { if (n.nodeType !== 1) return 0; var k = getComputedStyle(n); return k.position === 'static' ? 0 : k.zIndex === 'auto' || k.zIndex === '0' ? 0.5 : +k.zIndex; };
      var inner = kids.map(function (n, i) { return [layer(n), i, n]; }).sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; })
        .map(function (k) { return k[2].nodeType === 3 ? text(k[2], s) : draw(k[2]); }).join('');
      if (inner && s.overflowX !== 'visible') {
        var bw = px(s.borderTopWidth), r = radius(s, b), out = r > 0 || Array.prototype.some.call(el.children, function (c) {
          var k = boxOf(c.getBoundingClientRect()); return k.w > 0 && (k.x < b.x - 0.5 || k.y < b.y - 0.5 || k.x + k.w > b.x + b.w + 0.5 || k.y + k.h > b.y + b.h + 0.5);
        });
        if (out) {
          var id = 'clip' + (++IDS), side = px(s.borderLeftWidth);
          defs += '<clipPath id="' + id + '">' + rect(b.x + side, b.y + bw, b.w - side - px(s.borderRightWidth), b.h - bw - px(s.borderBottomWidth), r - bw, '') + '</clipPath>';
          inner = '<g clip-path="url(#' + id + ')">' + inner + '</g>';
        }
      }
      return own + inner;
    }

    try {
      IDS = 0;
      var body = draw(root), face = '';
      Array.prototype.forEach.call(document.styleSheets, function (sheet) {
        var rules; try { rules = sheet.cssRules; } catch (e) { return; }
        Array.prototype.forEach.call(rules, function (r) { if (r.type === 5 && /Space Grotesk/.test(r.style.getPropertyValue('font-family'))) face = r.cssText; });
      });
      return '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="700" viewBox="0 0 500 700"><title>' + xml(label) + '</title><defs><style>' + xml(face) + '</style>' + defs + '</defs>' + body + '</svg>';
    } finally { card.style.transform = scaled; }
  };
})();

function cardPng(svg) {
  return new Promise(function (done, fail) {
    var img = new Image();
    img.onerror = function () { fail(new Error('The card could not be drawn')); };
    img.onload = function () {
      setTimeout(function () {   // Safari can report the picture as loaded before the font inside it is ready
        var c = document.createElement('canvas'); c.width = 500 * PNG_SCALE; c.height = 700 * PNG_SCALE;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        try { c.toBlob(function (b) { if (b) done(b); else fail(new Error('No picture')); }, 'image/png'); } catch (e) { fail(e); }
      }, 100);
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-save]'); if (!b) return;
  var box = b.closest('.pcard-box'), label = box.querySelector('.pcard').getAttribute('aria-label'), type = b.getAttribute('data-save'), msg = box.querySelector('.card-save-msg');
  b.disabled = true; msg.textContent = '';
  document.fonts.ready.then(function () {
    var svg = cardSvg(box.querySelector('.pcard-in'), label);
    return type === 'svg' ? new Blob([svg], { type: 'image/svg+xml' }) : cardPng(svg);
  }).then(function (blob) {
    var a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = slug(fold(label)) + '.' + type;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }).catch(function (err) {
    if (window.console) console.error(err);
    msg.textContent = 'Could not save this card.';
  }).then(function () { b.disabled = false; });
});
