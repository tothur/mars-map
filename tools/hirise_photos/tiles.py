"""The color as tiles, and the mask of where there is HiRISE"""
import sys,os,pickle,shutil,numpy as np
from concurrent.futures import ThreadPoolExecutor
from scipy import ndimage as nd
from PIL import Image
from common import *
site=sys.argv[1]; X0,Y0,W,H=grid(site); LO,HI=SITES[site]['low'],SITES[site]['high']; LO,HI=np.log(LO),np.log(HI); z=np.load(f'tint_{site}.npz'); c=z['c']; any_=(lambda pk:np.kron(pk['core']|(pk['idx']>0),np.ones((4,4),bool)))(pickle.load(open(f'pick_{site}.pkl','rb'))); O=f'{PUB}tiles/{site}'
ready=SITES[site]['ready']
if ready: old=[(int(r),int(f[:-5])) for r in os.listdir(f'old_{site}') for f in os.listdir(f'old_{site}/{r}')]; r0,r1=min(r for r,_ in old),max(r for r,_ in old); q0,q1=min(q for _,q in old),max(q for _,q in old)
shutil.rmtree(O,ignore_errors=True); from edge import edge; cov=nd.zoom(edge(any_)[1],4,order=1,grid_mode=True,mode='nearest'); M0=float(z['M0'])
def save(c,cov,L,x0,y0):
    i=np.clip(np.round((c-LO)/(HI-LO)*255),0,255).astype(np.uint8); v=np.round(cov*255).astype(np.uint8); i=np.where(nd.maximum_filter(v,5)>0,i,int((M0-LO)/(HI-LO)*255)).astype(np.uint8); n=[0]
    def one(j):
        r,s=j; a=np.dstack([i,v,np.zeros_like(i)])[r*256:r*256+256,s*256:s*256+256]; p=f'{O}/{L}/{y0+r}'; os.makedirs(p,exist_ok=True); p+=f'/{x0+s}.webp'; Image.fromarray(a).save(p,lossless=True,quality=60,method=4); return os.path.getsize(p)
    with ThreadPoolExecutor(4) as p: b=list(p.map(one,[(r,s) for r in range(-(-c.shape[0]//256)) for s in range(-(-c.shape[1]//256))]))
    print(L,len(b),'tiles',round(sum(b)/1e6,2),'MB',flush=True)
for L in(12,11,10,9,8):
    k=2**(12-L); x0,y0=X0//512//k,Y0//512//k; px,py=X0//2-x0*256*k,Y0//2-y0*256*k; n=256*k; Hh,Ww=-(-(py+c.shape[0])//n)*n,-(-(px+c.shape[1])//n)*n; pad=((py,Hh-py-c.shape[0]),(px,Ww-px-c.shape[1])); f=lambda a:a.reshape(Hh//k,k,Ww//k,k).mean((1,3)); save(f(np.pad(c,pad,mode='edge')),f(np.pad(cov,pad)),L,x0,y0)
# the middle keeps its 5 m color
def middle():
    h,w=(r1-r0+1)*256,(q1-q0+1)*256; ya,xa=r0*256-Y0,q0*256-X0; assert ya%2==0 and xa%2==0; P=2; s=np.s_[ya//2-P:ya//2+h//2+P,xa//2-P:xa//2+w//2+P]; up=lambda a:nd.zoom(a,2,order=1,grid_mode=True,mode='nearest')[2*P:-2*P,2*P:-2*P]; C,V=up(c[s]),up(cov[s])
    o=np.zeros((h,w)); k=np.zeros((h,w))
    for r,q in old: t=np.asarray(Image.open(f'old_{site}/{r}/{q}.webp').convert('RGB')).astype(np.float32); b=np.s_[(r-r0)*256:(r-r0)*256+256,(q-q0)*256:(q-q0)*256+256]; o[b]=LO+t[...,0]/255*(HI-LO); k[b]=t[...,1]/255
    f=np.clip(nd.distance_transform_edt(k>.99)/30,0,1); print('old against new where both, steps of 255:',np.percentile(np.abs(o-C)[f==1],[50,95]).round(4)*255/(HI-LO)); save((C*(1-f)+o*f).astype(np.float32),V,13,q0,r0); print('fine',[q0,r0,q1,r1])
if ready: middle()
# mask: red the ready-made mosaic, green any HiRISE (128: photos only), blue color. Cells of 32 grid pixels
fn=SITES[site]['mask']; pth=PUB+'data/'+fn
nx,ny=X0//256,Y0//256; big=np.zeros((H//32,W//32,3),np.uint8); g=any_.reshape(H//32,16,W//32,16).mean((1,3))>.6
if ready: mx,my=SITES[site]['at']; m=np.asarray(Image.open('fix_'+fn).convert('RGB')); dy,dx=(my-ny)*8,(mx-nx)*8; y0,x0=max(0,dy),max(0,dx); a=m[y0-dy:big.shape[0]-dy,x0-dx:big.shape[1]-dx]; big[y0:y0+a.shape[0],x0:x0+a.shape[1],0]=a[...,0]
big[...,1]=np.where(big[...,0]>0,255,g*128); big[...,2]=(g|(big[...,0]>0))*255; Image.fromarray(big).save(pth,optimize=True); print('mask',nx,ny,big.shape,os.path.getsize(pth)//1000,'KB; box',[round(v,4) for v in(X0*D-180,90-(Y0+H)*D,(X0+W)*D-180,90-Y0*D)])
