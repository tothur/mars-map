"""The fewest photos that cover the ground around the sharp mosaic, and which one shows at each cell"""
import sys,pickle,numpy as np
from scipy import ndimage as nd
from common import *
site=sys.argv[1]; X0,Y0,W,H=grid(site); S=pickle.load(open(f'cover_{site}.pkl','rb')); real=np.load(f'real_{site}.npy',mmap_mode='r'); h,w=H//8,W//8
core=np.asarray(real[::8,::8]); core=nd.binary_erosion(core,iterations=3); have=core.copy(); km=(8*D*np.pi/180*Rm/1000)**2*KM(site)
FIT=pickle.load(open(f'fit_{site}.pkl','rb')); S=[s for s in S if (s[4]>.3 or SITES[site].get('bin') and len(FIT[s[0]]['pts'])>=40) and FIT[s[0]]['share']>.05 and s[0] not in SITES[site].get('skip',())]; inner=nd.binary_dilation(core,iterations=12); chosen=[]
def put(s,a,f): (y,x),c=s[1],s[2]; q=a[y:y+c.shape[0],x:x+c.shape[1]]; return f(q,c)
E_=[nd.binary_erosion(s[2],iterations=4) for s in S]
def gain(i): s=S[i]; (y,x),c=s[1],E_[i]; q=have[max(0,y):y+c.shape[0],x:x+c.shape[1]]; return (c&~q).sum()*km*(1.25 if s[5]<.3 else 1)*(.5+s[4])
left=set(range(len(S)))
while left:
    g={i:gain(i) for i in left}; i=max(g,key=g.get)
    if g[i]<2: break
    left.discard(i); chosen.append(i); s=S[i]; (y,x),c=s[1],E_[i]; have[y:y+c.shape[0],x:x+c.shape[1]]|=c
idx=np.zeros((h,w),np.uint8); depth=np.zeros((h,w),np.float32)
for n,i in enumerate(chosen):                                  # where photos overlap, each cell takes the one it lies deepest in
    s=S[i]; (y,x),c=s[1],s[2]; d=nd.distance_transform_edt(np.pad(c,1))[1:-1,1:-1]*(.6+s[4])*(d2:=1.3 if s[5]<.3 else 1); d[~E_[i]]=0; q=depth[y:y+c.shape[0],x:x+c.shape[1]]; b=d>q; idx[y:y+c.shape[0],x:x+c.shape[1]][b]=n+1; q[b]=d[b]
print(site,'usable',len(S),'chosen',len(chosen),'25 cm',sum(S[i][5]<.3 for i in chosen),'km2: ready-made',round(core.sum()*km),'photos add',round(((idx>0)&~core).sum()*km),'box',round(h*w*km),'max pictures',len(chosen)<255)
old=nd.binary_erosion(np.asarray(np.load(f'real0_{site}.npy' if SITES[site]['ready'] else f'real_{site}.npy',mmap_mode='r')[::8,::8]),iterations=3); blur=old&~core; print('strips filled by photos',round(((idx>0)&blur).sum()/max(1,blur.sum()),2)); pickle.dump(dict(names=[S[i][0] for i in chosen],idx=idx,core=old),open(f'pick_{site}.pkl','wb'))
from PIL import Image
rng=np.random.default_rng(1); pal=np.vstack([[0,0,0],rng.integers(60,255,(255,3))]).astype(np.uint8); im=pal[idx]; im[core]=im[core]//3+150; Image.fromarray(im[::3,::3]).save(f'pick_{site}.png')
