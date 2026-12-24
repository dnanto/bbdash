"""Compare the season cards of the Cards page with the season card script, character for character, and the card's CSS.
Usage: python3 compare_season_cards.py STATS_SDB SEASON_CARDS_DIR seasons.json
SEASON_CARDS_DIR holds prototype-1-season_gen_cards.py; seasons.json comes from export_season_cards.js."""
import json, os, subprocess, sys, tempfile
db, scripts, js = sys.argv[1], sys.argv[2], json.load(open(sys.argv[3], encoding='utf-8'))
out = tempfile.mkdtemp()
subprocess.run([sys.executable, os.path.join(scripts, 'prototype-1-season_gen_cards.py'), db, out], check=True, stdout=subprocess.DEVNULL)
ref = json.load(open(os.path.join(out, 'cards.json'), encoding='utf-8'))['seasons']
if [t['id'] for t in ref] != [t['id'] for t in js]: sys.exit('the two lists of seasons differ')
same = diff = 0
for a, b in zip(ref, js):
    for side in ('front', 'back'):
        x, y = a[side], b[side]
        if x == y: same += 1; continue
        diff += 1; i = next((i for i in range(min(len(x), len(y))) if x[i] != y[i]), min(len(x), len(y)))
        print('==', a['name'], side, '\n   script ', x[max(0, i - 60):i + 60], '\n   site   ', y[max(0, i - 60):i + 60])
css = open(os.path.join(out, 'cards.css'), encoding='utf-8').read().strip()
app = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'app.css'), encoding='utf-8').read()
print('card sides identical', same, 'different', diff, '; card CSS', 'identical' if css in app else 'DIFFERENT')
sys.exit(1 if diff or css not in app else 0)
