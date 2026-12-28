#!/usr/bin/env python3
"""Builds BB Dash as one HTML file: every page, the styles, the libraries, the SQLite engine and stats.sdb inside.
Usage: python3 build.py [--cards CARDS_JSON] STATS_SDB OUTPUT_HTML
Run it again after every database update; that is the whole publishing step. The version shown on the site is
read from the VERSION file beside this script (see "Versioning" in docs/CHANGES.md). The style chart, styles and badges of the
player, team and season cards come from src/cards.json unless --cards names another file (such as the one beside the card scripts);
the build checks every expression in it against the database first."""
import base64, datetime, html, json, os, re, sqlite3, sys

here = os.path.dirname(os.path.abspath(__file__))
read = lambda *p: open(os.path.join(here, *p), encoding='utf-8').read()
b64 = lambda path: base64.b64encode(open(path, 'rb').read()).decode('ascii')

args = sys.argv[1:]
cards_path = os.path.join(here, 'src', 'cards.json')
if len(args) == 4 and args[0] == '--cards':
    cards_path = args[1]; args = args[2:]
if len(args) != 2:
    sys.exit(__doc__)
db_path, out_path = args


def check_cards(path, db):
    """Load cards.json and test every part of it against the database; stop with a clear message on a problem."""
    try:
        cfg = json.load(open(path, encoding='utf-8'))
    except (OSError, ValueError) as e:
        sys.exit('cards.json: cannot read %s: %s' % (path, e))
    c = sqlite3.connect('file:%s?mode=ro' % db, uri=True)
    text = lambda x: '\n'.join(x) if isinstance(x, list) else x
    for kind in ('runner', 'goalie'):
        k = cfg.get(kind) or sys.exit('cards.json: no "%s" section' % kind)
        where = 'cards.json, %s' % kind
        for key in ('stats', 'eligible', 'pool', 'axes', 'chart', 'styles', 'badges', 'label', 'pool_description'):
            if key not in k: sys.exit('%s: "%s" is missing' % (where, key))
        stats = text(k['stats'])
        def test(expr, what, source=stats):
            try:
                c.execute('SELECT (%s) FROM (\n%s\n) AS s LIMIT 0' % (expr, source))
            except sqlite3.Error as e:
                sys.exit('%s, %s: %s\n  expression: %s' % (where, what, e, expr))
        try:
            c.execute('SELECT * FROM (\n%s\n) AS s LIMIT 0' % stats)
        except sqlite3.Error as e:
            sys.exit('%s, stats query: %s' % (where, e))
        test(k['eligible'], 'eligible'); test(k['pool'], 'pool')
        if len(k['axes']) < 3: sys.exit('%s: the style chart needs at least 3 axes, not %d' % (where, len(k['axes'])))
        keys = [a.get('key') for a in k['axes']]
        for a in k['axes']:
            for f in ('key', 'label', 'value', 'format', 'description'):
                if f not in a: sys.exit('%s, axis %s: "%s" is missing' % (where, a.get('key', '?'), f))
            if not isinstance(a.get('formula', ''), str): sys.exit('%s, axis %s: "formula" must be text' % (where, a['key']))
            test(a['value'], 'axis %s' % a['key'])
            for spec in re.findall(r'\{([^}]*)\}', a['format']):
                if not re.fullmatch(r'v(:(%|\.\d+f))?|s', spec): sys.exit('%s, axis %s: unknown format {%s}' % (where, a['key'], spec))
        ch = k['chart']
        for f in ('games', 'early_games', 'stages', 'ring', 'centre', 'typical_min', 'season_stats', 'season_games', 'season_min_games'):
            if f not in ch: sys.exit('%s, chart: "%s" is missing' % (where, f))
        test(ch['games'], 'chart games')
        if not ch['stages']: sys.exit('%s, chart: no stages' % where)
        for i, st in enumerate(ch['stages']):
            if 'label' not in st or 'when' not in st: sys.exit('%s, chart stage %d: needs "label" and "when"' % (where, i + 1))
            test(st['when'], 'chart stage "%s"' % st['label'])
        if len(ch['ring']) != 2 or not 0 <= ch['ring'][0] < ch['ring'][1] <= 1: sys.exit('%s, chart: "ring" must be two percentiles, low then high' % where)
        if not 0 <= ch['centre'] < 1: sys.exit('%s, chart: "centre" must be from 0 to below 1' % where)
        seasons = text(ch['season_stats'])
        try:
            cols = [d[0] for d in c.execute('SELECT * FROM (\n%s\n) AS s LIMIT 0' % seasons).description]
        except sqlite3.Error as e:
            sys.exit('%s, chart season_stats query: %s' % (where, e))
        for col in ('name', 'season_id'):
            if col not in cols: sys.exit('%s, chart season_stats query: no "%s" column' % (where, col))
        test(ch['season_games'], 'chart season_games', seasons)
        for a in k['axes']: test(a['value'], 'axis %s over the season_stats query' % a['key'], seasons)
        sty = k['styles']
        for f in ('max_chips', 'list', 'fallbacks'):
            if f not in sty: sys.exit('%s, styles: "%s" is missing' % (where, f))
        for s in sty['list']:
            for f in ('name', 'family', 'eligible', 'reason', 'description') + (() if s.get('always') else ('value', 'min_pct')):
                if f not in s: sys.exit('%s, style %s: "%s" is missing' % (where, s.get('name', '?'), f))
            if s.get('axis') is not None and s['axis'] not in keys: sys.exit('%s, style "%s": no axis "%s"' % (where, s['name'], s['axis']))
            for f in ('value', 'eligible', 'reason'):
                if f in s: test(s[f], 'style "%s", %s' % (s['name'], f))
        for s in sty['fallbacks']:
            for f in ('name', 'when', 'reason', 'description'):
                if f not in s: sys.exit('%s, fallback style %s: "%s" is missing' % (where, s.get('name', '?'), f))
            test(s['when'], 'fallback style "%s", when' % s['name']); test(s['reason'], 'fallback style "%s", reason' % s['name'])
        names = [b.get('name') for b in k['badges']]
        for b in k['badges']:
            for f in ('name', 'earned', 'description'):
                if f not in b: sys.exit('%s, badge %s: "%s" is missing' % (where, b.get('name', '?'), f))
            test(b['earned'], 'badge "%s"' % b['name'])
            for r in b.get('replaces', []):
                if r not in names: sys.exit('%s, badge "%s": replaces an unknown badge "%s"' % (where, b['name'], r))
    check_team(cfg, c, text)
    check_season(cfg, c)
    return cfg


