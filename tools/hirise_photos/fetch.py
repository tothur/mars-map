"""The photos at about 4 m per pixel, grey and color, of one site: fetch.py <site>"""
import os,sys,json,time,numpy as np
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_TIMEOUT='40',GDAL_HTTP_MAX_RETRY='3')
import rasterio
from concurrent.futures import ThreadPoolExecutor
from common import *
site=sys.argv[1]; w,s,e,n=BOXES[site]; J=[]
for x,c,g in json.load(open('foot.json')):
    c=np.array(c); c[:,0]=turn(c[:,0])
    if np.ptp(c[:,0])<1 and c[:,0].max()>w and c[:,0].min()<e and c[:,1].max()>s and c[:,1].min()<n: J.append(x)
J=sorted(set(J))
os.makedirs('pic',exist_ok=True)
def one(x):
    n=x.rstrip('/').split('/')[-1]; f=f'pic/{n}.npz'
    if os.path.exists(f): return 0
    try:
        with rasterio.open(f'/vsicurl/https://astrogeo-ard.s3.us-west-2.amazonaws.com/{x}{n}.tif') as d:
            t=d.transform; k=2**round(np.log2(4/t.a)); a=d.read(out_shape=(d.count,d.height//k,d.width//k))
            np.savez(f+'.part.npz',a=a,t=np.array([t.a*d.width/a.shape[2],t.c,t.e*d.height/a.shape[1],t.f]),s=np.array([d.scales[0],d.offsets[0]]),full=np.array([d.width,d.height,t.a,t.c,t.f]),polar='Polar' in d.crs.to_wkt()); os.rename(f+'.part.npz',f); return a.nbytes
    except Exception as e: print(n,str(e)[:80]); return 0
t0=time.time()
with ThreadPoolExecutor(32) as p: b=sum(p.map(one,J))
print(site,len(J),round(b/1e9,2),'GB',round(time.time()-t0),'s')
