"""What to line the photos up with, in the sharp mosaic's frame: that mosaic where it is real, around it CTX moved to match"""
import sys,numpy as np
from scipy import ndimage as nd
from PIL import Image
from common import *
SH={'gale':(-5,-19),'jezero':(-9,7)}; MK={'gale':('hirise-gale.png',14432,4289),'jezero':('hirise.png',11686,3245)}
site=sys.argv[1]; X0,Y0,W,H=grid(site); a=np.load(f'ctx_{site}.npy'); b=np.load(f'trek_{site}.npy'); dy,dx=SH[site]
a=np.roll(a,(-dy,-dx),(0,1)); f,mx,my=MK[site]; m=np.asarray(Image.open('old_'+f).convert('RGB'))[...,0]
y=(np.arange(H)+Y0)//32-my*8; x=(np.arange(W)+X0)//32-mx*8
real=np.pad(m,1)[np.clip(y+1,0,m.shape[0]+1)[:,None],np.clip(x+1,0,m.shape[1]+1)[None]]>0; real&=b>0
r=np.where(real,b,a); np.save(f'ref_{site}.npy',r); np.save(f'real_{site}.npy',real); print(site,'real',real.mean().round(3))
out=np.zeros((H,W),np.int8); P=96
for y0 in range(0,H,2048):
    ya,yb=max(0,y0-P),min(H,y0+2048+P); q=r[ya:yb].astype(np.float32); ok=q>0; k=ok.astype(np.float32); s=6
    d=np.where(ok,q-nd.gaussian_filter(q*k,s)/(nd.gaussian_filter(k,s)+1e-6),0); sd=np.sqrt(nd.gaussian_filter(d*d,s*3)/(nd.gaussian_filter(k,s*3)+1e-6))+1e-6
    out[y0:min(H,y0+2048)]=(np.clip(np.where(ok,d/sd,0),-3,3)*42)[y0-ya:y0-ya+2048]
np.save(f'hp_{site}.npy',out)
