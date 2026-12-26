import sys,glob,os
from PIL import Image,ImageDraw
d,o,a,b,st,c,w=sys.argv[1],sys.argv[2],*map(int,sys.argv[3:8]);F=[f for f in sorted(glob.glob(d+'/*')) if a<=int(''.join(q for q in os.path.basename(f) if q.isdigit()))<b][::st];h=w*16//9;r=-(-len(F)//c)
S=Image.new('RGB',(c*(w+2),r*(h+2)));D=ImageDraw.Draw(S)
for i,f in enumerate(F):
    x,y=i%c*(w+2),i//c*(h+2);S.paste(Image.open(f).convert('RGB').resize((w,h)),(x,y));D.text((x+3,y+2),''.join(q for q in os.path.basename(f) if q.isdigit()).lstrip('0') or '0',fill=(255,60,60))
S.save(o,quality=88);print(S.size,len(F))
