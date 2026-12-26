"""A smooth shift from the points reg.py found"""
import numpy as np
from common import *
STEP=128
def nodes(fit,W,H):
    """shift (grid px, map minus picture's own place) on nodes every STEP px over the points' box: a robust smooth surface plus local leftovers"""
    p=fit['pts']; w=p[:,4]**2; ym,xm=p[:,0].mean(),p[:,1].mean(); Y=max(200,np.ptp(p[:,0])/2); X=max(200,np.ptp(p[:,1])/2)
    f=lambda y,x:np.stack([np.ones_like(y),(y-ym)/Y,((y-ym)/Y)**2,(x-xm)/X],-1); M=f(p[:,0],p[:,1]); R=np.diag([0,.5,.5,.5]); u=w.copy()
    for _ in range(8):
        c=[np.linalg.solve((M*u[:,None]).T@M+R,(M*u[:,None]).T@p[:,2+k]) for k in(0,1)]; e=np.hypot(*[M@c[k]-p[:,2+k] for k in(0,1)]); u=w/(1+(e/2)**2)
    left=np.stack([p[:,2+k]-M@c[k] for k in(0,1)],1)
    def at(y,x):
        q=f(np.clip(y,ym-1.2*Y,ym+1.2*Y),np.clip(x,xm-1.3*X,xm+1.3*X)); s=y.shape
        K=np.exp(-((y.reshape(-1,1)-p[:,0])**2+(x.reshape(-1,1)-p[:,1])**2)/(2*60**2))*w; t=K.sum(1)
        return [(q@c[k])+((K@left[:,k])/(t+.05)).reshape(s) for k in(0,1)]
    return at
def shifter(fit,W,H):
    from scipy import ndimage as nd
    at=nodes(fit,W,H)
    def s(yy,xx):
        gy,gx=np.arange(yy[0,0],yy[-1,0]+33,32.),np.arange(xx[0,0],xx[0,-1]+33,32.); a=at(*np.meshgrid(gy,gx,indexing='ij')); c=[(yy-yy[0,0])/32,(xx-xx[0,0])/32]
        return [-nd.map_coordinates(v.astype(np.float32),c,order=1,mode='nearest') for v in a]
    return s
