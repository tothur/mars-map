"""Lines each photo up, slope by slope. Results are kept per photo in fit/, so it can be stopped and started"""
import os; os.environ['OMP_NUM_THREADS']='1'
import sys,glob,pickle,time,json,numpy as np
from scipy import ndimage as nd
from multiprocessing import Pool
from common import *
site=sys.argv[1]; X0,Y0,W,H=grid(site); RH=np.load(f'hp_{site}.npy',mmap_mode='r'); import scipy.fft as sf; F=lambda a,s=None:sf.rfft2(a,s); IF=lambda a,s:sf.irfft2(a,s)
def hp(q,ok,s=6):
    k=ok.astype(np.float32); d=np.where(ok,q-nd.gaussian_filter(np.where(ok,q,0),s)/(nd.gaussian_filter(k,s)+1e-6),0); sd=np.sqrt(nd.gaussian_filter(d*d,s*3)/(nd.gaussian_filter(k,s*3)+1e-6))+1e-6; return np.where(ok,np.clip(d/sd,-3,3),0).astype(np.float32)
def place(z):
    sx,ox,sy,oy=z['t']; lo,la=[np.degrees(v/Rm) for v in(ox,oy)]; return (turn(lo)+180)/D-X0,(90-la)/D-Y0,*[abs(np.degrees(v/Rm))/D for v in(sx,sy)]
def spot(z,Y,X):
    """grid pixels, counted from the corner, to rows and columns of the picture as it is kept in pic/"""
    if 'polar' not in z or not z['polar']: c0,r0,kx,ky=place(z); return (Y-r0)/ky,(X-c0)/kx
    sx,ox,sy,oy=z['t']; x,y=polar_xy((X+X0)*D-180,90-(Y+Y0)*D); return (y-oy)/sy,(x-ox)/sx
def extent(z):
    h,w=z['a'].shape[1:]
    if 'polar' not in z or not z['polar']: c0,r0,kx,ky=place(z); return r0,r0+h*ky,c0,c0+w*kx
    sx,ox,sy,oy=z['t']; a=(z['a']>0).all(0)[::16,::16]; i,j=np.nonzero(a); lo,la=polar_ll(ox+sx*(j*16+8),oy+sy*(i*16+8)); x=(turn(lo)+180)/D-X0; y=(90-la)/D-Y0; return y.min()-20,y.max()+20,x.min()-50,x.max()+50
def load(n,shift=None,bands=(0,),P=60):
    z=np.load(f'pic/{n}.npz'); a=z['a']; top,foot,west,east=extent(z)
    ya,yb=max(0,int(top)-P),min(H,int(foot)+P); xa,xb=max(0,int(west)-P),min(W,int(east)+P)
    if yb-ya<80 or xb-xa<80: return None
    ok=nd.binary_erosion((a>0).all(0),iterations=4).astype(np.float32); yy,xx=np.mgrid[ya:yb,xa:xb].astype(np.float32); dy,dx=shift(yy,xx) if shift else (0,0)
    c=[v-.5 for v in spot(z,yy.astype(np.float64)+dy+.5,xx.astype(np.float64)+dx+.5)]; good=nd.map_coordinates(ok,c,order=1)>.99; s,o=z['s']
    return (ya,yb,xa,xb),[np.where(good,nd.map_coordinates(a[b].astype(np.float32),c,order=1)*s+o,0) for b in bands],good
os.makedirs('fit',exist_ok=True)
def match(n):
    f=f'fit/{site}_{n}.pkl'
    if os.path.exists(f): return pickle.load(open(f,'rb'))
    v=match_(n); pickle.dump(v,open(f+'.p','wb')); os.rename(f+'.p',f); return v
