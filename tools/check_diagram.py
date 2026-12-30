# check_diagram.py STATS_DB [ER_MMD]
# Compares the diagram's Mermaid source with the database: every table, column, key, and link must be in both.
# Exits with 1 and lists the differences when the diagram is out of date.
import os, re, sqlite3, sys
db = sqlite3.connect(sys.argv[1])
mmd = open(sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../site-source/src/assets/er.mmd'), encoding='utf-8').read()
drawn = {t: {m[1]: m[2] for m in re.finditer(r'^\s+\w+ (\w+)(.*)$', body, re.M)} for t, body in re.findall(r'^    (\w+) \{\n(.*?)^    \}', mmd, re.M | re.S)}
lines = [(a, b) for a, b in re.findall(r'^    (\w+) \S+--\S+ (\w+) :', mmd, re.M)]
bad = []
tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
for t in sorted(set(tables) ^ set(drawn)): bad.append(f'table {t} is only in the ' + ('database' if t in tables else 'diagram'))
for t in tables:
    if t not in drawn: continue
    cols = {r[1]: r for r in db.execute(f'PRAGMA table_info("{t}")')}
    fks = {r[3]: r[2] for r in db.execute(f'PRAGMA foreign_key_list("{t}")')}
    for c in sorted(set(cols) ^ set(drawn[t])): bad.append(f'column {t}.{c} is only in the ' + ('database' if c in cols else 'diagram'))
    for c in set(cols) & set(drawn[t]):
        key = drawn[t][c].split('"')[0]
        if ('FK' in key) != (c in fks): bad.append(f'{t}.{c}: foreign key mark')
        if ('PK' in key) != bool(cols[c][5]): bad.append(f'{t}.{c}: primary key mark')
    for p in set(fks.values()):
        if (p, t) not in lines: bad.append(f'no line from {p} to {t}')
for a, b in set(lines):
    if a not in [r[2] for r in db.execute(f'PRAGMA foreign_key_list("{b}")')]: bad.append(f'the line from {a} to {b} has no foreign key')
print('\n'.join(bad) if bad else 'The diagram matches the database.')
sys.exit(bool(bad))
