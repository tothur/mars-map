"""The pixel grid both sites share with the app: level 13 of its tiles, about 5 m per pixel"""
import os,json,re,numpy as np
D=360/2**22; Rm=3396190.
BOXES={'gale':(136.9,-5.65,138.05,-3.95),'jezero':(76.7,17.3,77.95,19.15)}
def grid(site):
    w,s,e,n=BOXES[site]; X0,Y0=int((w+180)/D)//512*512,int((90-n)/D)//512*512; X1,Y1=(int((e+180)/D)//512+1)*512,(int((90-s)/D)//512+1)*512
    return X0,Y0,X1-X0,Y1-Y0
OLD={'gale':(137.1225,-4.9255,137.7298,-4.249),'jezero':(76.7913,17.5792,77.7314,18.6926)}
PUB=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/')
