# Numbers of each film by every frame: python3 pair.py NAME … (needs NAME.mp4, NAME.npz from camera_track.py, NAME.json = [[start,end,word]…] in this folder); -> cam_NAME.csv, mv_NAME.json
import sys
import numpy as np,json,subprocess,re
from PIL import Image
for v in sys.argv[1:]:
  d=np.load(v+'.npz');R=d['R'];n=len(R);T=n/30
  cut=[i for i in range(2,n-2) if R[i,1]>.18 and R[i,0]>18 and R[i,0]>2.5*max(R[i-1,0],R[i+1,0])]
  z,dx,dy=[R[:,k].copy() for k in(3,4,5)];bad=(R[:,2]<.3)|(abs(z)>.2)|(abs(dx)>.35);ix=np.arange(n)
  for q in(z,dx,dy):q[bad]=np.interp(ix[bad],ix[~bad],q[~bad])
  k=np.hanning(11);k/=k.sum();Z,X,Y=[np.convolve(q,k,'same')*30 for q in(z,dx,dy)];s=np.hypot(X,Y)+abs(Z)
  hi=s>.45;e=np.diff(np.r_[0,hi.astype(int),0]);S=[[a,b] for a,b in zip(np.where(e==1)[0],np.where(e==-1)[0])];M=[]
  for a,b in S:
    if M and a-M[-1][1]<5:M[-1][1]=b
    else:M.append([a,b])
  M=[m for m in M if m[1]-m[0]>=6]
  gaps=np.diff([0]+[m[0] for m in M]+[n])/30
  W=json.load(open(v+'.json'));p=[(b[0]-a[1],a[1]) for a,b in zip(W,W[1:])];p4=[x for x in p if x[0]>.4]
  sp=sum(w[1]-w[0] for w in W)
  raw=subprocess.run(['ffmpeg','-v','error','-i',v+'.mp4','-vf','fps=2,scale=90:160','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
  F=np.frombuffer(raw,np.uint8).reshape(-1,160,90,3)/255.;F=np.delete(F,np.r_[100:122],1);L=F@[.2126,.7152,.0722]
  mx,mn=F.max(3),F.min(3)
  col=[L.mean(),np.mean([x.std() for x in L]),*[np.mean([np.percentile(x,q) for x in L]) for q in(10,90,98)],((mx-mn)/np.maximum(mx,1e-3)).mean(),(L<.08).mean()]
  ch=np.abs(np.diff(F,axis=0)).mean()
  a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',v+'.mp4','-ac','1','-ar','16000','-f','f32le','-'],capture_output=True).stdout,np.float32)
  m=np.zeros(len(a),bool)
  for w in W:m[int(w[0]*16000):int(w[1]*16000)]=1
  g=np.zeros(len(a),bool)
  for x,t in p:
    if x>.3:g[int((t+.12)*16000):int((t+x-.08)*16000)]=1
  db=lambda x:20*np.log10(np.sqrt((x**2).mean())+1e-9)
  o=subprocess.run('ffmpeg -hide_banner -i %s.mp4 -af ebur128 -f null - 2>&1 | grep -E " I:| LRA:" | tail -2'%v,shell=True,capture_output=True,text=True).stdout.split('\n')
  print(v,'T %.1f'%T,'cuts',len(cut),[round(c/30,1) for c in cut]);print(' cam mean %.2f fast/min %.0f still(<.02) %.0f%% (<.01) %.0f%% longest gap %.1f'%(s.mean(),len(M)/T*60,100*(s<.02).mean(),100*(s<.01).mean(),gaps.max()))
  print(' words',len(W),'w/s %.2f'%(len(W)/T),'pauses>.4',len(p4),'per min %.1f'%(len(p4)/T*60),'max %.2f'%max(p)[0],'voice-bg %.1f'%(db(a[m])-db(a[g])),'col',*('%.2f'%x for x in col),'change05 %.3f'%ch,o)
  w=np.convolve(s,np.ones(150)/150,'same');print(' speed by 10s',[round(float(s[i:i+300].mean()),2) for i in range(0,n,300)])
  open(f'cam_{v}.csv','w').write('frame,t,pan_w_s,tilt_h_s,zoom_s\n'+'\n'.join(f'{i+1},{(i+1)/30:.3f},{X[i]:.3f},{Y[i]:.3f},{Z[i]:.3f}' for i in range(n)))
  json.dump([[round(a/30,2),round(b/30,2),round(float(np.exp(Z[a:b].sum()/30)),2),round(float(X[a:b].sum()/30),2),round(float(Y[a:b].sum()/30),2),round(float(s[a:b].max()),2)] for a,b in M],open(f'mv_{v}.json','w'))
