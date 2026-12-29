# retention curve from a Studio screenshot (iPhone, 923 px wide): edit the list - name, file, y of 0 %, y of 100 %, length, top of the plot
from PIL import Image
U='/root/.claude/uploads/e57eec49-37e3-52dc-9851-7da3bbd52f9e/'
for n,f,y0,y1,h,dur,top in [('wood','0cc38881-image.png',1808,1520,0,73.1,1425),('flood','e6173839-image.png',1585,1315,0,70.1,1200)]:
    im=Image.open(U+f).convert('RGB'); im=im.resize((923,2001)); print(n)
    c={}
    for x in range(193,847):
        ys=[y for y in range(top,y0) if (lambda p:p[0]>190 and p[1]<150 and 90<p[2]<200)(im.getpixel((x,y)))]
        if ys: c[x]=sum(ys)/len(ys)
    v=lambda t:(lambda x:(y0-c[min(c,key=lambda k:abs(k-x))])/(y0-y1)*100)(193+t/dur*653)
    print(' '.join(f'{t}:{v(t):.0f}' for t in list(range(0,int(dur)+1,2))+[int(dur)]))
