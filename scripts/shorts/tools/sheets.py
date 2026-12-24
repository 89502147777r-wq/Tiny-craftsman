# sheets.py dir out cols rows w step : contact sheets of all frames in dir
import sys,glob,os
from PIL import Image
from multiprocessing import Pool
d,o,c,r,w,st=sys.argv[1],sys.argv[2],*map(int,sys.argv[3:7]);F=sorted(glob.glob(d+'/*'))[::st];h=w*16//9;n=c*r
def go(k):
    S=Image.new('RGB',(c*(w+2),r*(h+2)))
    for i,f in enumerate(F[k*n:(k+1)*n]): S.paste(Image.open(f).convert('RGB').resize((w,h)),(i%c*(w+2),i//c*(h+2)))
    S.save(f'{o}{k}.jpg',quality=88);return k,os.path.basename(F[k*n])
print(Pool(4).map(go,range((len(F)+n-1)//n)),len(F))
