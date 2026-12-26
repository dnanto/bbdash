"""Compare the Stats and Home page tables and the Design counts with the R-built site. Usage: python3 compare_other_pages.py R_SITE_DIR tables.json"""
import re,json,html,collections,sys,os
site,js=os.path.join(sys.argv[1],''),json.load(open(sys.argv[2]))
def fold(v):
    if not isinstance(v,str): return v
    v=html.unescape(v).replace('\u2019',"'").replace('\xa0',' ')
    return ''.join(ch for ch in v if ord(ch)<128)
def eq(a,b):
    a,b=fold(a),fold(b)
    if isinstance(a,(int,float)) and isinstance(b,(int,float)) and not isinstance(a,bool): return abs(a-b)<1e-9
    return a==b
# stats page DataTables
s=open(site+'stats.html').read(); R=[]
for w in re.findall(r'<script type="application/json" data-for="[^"]+"[^>]*>(.*?)</script>', s, re.S):
    x=json.loads(w)['x']
    if 'data' in x: R.append([list(r) for r in zip(*x['data'])])
M=js['stats']['datatables']; same=0
print('stats tables', len(R), len(M))
for i,(a,b) in enumerate(zip(R,M)):
    if len(a)==len(b) and all(len(x)==len(y) and all(eq(p,q) for p,q in zip(x,y)) for x,y in zip(a,b)): same+=1
    else:
        bad=[(x,y) for x,y in zip(a,b) if not (len(x)==len(y) and all(eq(p,q) for p,q in zip(x,y)))]
        print(' table',i,'rows',len(a),len(b),'differing rows',len(bad), bad[:2])
print('stats identical',same,'of',len(R))
# home page: only the seasons table; a gallery of cards replaced the three tables above it in 0.15.0
s=open(site+'index.html').read()
norm=lambda c: re.sub(r'\s+',' ',re.sub(r'<[^>]+>','',c)).strip()
R=[[[norm(c) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S)] for r in re.findall(r'<tr.*?</tr>', t, re.S)] for t in re.findall(r'<table.*?</table>', s, re.S)]
R=R[-1:]; M=js['home'][-1:]; print('home tables',len(R),len(M))
for i,(a,b) in enumerate(zip(R,M)):
    a=[[fold(c) for c in r] for r in a]; b=[[fold(c) for c in r] for r in b]
    print(' table',i,'identical' if a==b else ('DIFF', [(x,y) for x,y in zip(a,b) if x!=y][:2]))
print('design overview:', js['design'][:400])
