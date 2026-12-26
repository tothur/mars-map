"""CTX from the live server and the sharp mosaic from NASA Trek, at 5 m"""
import sys,io,requests,threading,numpy as np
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
T={'gale':'curiosity_hirise_mosaic','jezero':'NES_JEZ_MID_Visible_Mosaic_HiRISE_CTX_HRSC_GCS_MARS_07-10-2018'}
for site in sys.argv[1:]:
    X0,Y0,W,H=grid(site); a=np.zeros((H,W),np.uint8); src=np.zeros((H//512,W//512),np.uint8)
    def one(j):
        r,c=j; R,C=Y0//512+r,X0//512+c
        for up in(0,1,2):
            q=get(E%(12-up,R>>up,C>>up))
            if not q.ok: continue
            try: t=Image.open(io.BytesIO(q.content)).convert('L')
            except OSError: continue
            if up: s=512>>up; x,y=(C&((1<<up)-1))*s,(R&((1<<up)-1))*s; t=t.crop((x,y,x+s,y+s)).resize((512,512),Image.BICUBIC)
            a[r*512:r*512+512,c*512:c*512+512]=np.asarray(t); src[r,c]=12-up; return
    with ThreadPoolExecutor(24) as p: list(p.map(one,[(r,c) for r in range(H//512) for c in range(W//512)]))
    np.save(f'ctx_{site}.npy',a); print(site,a.shape,'levels',np.unique(src,return_counts=True),'empty',(a==0).mean().round(4))
    b=np.zeros((H,W),np.uint8); w,s,e,n=OLD[site]
    def two(j):
        r,c=j; q=get('https://trek.nasa.gov/tiles/Mars/EQ/%s/1.0.0/default/default028mm/13/%d/%d.png'%(T[site],Y0//256+r,X0//256+c))
        if q.ok: t=np.asarray(Image.open(io.BytesIO(q.content)).convert('RGBA')); b[r*256:r*256+256,c*256:c*256+256]=np.where(t[...,3]==255,t[...,0],0)
    J=[(r,c) for r in range(max(0,int((90-n)/D-Y0)//256),int((90-s)/D-Y0)//256+1) for c in range(max(0,int((w+180)/D-X0)//256),int((e+180)/D-X0)//256+1)]
    with ThreadPoolExecutor(24) as p: list(p.map(two,J))
    np.save(f'trek_{site}.npy',b); print('trek',(b>0).mean().round(3))
