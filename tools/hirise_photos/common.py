"""The pixel grid all sites share with the app: level 13 of its tiles, about 5 m per pixel"""
import os,json,re,datetime,numpy as np
D=360/2**22; Rm=3396190.
BOXES={'gale':(136.9,-5.65,138.05,-3.95),'jezero':(76.7,17.3,77.95,19.15),'oxia':(-25.6,17.4,-23.2,18.95),'meridiani':(-5.72,-2.87,-4.9,-1.78),'gusev':(175.22,-15.5,176.1,-13.9),'utopia':(109.62,24.46,110.47,25.6),'elysium':(134.95,3.95,136.4,4.95),
 'viking1':(-48.13,22.05,-47.6,22.55),'viking2':(133.93,47.28,134.55,48.08),'pathfinder':(-33.34,18.78,-33.04,19.38),'phoenix':(-126.95,67.85,-124.4,68.5),
 'beagle2':(90.03,11.18,90.98,11.83),'schiaparelli':(-6.87,-2.42,-5.69,-1.45)}      # west, south, east, north; west below 0
def grid(site):
    w,s,e,n=BOXES[site]; X0,Y0=int((w+180)/D)//512*512,int((90-n)/D)//512*512; X1,Y1=(int((e+180)/D)//512+1)*512,(int((90-s)/D)//512+1)*512
    return X0,Y0,X1-X0,Y1-Y0
OLD={'gale':(137.1225,-4.9255,137.7298,-4.249),'jezero':(76.7913,17.5792,77.7314,18.6926)}
# ready: a sharp mosaic to fit around, with its mask and the mask's first level 13 tile. shift: how far CTX lies from it, down and right.
# Without one the photos are fitted to CTX itself. contrast: the most a photo's own may be raised to match CTX, 3.2 if not given.
# skip: photos whose file is damaged, here one stored four times brighter on one side
# bin: fits the photos to CTX at pixels this many times coarser, for bland ground
# tone: moves all color by this much, as a logarithm, to agree with a site next to it
# floor: the darkest the ground may get, for places where CTX is black. season: first and last solar longitude without frost (90 is northern midsummer); photos from outside it are left out. low, high: the range of blue-green to red light the tiles hold
SITES={
 'gale':dict(ready='curiosity_hirise_mosaic',mask='hirise-gale.png',at=(14432,4289),shift=(-5,-19),low=.30,high=.70),
 'jezero':dict(ready='NES_JEZ_MID_Visible_Mosaic_HiRISE_CTX_HRSC_GCS_MARS_07-10-2018',mask='hirise.png',at=(11686,3245),shift=(-9,7),low=.45,high=.70),
 'oxia':dict(ready=None,mask='hirise-oxia.png',shift=(0,0),low=.50,high=.72,contrast=7),
 'meridiani':dict(ready=None,mask='hirise-meridiani.png',shift=(0,0),low=.50,high=.72,contrast=7,floor=48),
 'gusev':dict(ready=None,mask='hirise-gusev.png',shift=(0,0),low=.38,high=.58,contrast=7,floor=48),
 'utopia':dict(ready=None,mask='hirise-utopia.png',shift=(0,0),low=.38,high=.58,contrast=7),
 'elysium':dict(ready=None,mask='hirise-elysium.png',shift=(0,0),low=.36,high=.54,contrast=7),
 'viking1':dict(ready=None,mask='hirise-viking1.png',shift=(0,0),low=.42,high=.63,contrast=7),
 'viking2':dict(ready=None,mask='hirise-viking2.png',season=(10,230),shift=(0,0),low=.35,high=.53,contrast=7),
 'pathfinder':dict(ready=None,mask='hirise-pathfinder.png',skip=('PSP_002391_1995_RED',),shift=(0,0),low=.42,high=.63,contrast=7),
 'phoenix':dict(ready=None,mask='hirise-phoenix.png',season=(65,170),shift=(0,0),low=.36,high=.56,contrast=7),
 'beagle2':dict(ready=None,mask='hirise-beagle2.png',shift=(0,0),low=.40,high=.62,contrast=7),
 'schiaparelli':dict(ready=None,mask='hirise-schiaparelli.png',bin=2,tone=.16,shift=(0,0),low=.50,high=.72,contrast=7)}
turn=lambda v:(np.asarray(v)+180)%360-180
# Photos north of 65 degrees are polar stereographic (sphere, true at the pole, 0 degrees east pointing down), and so are their outlines, in metres
def polar_xy(lon,lat): r=2*Rm*np.tan(np.radians(90-lat)/2); return r*np.sin(np.radians(lon)),-r*np.cos(np.radians(lon))
def polar_ll(x,y): return np.degrees(np.arctan2(x,-y)),90-2*np.degrees(np.arctan(np.hypot(x,y)/2/Rm))
def outline(g):
    c=np.array(g['coordinates'][0] if g['type']=='Polygon' else max((q[0] for q in g['coordinates']),key=len))[:,:2].astype(float)
    if np.abs(c).max()>400: c=np.stack(polar_ll(c[:,0],c[:,1]),1)
    c[:,0]=turn(c[:,0]); return c
def solar_longitude(t):
    d=(datetime.datetime.fromisoformat(t.replace('Z','+00:00'))-datetime.datetime(2000,1,1,12,tzinfo=datetime.timezone.utc)).total_seconds()/86400; M=np.radians(19.3871+.52402073*d)
    return (270.3871+.524038496*d+(10.691+3e-7*d)*np.sin(M)+.623*np.sin(2*M)+.05*np.sin(3*M)+.005*np.sin(4*M))%360
def wanted(c,when,pad=.4):
    """is a photo with this outline, taken then, near a site and in its season?"""
    if np.ptp(c[:,0])>=1: return False
    for k,(w,s,e,n) in BOXES.items():
        a,b=SITES[k].get('season',(0,360))
        if c[:,0].max()>w-pad and c[:,0].min()<e+pad and c[:,1].max()>s-pad and c[:,1].min()<n+pad and ((a,b)==(0,360) or a<=solar_longitude(when)<=b): return True
    return False
KM=lambda site:np.cos(np.radians(sum(BOXES[site][1::2])/2))        # width of a pixel against its height
PUB=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/')
