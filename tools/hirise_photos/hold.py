"""Hides known color and guesses it again from the rest, to see how good the guess is where no photo has color"""
import sys,numpy as np
from scipy import ndimage as nd
from common import *
site=sys.argv[1]; LO,HI=SITES[site]['low'],SITES[site]['high']; z=np.load(f'tint_{site}.npz'); c,raw,any_=z['c'][::4,::4],z['raw'][::4,::4],z['any'][::4,::4]; g=np.load(f'ref_{site}.npy',mmap_mode='r')[::8,::8].astype(np.float32)
lab,n=nd.label(nd.binary_opening(raw&any_,iterations=2)); rng=np.random.default_rng(3); H,W=c.shape; E=[];F=[]
def curve(g,c,ok):
    b=np.clip(g/6,0,42).astype(int)[ok]; v=c[ok]; n=np.bincount(b,minlength=43); m=np.array([np.median(v[b==i]) if n[i]>30 else np.nan for i in range(43)]); q=np.isfinite(m); m=np.interp(np.arange(43),np.flatnonzero(q),m[q]); return nd.gaussian_filter1d(m*(n+1.),1.5,mode='nearest')/nd.gaussian_filter1d(n+1.,1.5,mode='nearest')
for t in range(6):
    hide=np.zeros((H,W),bool)
    for _ in range(min(60,H*W//55000)): y,x=rng.integers(0,H),rng.integers(0,W); hide[max(0,y-100):y+100,max(0,x-55):x+55]=True      # 8 km tall, 4.4 km wide
    k=raw&~hide; base=np.interp(g/6-.5,np.arange(43),curve(g,c,k)).astype(np.float32); d=np.where(k,c-base,0); a=b=0
    for s,p in((3/2,1),(5,1e-2),(15,1e-4),(50,1e-6),(125,1e-9)): a=a+p*nd.gaussian_filter(d,s); b=b+p*nd.gaussian_filter(k.astype(np.float32),s)
    q=a/np.maximum(b,1e-14)+base; m=hide&raw&any_; E.append(np.abs(q-c)[m]); F.append(np.abs(np.median(c[k])-c)[m])
E,F=[np.concatenate(v)*255*.55/1 for v in(E,F)]                 # log ratio to steps of green at mid brightness (about 140 of 255)
print(site,'hidden and guessed: typical error',np.median(E).round(2),'95%',np.percentile(E,95).round(1),'99%',np.percentile(E,99).round(1),'| one flat tint would give',np.median(F).round(2),np.percentile(F,95).round(1))