def check_season(cfg, c):
    """The "season" part: styles and badges, over one row per season that the card script and src/cards.js work out themselves."""
    where = 'cards.json, season'; k = cfg.get('season') or sys.exit('cards.json: no "season" section')
    def need(x, fields, what):
        for f in fields:
            if f not in x: sys.exit('%s, %s: "%s" is missing' % (where, what, f))
    need(k, ('label', 'pool', 'pool_description', 'facts', 'styles', 'max_badges', 'badges'), 'section'); need(k['styles'], ('max_chips', 'min_pct', 'list'), 'styles')
    facts = '\n'.join(k['facts']) if isinstance(k['facts'], list) else k['facts']
    try:
        c.execute('CREATE TEMP TABLE season_facts AS ' + facts)
    except sqlite3.Error as e:
        sys.exit('%s, facts: %s' % (where, e))
    row = 'SELECT * FROM (SELECT 1 AS GP, 1 AS G, 1 AS A, 1 AS scorers, 1 AS close_games, 1 AS comebacks, 1 AS connected, 1 AS cross_team, 0 AS in_progress, 1 AS players, 1 AS hat_tricks, 1 AS shutouts, 1 AS pp_goals, 1 AS sh_goals, 12 AS id) LEFT JOIN season_facts ON season_id = id'
    def test(expr, what):
        try:
            c.execute('SELECT (%s) FROM (%s)' % (expr, row)).fetchone()
        except sqlite3.Error as e:
            sys.exit('%s, %s: %s' % (where, what, e))
    test(k['pool'], 'pool')
    for s in k['styles']['list']:
        need(s, ('name', 'value', 'reason', 'description'), 'style %s' % s.get('name', '?'))
        for f in ('value', 'reason'): test(s[f], 'style "%s", %s' % (s['name'], f))
    for b in k['badges']:
        need(b, ('name', 'earned', 'description'), 'badge %s' % b.get('name', '?')); test(b['earned'], 'badge "%s"' % b['name'])


