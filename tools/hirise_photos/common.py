"""The pixel grid all sites share with the app: level 13 of its tiles, about 5 m per pixel"""
import os,json,re,numpy as np
D=360/2**22; Rm=3396190.
BOXES={'gale':(136.9,-5.65,138.05,-3.95),'jezero':(76.7,17.3,77.95,19.15),'oxia':(-25.6,17.4,-23.2,18.95),'meridiani':(-5.72,-2.87,-4.9,-1.78),'gusev':(175.22,-15.5,176.1,-13.9),'utopia':(109.62,24.46,110.47,25.6),'elysium':(134.95,3.95,136.4,4.95)}      # west, south, east, north; west below 0
def grid(site):
    w,s,e,n=BOXES[site]; X0,Y0=int((w+180)/D)//512*512,int((90-n)/D)//512*512; X1,Y1=(int((e+180)/D)//512+1)*512,(int((90-s)/D)//512+1)*512
    return X0,Y0,X1-X0,Y1-Y0
OLD={'gale':(137.1225,-4.9255,137.7298,-4.249),'jezero':(76.7913,17.5792,77.7314,18.6926)}
# ready: a sharp mosaic to fit around, with its mask and the mask's first level 13 tile. shift: how far CTX lies from it, down and right.
# Without one the photos are fitted to CTX itself. contrast: the most a photo's own may be raised to match CTX, 3.2 if not given.
# floor: the darkest the ground may get, for places where CTX is black. low, high: the range of blue-green to red light the tiles hold
SITES={
 'gale':dict(ready='curiosity_hirise_mosaic',mask='hirise-gale.png',at=(14432,4289),shift=(-5,-19),low=.30,high=.70),
 'jezero':dict(ready='NES_JEZ_MID_Visible_Mosaic_HiRISE_CTX_HRSC_GCS_MARS_07-10-2018',mask='hirise.png',at=(11686,3245),shift=(-9,7),low=.45,high=.70),
 'oxia':dict(ready=None,mask='hirise-oxia.png',shift=(0,0),low=.50,high=.72,contrast=7),
 'meridiani':dict(ready=None,mask='hirise-meridiani.png',shift=(0,0),low=.50,high=.72,contrast=7,floor=48),
 'gusev':dict(ready=None,mask='hirise-gusev.png',shift=(0,0),low=.38,high=.58,contrast=7,floor=48),
 'utopia':dict(ready=None,mask='hirise-utopia.png',shift=(0,0),low=.38,high=.58,contrast=7),
 'elysium':dict(ready=None,mask='hirise-elysium.png',shift=(0,0),low=.36,high=.54,contrast=7)}
turn=lambda v:(np.asarray(v)+180)%360-180
KM=lambda site:np.cos(np.radians(sum(BOXES[site][1::2])/2))        # width of a pixel against its height
PUB=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/')
