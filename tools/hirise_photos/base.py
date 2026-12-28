"""CTX from the live server and the sharp mosaic from NASA Trek, at 5 m"""
import sys,io,functools,requests,threading,numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from common import *
loc=threading.local()
def get(u):
    if not hasattr(loc,'s'): loc.s=requests.Session()
    for k in range(3):
        try: q=loc.s.get(u,timeout=30); return q
        except Exception as e: err=e
    raise err
E='https://astro.arcgis.com/arcgis/rest/services/OnMars/CTX1/MapServer/tile/%d/%d/%d'
@functools.lru_cache(None)
def tile(l,R,C):
    q=get(E%(l,R,C))
    try: return np.asarray(Image.open(io.BytesIO(q.content)).convert('L')).astype(np.float32) if q.ok else None
    except OSError: return None                                   # cut off
def ctx(l,R,C):
    """a CTX tile, or where the server has another place there, its quarter of the level above: as matches() in geo-worker.js"""
    t=tile(l,R,C)
    if l<10: return t,l
    u,k=ctx(l-1,R>>1,C>>1)
    if u is None: return t,l
    u=u[(R&1)*256:(R&1)*256+256,(C&1)*256:(C&1)*256+256]
    if t is not None:
        a=t.reshape(64,8,64,8).mean((1,3)); b=u.reshape(64,4,64,4).mean((1,3)); r=((a-a.mean())*(b-b.mean())).mean()/(a.std()*b.std()+1e-6)
        if r>.5 or (abs(a.mean()-b.mean())<3 and max(a.std(),b.std())<3): return t,l
    return np.asarray(Image.fromarray(u).resize((512,512),Image.BICUBIC)),k
for site in sys.argv[1:]:
    X0,Y0,W,H=grid(site); a=np.zeros((H,W),np.uint8); src=np.zeros((H//512,W//512),np.uint8)
    def one(j):
        r,c=j; R,C=Y0//512+r,X0//512+c
        t,l=ctx(12,R,C)
        if t is not None: a[r*512:r*512+512,c*512:c*512+512]=np.clip(np.round(t),0,255); src[r,c]=l
    with ThreadPoolExecutor(24) as p: list(p.map(one,[(r,c) for r in range(H//512) for c in range(W//512)]))
    np.save(f'ctx_{site}.npy',a); print(site,a.shape,'levels',np.unique(src,return_counts=True),'empty',(a==0).mean().round(4))
    if not SITES[site]['ready']: continue
    b=np.zeros((H,W),np.uint8); w,s,e,n=OLD[site]
    def two(j):
        r,c=j; q=get('https://trek.nasa.gov/tiles/Mars/EQ/%s/1.0.0/default/default028mm/13/%d/%d.png'%(SITES[site]['ready'],Y0//256+r,X0//256+c))
        if q.ok: t=np.asarray(Image.open(io.BytesIO(q.content)).convert('RGBA')); b[r*256:r*256+256,c*256:c*256+256]=np.where(t[...,3]==255,t[...,0],0)
    J=[(r,c) for r in range(max(0,int((90-n)/D-Y0)//256),int((90-s)/D-Y0)//256+1) for c in range(max(0,int((w+180)/D-X0)//256),int((e+180)/D-X0)//256+1)]
    with ThreadPoolExecutor(24) as p: list(p.map(two,J))
    np.save(f'trek_{site}.npy',b); print('trek',(b>0).mean().round(3))