def check_team(cfg, c, text):
    """The same for the "team" part, which has its own shape (one season per team, so no stages or season highs)."""
    where = 'cards.json, team'; k = cfg.get('team') or sys.exit('cards.json: no "team" section')
    def need(x, fields, what):
        for f in fields:
            if f not in x: sys.exit('%s, %s: "%s" is missing' % (where, what, f))
    need(k, ('label', 'stats', 'games', 'players', 'pool', 'axes', 'chart', 'styles', 'badges', 'max_badges', 'pool_description'), 'section')
    def run(sql, what):
        try:
            return c.execute(sql)
        except sqlite3.Error as e:
            sys.exit('%s, %s: %s' % (where, what, e))
    for f in ('stats', 'games', 'players'): run('SELECT * FROM (\n%s\n) AS s LIMIT 0' % text(k[f]), f + ' query')
    test = lambda expr, what: run('SELECT (%s) FROM (\n%s\n) AS s LIMIT 0' % (expr, text(k['stats'])), what)
    test(k['pool'], 'pool'); need(k['chart'], ('ring', 'centre', 'early_games'), 'chart'); need(k['styles'], ('max_chips', 'min_pct', 'list', 'fallback'), 'styles')
    if len(k['axes']) < 3: sys.exit('%s: the chart needs at least 3 axes, not %d' % (where, len(k['axes'])))
    for a in k['axes']:
        need(a, ('key', 'label', 'formula', 'value', 'format', 'description'), 'axis %s' % a.get('key', '?')); test(a['value'], 'axis %s' % a['key'])
        for spec in re.findall(r'\{([^}]*)\}', a['format']):
            if not re.fullmatch(r'v(:(%|\.\d+f))?|s', spec): sys.exit('%s, axis %s: unknown format {%s}' % (where, a['key'], spec))
    for s in k['styles']['list']:
        need(s, ('name', 'value', 'eligible', 'reason', 'description'), 'style %s' % s.get('name', '?'))
        if s.get('axis') is not None and s['axis'] not in [a['key'] for a in k['axes']]: sys.exit('%s, style "%s": no axis "%s"' % (where, s['name'], s['axis']))
        for f in ('value', 'eligible', 'reason'): test(s[f], 'style "%s", %s' % (s['name'], f))
    need(k['styles']['fallback'], ('name', 'reason', 'description'), 'fallback style'); test(k['styles']['fallback']['reason'], 'fallback style, reason')
    for b in k['badges']: need(b, ('name', 'earned', 'description'), 'badge %s' % b.get('name', '?')); test(b['earned'], 'badge "%s"' % b['name'])



# ---------------------------------------------------------------- bibliography: src/refs.bib, rendered in APA style (7th edition)
def read_bib(path):
    """A small BibTeX reader: @type{key, field = {value} | "value" | number, ...}. Comments (%) and @comment are skipped."""
    text = re.sub(r'(?m)^\s*%.*$', '', open(path, encoding='utf-8').read())
    entries, i = {}, 0
    while True:
        m = re.compile(r'@(\w+)\s*\{\s*([^,\s]+)\s*,').search(text, i)
        if not m: break
        kind, key, i = m.group(1).lower(), m.group(2), m.end()
        fields = {}
        while True:
            f = re.compile(r'\s*(\w+)\s*=\s*').match(text, i)
            if not f: break
            name, i = f.group(1).lower(), f.end()
            if text[i] == '{':
                depth, j = 0, i
                while True:
                    if text[j] == '{': depth += 1
                    elif text[j] == '}':
                        depth -= 1
                        if depth == 0: break
                    j += 1
                value, i = text[i + 1:j], j + 1
            elif text[i] == '"':
                j = text.index('"', i + 1); value, i = text[i + 1:j], j + 1
            else:
                v = re.compile(r'[\w.-]+').match(text, i); value, i = v.group(0), v.end()
            fields[name] = re.sub(r'\s+', ' ', value.replace('{', '').replace('}', '')).strip()
            c = re.compile(r'\s*,?').match(text, i); i = c.end()
        e = re.compile(r'\s*\}').match(text, i)
        if not e: sys.exit('refs.bib: cannot read entry %s near "%s"' % (key, text[i:i + 40].strip()))
        i = e.end()
        if kind == 'comment': continue
        if key in entries: sys.exit('refs.bib: key %s is used twice' % key)
        need = {'article': ('journal', 'doi'), 'inproceedings': ('booktitle', 'doi'), 'book': ('doi',), 'online': ('organization', 'url')}
        if kind not in need: sys.exit('refs.bib, %s: type @%s is not supported yet (article, inproceedings, book, online)' % (key, kind))
        for f in ('author', 'title', 'year') + need[kind]:
            if f not in fields: sys.exit('refs.bib, %s: "%s" is missing' % (key, f))
        fields['type'] = kind
        if 'doi' in fields: fields['doi'] = re.sub(r'^(https?://(dx\.)?doi\.org/|doi:)', '', fields['doi'])
        entries[key] = fields
    return entries

