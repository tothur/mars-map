"""Shifts, brightness and file layout of the chosen photos, for the app"""
import sys,pickle,json,struct,requests,numpy as np
from concurrent.futures import ThreadPoolExecutor
from scipy import ndimage as nd
from PIL import Image
site=sys.argv[1]; sys.argv=['reg.py',site]
from reg import *; from field import nodes
pk=pickle.load(open(f'pick_{site}.pkl','rb')); FIT=pickle.load(open(f'fit_{site}.pkl','rb')); REF=np.load(f'ref_{site}.npy',mmap_mode='r'); STEP=128
CONTRAST=None
def sizes(n):
    h=requests.get(f'https://astrogeo-ard.s3.us-west-2.amazonaws.com/mars/mro/hirise/uncontrolled/{n}/{n}.tif',headers={'Range':'bytes=0-262143'},timeout=60).content
    assert h[:2]==b'II' and h[2]==43; o=struct.unpack('<Q',h[8:16])[0]; out={}; k=1
    while o:
        c=struct.unpack('<Q',h[o:o+8])[0]; T={}
        for i in range(c): p=o+8+20*i; t,ty,m=struct.unpack('<HHQ',h[p:p+12]); T[t]=(ty,m,int.from_bytes(h[p+12:p+20],'little'))
        o=struct.unpack('<Q',h[o+8+20*c:o+16+20*c])[0]
        assert T[259][2]==8 and T[317][2]==2 and T[322][2]==512; across=-(-T[256][2]//512); down=-(-T[257][2]//512); m=T[324][1]; assert m==across*down
        if m>2 and k<=16: assert T[324][0]==16 and T[325][0]==4 and T[325][2]==T[324][2]+8*m,(n,T[324],T[325]); out[k]=[T[324][2],across,m]
        k*=2
    return out
def one(n):
    z=np.load(f'pic/{n}.npz'); s,o=z['s']; fw,fh,res,ox,oy=z['full']; polar='polar' in z and bool(z['polar']); r0,r1,c0,c1=extent(z); k=abs(np.degrees(res/Rm))/D
    if not polar: r1,c1=r0+fh*k,c0+fw*k
    ya,yb,xa,xb=int(r0//STEP)-1,int(r1//STEP)+3,int(c0//STEP)-1,int(c1//STEP)+3; Y,X=np.meshgrid(np.arange(ya,yb)*STEP*1.,np.arange(xa,xb)*STEP*1.,indexing='ij'); at=nodes(FIT[n],W,H); dy,dx=at(Y,X)
    # local mean of the photo and of the ground tone, on the same nodes
    from field import shifter
    b,(r,),ok=load(n,shifter(FIT[n],W,H)); R=np.asarray(REF[b[0]:b[1],b[2]:b[3]]).astype(np.float32); m=ok&(R>0); q=lambda v:nd.zoom(v,1/4,order=0) if 0 else v[::4,::4]; m4=q(nd.uniform_filter(m.astype(np.float32),4)); r4=q(nd.uniform_filter(np.where(m,r,0),4)); R4=q(nd.uniform_filter(np.where(m,R,0),4)); sg=28.
    f=lambda v:nd.gaussian_filter(v,sg)+1e-3*nd.gaussian_filter(v,sg*4)+1e-6*v.mean(); w=f(m4); dark=f(r4)/w; light=f(R4)/w; yy=np.clip((Y-b[0])/4,0,m4.shape[0]-1); xx=np.clip((X-b[2])/4,0,m4.shape[1]-1); g=lambda v:nd.map_coordinates(v,[yy,xx],order=1)
    dk,lt=g(dark),g(light); lt=(lt**4+SITES[site].get('floor',0)**4)**.25; dn=(dk-o)/s+o/s   # in stored numbers, offset included
    e=nd.binary_erosion(m,iterations=8); up=lambda v:nd.map_coordinates(v,[np.minimum(np.mgrid[0:m.shape[0],0:m.shape[1]][i]/4,v.shape[i]-1) for i in(0,1)],order=1)
    a=r/up(dark)-1; B=R/up(light)-1; sm=lambda v:nd.gaussian_filter(np.where(m,v,0),1.5); c=float(np.percentile(np.abs(sm(B)[e]),70)/np.percentile(np.abs(sm(a)[e]),70))
    if polar: x,y=polar_xy((X-dx+X0)*D-180,90-(Y-dy+Y0)*D); at=[(y-oy)/-res,(x-ox)/res]          # turned against the map: the node's place in the photo itself, in its pixels
    else: at=[-dy*20,-dx*20]
    return dict(n=n,**(dict(turned=1) if polar else {}),k=round(k,8),left=round(c0,2),top=round(r0,2),zero=round(o/s,1),contrast=round(float(np.clip(c,.8,SITES[site].get('contrast',3.2))),2),y=ya,x=xa,h=yb-ya,w=xb-xa,dy=np.round(at[0].ravel()).astype(int).tolist(),dx=np.round(at[1].ravel()).astype(int).tolist(),dark=np.round(dn.ravel()).astype(int).tolist(),light=np.round(lt.ravel()).astype(int).tolist(),sizes=sizes(n))
if __name__=='__main__':
    with Pool(4) as p: L=p.map(one,pk['names'],chunksize=1)
    idx=pk['idx']; two=idx[::2,::2]; json.dump(dict(x=X0,y=Y0,cell=16,step=STEP,photos=L),open(f'{PUB}data/photos-{site}.json','w'),separators=(',',':')); from edge import edge; m=np.kron(pk['core']|(idx>0),np.ones((4,4),bool)); slide=np.round(edge(m)[0].reshape(two.shape[0],2,two.shape[1],2).mean((1,3))*255).astype(np.uint8); Image.fromarray(np.dstack([two,slide,slide*0])).save(f'{PUB}data/photos-{site}.png',optimize=True)
    import os; print(site,len(L),'contrast',np.percentile([q['contrast'] for q in L],[0,50,100]),[os.path.getsize(f'{PUB}data/photos-{site}.{x}')//1000 for x in('json','png')],'KB', 'grid',X0,Y0,two.shape)