def match_(n):
    try: g=load(n)
    except Exception as e: return n,None,str(e)[:60]
    if g is None or g[2].sum()<20000: return n,None,'outside'
    (ya,yb,xa,xb),(r,),ok=g; Z=SITES[site].get('bin',1); M=90//Z
    if Z>1:                                                        # bland ground: averaged over Z by Z pixels first, which leaves less noise and makes each block Z times wider
        y2,x2=-(-ya//Z)*Z,-(-xa//Z)*Z; hh,ww=(yb-y2)//Z,(xb-x2)//Z; f=lambda v:v[:hh*Z,:ww*Z].reshape(hh,Z,ww,Z).mean((1,3)); r,ok=f(r[y2-ya:,x2-xa:]),f(ok[y2-ya:,x2-xa:].astype(np.float32))>.99
        q=hp(r,ok); R=f(np.asarray(np.load(f'ref_{site}.npy',mmap_mode='r')[y2:y2+hh*Z,x2:x2+ww*Z]).astype(np.float32)); R=hp(R,R>0); ya,xa=y2//Z,x2//Z
    else: q=hp(r,ok); R=np.asarray(RH[ya:yb,xa:xb]).astype(np.float32)/42
    h2=lambda v:v[:v.shape[0]//2*2,:v.shape[1]//2*2].reshape(v.shape[0]//2,2,v.shape[1]//2,2).mean((1,3)); R2,q2=h2(R),h2(q); s=[sf.next_fast_len(v+M,True) for v in q2.shape]
    cc=IF(F(R2,s)*np.conj(F(q2,s)),s); m2=M//2; w=np.roll(cc,(m2,m2),(0,1))[:2*m2+1,:2*m2+1]; i=np.unravel_index(w.argmax(),w.shape); gy,gx=2*(int(i[0])-m2),2*(int(i[1])-m2); score=float((w.max()-np.median(w))/(w.std()+1e-9))
    if score<8: return n,None,f'score {score:.1f}'
    B,S=64,26; o=S+B+M+1; Q,Z0,OK=np.pad(q,o),np.pad(R,o),np.pad(ok,o); p=[]
    for y in range(B//2,q.shape[0]-B//2,72//Z):
        for x in range(B//2,q.shape[1]-B//2,72//Z):
            a=np.s_[o+y-B:o+y+B,o+x-B:o+x+B]
            if OK[a].mean()<.45: continue
            T=Q[a]; G=Z0[o+y-B+gy-S:o+y+B+gy+S,o+x-B+gx-S:o+x+B+gx+S]
            if G.shape!=(2*B+2*S,)*2: continue
            cc=IF(F(G)*np.conj(F(T,G.shape)),G.shape)[:2*S+1,:2*S+1]; j=np.unravel_index(cc.argmax(),cc.shape); k=(j[0]-S,j[1]-S)
            if max(map(abs,k))>=S: continue
            sub=[]
            for ax in(0,1):
                l,h=[cc[tuple(j[z]+(d if z==ax else 0) for z in(0,1))] for d in(-1,1)]; sub.append(.5*(l-h)/(l-2*cc[j]+h-1e-9))
            zz=G[j[0]:j[0]+2*B,j[1]:j[1]+2*B]*OK[a]; p.append((y+ya+gy,x+xa+gx,gy+k[0]+sub[0],gx+k[1]+sub[1],(zz*T).sum()/np.sqrt((zz**2).sum()*(T**2).sum()+1e-9)))
    p=np.array(p)
    if len(p): p[:,:4]*=Z
    if len(p)<4: return n,None,'few'
    N=len(p); p=p[p[:,4]>.25]
    if len(p)<4: return n,None,'weak'
    med=np.median(p[:,2:4],0); p=p[(np.abs(p[:,2:4]-med)<26*Z).all(1)]; near=np.hypot(p[:,None,0]-p[None,:,0],p[:,None,1]-p[None,:,1])<130
    mid=np.array([np.median(p[a,2:4],0) for a in near]); good=(np.hypot(*(p[:,2:4]-mid).T)<3)&(near.sum(1)>3); q=p[good]
    if len(q)<4: return n,None,'scattered'
    return n,dict(pts=q.astype(np.float32),share=len(q)/N,ncc=float(np.median(q[:,4])),med=med,rms=float(np.sqrt((np.hypot(*(p[:,2:4]-mid)[good].T)**2).mean()))),'ok'
if __name__=='__main__':
    w,s,e,n=BOXES[site]; J=[]
    for x,c,g in json.load(open('foot.json')):
        c=np.array(c); c[:,0]=turn(c[:,0])
        if 'RED' in x and np.ptp(c[:,0])<1 and c[:,0].max()>w and c[:,0].min()<e and c[:,1].max()>s and c[:,1].min()<n: J.append(x.rstrip('/').split('/')[-1])
    J=sorted(set(J)); t=time.time()
    with Pool(4) as p: R=list(p.imap_unordered(match,J))
    pickle.dump({a:b for a,b,c in R},open(f'fit_{site}.pkl','wb')); ok=[b for a,b,c in R if b]
    print(site,len(J),'ok',len(ok),round(time.time()-t),'s; share',np.percentile([b['share'] for b in ok],[0,10,50]).round(2),'ncc',np.percentile([b['ncc'] for b in ok],[0,10,50]).round(2),'rms px',np.percentile([b['rms'] for b in ok],[50,90,100]).round(2)); print([(a,c) for a,b,c in R if not b][:25])
