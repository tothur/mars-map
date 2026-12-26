"""The ground each photo covers, once lined up"""
import os; os.environ['OMP_NUM_THREADS']='1'
import sys,pickle,json,time,numpy as np
from multiprocessing import Pool
site=sys.argv[1]; sys.argv=['reg.py',site]
from reg import *; from field import shifter
FIT={k:v for k,v in pickle.load(open(f'fit_{site}.pkl','rb')).items() if v}; RAW=np.load(f'ref_{site}.npy',mmap_mode='r')
def one(n):
    g=load(n,shifter(FIT[n],W,H)); 
    if g is None: return None
    (ya,yb,xa,xb),(r,),ok=g; a=(-ya)%8,(-xa)%8; h,w=(ok.shape[0]-a[0])//8,(ok.shape[1]-a[1])//8; c=ok[a[0]:a[0]+h*8,a[1]:a[1]+w*8].reshape(h,8,w,8).all((1,3)); f=np.load(f'pic/{n}.npz')['full']
    return n,((ya+a[0])//8,(xa+a[1])//8),c,None,FIT[n]['ncc'],float(f[2]),1.
if __name__=='__main__':
    t=time.time()
    with Pool(4) as p: S=[r for r in p.imap_unordered(one,sorted(FIT)) if r]
    pickle.dump(S,open(f'cover_{site}.pkl','wb')); print(site,len(S),round(time.time()-t),'s')
