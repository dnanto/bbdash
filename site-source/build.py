#!/usr/bin/env python3
"""Builds BB Dash as one HTML file: every page, the styles, the libraries, the SQLite engine and stats.sdb inside.
Usage: python3 build.py [--cards CARDS_JSON] STATS_SDB OUTPUT_HTML
Run it again after every database update; that is the whole publishing step. The version shown on the site is
read from the VERSION file beside this script (see "Versioning" in docs/CHANGES.md). The signatures and badges of the
player cards come from src/cards.json unless --cards names another file (such as the one beside the card scripts);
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
        for key in ('stats', 'eligible', 'pool', 'axes', 'signature', 'badges', 'label', 'pool_description'):
            if key not in k: sys.exit('%s: "%s" is missing' % (where, key))
        stats = text(k['stats'])
        def test(expr, what):
            try:
                c.execute('SELECT (%s) FROM (\n%s\n) AS s LIMIT 0' % (expr, stats))
            except sqlite3.Error as e:
                sys.exit('%s, %s: %s\n  expression: %s' % (where, what, e, expr))
        try:
            c.execute('SELECT * FROM (\n%s\n) AS s LIMIT 0' % stats)
        except sqlite3.Error as e:
            sys.exit('%s, stats query: %s' % (where, e))
        test(k['eligible'], 'eligible'); test(k['pool'], 'pool')
        if len(k['axes']) != 6: sys.exit('%s: the style chart needs exactly 6 axes, not %d' % (where, len(k['axes'])))
        keys = [a.get('key') for a in k['axes']]
        for a in k['axes']:
            for f in ('key', 'label', 'value', 'format', 'signature', 'description'):
                if f not in a: sys.exit('%s, axis %s: "%s" is missing' % (where, a.get('key', '?'), f))
            test(a['value'], 'axis %s' % a['key'])
            for spec in re.findall(r'\{([^}]*)\}', a['format']):
                if not re.fullmatch(r'v(:(%|\.\d+f))?|s', spec): sys.exit('%s, axis %s: unknown format {%s}' % (where, a['key'], spec))
        sg = k['signature']
        for a in sg.get('candidates', []) + ([sg['fallback']['axis']] if sg.get('fallback') else []):
            if a not in keys: sys.exit('%s, signature: no axis "%s"' % (where, a))
        names = [b.get('name') for b in k['badges']]
        for b in k['badges']:
            for f in ('name', 'earned', 'description'):
                if f not in b: sys.exit('%s, badge %s: "%s" is missing' % (where, b.get('name', '?'), f))
            test(b['earned'], 'badge "%s"' % b['name'])
            for r in b.get('replaces', []):
                if r not in names: sys.exit('%s, badge "%s": replaces an unknown badge "%s"' % (where, b['name'], r))
    return cfg



cards = check_cards(cards_path, db_path)

# head.html of the R site sets the colour theme before the page is drawn; footer.html holds the theme button
head = read('src', 'head.html')
footer = re.search(r'<script>(.*)</script>', read('src', 'footer.html'), re.S).group(1)

bootstrap = re.sub(r'@font-face\{[^}]*\}', '', read('lib', 'bootstrap.min.css'))                      # no glyph icon font
bootstrap = re.sub(r'/\*# sourceMappingURL=[^*]*\*/', '', bootstrap)
dt_css = re.sub(r'url\("\.\./images/[^"]+"\)', 'none', read('lib', 'jquery.dataTables.min.css'))       # no sort-arrow images
css = '\n'.join([bootstrap, read('lib', 'lightable.css'), dt_css, read('lib', 'jquery.dataTables.extra.css'),
                 read('lib', 'vis-network.min.css'), read('src', 'site.css'), read('src', 'app.css'), read('src', 'profile.css')])
libs = '\n'.join([read('lib', f) for f in ['jquery-3.6.1.min.js', 'jquery.dataTables.min.js', 'vis-network.min.js', 'sql-wasm.js']])
app = read('src', 'app.js') + '\n' + read('src', 'cards.js') + '\n' + read('src', 'profile.js')
for name, text in [('libraries', libs), ('app', app), ('footer', footer)]:
    if '</script' in text.lower():
        sys.exit(name + ' contains </script and cannot be inlined')

# the written pages, kept as templates and shown by the app
def glossary_rows(field):
    rows = [(b['name'] if field == 'badges' else b['signature'], cards[kind]['label'], b['description'])
            for kind in ('runner', 'goalie') for b in cards[kind][field]]
    return ''.join('<tr class="%s">\n<td align="left">%s</td>\n<td align="left">%s</td>\n<td align="left">%s</td>\n</tr>\n'
                   % ('odd' if i % 2 == 0 else 'even', html.escape(a), html.escape(b), c) for i, (a, b, c) in enumerate(rows))
glossary = read('src', 'pages', 'glossary.html')
for mark, value in [('<!--CARDS:signatures-->\n', glossary_rows('axes')), ('<!--CARDS:badges-->\n', glossary_rows('badges')),
                    ('<!--CARDS:runner-pool-->', cards['runner']['pool_description']), ('<!--CARDS:goalie-pool-->', cards['goalie']['pool_description'])]:
    glossary = glossary.replace(mark, value)
page_html = {'glossary': glossary, 'design': read('src', 'pages', 'design.html'), 'about': read('src', 'pages', 'about.html')}
pages = ''.join('<template id="page-%s">%s</template>\n' % (p, page_html[p]) for p in ['glossary', 'design', 'about'])
# the diagram files of the design page (text, so they sit in the page as they are)
assets = ''.join('<script type="text/plain" id="asset-%s" data-type="%s">%s</script>\n' % (k, t, read('src', 'assets', f))
                 for k, f, t in [('er-light', 'er-light.svg', 'image/svg+xml'), ('er-dark', 'er-dark.svg', 'image/svg+xml'), ('er-mmd', 'er.mmd', 'text/plain')])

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