def bib_people(e):
    """[(surname, initials)] in order. Names are 'Surname, Given' or 'Given Surname'."""
    out = []
    for name in re.split(r'\s+and\s+', e['author']):
        last, given = ([x.strip() for x in name.split(',', 1)] if ',' in name else (name.split()[-1], ' '.join(name.split()[:-1])))
        initials = ' '.join('-'.join(p[0] + '.' for p in w.split('-') if p) for w in given.replace('.', '. ').split())
        out.append((last, initials))
    return out

def bib_cite_name(e):
    p = bib_people(e)
    return p[0][0] if len(p) == 1 else '%s &amp; %s' % (p[0][0], p[1][0]) if len(p) == 2 else p[0][0] + ' et al.'

def bib_apa(e):
    esc = lambda x: html.escape(x, quote=False)
    names = ['%s, %s' % (esc(l), esc(i)) if i else esc(l) for l, i in bib_people(e)]
    if len(names) > 20: names = names[:19] + ['. . .', names[-1]]
    who = names[0] if len(names) == 1 else ', '.join(names[:-1]) + ', &amp; ' + names[-1]
    end = lambda t: t if t[-1:] in '.?!' else t + '.'
    dash = lambda t: esc(t.replace('--', '\u2013').replace('-', '\u2013'))
    title = esc(e['title'].replace('--', '\u2013'))
    url = 'https://doi.org/' + e['doi'] if e.get('doi') else e['url']
    link = '<a href="%s">%s</a>' % (html.escape(url), esc(url))
    year = esc(e['year']) + (', ' + esc(e['date']) if e.get('date') else '')
    if e['type'] == 'article':
        where = '<i>%s</i>' % esc(e['journal'])
        if e.get('volume'): where += ', <i>%s</i>' % esc(e['volume']) + ('(%s)' % esc(e['number']) if e.get('number') else '')
        if e.get('pages'): where += ', ' + dash(e['pages'])
        return '%s (%s). %s %s. %s' % (who, year, end(title), where, link)
    if e['type'] == 'inproceedings':
        pages = ' (pp. %s)' % dash(e['pages']) if e.get('pages') else ''
        return '%s (%s). %s In <i>%s</i>%s. %s %s' % (who, year, end(title), esc(e['booktitle']), pages, end(esc(e.get('publisher', ''))) if e.get('publisher') else '', link)
    if e['type'] == 'book':
        return '%s (%s). <i>%s</i> %s %s' % (who, year, end(title), end(esc(e.get('publisher', ''))) if e.get('publisher') else '', link)
    return '%s (%s). <i>%s</i> %s %s' % (who, year, end(title), end(esc(e['organization'])), link)   # a web page

def bib_order(bib):
    return sorted(bib, key=lambda k: ([(l.lower(), i) for l, i in bib_people(bib[k])], bib[k]['year']))

def bibliography_html(bib):
    items = ''.join('<li id="ref-%s">%s</li>\n' % (k, bib_apa(bib[k])) for k in bib_order(bib))
    return ('<!-- Written by build.py from src/refs.bib. -->\n<div id="bibliography" class="section level1">\n'
            '<p>The published work behind the player cards&rsquo; chart and styles (see <a href="#reference/glossary/card-chart">Card chart</a> '
            'and <a href="#reference/glossary/styles">Styles</a> in the glossary, and <a href="#reference/design/player-cards">Player cards</a> '
            'under Design), in APA style. The statistics themselves are plain counts and rates, defined in the glossary. '
            '<a data-asset="bib" download="refs.bib" href="#">Download refs.bib</a> (BibTeX).</p>\n'
            '<ul class="bib-list">\n' + items + '</ul>\n</div>\n')

