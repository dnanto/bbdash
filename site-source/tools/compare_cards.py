"""Compare the match cards (huxtable) of bbdash.html with the R-built season pages. Usage: python3 compare_cards.py R_SITE_DIR tables.json"""
import re,glob,os,json,html,collections,sys
site,js=sys.argv[1],json.load(open(sys.argv[2]))
def fold(v):
    v=html.unescape(v).replace('\u2019',"'").replace('\xa0',' ')
    v=re.sub(r'<U\+([0-9A-F]{4,8})>', lambda m: chr(int(m.group(1),16)), v)
    return ''.join(ch for ch in v if ord(ch)<128)
def rsig(t):
  rows=[]
  for r in re.findall(r'<tr>(.*?)</tr>', t, re.S):
    out=[]
    for a,c in re.findall(r'<td class="huxtable-cell"([^>]*)>(.*?)</td>', r, re.S):
      cs=re.search(r'colspan="(\d+)"',a); rs=re.search(r'rowspan="(\d+)"',a)
      bw=re.search(r'border-width: ([^;]+);',a).group(1).replace('pt','')
      st=''.join(k for k,v in [('B','font-weight: bold' in a),('I','font-style: italic' in a),('C','text-align: center' in a),('bg','background-color' in a)] if v)
      bg=re.search(r'background-color: (rgb\([^)]*\))',a)
      out.append(f"[{(cs.group(1) if cs else '1')}x{(rs.group(1) if rs else '1')} {bw} {st}]{fold(c.strip())}"+('{'+bg.group(1)+'}' if bg else ''))
    rows.append(' | '.join(out))
  return rows
same=diff=0; shown=0
for f in sorted(glob.glob(os.path.join(site,'season','*.html'))):
  sid=str(int(os.path.basename(f).split('-')[0])); s=open(f).read()
  R=[rsig(t) for t in re.findall(r'<table class="huxtable".*?</table>', s, re.S)]
  M=[[fold(x) for x in rows] for rows in js[sid]['cards']]
  if len(R)!=len(M): print(sid,'count',len(R),len(M)); continue
  for i,(a,b) in enumerate(zip(R,M)):
    if a==b: same+=1
    else:
      diff+=1
      if shown<1000:
        shown+=1; print('season',sid,'card',i)
        for k,(x,y) in enumerate(zip(a,b)):
          if x!=y: print('  row',k+1,'\n   R ',x,'\n   JS',y)
        if len(a)!=len(b): print('  rows',len(a),len(b))
print('cards identical',same,'different',diff)
