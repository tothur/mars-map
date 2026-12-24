#!/usr/bin/env python3
"""Bakes natural color for HiRISE into public/tiles/<site>.  bake_hirise_color.py jezero|gale <cache dir>   (5 to 10 minutes, 3 GB)
HiRISE photographs only the middle fifth of each picture in color, and the pictures sit up to 200 m off. This takes every color picture
over the box from USGS's public store at 4 m, lines each up with the sharp grey mosaics the app shows, evens out their tints, and
stores one number per 5 m pixel: blue-green over red light. The app multiplies the live grey by it; blue, which HiRISE has no filter
for, is carried on down the same slope. Run after hirise_mask.py: it marks the colored cells in the blue channel of the site's mask."""
import os, sys, time, glob, copy, subprocess
os.environ.update(OMP_NUM_THREADS='1', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_TIMEOUT='40', GDAL_HTTP_MAX_RETRY='3')
import pickle, numpy as np, rasterio
from multiprocessing import Pool
from concurrent.futures import ThreadPoolExecutor
from scipy import ndimage as nd
from PIL import Image
PUBLIC=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','public'); CACHE=sys.argv[2]; os.makedirs(CACHE,exist_ok=True)
STORE='https://astrogeo-ard.s3.us-west-2.amazonaws.com/mars/mro/hirise/'
JEZERO="""
  ESP_022680_1985 ESP_022746_1985 ESP_023247_1985 ESP_023379_1985 ESP_023524_1985 ESP_036618_1985 ESP_037119_1985 ESP_037330_1990
  ESP_037396_1985 ESP_037607_1990 ESP_037752_1990 ESP_037818_1990 ESP_042315_1985 ESP_045994_1985 ESP_046060_1985 ESP_048842_1985
  ESP_048908_1985 ESP_052811_1985 ESP_053233_1985 ESP_053734_1985 ESP_053879_1985 ESP_053945_1985 ESP_055145_1985 ESP_055211_1985
  ESP_055290_1985 ESP_055435_1985 ESP_058574_1985 ESP_058640_1985 ESP_058930_1985 ESP_058996_1985 ESP_059352_1985 ESP_060130_1985
  ESP_060275_1985 ESP_061950_1990 ESP_061963_1990 ESP_062029_1990 ESP_062095_1990 ESP_062319_1985 ESP_062385_1990 ESP_062451_1990
  ESP_062530_1985 ESP_062662_1990 ESP_062741_1990 ESP_062952_1990 ESP_063387_1990 ESP_065431_1985 ESP_065985_1985 ESP_068294_1985
  ESP_068360_1985 ESP_068426_1985 ESP_068822_1985 ESP_071077_1985 ESP_073068_1985 ESP_073635_1985 ESP_073912_1985 ESP_077565_1985
  ESP_081956_1985 ESP_082945_1985 ESP_083301_1985 ESP_083512_1985 ESP_084448_1985 ESP_084883_1985 ESP_085582_1985 ESP_085714_1985
  ESP_085859_1985 ESP_086360_1985 ESP_087995_1985 ESP_088061_1985 ESP_088206_1985 ESP_088272_1985 ESP_088285_1985 ESP_088351_1985
  ESP_088417_1985 ESP_088562_1985 ESP_088707_1985 ESP_088773_1985 ESP_089208_1985 ESP_089485_1985 ESP_090474_1985 ESP_090619_1985
  ESP_090685_1985 ESP_092043_1985 ESP_092254_1985 ESP_092834_1985 ESP_093190_1985 ESP_093335_1985 ESP_093401_1985 ESP_093546_1985
  ESP_093691_1985 ESP_093981_1985 ESP_094047_1985 PSP_001820_1985 PSP_002387_1985 PSP_002743_1985 PSP_003442_1985 PSP_003798_1985
  PSP_004299_1985 PSP_007925_1990 PSP_008650_1990
""".split()
GALE="""
  ESP_011417_1755 ESP_011562_1755 ESP_011984_1755 ESP_012551_1750 ESP_012841_1750 ESP_017008_1750 ESP_018854_1755 ESP_018920_1755
  ESP_019698_1750 ESP_019988_1750 ESP_021610_1755 ESP_021900_1755 ESP_022111_1755 ESP_022467_1760 ESP_023034_1755 ESP_023957_1755
  ESP_024023_1755 ESP_024102_1755 ESP_024234_1755 ESP_024300_1755 ESP_024445_1750 ESP_024735_1755 ESP_025368_1755 ESP_025790_1750
  ESP_025935_1750 ESP_026001_1750 ESP_026146_1755 ESP_026357_1755 ESP_026924_1750 ESP_027135_1750 ESP_027201_1750 ESP_027557_1755
  ESP_027834_1755 ESP_027979_1750 ESP_028190_1755 ESP_028269_1755 ESP_028335_1755 ESP_028401_1755 ESP_028612_1755 ESP_028678_1755
  ESP_028823_1755 ESP_029034_1750 ESP_029390_1755 ESP_029746_1755 ESP_029957_1755 ESP_030102_1750 ESP_030168_1755 ESP_030247_1755
  ESP_030313_1755 ESP_030458_1750 ESP_030524_1755 ESP_030880_1750 ESP_031803_1750 ESP_031948_1750 ESP_032436_1755 ESP_033649_1750
  ESP_034572_1755 ESP_035350_1755 ESP_035772_1755 ESP_035917_1755 ESP_036128_1755 ESP_036194_1755 ESP_037117_1755 ESP_039280_1755
  ESP_040269_1755 ESP_040770_1755 ESP_041192_1750 ESP_042682_1755 ESP_043249_1750 ESP_043539_1755 ESP_044172_1755 ESP_045293_1755
  ESP_046137_1755 ESP_047416_1755 ESP_048774_1755 ESP_049552_1750 ESP_050897_1750 ESP_052176_1750 ESP_052387_1750 ESP_053165_1750
  ESP_053600_1750 ESP_053732_1750 ESP_056409_1750 ESP_056686_1750 ESP_057108_1750 ESP_058071_1750 ESP_058361_1750 ESP_060207_1750
  ESP_060418_1755 ESP_060840_1750 ESP_061117_1755 ESP_061750_1750 ESP_061961_1750 ESP_063530_1755 ESP_063886_1755 ESP_064519_1750
  ESP_065231_1755 ESP_065363_1755 ESP_065851_1750 ESP_069031_1750 ESP_073567_1750 ESP_075268_1755 ESP_076811_1750 ESP_078499_1755
  ESP_081677_1750 ESP_083233_1755 ESP_084235_1750 ESP_085237_1750 ESP_085725_1750 ESP_087149_1750 ESP_089351_1755 ESP_093333_1750
  ESP_093623_1750 PSP_001422_1750 PSP_001488_1750 PSP_001752_1750 PSP_003453_1750 PSP_008002_1750 PSP_009149_1750 PSP_009294_1750
  PSP_009505_1755 PSP_009571_1755 PSP_009650_1755 PSP_009716_1755 PSP_009861_1755 PSP_009927_1750 PSP_010283_1755 PSP_010573_1755
  PSP_010639_1755
""".split()
FOLDER={}   # the few not in uncontrolled/
TREK='https://trek.nasa.gov/tiles/Mars/EQ/%s/1.0.0/default/default028mm/13/%d/%d.png'
# box: west, south, east, north. mosaics: the sharp grey ones, first on top. mask: HiRISE cells, first level 13 column and row (hirise_mask.py)
# relief: slopes shift the pictures locally, not just as a whole. guide: how far tint may be expected to follow brightness, for pictures that
# overlap little and ground no picture covers (0: not at all). low, high: range of the stored ratio, as `tint` in public/sources.js
SITES={
  'jezero':dict(box=(77.2229,18.3068,77.584,18.6693),pictures=JEZERO,mosaics={'JEZ':'JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first_dd','NES':'NES_JEZ_MID_Visible_Mosaic_HiRISE_CTX_HRSC_GCS_MARS_07-10-2018'},
    mask=('hirise.png',11686,3245),relief=False,guide=0,low=.45,high=.70),
  'gale':dict(box=(137.1225,-4.9255,137.7298,-4.249),pictures=GALE,mosaics={'GAL':'curiosity_hirise_mosaic'},mask=('hirise-gale.png',14432,4289),relief=True,guide=.15,low=.30,high=.70)}
