"""Every HiRISE photo in USGS's public store near both sites, with its outline"""
import requests,re,json,threading,numpy as np
from common import *
from urllib.parse import quote
from concurrent.futures import ThreadPoolExecutor
B='https://astrogeo-ard.s3.us-west-2.amazonaws.com/'; loc=threading.local()
def S():
    if not hasattr(loc,'s'): loc.s=requests.Session()
    return loc.s
def ls(p):
    o=[];t=None
    while 1:
        x=S().get(B+f'?list-type=2&delimiter=/&prefix={quote(p)}'+(f'&continuation-token={quote(t,safe="")}' if t else ''),timeout=40).text
        o+=re.findall(r'<Prefix>([^<]+/)</Prefix>',x)[1 if not t else 0:]; m=re.search(r'<NextContinuationToken>([^<]+)',x)
        if not m: return o
        t=m[1]
P=[f'mars/mro/hirise/{d}/{k}_{i:02d}' for d in('uncontrolled','controlled','uncontrolled_hirise') for k in('ESP','PSP') for i in range(10)]
P=[p+str(j) for p in P for j in range(10)]
with ThreadPoolExecutor(32) as q: L=sorted({x for r in q.map(ls,P) for x in r if re.search(r'_(RED|COLOR)/$',x)})
print(len(L),L[:2])
code=lambda x:int(re.search(r'_(\d{4})_(RED|COLOR)',x)[1]); L=[x for x in L if 1640<=code(x)<=1665 or 2040<=code(x)<=2065 or 1830<=code(x)<=1860 or 1735<=code(x)<=1790 or 1970<=code(x)<=2000]
def one(x):
    if not hasattr(loc,'s'): loc.s=requests.Session()
    n=x.rstrip('/').split('/')[-1]
    try: g=loc.s.get(f'{B}{x}{n}.json',timeout=30).json(); return x,g['geometry'],g['properties'].get('gsd')
    except Exception as e: return x,None,str(e)[:40]
with ThreadPoolExecutor(48) as p: R=list(p.map(one,L))
print(len(L),'no footprint',sum(r[1] is None for r in R)); out=[]
for x,g,s in R:
    if not g: continue
    c=np.array(g['coordinates'][0] if g['type']=='Polygon' else max((q[0] for q in g['coordinates']),key=len))[:,:2]; c[:,0]%=360
    c[:,0]=turn(c[:,0])
    if np.ptp(c[:,0])<1 and any(c[:,0].max()>w-.4 and c[:,0].min()<e+.4 and c[:,1].max()>s_-.4 and c[:,1].min()<n+.4 for w,s_,e,n in BOXES.values()): out.append((x,c.tolist(),s))
json.dump(out,open('foot.json','w')); print('near',len(out))
