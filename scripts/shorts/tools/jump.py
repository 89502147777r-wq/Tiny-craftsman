# jump.py <frames dir>: sudden changes of the picture, time:size/size over two frames
import glob,numpy as np
from PIL import Image
from multiprocessing import Pool
F=sorted(glob.glob(__import__('sys').argv[1]+'/*'))
def L(f):
    im=Image.open(f);im.draft('L',(270,480));return np.asarray(im.convert('L').resize((90,160)),float)
A=np.array(Pool(2).map(L,F));d=np.abs(np.diff(A,axis=0)).mean((1,2))
o=[(i+1,round(d[i],1),round(np.abs(A[i+2]-A[i]).mean(),1)) for i in range(1,len(d)-1) if d[i]>2.2*max(d[i-1],1.2) or d[i]>2.2*max(d[i+1],1.2)]
print('jumps',len(F),' '.join(f'{a/30:.2f}:{b:.0f}/{c:.0f}' for a,b,c in o))