NAME=sys.argv[1]; SITE=SITES[NAME]; PICTURES=SITE['pictures']; MOSAIC=SITE['mosaics']; RELIEF=SITE['relief']; BOX=SITE['box']; MASK,MX,MY=SITE['mask']

def picture(p):
    n=p+'_COLOR'; f=f'{CACHE}/{n}.npz'
    if os.path.exists(f): return
    with rasterio.open(f"/vsicurl/{STORE}{FOLDER.get(p,'uncontrolled')}/{n}/{n}.tif") as d:
        t=d.transform; k=max(1,round(4/t.a)); a=d.read(out_shape=(3,d.height//k,d.width//k))
        np.savez(f+'.part.npz',a=a,t=np.array([t.a*d.width/a.shape[2],t.c,t.e*d.height/a.shape[1],t.f]),s=np.array([d.scales[0],d.offsets[0]])); os.rename(f+'.part.npz',f)
def grey(j):
    N,x,y=j; f=f'{CACHE}/{N}_{x}_{y}.png'
    if os.path.exists(f): return
    r=subprocess.run(['curl','-s','-m','30','--retry','2','-o',f+'.part','-w','%{http_code}',TREK%(MOSAIC[N],y,x)],capture_output=True,text=True)
    if r.stdout not in('200','404') or r.returncode: raise SystemExit(f'{j}: {r.stdout}')
    os.rename(f+'.part',f) if r.stdout=='200' else open(f,'wb').close()

D=360/2**22; X0,Y0=int((BOX[0]+180)/D)//256*256,int((90-BOX[3])/D)//256*256; X1,Y1=(int((BOX[2]+180)/D)//256+1)*256,(int((90-BOX[1])/D)//256+1)*256
W,H=X1-X0,Y1-Y0; Rm=3396190.
def ref(N):
    a=np.zeros((H,W),np.float32); ok=np.zeros((H,W),bool)
    for y in range(Y0//256,Y1//256):
        for x in range(X0//256,X1//256):
            f=f'{CACHE}/{N}_{x}_{y}.png'
            if not os.path.exists(f) or not os.path.getsize(f): continue
            t=np.asarray(Image.open(f).convert('RGBA')); s=np.s_[y*256-Y0:y*256-Y0+256,x*256-X0:x*256-X0+256]; a[s]=t[...,0]; ok[s]=t[...,3]==255
    return a,ok
def hp(q,ok,s=6):
    w=nd.gaussian_filter(ok.astype(np.float32),s)+1e-6; m=nd.gaussian_filter(np.where(ok,q,0),s)/w; d=np.where(ok,q-m,0); sd=np.sqrt(nd.gaussian_filter(d*d,s*3)/(nd.gaussian_filter(ok.astype(np.float32),s*3)+1e-6))+1e-6
    return np.where(ok,np.clip(d/sd,-3,3),0).astype(np.float32)
def grid(n,shift=None):
    """strip on the level 13 grid, padded; shift(y,x) gives where each map pixel is in the strip's own placing"""
    z=np.load(f'{CACHE}/{n}.npz'); a=z['a'].astype(np.float32); sx,ox,sy,oy=z['t']; ok=(a>0).all(0)
    lon0,lat0=[np.degrees(v/Rm) for v in(ox,oy)]; c0=(lon0%360+180)/D-X0; r0=(90-lat0)/D-Y0; kx,ky=[abs(np.degrees(v/Rm))/D for v in(sx,sy)]
    P=60; ya,yb=max(0,int(r0)-P),min(H,int(r0+a.shape[1]*ky)+P); xa,xb=max(0,int(c0)-P),min(W,int(c0+a.shape[2]*kx)+P)
    if ya>=yb or xa>=xb: return None
    yy,xx=np.mgrid[ya:yb,xa:xb].astype(np.float32); dy,dx=shift(yy,xx) if shift else (0,0)
    c=[(yy+dy+.5-r0)/ky-.5,(xx+dx+.5-c0)/kx-.5]
    good=nd.map_coordinates(nd.binary_erosion(ok,iterations=4).astype(np.float32),c,order=1)>.99
    s,o=z['s']; return (ya,yb,xa,xb),[np.where(good,nd.map_coordinates(b,c,order=1)*s+o,0) for b in a],good
with ThreadPoolExecutor(12) as pool:
    list(pool.map(picture,PICTURES)); list(pool.map(grey,[(N,x,y) for N in MOSAIC for y in range(Y0//256,Y1//256) for x in range(X0//256,X1//256)]))
_m=np.asarray(Image.open(f'{PUBLIC}/data/{MASK}'))[...,0]; _y=(np.arange(H)+Y0)//32-MY*8; _x=(np.arange(W)+X0)//32-MX*8
REAL=np.pad(_m,1)[np.clip(_y+1,0,_m.shape[0]+1)[:,None],np.clip(_x+1,0,_m.shape[1]+1)[None]]>0; TWO=len(MOSAIC)>1       # sharp cells of the last mosaic
A,AOK=ref(list(MOSAIC)[0]); AH=hp(A,AOK)
if TWO: BG,BOK=ref(list(MOSAIC)[1]); BOK&=REAL; BH=hp(BG,BOK)
else: AOK&=REAL; BOK=np.zeros_like(AOK); BH=None          # its coarser filler still helps to line pictures up
F=np.fft.rfft2
def fit(p):
    """robust smooth shift over a strip: quadratic along it, linear across"""
    p=p[p[:,4]>.3]
    if len(p)<4: return None
    med=np.median(p[:,2:4],0); p=p[(np.abs(p[:,2:4]-med)<(26 if RELIEF else 7)).all(1)]
    if len(p)<4: return None
    ym,yx,xm=p[:,0].mean(),max(200,np.ptp(p[:,0])/2),p[:,1].mean()
    f=lambda y,x:[np.ones_like(y),(y-ym)/yx,((y-ym)/yx)**2,(x-xm)/200]
    use=[0] if len(p)<12 else [0,1] if len(p)<25 else [0,1,2,3]; w=p[:,4]**2
    for _ in range(8):
        M=np.array(f(p[:,0],p[:,1])).T[:,use]; R=np.eye(len(use))*.3; R[0,0]=0
        c=[np.linalg.solve((M*w[:,None]).T@M+R,(M*w[:,None]).T@p[:,2+k]) for k in(0,1)]
        e=np.hypot(*[M@c[k]-p[:,2+k] for k in(0,1)]); w=p[:,4]**2/(1+(e/1.)**2)**2
    rest=None
    if RELIEF:                                                # what the smooth shift leaves, where neighbours agree on it
        left=np.stack([p[:,2+k]-M@c[k] for k in(0,1)],1); near=np.hypot(p[:,None,0]-p[None,:,0],p[:,None,1]-p[None,:,1])<110
        mid=np.array([np.median(left[n],0) for n in near]); ok=np.hypot(*(left-mid).T)<2.5; e=np.hypot(*(left-mid).T); rest=(p[ok,0],p[ok,1],left[ok],p[ok,4]**2)
        if ok.sum()<4: return None
    good=e<1.6
    return dict(rest=rest,ym=ym,yx=yx,xm=xm,use=use,c=c,n=len(p),rms=float(np.sqrt((e[good]**2).mean())) if good.any() else 9,share=float(good.mean()),ncc=float(np.median(p[:,4])))
def shifter(q):
    def s(y,x):
        f=[1,(y-q['ym'])/q['yx'],((y-q['ym'])/q['yx'])**2,(x-q['xm'])/200]; f[1]=np.clip(f[1],-1.15,1.15); f[2]=f[1]**2
        out=[-sum(q['c'][k][i]*f[u] for i,u in enumerate(q['use'])) for k in(0,1)]
        if q.get('rest') is None: return out
        py,px,left,w=q['rest']; gy,gx=y[::16,0],x[0,::16]; K=np.exp(-((gy[:,None,None]-py)**2+(gx[None,:,None]-px)**2)/(2*38**2))*w; t=K.sum(-1)
        at=[(y-y[0,0])/16,(x-x[0,0])/16]
        return [o-nd.map_coordinates((K*left[:,k]).sum(-1)/(t+.03),at,order=1,mode='nearest') for k,o in enumerate(out)]
    return s
def match(g,RH):
    (ya,yb,xa,xb),(ir,r,bg),ok=g; q=hp(r,ok); R=RH[ya:yb,xa:xb]; M=90
    if ((R!=0)&ok).sum()<15000: return None
    s=[2*v for v in q.shape]; cc=np.fft.irfft2(F(R,s)*np.conj(F(q,s)),s); w=np.roll(cc,(M,M),(0,1))[:2*M+1,:2*M+1]
    i=np.unravel_index(w.argmax(),w.shape); gy,gx=i[0]-M,i[1]-M; score=(w.max()-np.median(w))/(w.std()+1e-9)
    if score<9: return None
    B=64;S=26 if RELIEF else 12;pts=[]; Q=np.pad(q,S+B+M+1); Z0=np.pad(R,S+B+M+1); o=S+B+M+1; OK=np.pad(ok,o)
    for y in range(B//2,q.shape[0]-B//2,48):
        for x in range(B//2,q.shape[1]-B//2,44):
            a=np.s_[o+y-B:o+y+B,o+x-B:o+x+B]
            if OK[a].mean()<.45: continue
            T=Q[a]; Z=Z0[o+y-B+gy-S:o+y+B+gy+S,o+x-B+gx-S:o+x+B+gx+S]
            if Z.shape!=(2*B+2*S,)*2 or (Z[S:-S,S:-S][OK[a]]!=0).mean()<.7: continue
            cc=np.fft.irfft2(F(Z)*np.conj(F(T,Z.shape)),Z.shape)[:2*S+1,:2*S+1]; j=np.unravel_index(cc.argmax(),cc.shape); k=(j[0]-S,j[1]-S)
            if max(map(abs,k))>=S: continue
            sub=[]
            for ax in(0,1):
                l,h=[cc[tuple(j[z]+(d if z==ax else 0) for z in(0,1))] for d in(-1,1)]; sub.append(.5*(l-h)/(l-2*cc[j]+h-1e-9))
            zz=Z[j[0]:j[0]+2*B,j[1]:j[1]+2*B]*OK[a]; pts.append((y+ya+gy,x+xa+gx,gy+k[0]+sub[0],gx+k[1]+sub[1],(zz*T).sum()/np.sqrt((zz**2).sum()*(T**2).sum()+1e-9)))
    return fit(np.array(pts)) if len(pts)>3 else None
def one(n):
    # shift(map pixel) = map pixel minus the photo's own pixel, as grid() wants
    g=grid(n)
    if g is None or g[2].sum()<15000: return n,{}
    return n,{k:v for k,v in(('A',match(g,AH)),('B',match(g,BH) if TWO else None)) if v and v['n']>=7 and v['share']>.2 and v['ncc']>.35}

FT={}
def warp(a):
    global FT
    (n,k),FT=a; a=n,k; f=f'{CACHE}/warp_{n}_{k}.pkl'
    if os.path.exists(f): return pickle.load(open(f,'rb'))
    v=warp_(a); pickle.dump(v,open(f,'wb')); return v
def warp_(a):
    n,k=a; g=grid(n,shifter(FT[n][k]))
    if g is None: return None
    (ya,yb,xa,xb),(ir,r,bg),ok=g; ok=ok&(r>.004)&(bg>.002); L=np.where(ok,np.log(np.maximum(bg,1e-4)/np.maximum(r,1e-4)),0)
    w=nd.gaussian_filter(ok.astype(np.float32),1.2); L=np.where(ok,nd.gaussian_filter(L,1.2)/np.maximum(w,.05),0)
    d=np.minimum(nd.distance_transform_edt(np.pad(ok,1))[1:-1,1:-1],40)/40
    q=hp(r,ok); R=(AH if k=='A' else BH)[ya:yb,xa:xb]; m=ok&(R!=0); ncc=(q*R)[m].sum()/np.sqrt((q[m]**2).sum()*(R[m]**2).sum()+1e-9) if m.sum()>5000 else 0
    return n,k,(ya,yb,xa,xb),L.astype(np.float32),(d*ok).astype(np.float32),float(ncc)
def blur(z,sigma):
    if sigma<60: return nd.gaussian_filter(z,sigma)
    q=nd.gaussian_filter(z.reshape(H//8,8,W//8,8).mean((1,3)),sigma/8); yy,xx=np.mgrid[0:H,0:W].astype(np.float32); return nd.map_coordinates(q,[(yy-3.5)/8,(xx-3.5)/8],order=1,mode='nearest')
def curve(grey,c,ok):
    """the usual tint at each brightness, as a smooth lookup"""
    b=np.clip(grey/6,0,42).astype(int)[ok]; v=c[ok]; n=np.bincount(b,minlength=43); m=np.array([np.median(v[b==i]) if n[i]>30 else np.nan for i in range(43)]); g=np.isfinite(m)
    m=np.interp(np.arange(43),np.flatnonzero(g),m[g]); w=nd.gaussian_filter1d(n*1.+1,1.5,mode='nearest'); return nd.gaussian_filter1d(m*(n+1.),1.5,mode='nearest')/w
follow=lambda grey,t: np.interp(grey/6-.5,np.arange(43),t).astype(np.float32)
def mix(S,P,q8=1):
    num=np.zeros((H//q8,W//q8),np.float32);den=num.copy()
    for s in S:
        ya,yb,xa,xb=s[2]; q=apply(s,P[s[0]]); w=s[4]*max(.05,s[5])**2; num[ya:yb,xa:xb]+=q*w; den[ya:yb,xa:xb]+=w
    return num/np.maximum(den,1e-6),den
def basis(s):
    ya,yb,xa,xb=s[2]; k=s[6] if len(s)>6 else 1; y=(np.arange(ya,yb)[:,None]*k-H/2)/(H/2); x=(np.arange(xa,xb)[None]*k-(xa+xb)*k/2)/150
    return y.astype(np.float32),x.astype(np.float32)
def apply(s,p): y,x=basis(s); return s[3]*p[0]+p[1]+p[2]*y+p[3]*x

if __name__=='__main__':
    t0=time.time()
    kept=f'{CACHE}/fits_{NAME}.pkl'                            # delete this and warp_* after changing how pictures are lined up
    if os.path.exists(kept): FT=pickle.load(open(kept,'rb'))
    else:
        with Pool() as p: FT=dict(p.imap_unordered(one,[q+'_COLOR' for q in PICTURES]))
        pickle.dump(FT,open(kept,'wb'))
    if TWO: d=np.median([[o['A']['c'][k][0]-o['B']['c'][k][0] for k in(0,1)] for o in FT.values() if len(o)==2 and all(q['share']>.5 and len(q['use'])==4 for q in o.values())],0); print('one mosaic against the other, px',d)
    for o in FT.values() if TWO else ():                      # placed on one mosaic only: carry it over to the other
        if len(o)==1:
            k=next(iter(o)); v=copy.deepcopy(o[k]); s=1 if k=='B' else -1
            for q in(0,1): v['c'][q][0]+=s*d[q]
            o['A' if k=='B' else 'B']=v
    jobs=[(n,k) for n,o in sorted(FT.items()) for k in o]; print('lined up',len({n for n,k in jobs}),'of',len(PICTURES),round(time.time()-t0),'s',flush=True)
    with Pool() as p: S=[r for r in p.imap_unordered(warp,[(j,FT) for j in jobs],chunksize=2) if r]
    print(len(S),'warped',round(time.time()-t0),'s; match after lining up',np.percentile([s[5] for s in S],[0,10,50,90]).round(2),flush=True)
    S=[s for s in S if s[5]>.15]; full=S; K=8
    def small(s):
        ya,yb,xa,xb=s[2]; a,b=(-ya)%K,(-xa)%K; L=nd.uniform_filter(s[3]*(s[4]>0),5)/np.maximum(nd.uniform_filter((s[4]>0).astype(np.float32),5),.04)
        L=L[a::K,b::K]; w=(s[4]*nd.minimum_filter(s[4]>0,5))[a::K,b::K]; y,x=(ya+a)//K,(xa+b)//K; return s[0],s[1],(y,y+L.shape[0],x,x+L.shape[1]),L,w,s[5],K
    S=[small(s) for s in S]
    # one correction per photo, the same for both placings
    med={}; 
    for s in S: med.setdefault(s[0],[]).append(np.median(s[3][s[4]>.3]))
    M0=np.median([np.mean(v) for v in med.values()]); P={n:np.array([1,M0-np.mean(v),0,0]) for n,v in med.items()}; SA=[s for s in S if s[1]=='A']; SB=[s for s in S if s[1]=='B']
    print('raw ratio per photo',np.exp(np.percentile([np.mean(v) for v in med.values()],[0,10,50,90,100])).round(3))
    GUIDE=SITE['guide']; G8=A.reshape(H//K,K,W//K,K).mean((1,3))
    def spread(S):
        c,_=mix(S,P,K); e=[]
        for s in S:
            ya,yb,xa,xb=s[2]; m=s[4]>.3; e.append(np.abs(apply(s,P[s[0]])-c[ya:yb,xa:xb])[m])
        return np.concatenate(e).mean()
    for it in range(40):
        if it in(0,10,39): print('disagreement',it,[spread(q).round(4) for q in(SA,SB) if q],flush=True)
        ref={'A':mix(SA,P,K),'B':mix(SB,P,K)}; new={}
        if GUIDE: usual=follow(G8,curve(G8,ref['A'][0],ref['A'][1]>.3))
        for n in P:
            AA=np.zeros((4,4));bb=np.zeros(4)
            for s in S:
                if s[0]!=n: continue
                c,den=ref[s[1]]; ya,yb,xa,xb=s[2]; w0=s[4]*max(.05,s[5])**2; cur=apply(s,P[n]); y,x=basis(s)
                rest=den[ya:yb,xa:xb]-w0; m=(rest>.05)&(s[4]>.1)
                if m.sum()<60: continue
                o=(c[ya:yb,xa:xb]*den[ya:yb,xa:xb]-cur*w0)[m]/rest[m]          # what the other photos say
                l0=np.mean(s[3][m]); V=np.stack([s[3][m],np.ones(m.sum()),np.broadcast_to(y,m.shape)[m],np.broadcast_to(x,m.shape)[m]],1).astype(np.float64); AA+=V.T@V/100; bb+=V.T@o/100
            if GUIDE:
                s=next(s for s in S if s[0]==n); ya,yb,xa,xb=s[2]; y,x=basis(s); m=s[4]>.1; V=np.stack([s[3][m],np.ones(m.sum()),np.broadcast_to(y,m.shape)[m],np.broadcast_to(x,m.shape)[m]],1).astype(np.float64)
                AA+=GUIDE*V.T@V/100; bb+=GUIDE*V.T@usual[ya:yb,xa:xb][m]/100
            if AA[1,1]==0: new[n]=P[n]; continue
            l0=AA[0,1]/AA[1,1]; T=np.array([1,M0-l0,0,0.])                    # pull toward a plain offset
            C=np.zeros((4,4)); v=np.array([1,-l0,0,0]); C+=.12*np.outer(v,v)+np.diag([0,0,.12,.12]); 
            # penalise gain about the photo's own mean so it stays apart from the offset
            Rg=np.zeros((4,4)); Rg[0,0]=.12; Rg[2,2]=.12; Rg[3,3]=.12
            if GUIDE: Rg*=12
            new[n]=np.linalg.solve(AA+Rg+np.eye(4)*1e-6,bb+Rg@np.array([1,0,0,0])); new[n][0]=np.clip(new[n][0],.6,1.7)
        g=np.exp(np.mean([np.log(p[0]) for p in new.values()])); sh=np.mean([np.mean(apply(s,new[s[0]])[s[4]>.3]) for s in S])
        for n in new: q=new[n]; q=np.array([q[0]/g,(q[1]-sh)/g+M0,q[2]/g,q[3]/g]); P[n]=.35*P[n]+.65*q
    pr=np.array(list(P.values())); print('gain',np.percentile(pr[:,0],[0,10,50,90,100]).round(2),'slopes',np.abs(pr[:,2:]).max(0).round(3))
    odd=[n for n in P if not .55<P[n][0]<1.8]; print('left out',odd); full=[s for s in full if s[0] not in odd]
    outs=[]; print('solved',round(time.time()-t0),'s',flush=True); SA=[s for s in full if s[1]=='A']; SB=[s for s in full if s[1]=='B']
    for X in(SA,SB):
        c,den=mix(X,P); cov=np.zeros((H,W),np.float32)
        for s in X: ya,yb,xa,xb=s[2]; cov[ya:yb,xa:xb]=np.maximum(cov[ya:yb,xa:xb],s[4])
        outs.append((c,cov))
    a=AOK&(outs[0][1]>0); c=np.where(AOK,outs[0][0],outs[1][0]); cov=np.where(AOK,outs[0][1],np.where(BOK,outs[1][1],0))
    any_=AOK|BOK; print('ratio',np.exp(np.percentile(c[cov>.2],[.1,1,50,99,99.9])).round(3),'from photos',(cov>0)[AOK|BOK].mean().round(3)); raw=cov>0
    # Sharp ground that no color picture covers takes the tint around it: a smooth average, near neighbours counting most
    # Where tint follows brightness, only the difference from the usual tint is averaged
    base=follow(nd.gaussian_filter(A,1.2),curve(A[::4,::4],c[::4,::4],raw[::4,::4])) if GUIDE else 0; c=np.where(raw,c-base,0)
    num=den=0
    for sigma,part in((12,1),(40,1e-2),(120,1e-4),(360,1e-6)):
        num=num+part*blur(np.where(raw,c,0).astype(np.float32),sigma); den=den+part*blur(raw.astype(np.float32),sigma)
    c=np.where(raw,c,num/np.maximum(den,1e-12))+base; keep=any_; print('tint guessed on',(any_&~raw)[any_].mean().round(3),'of the sharp ground')
    np.savez(f'{CACHE}/tint_{NAME}.npz',c=c.astype(np.float32),raw=raw,any=any_)
    edge=np.clip(nd.distance_transform_edt(np.pad(keep,1))[1:-1,1:-1]/6,0,1); cov=edge*keep

    # ---- Tiles
    LO,HI=np.log(SITE['low']),np.log(SITE['high']); O=f'{PUBLIC}/tiles/{NAME}'; c=np.where(np.isfinite(c),c,M0).astype(np.float32); cov=cov.astype(np.float32)
    for L in(13,12,11,10,9,8):
        k=2**(13-L); x0,y0=X0//256//k*k,Y0//256//k*k; px,py=X0-x0*256,Y0-y0*256; n=256*k
        Hh=-(-(py+c.shape[0])//n)*n; Ww=-(-(px+c.shape[1])//n)*n
        C=np.pad(c,((py,Hh-py-c.shape[0]),(px,Ww-px-c.shape[1])),mode='edge'); V=np.pad(cov,((py,Hh-py-c.shape[0]),(px,Ww-px-c.shape[1])))
        f=lambda a:a.reshape(Hh//k,k,Ww//k,k).mean((1,3)); C,V=f(C),f(V)
        i=np.clip(np.round((C-LO)/(HI-LO)*255),0,255).astype(np.uint8); v=np.round(V*255).astype(np.uint8); i=np.where(nd.maximum_filter(v,5)>0,i,int((M0-LO)/(HI-LO)*255)).astype(np.uint8)
        def w(q):
            r,s=q; a=np.dstack([i,v,np.zeros_like(i)])[r*256:r*256+256,s*256:s*256+256]; p=f'{O}/{L}/{y0//k+r}'; os.makedirs(p,exist_ok=True); p+=f'/{x0//k+s}.webp'; Image.fromarray(a).save(p,lossless=True,quality=60,method=4); return os.path.getsize(p)
        a3=[(r,s) for r in range(Hh//n) for s in range(Ww//n)]
        with ThreadPoolExecutor(4) as p: b=list(p.map(w,a3))
        print(L,len(b),'tiles',round(sum(b)/1e6,2),'MB; rows',y0//k,'cols',x0//k)
    m=Image.open(f'{PUBLIC}/data/{MASK}').convert('RGB'); a=np.asarray(m).copy(); a[...,2]=0; cc=cov.reshape(cov.shape[0]//32,32,-1,32).mean((1,3))>.5
    r,s=Y0//32-MY*8,X0//32-MX*8; print('at',r,s,cc.shape,a.shape)
    ra,sa=max(0,r),max(0,s); rb,sb=min(a.shape[0],r+cc.shape[0]),min(a.shape[1],s+cc.shape[1]); a[ra:rb,sa:sb,2]=cc[ra-r:rb-r,sa-s:sb-s]*255
    Image.fromarray(a).save(f'{PUBLIC}/data/{MASK}',optimize=True)
