"""Evens out the tint of all color photos, around the color bake_hirise_color.py made, which stays as it is"""
import os; os.environ['OMP_NUM_THREADS']='1'
import sys,pickle,time,glob,numpy as np
from multiprocessing import Pool
from PIL import Image
site=sys.argv[1]; sys.argv=['reg.py',site]
from reg import *; from field import shifter
LO,HI=SITES[site]['low'],SITES[site]['high']; LO,HI=np.log(LO),np.log(HI); GUIDE=.15; H2,W2=H//2,W//2; K=4; OUT=f'tint_{site}'
FIT={k:v for k,v in pickle.load(open(f'fit_{site}.pkl','rb')).items() if v}
def core():
    """the color already in the app, at 10 m"""
    c=np.zeros((H,W),np.float32); k=np.zeros((H,W),np.float32); src='old_'+site
    for f in glob.glob(f'{src}/*/*.webp'):
        r,q=f.split('/')[-2:]; y,x=int(r)*256-Y0,int(q[:-5])*256-X0; t=np.asarray(Image.open(f).convert('RGB')).astype(np.float32); c[y:y+256,x:x+256]=LO+t[...,0]/255*(HI-LO); k[y:y+256,x:x+256]=t[...,1]/255
    return c,k
half=lambda a:a.reshape(a.shape[0]//2,2,a.shape[1]//2,2).mean((1,3))
def warp(n):
    try:
        z=np.load(f'pic/{n}.npz')
        if z['a'].shape[0]<3: return None
        g=load(n,shifter(FIT[n.replace('COLOR','RED')],W,H),(1,2),P=8)
    except Exception as e: return n,str(e)[:60]
    if g is None: return None
    (ya,yb,xa,xb),(r,b),ok=g; ok&=(r>.004)&(b>.002); ya2,xa2=ya+ya%2,xa+xa%2; a=(ya2-ya,xa2-xa); hh,ww=(ok.shape[0]-a[0])//2*2,(ok.shape[1]-a[1])//2*2; cut=lambda v:v[a[0]:a[0]+hh,a[1]:a[1]+ww]
    r,b,ok=cut(r),cut(b),cut(ok); m=half(ok.astype(np.float32))>.99
    if m.sum()<2000: return None
    L=np.where(m,np.log(np.maximum(half(b),1e-4)/np.maximum(half(r),1e-4)),0); k=nd.gaussian_filter(m.astype(np.float32),.8); L=np.where(m,nd.gaussian_filter(L,.8)/np.maximum(k,.05),0)
    d=np.minimum(nd.distance_transform_edt(np.pad(m,1))[1:-1,1:-1],20)/20; w=d*m*max(.1,FIT[n.replace('COLOR','RED')]['ncc'])**2
    return n,(ya2//2,ya2//2+L.shape[0],xa2//2,xa2//2+L.shape[1]),L.astype(np.float32),w.astype(np.float32)
def small(s):
    n,(ya,yb,xa,xb),L,w=s; a,b=(-ya)%K,(-xa)%K; m=(w>0).astype(np.float32); q=nd.uniform_filter(L*m,3)/np.maximum(nd.uniform_filter(m,3),.1); L,w=q[a::K,b::K],(w*nd.minimum_filter(m,3))[a::K,b::K]; y,x=(ya+a)//K,(xa+b)//K; return n,(y,y+L.shape[0],x,x+L.shape[1]),L,w
def curve(g,c,ok):
    b=np.clip(g/6,0,42).astype(int)[ok]; v=c[ok]; n=np.bincount(b,minlength=43); m=np.array([np.median(v[b==i]) if n[i]>30 else np.nan for i in range(43)]); q=np.isfinite(m); m=np.interp(np.arange(43),np.flatnonzero(q),m[q]); return nd.gaussian_filter1d(m*(n+1.),1.5,mode='nearest')/nd.gaussian_filter1d(n+1.,1.5,mode='nearest')
follow=lambda g,t:np.interp(g/6-.5,np.arange(43),t).astype(np.float32)
def basis(b,k): ya,yb,xa,xb=b; return ((np.arange(ya,yb)[:,None]*k-H2/2)/(H2/2)).astype(np.float32),((np.arange(xa,xb)[None]*k-(xa+xb)*k/2)/75).astype(np.float32)
def apply(L,b,p,k): y,x=basis(b,k); return L*p[0]+p[1]+p[2]*y+p[3]*x
if __name__=='__main__':
    t0=time.time(); names=sorted(f[4:-4] for f in glob.glob('pic/*_COLOR.npz') if f[4:-4].replace('COLOR','RED') in FIT)
    with Pool(4) as p: R=[r for r in p.imap_unordered(warp,names,chunksize=2) if r]
    bad=[r for r in R if isinstance(r[1],str)]; full=[r for r in R if not isinstance(r[1],str)]; print(site,'color photos',len(full),'failed',bad[:4],round(time.time()-t0),'s',flush=True)
    c13,k13=core(); C2,K2=half(c13*k13)/np.maximum(half(k13),1e-6),half(k13); C2[K2<.5]=0; K2=np.where(K2>.99,1,0)*np.minimum(nd.distance_transform_edt(K2>.99),20)/20; K2=K2.astype(np.float32)
    ref2=half(np.load(f'ref_{site}.npy').astype(np.float32)); G8=ref2.reshape(H2//K,K,W2//K,K).mean((1,3)); S=[small(s) for s in full]; C8,K8=C2[::K,::K],K2[::K,::K]
    med={s[0]:np.median(s[2][s[3]>.02]) if (s[3]>.02).any() else np.nan for s in S}; keep=[i for i,s in enumerate(S) if np.isfinite(med[s[0]])]; S=[S[i] for i in keep]; full=[full[i] for i in keep]
    M0=float(np.median(C8[K8>0]) if (K8>0).any() else np.median(list(med.values()))+SITES[site].get('tone',0)); P={s[0]:np.array([1,M0-med[s[0]],0,0]) for s in S}; print('ratio per photo',np.exp(np.percentile(list(med.values()),[5,50,95])).round(3),'core',np.exp(M0).round(3))
    def mix(S,k,shape,cc,kk):
        num=cc*kk*3; den=kk*3.
        for n,b,L,w in S: ya,yb,xa,xb=b; num[ya:yb,xa:xb]+=apply(L,b,P[n],k)*w; den[ya:yb,xa:xb]+=w
        return num/np.maximum(den,1e-6),den
    for it in range(60):
        c,den=mix(S,K*1,None,C8,K8)
        if it in(0,15,59): e=np.concatenate([np.abs(apply(L,b,P[n],K)-c[b[0]:b[1],b[2]:b[3]])[w>.02] for n,b,L,w in S]); print('disagreement',it,e.mean().round(4),flush=True)
        usual=follow(G8,curve(G8,c,den>.02)); new={}
        for n,b,L,w in S:
            ya,yb,xa,xb=b; cur=apply(L,b,P[n],K); y,x=basis(b,K); rest=den[ya:yb,xa:xb]-w; m=(rest>.01)&(w>.01); V=lambda m:np.stack([L[m],np.ones(m.sum()),np.broadcast_to(y,m.shape)[m],np.broadcast_to(x,m.shape)[m]],1).astype(np.float64); A=np.zeros((4,4)); B=np.zeros(4)
            if m.sum()>40: o=(c[ya:yb,xa:xb]*den[ya:yb,xa:xb]-cur*w)[m]/rest[m]; v=V(m); A+=v.T@v/100; B+=v.T@o/100
            m=w>.01; v=V(m); A+=GUIDE*v.T@v/100; B+=GUIDE*v.T@usual[ya:yb,xa:xb][m]/100
            l0=A[0,1]/A[1,1]; q=np.array([1,-l0,0,0]); Rg=np.outer(q,q)*0; Rg[0,0]=1.4*max(1,A[1,1]/40)*.05; Rg[2,2]=Rg[3,3]=1.4*max(1,A[1,1]/40)
            z=np.linalg.solve(A+Rg+np.eye(4)*1e-6,B+Rg@np.array([1,0,0,0])); z[0]=np.clip(z[0],.6,1.7); new[n]=z
        for n in new: P[n]=.4*P[n]+.6*new[n]
    pr=np.array(list(P.values())); print('gain',np.percentile(pr[:,0],[0,10,50,90,100]).round(2),'slopes',np.abs(pr[:,2:]).max(0).round(2))
    c,den=mix(full,1,None,C2,K2); raw=den>.005; pk=pickle.load(open(f'pick_{site}.pkl','rb')); any_=np.kron(pk['core']|(pk['idx']>0),np.ones((4,4),bool)); 
    base=follow(nd.gaussian_filter(ref2,.8),curve(ref2[::3,::3],c[::3,::3],raw[::3,::3])); d=np.where(raw,c-base,0).astype(np.float32); num=0;dn=0
    def blur(z,s): q=nd.gaussian_filter(z.reshape(H2//8,8,W2//8,8).mean((1,3)),s/8); return nd.zoom(q,8,order=1,grid_mode=True,mode='nearest')
    for s,part in((6,1),(20,1e-2),(60,1e-4),(200,1e-6),(500,1e-9)): f=(lambda z:nd.gaussian_filter(z,s)) if s<30 else (lambda z:blur(z,s)); num=num+part*f(d); dn=dn+part*f(raw.astype(np.float32))
    c=np.where(raw,c,num/np.maximum(dn,1e-14)+base).astype(np.float32); print('tint guessed on',(any_&~raw).sum()/any_.sum(),'of sharp ground; ratio',np.exp(np.percentile(c[any_],[.1,1,50,99,99.9])).round(3),round(time.time()-t0),'s')
    np.savez(OUT,c=c,raw=raw,any=any_,M0=M0); pickle.dump(P,open(f'tintfit_{site}.pkl','wb'))