def cite(text, bib, cited):
    """Turns [@key] and [@key1; @key2] into APA in-text citations that link to the bibliography: (Albo et al., 2016; Knutson, 2017)."""
    def one(m):
        keys = re.findall(r'@([\w:-]+)', m.group(1))
        for k in keys:
            if k not in bib: sys.exit('citation [@%s] has no entry in src/refs.bib' % k)
            cited.add(k)
        order = bib_order({k: bib[k] for k in keys})
        parts = ['<a class="cite" href="#reference/bibliography/ref-%s">%s, %s</a>' % (k, bib_cite_name(bib[k]).replace("'", '&#39;'), bib[k]['year']) for k in order]
        return '(' + '; '.join(parts) + ')'
    return re.sub(r'\[(@[\w:-]+(?:\s*;\s*@[\w:-]+)*)\]', one, text)


cards = check_cards(cards_path, db_path)

# head.html of the R site sets the colour theme before the page is drawn; footer.html holds the theme button
head = read('src', 'head.html')
footer = re.search(r'<script>(.*)</script>', read('src', 'footer.html'), re.S).group(1)

bootstrap = re.sub(r'@font-face\{[^}]*\}', '', read('lib', 'bootstrap.min.css'))                      # no glyph icon font
bootstrap = re.sub(r'/\*# sourceMappingURL=[^*]*\*/', '', bootstrap)
dt_css = re.sub(r'url\("\.\./images/[^"]+"\)', 'none', read('lib', 'jquery.dataTables.min.css'))       # no sort-arrow images
css = '\n'.join([bootstrap, read('lib', 'lightable.css'), dt_css, read('lib', 'jquery.dataTables.extra.css'),
                 read('lib', 'vis-network.min.css'), read('src', 'site.css'), read('src', 'app.css'), read('src', 'profile.css'), read('src', 'new-season.css'), read('src', 'new-game.css')])
libs = '\n'.join([read('lib', f) for f in ['jquery-3.6.1.min.js', 'jquery.dataTables.min.js', 'vis-network.min.js', 'sql-wasm.js']])
app = read('src', 'app.js') + '\n' + read('src', 'cards.js') + '\n' + read('src', 'card-save.js') + '\n' + read('src', 'profile.js') + '\n' + read('src', 'profile-teams.js') + '\n' + read('src', 'new-season.js') + '\n' + read('src', 'new-game.js')
for name, text in [('libraries', libs), ('app', app), ('footer', footer)]:
    if '</script' in text.lower():
        sys.exit(name + ' contains </script and cannot be inlined')

# the written pages, kept as templates and shown by the app
sentence = lambda s: s[0].upper() + s[1:] + '.'
def glossary_rows(field):
    if field == 'styles':
        items = [(s, kind, s['description']) for kind in ('runner', 'goalie') for s in cards[kind]['styles']['list'] + cards[kind]['styles']['fallbacks']]
        items += [(s, 'team', sentence(s['description'])) for s in cards['team']['styles']['list'] + [cards['team']['styles']['fallback']]]
        items += [(s, 'season', sentence(s['description'])) for s in cards['season']['styles']['list']]
    elif field == 'axes':   # four columns: the formula printed under the axis name on the card, as written there
        return ''.join('<tr class="%s">\n<td align="left">%s</td>\n<td align="left">%s</td>\n<td align="left">%s</td>\n<td align="left">%s</td>\n</tr>\n'
                       % ('odd' if i % 2 == 0 else 'even', html.escape(a['label'].capitalize()), html.escape(cards[kind]['label']), re.sub(r'_(\{[^}]*\}|[A-Za-z0-9])', lambda m: '<sub>%s</sub>' % m.group(1).strip('{}'), a.get('formula', '')), a['description'])
                       for i, (kind, a) in enumerate((kind, a) for kind in ('runner', 'goalie', 'team') for a in cards[kind]['axes']))
    else:
        items = [(b, kind, b['description']) for kind in ('runner', 'goalie') for b in cards[kind]['badges']]
        items += [(b, 'team', sentence(b['description'])) for b in cards['team']['badges']]
        items += [(b, 'season', sentence(b['description'])) for b in cards['season']['badges']]
    rows = [(html.escape(x['name']), html.escape(cards[kind]['label']), c, formula_cell(x, cards[kind])) for x, kind, c in items]
    return ''.join('<tr class="%s">\n%s</tr>\n' % ('odd' if i % 2 == 0 else 'even', ''.join('<td align="left">%s</td>\n' % x for x in row)) for i, row in enumerate(rows))
