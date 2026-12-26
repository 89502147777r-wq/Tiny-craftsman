import sys,glob
import numpy as np
from PIL import Image
from multiprocessing import Pool
F=sorted(glob.glob(sys.argv[1]+'/*.jpg'))
def ld(f): return np.asarray(Image.open(f).convert('L').resize((54,96)),float)
if __name__=='__main__':
    with Pool(3) as p: A=np.array(p.map(ld,F,64))
    m=A.mean((1,2)); d=np.abs(np.diff(A,axis=0)).mean((1,2))
    print('brightness',m.min().round(1),m.max().round(1),'mean',(m.mean()/255).round(3))
    print('zero-diff',np.where(d==0)[0][:20]); 
    # one-frame flash: frame differs from both neighbours, which agree
    fl=[i for i in range(1,len(A)-1) if min(d[i-1],d[i])>6 and np.abs(A[i+1]-A[i-1]).mean()<0.5*min(d[i-1],d[i])]; print('flashes',fl)
    t=np.argsort(-d)[:10]; print('largest',[(int(i),round(float(d[i]),1)) for i in t])
    for j in map(int,sys.argv[2:]): print('joint',j,d[j-3:j+2].round(2))
