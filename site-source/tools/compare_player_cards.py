"""Compare the cards of the Cards page with the prototype-2 card scripts, character for character.
Usage: python3 compare_player_cards.py STATS_SDB PLAYER_CARDS_DIR cards.json
PLAYER_CARDS_DIR holds prototype-2-runner_gen_cards.py and prototype-2-goalie_gen_cards.py. The scripts stop on a
one-word name (such as a placeholder), so those players are left out of the comparison."""
import json, os, subprocess, sys, tempfile, difflib
db, scripts, js = sys.argv[1], sys.argv[2], json.load(open(sys.argv[3]))
out = tempfile.mkdtemp()
for kind, script in [('runners', 'prototype-2-runner_gen_cards.py'), ('goalies', 'prototype-2-goalie_gen_cards.py')]:
    names = [n for n in js[kind] if ' ' in n]
    subprocess.run([sys.executable, '-I', os.path.join(scripts, script), db, out] + names, check=True, stdout=subprocess.DEVNULL)
same = diff = skipped = 0
for kind, prefix in [('runners', 'P2'), ('goalies', 'P2G')]:
    for name, card in js[kind].items():
        for side in ('Front', 'Back'):
            f = os.path.join(out, '%s-%s-%s.dc.html' % (prefix, name.replace(' ', ''), side))
            if not os.path.exists(f): skipped += 1; continue
            s = open(f, encoding='utf-8').read(); ref = s[s.index('</helmet>\n') + 10:s.index('</x-dc>')]
            if ref == card[side.lower()]: same += 1; continue
            diff += 1; print('==', kind, name, side)
            for line in list(difflib.unified_diff(ref.splitlines(), card[side.lower()].splitlines(), lineterm='', n=0))[:12]: print('  ', line[:200])
print('card sides identical', same, 'different', diff, 'not made by the scripts', skipped)