def formula_cell(x, kind):   # the formula of a style or badge; for a style also the standing it needs, and the other conditions
    sub = lambda t: re.sub(r'_(\{[^}]*\}|[A-Za-z0-9*])', lambda m: '<sub>%s</sub>' % m.group(1).strip('{}'), html.escape(t, quote=False))
    if 'formula' not in x: return ''
    need = []
    if 'value' in x:
        need.append('s \u2265 %s%s' % (x.get('min_pct', kind['styles'].get('min_pct')), ' (lower is better)' if x.get('lower_is_better') else ''))
    if x.get('needs'): need.append(x['needs'])
    return '<span class="fx">%s</span>' % sub(x['formula']) + ('<br><span class="fx-need">%s</span>' % sub(', '.join(need)) if need else '')
def stage_text(kind):
    st = cards[kind]['chart']['stages']
    return ', '.join(s['label'] for s in st[:-1]) + (', or ' if len(st) > 2 else ' or ') + st[-1]['label'] if len(st) > 1 else st[0]['label']
glossary = read('src', 'pages', 'glossary.html')
for mark, value in [('<!--CARDS:styles-->\n', glossary_rows('styles')), ('<!--CARDS:axes-->\n', glossary_rows('axes')),
                    ('<!--CARDS:badges-->\n', glossary_rows('badges')),
                    ('<!--CARDS:runner-pool-->', cards['runner']['pool_description']), ('<!--CARDS:goalie-pool-->', cards['goalie']['pool_description']), ('<!--CARDS:team-pool-->', cards['team']['pool_description']), ('<!--CARDS:season-pool-->', cards['season']['pool_description']),
                    ('<!--CARDS:runner-stages-->', stage_text('runner')), ('<!--CARDS:goalie-stages-->', stage_text('goalie'))]:
    glossary = glossary.replace(mark, value)
bib = read_bib(os.path.join(here, 'src', 'refs.bib'))
page_html = {'glossary': glossary, 'design': read('src', 'pages', 'design.html'), 'about': read('src', 'pages', 'about.html'),
             'bibliography': bibliography_html(bib)}
cited = set()
page_html = {k: cite(v, bib, cited) for k, v in page_html.items()}
for key in sorted(set(bib) - cited):
    print('note: refs.bib entry %s is not cited on any page' % key)
pages = ''.join('<template id="page-%s">%s</template>\n' % (p, page_html[p]) for p in ['glossary', 'design', 'bibliography', 'about'])
# the diagram files of the design page (text, so they sit in the page as they are)
assets = ''.join('<script type="text/plain" id="asset-%s" data-type="%s">%s</script>\n' % (k, t, read('src', 'assets', f))
                 for k, f, t in [('er-light', 'er-light.svg', 'image/svg+xml'), ('er-dark', 'er-dark.svg', 'image/svg+xml'), ('er-mmd', 'er.mmd', 'text/plain')])
if '</script' in read('src', 'refs.bib').lower(): sys.exit('refs.bib contains </script and cannot be inlined')
assets += '<script type="text/plain" id="asset-bib" data-type="text/x-bibtex">%s</script>\n' % read('src', 'refs.bib')

today = datetime.date.today()
version = read('VERSION').strip()
if not re.fullmatch(r'\d+\.\d+\.\d+', version):
    sys.exit('VERSION: expected MAJOR.MINOR.PATCH such as 0.0.1, found %r' % version)
page = read('src', 'template.html')
for key, value in [('<!--HEAD-->', head), ('/*CSS*/', css), ('<!--PAGES-->', pages), ('<!--ASSETS-->', assets), ('/*LIBS*/', libs),
                   ('/*WASM*/', b64(os.path.join(here, 'lib', 'sql-wasm.wasm'))), ('/*DB*/', b64(db_path)),
                   ('<!--VERSION-->', version), ('/*VERSION*/', version), ('/*BUILT*/', today.strftime('%B ') + str(today.day) + today.strftime(', %Y')), ('/*CARDS*/', json.dumps(cards).replace('</', '<\\/')), ('/*APP*/', app), ('/*FOOTER*/', footer),
                   ('/*SPACE-GROTESK*/', b64(os.path.join(here, 'lib', 'space-grotesk-latin.woff2')))]:
    page = page.replace(key, value, 1)
open(out_path, 'w', encoding='utf-8').write(page)
print(out_path, round(os.path.getsize(out_path) / 1e6, 2), 'MB')
