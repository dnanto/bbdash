"""Team names in title case (versions 0.18.1 and 0.18.2). Usage: python3 apply.py stats.sdb changes.csv

APA style: a, an, the, and, or, for and prepositions of up to three letters are lower case, except as the first or last
word. FREE AGENT names stay as they are, because the site and its checks look for them. Spaces at the end of a name are kept.
"""
import csv
import re
import sqlite3
import sys

SMALL = {"a", "an", "the", "and", "or", "but", "nor", "for", "of", "in", "on", "at", "to", "by", "as", "n'"}
# spellings the rule can't know: initials, puns inside one word, and capitals inside a name
KEEP = {"NAAPP", "#YELO", "GoldSchlager", "KLee", "III", "Char-izard", "Verde-tta"}
SPECIAL = {"VERDE-TTA": "Verde-tta"}


def cap(part):
    m = re.search(r"[^\W\d_]", part)
    return part if not m else part[:m.start()] + m.group().upper() + part[m.end():].lower()


def title(name):
    words = re.split(r"(\s+)", name)   # keeps the spaces, some of which are non-breaking
    real = [i for i, w in enumerate(words) if w.strip()]
    out = []
    for i, w in enumerate(words):
        if i not in real or w in KEEP:
            out.append(w)
        elif w in SPECIAL:
            out.append(SPECIAL[w])
        elif w.lower() in SMALL and i not in (real[0], real[-1]):
            out.append(w.lower())
        else:
            out.append("-".join(cap(p) for p in w.split("-")))
    return "".join(out)


if __name__ == "__main__":
    db, log = sys.argv[1:3]
    c = sqlite3.connect(db, isolation_level=None)
    c.execute("PRAGMA foreign_keys = ON")
    c.execute("BEGIN IMMEDIATE")
    rows = []
    for id_, old in c.execute("SELECT id, name FROM team ORDER BY id").fetchall():
        new = old if old.startswith("FREE AGENT") else title(old)
        if new != old:
            assert new.lower() == old.lower()
            c.execute("UPDATE team SET name = ? WHERE id = ?", (new, id_))
            rows.append((id_, old, new))
    c.execute("COMMIT")
    if rows:
        with open(log, "w", newline="", encoding="utf-8") as f:
            csv.writer(f, lineterminator="\n").writerows([("team", "old", "new")] + rows)
    print(len(rows), "names changed")
