# measures those frames (brightness, saturation, warm/cool, sharpness and light centre/edge) and draws a contact sheet per channel. Run after channels.py.
import json,glob,numpy as np,colorsys
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from collections import defaultdict
A={a['id']:a for a in json.load(open('f/all.json'))}
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',13)
R=defaultdict(list);S=defaultdict(list)
def meas(f):
  im=Image.open(f).convert('RGB');s=np.asarray(im.resize((270,480),Image.LANCZOS)).astype(float)/255
  mx,mn=s.max(2),s.min(2);sat=np.where(mx>0,(mx-mn)/np.maximum(mx,1e-6),0);Y=s@[.2126,.7152,.0722]
  g=np.abs(np.diff(Y,axis=0))[:,:-1]+np.abs(np.diff(Y,axis=1))[:-1]
  cen=g[140:330,70:200].mean();edg=np.concatenate([g[:110].ravel(),g[:,:35].ravel(),g[:,-35:].ravel()]).mean()
  wc=(s[...,0]-s[...,2]);warm=(wc>.12).mean();cold=(wc<-.06).mean()
  yc=np.concatenate([Y[:60].ravel(),Y[-60:].ravel(),Y[:,:30].ravel(),Y[:,-30:].ravel()]).mean()
  # subtitle: rows with much pure white next to pure black at full size
  a=np.asarray(im).astype(int);w=(a.min(2)>235);return [Y.mean(),np.percentile(Y,5),np.percentile(Y,95),sat.mean(),warm,cold,cen/max(edg,1e-6),Y[140:330,70:200].mean()/max(yc,1e-6)]
for f in sorted(glob.glob('f/x_*.jpg')):
  _,tag,*i,k=f.split('/')[1][:-4].split('_');i='_'.join(i);a=A[i];R[a['ch'],tag].append(meas(f));S[a['ch'],tag].append((-a['v'],i,k,f))
print('                       ярк  чёрн  бел  насыщ тёпл холод резк_центр/край ярк_центр/край')
for k in sorted(R): print(f'{k[0][:16]:17}{k[1]} n{len(R[k]):3}',*(f'{x:5.2f}' for x in np.median(R[k],0)))
for n,key in enumerate(sorted({c for c,_ in S})):
  L=[]
  for t in 'TB': L.append(sorted(S[key,t])[: (21 if t=='T' else 9)])
  w,h=132,235;o=Image.new('RGB',(w*15,2*(h+16)),'white');d=ImageDraw.Draw(o)
  for j,(v,i,k,f) in enumerate(L[0][:21]+L[1][:9]):
    X,Y=j%15*w,j//15*(h+16);o.paste(Image.open(f).convert('RGB').resize((w-2,h)),(X,Y));d.text((X+2,Y+h),f"{'T' if j<len(L[0]) else 'B'} {-v/1e6:.2f}M",fill='black' if j<21 else 'red',font=F)
  o.save(f'f/s{n}.jpg',quality=88);print(n,key)
