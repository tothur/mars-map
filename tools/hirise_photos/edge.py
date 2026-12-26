"""How the wide color ends: gaps up to 3 km between photos are colored too (CTX with the estimated tint); beyond the outer edge
CTX first slides back to its own place, over 1.6 km, then the color fades, so nothing shows double"""
import numpy as np
from scipy import ndimage as nd
smooth=lambda v:(lambda t:t*t*(3-2*t))(np.clip(v,0,1)).astype(np.float32)
def edge(any_):
    """any_: where there is HiRISE, at 10 m. Returns, at 40 m, how much CTX is moved to where the photos are, and how much color"""
    a=np.pad(any_[::4,::4],60); r=37; near=nd.distance_transform_edt(~a)<=r; near=(nd.distance_transform_edt(near)>r)|a; cut=np.s_[60:-60,60:-60]
    d=nd.distance_transform_edt(~near)[cut]; h,w=d.shape; y,x=np.mgrid[0:h,0:w]; e=np.minimum(np.minimum(y,h-1-y),np.minimum(x,w-1-x))
    return smooth(1-d/40),smooth(1-(d-35)/40)*smooth(e/20)
