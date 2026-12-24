"""Compare the team cards of the Cards page with the team card script, character for character, and the card's CSS.
Usage: python3 compare_team_cards.py STATS_SDB TEAM_CARDS_DIR teams.json
TEAM_CARDS_DIR holds prototype-1-team_gen_cards.py; teams.json comes from export_team_cards.js."""
import json, os, subprocess, sys, tempfile
db, scripts, js = sys.argv[1], sys.argv[2], json.load(open(sys.argv[3], encoding='utf-8'))
out = tempfile.mkdtemp()
subprocess.run([sys.executable, os.path.join(scripts, 'prototype-1-team_gen_cards.py'), db, out], check=True, stdout=subprocess.DEVNULL)
ref = json.load(open(os.path.join(out, 'cards.json'), encoding='utf-8'))['teams']
if [t['id'] for t in ref] != [t['id'] for t in js]: sys.exit('the two lists of teams differ')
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
