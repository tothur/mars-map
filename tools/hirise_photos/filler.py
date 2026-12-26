"""Takes those strips out of the mask"""
import sys,numpy as np
from scipy import ndimage as nd
from PIL import Image
from common import *
site=sys.argv[1]; X0,Y0,W,H=grid(site); fn,mx,my={'gale':('hirise-gale.png',14432,4289),'jezero':('hirise.png',11686,3245)}[site]
z=np.load(f'strips_{site}.npz'); s=np.sqrt(z['N']/(z['C']+.3)); k=np.isfinite(s); b=(nd.median_filter(np.where(k,s,9),3)<.5)&k; n,c=nd.label(b,np.ones((3,3))); size=np.bincount(n.ravel()); size[0]=0; b=size[n]>=12; b=nd.binary_dilation(b)
np.save(f'blur_{site}.npy',b); m=np.asarray(Image.open('old_'+fn).convert('RGB')).copy(); q=nd.binary_dilation(b).reshape(m.shape[0],2,m.shape[1],2).mean((1,3))
m[...,0]=np.minimum(m[...,0],np.clip((1-2*q)*255,0,255)); Image.fromarray(m).save('fix_'+fn)
r=np.load(f'real_{site}.npy') if not os.path.exists(f'real0_{site}.npy') else np.load(f'real0_{site}.npy'); np.save(f'real0_{site}.npy',r)
y=(np.arange(H)+Y0)//32-my*8; x=(np.arange(W)+X0)//32-mx*8; R=np.pad(m[...,0],1)[np.clip(y+1,0,m.shape[0]+1)[:,None],np.clip(x+1,0,m.shape[1]+1)[None]]>0
np.save(f'real_{site}.npy',r&R); print(site,'filler km2',round(b.sum()*(16*D*np.pi/180*Rm/1000)**2*np.cos(np.radians(4.8 if site=='gale' else 18.2)),1),'pieces',len(np.unique(n[b]))-1)
