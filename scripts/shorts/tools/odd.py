import cv2,glob,sys,numpy as np
from multiprocessing import Pool
F=sorted(glob.glob(sys.argv[1]+'/f*'))
def r(f): return cv2.resize(cv2.imread(f,cv2.IMREAD_REDUCED_COLOR_8),(54,96)).astype(float)
if __name__=='__main__':
    X=Pool(3).map(r,F);print(len(X),'bright',round(np.mean([x.mean()/255 for x in X]),3))
    for i in range(1,len(X)-1):
        a=abs(X[i]-X[i-1]).mean();c=abs(X[i]-X[i+1]).mean();d=abs(X[i+1]-X[i-1]).mean()
        if min(a,c)>14 and d<.8*min(a,c):print('odd',F[i],round(a),round(c),round(d))
    print('white',[F[i] for i,x in enumerate(X) if (x[64:]>205).all(2).mean()>.4])
    q=[abs(X[i]-X[i-1]).mean() for i in range(1,len(X))];s=0
    for i,v in enumerate(q+[9]):
        if v<.35:s+=1
        else:
            if s>30:print('still',s,'frames before',i)
            s=0
