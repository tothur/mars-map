"""Narrow strips of CTX inside the sharp mosaic, which hirise_mask.py smooths over: sharpness in 80 m cells at 2.5 m per pixel"""
import sys,io,requests,threading,numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from scipy import ndimage as nd
from common import *
site=sys.argv[1]; T={'gale':'curiosity_hirise_mosaic','jezero':'NES_JEZ_MID_Visible_Mosaic_HiRISE_CTX_HRSC_GCS_MARS_07-10-2018'}[site]; fn,mx,my={'gale':('hirise-gale.png',14432,4289),'jezero':('hirise.png',11686,3245)}[site]
m=np.asarray(Image.open('old_'+fn).convert('RGB'))[...,0]; h,w=m.shape; loc=threading.local(); N=np.full((h*2,w*2),np.nan,np.float32); C=N.copy(); bad=[]
J=[(r,c) for r in range(h//4) for c in range(w//4) if m[r*4:r*4+4,c*4:c*4+4].any()]
def one(j):
    r,c=j
    if not hasattr(loc,'s'): loc.s=requests.Session()
    for k in range(3):
        try: q=loc.s.get(f'https://trek.nasa.gov/tiles/Mars/EQ/{T}/1.0.0/default/default028mm/14/{my*2+r}/{mx*2+c}.png',timeout=30); break
        except Exception: q=None
    if q is None or not q.ok: bad.append(j); return
    g=np.asarray(Image.open(io.BytesIO(q.content)).convert('RGBA'))[...,0].astype(np.float32); s3=nd.uniform_filter(g,3); f=lambda z:z.reshape(8,32,8,32).mean((1,3)); N[r*8:r*8+8,c*8:c*8+8]=f((g-s3)**2); C[r*8:r*8+8,c*8:c*8+8]=f((s3-nd.uniform_filter(g,9))**2)
with ThreadPoolExecutor(24) as p: list(p.map(one,J))
np.savez(f'strips_{site}.npz',N=N,C=C); s=np.sqrt(N/(C+.3)); print(site,len(J),'tiles, failed',len(bad),'ratio',np.nanpercentile(s,[1,5,10,25,50,75,99]).round(2),'hist',np.histogram(s[np.isfinite(s)],np.arange(0,1.5,.1))[0])
