# retention curve from Studio screenshots (iPhone), with the loss on every spoken line: edit the list - film, file, y of 0 %, y of 100 %, length, top of the plot (in a 923 px wide picture); run from the repo root, needs pillow
from PIL import Image
import json
U='/root/.claude/uploads/658fdae4-4283-57bf-b367-952dd0f9ebc8/'
for n,f,y0,y1,dur,top in [('kittens','551eb8ee',1622,1373.5,77.0,1244),('duck','1b184c8c',1724,1515.5,67.5,1345),('nosy','cd457e28',1680,1435.5,72.5,1300)]:
  im=Image.open(U+f+'-image.png').convert('RGB');W=im.size;im=im.resize((923,round(W[1]*923/W[0])));c={}
  for x in range(193,847):
    ys=[y for y in range(top,y0) if (lambda p:p[0]>190 and p[1]<150 and 90<p[2]<200)(im.getpixel((x,y)))]
    if ys:c[x]=sum(ys)/len(ys)
  v=lambda t:(lambda x:(y0-c[min(c,key=lambda k:abs(k-x))])/(y0-y1)*100)(193+t/dur*653)
  print('\n##',n,W,im.size);print(' '.join(f'{t}:{v(t):.0f}' for t in list(range(0,int(dur)+1,2))+[int(dur)-1,dur]))
  V=json.load(open(f'src/shorts/{n}/voice.json'));D=json.load(open(f'src/shorts/{n}/delivery.json'))
  if n=='kittens':print(str(V)[:300])
  W_=V if isinstance(V,list) else V.get('words') or V.get('w')
  try:
    i=0
    for l,_ in D:
      k=len(l.split());ws=W_[i:i+k];i+=k
      g=lambda w:(w['s'],w['e']) if isinstance(w,dict) else [z for z in w if isinstance(z,(int,float))][:2]
      a,b=g(ws[0])[0],g(ws[-1])[1];b=min(b,dur);print(f'{a:.1f}-{b:.1f} {v(a):.0f}->{v(b):.0f} {(v(a)-v(b))/(b-a):.2f}/s {l}')
  except Exception as e:print('ERR',repr(e),str(V)[:400])
